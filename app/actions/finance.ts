'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { sendNotification } from './notifications'
import { assertActiveSubscription } from '@/lib/subscription'
import { getDynamicAcademicYear as computeDynamicAcademicYear } from '@/lib/academic-year'
import { FINANCE_ROLES } from '@/lib/roles'

export type ActionState = {
  error?: string;
  success?: boolean;
} | null;

const ALLOWED_FINANCE_ROLES = [...FINANCE_ROLES];

/**
 * Retourne l'école active de l'utilisateur. Si `roles` est fourni, l'utilisateur doit y avoir au moins un de ces rôles
 * (sinon l'action est refusée) — indispensable pour les Server Actions, appelables par tout utilisateur connecté.
 */
async function getActiveSchoolId(roles?: string[]) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifié');

  let query = supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id);
  if (roles) query = query.in('role', roles);

  const { data: roleData, error } = await query.limit(1).maybeSingle();

  if (error || !roleData) throw new Error(roles ? 'Action non autorisée pour votre rôle.' : 'École introuvable');
  await assertActiveSubscription(supabase, roleData.school_id);
  return roleData.school_id;
}

function getDynamicAcademicYear() {
  return computeDynamicAcademicYear('-');
}

export async function generateSchedule(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const type = formData.get('type') as string; // 'individual' or 'class'
  const studentId = formData.get('studentId') as string;
  const classId = formData.get('classId') as string;
  const label = formData.get('label') as string;
  const amount = parseFloat(formData.get('amount') as string);
  const dueDate = formData.get('dueDate') as string;
  const academicYear = getDynamicAcademicYear();

  if (!label || !Number.isFinite(amount) || amount <= 0 || !dueDate) {
    return { error: 'Veuillez remplir les champs obligatoires avec un montant strictement positif.' };
  }

  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES);
    const supabase = await createClient();
    await assertActiveSubscription(supabase, school_id);

    if (type === 'individual') {
      if (!studentId) return { error: 'Veuillez sélectionner un élève.' };
      
      const { error } = await supabase.from('payment_schedules').insert({
        school_id,
        student_id: studentId,
        academic_year: academicYear,
        label,
        amount_due: amount,
        due_date: dueDate,
        status: 'en_attente'
      });
      if (error) throw error;
    } else if (type === 'class') {
      if (!classId) return { error: 'Veuillez sélectionner une classe.' };
      
      // Fetch all students in the class
      const { data: students, error: studentsError } = await supabase
        .from('students')
        .select('id')
        .eq('school_id', school_id)
        .eq('class_id', classId)
        .eq('status', 'actif');
        
      if (studentsError) throw studentsError;
      if (!students || students.length === 0) return { error: 'Cette classe ne contient aucun élève actif.' };

      // Insert schedules for all students
      const inserts = students.map(student => ({
        school_id,
        student_id: student.id,
        academic_year: academicYear,
        label,
        amount_due: amount,
        due_date: dueDate,
        status: 'en_attente'
      }));

      const { error } = await supabase.from('payment_schedules').insert(inserts);
      if (error) throw error;
    } else {
      return { error: 'Type de génération invalide.' };
    }

    revalidatePath('/admin/finance/echeances');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

import { feeTypeSchema, paymentSchema } from '@/lib/validations';

export async function recordPayment(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const validatedFields = paymentSchema.safeParse({
    schedule_id: formData.get('scheduleId'),
    amount: parseFloat(formData.get('amount') as string),
    payment_method: formData.get('paymentMethod'),
    transaction_reference: formData.get('transactionRef') || undefined,
  });

  if (!validatedFields.success) {
    return { error: validatedFields.error.issues[0].message };
  }

  const { schedule_id: scheduleId, amount, payment_method: paymentMethod, transaction_reference: transactionRef } = validatedFields.data;

  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES);
    const supabase = await createClient();
    await assertActiveSubscription(supabase, school_id);
    
    const { data: { user } } = await supabase.auth.getUser();

    // Fetch the schedule to verify it
    const { data: schedule, error: scheduleError } = await supabase
      .from('payment_schedules')
      .select('id, student_id, amount_due, status')
      .eq('id', scheduleId)
      .eq('school_id', school_id)
      .single();

    if (scheduleError || !schedule) {
      return { error: 'Échéance introuvable ou non autorisée.' };
    }

    // Contrôles serveur : échéance non soldée et montant ≤ reste dû (pas de trop-perçu)
    if (schedule.status === 'paye') {
      return { error: 'Cette échéance est déjà soldée.' };
    }

    const { data: previousPayments, error: prevError } = await supabase
      .from('payments')
      .select('amount')
      .eq('schedule_id', schedule.id);
    if (prevError) throw prevError;

    const alreadyPaid = (previousPayments || []).reduce((sum, p) => sum + Number(p.amount), 0);
    const remaining = Number(schedule.amount_due) - alreadyPaid;
    if (amount > remaining) {
      return { error: `Le montant dépasse le reste dû (${new Intl.NumberFormat('fr-FR').format(remaining)} FCFA).` };
    }

    const receiptNumber = `REC-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;

    // Insert payment
    const { error: paymentError } = await supabase.from('payments').insert({
      school_id,
      student_id: schedule.student_id,
      schedule_id: schedule.id,
      amount,
      payment_method: paymentMethod,
      transaction_reference: transactionRef,
      receipt_number: receiptNumber,
      recorded_by: user?.id
    });

    if (paymentError) throw paymentError;

    // Fetch total paid so far
    const { data: allPayments, error: calcError } = await supabase
      .from('payments')
      .select('amount')
      .eq('schedule_id', schedule.id);

    if (calcError) throw calcError;

    const totalPaid = allPayments.reduce((sum, p) => sum + Number(p.amount), 0);
    
    // Update schedule status
    let newStatus = schedule.status;
    if (totalPaid >= schedule.amount_due) {
      newStatus = 'paye';
    } else if (totalPaid > 0) {
      newStatus = 'partiel';
    }

    if (newStatus !== schedule.status) {
      const { error: updateError } = await supabase
        .from('payment_schedules')
        .update({ status: newStatus })
        .eq('id', schedule.id)
        .eq('school_id', school_id);
        
      if (updateError) throw updateError;
    }

    // Notifier les parents
    const { data: parents } = await supabase
      .from('parent_student_links')
      .select('parent_user_id')
      .eq('student_id', schedule.student_id)

    if (parents) {
      for (const parent of parents) {
        await sendNotification({
          schoolId: school_id,
          userId: parent.parent_user_id,
          title: 'Paiement reçu',
          message: `Un paiement de ${amount} FCFA a été enregistré (Réf: ${receiptNumber}).`,
          type: 'finance'
        })
      }
    }

    revalidatePath('/admin/finance/paiements');
    revalidatePath('/admin/finance/echeances');
    revalidatePath('/admin/finance');
    revalidatePath('/admin');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function sendPaymentReminder(
  parentUserId: string,
  studentName: string,
  amountDue: number,
  daysLate: number,
  label: string
) {
  try {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Non authentifié' }

    const schoolId = await getActiveSchoolId(ALLOWED_FINANCE_ROLES)

    // Vérifier que le parent cible est bien rattaché à un élève de cette école
    const { data: parentLink } = await supabase
      .from('parent_student_links')
      .select('id')
      .eq('parent_user_id', parentUserId)
      .eq('school_id', schoolId)
      .limit(1)
      .maybeSingle()

    if (!parentLink) {
      return { error: 'Ce parent n\'est pas rattaché à votre établissement.' }
    }

    const formatCFA = (amount: number) => {
      return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(amount).replace('XOF', 'FCFA')
    }

    const subject = `Relance : Retard de paiement pour ${studentName}`
    const content = `Bonjour,\n\nSauf erreur de notre part, le paiement de "${label}" pour votre enfant ${studentName} est en retard de ${daysLate} jours.\n\nLe montant restant à payer est de ${formatCFA(amountDue)}.\n\nMerci de bien vouloir régulariser la situation dans les plus brefs délais.\n\nCordialement,\nLa Direction`

    const { error } = await supabase
      .from('communications')
      .insert({
        school_id: schoolId,
        sender_id: user.id,
        recipient_type: 'parent',
        recipient_id: parentUserId,
        subject,
        content
      })

    if (error) {
      console.error('Erreur lors de l\'envoi de la relance :', error)
      return { error: 'Erreur lors de l\'envoi de la relance' }
    }

    return { success: true }
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors de l\'envoi de la relance.' }
  }
}

export async function sendBulkPaymentReminders(
  reminders: {
    parentUserId: string,
    studentName: string,
    amountDue: number,
    daysLate: number,
    label: string
  }[]
) {
  try {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { error: 'Non authentifié' }

    const schoolId = await getActiveSchoolId(ALLOWED_FINANCE_ROLES)

    const parentIds = Array.from(new Set(reminders.map((r) => r.parentUserId).filter(Boolean)))
    if (parentIds.length === 0) {
      return { error: 'Aucune relance à envoyer' }
    }

    const { data: validLinks } = await supabase
      .from('parent_student_links')
      .select('parent_user_id')
      .eq('school_id', schoolId)
      .in('parent_user_id', parentIds)

    const allowedParentIds = new Set((validLinks || []).map((l) => l.parent_user_id))

    const formatCFA = (amount: number) => {
      return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(amount).replace('XOF', 'FCFA')
    }

    const communications = reminders
      .filter((r) => allowedParentIds.has(r.parentUserId))
      .map(reminder => ({
        school_id: schoolId,
        sender_id: user.id,
        recipient_type: 'parent',
        recipient_id: reminder.parentUserId,
        subject: `Relance : Retard de paiement pour ${reminder.studentName}`,
        content: `Bonjour,\n\nSauf erreur de notre part, le paiement de "${reminder.label}" pour votre enfant ${reminder.studentName} est en retard de ${reminder.daysLate} jours.\n\nLe montant restant à payer est de ${formatCFA(reminder.amountDue)}.\n\nMerci de bien vouloir régulariser la situation dans les plus brefs délais.\n\nCordialement,\nLa Direction`
      }))

    if (communications.length === 0) {
      return { error: 'Aucune relance valide à envoyer pour cet établissement.' }
    }

    const { error } = await supabase
      .from('communications')
      .insert(communications)

    if (error) {
      console.error('Erreur lors de l\'envoi des relances massives :', error)
      return { error: 'Erreur lors de l\'envoi des relances' }
    }

    return { success: true }
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors de l\'envoi des relances.' }
  }
}

export async function addFeeType(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const validatedFields = feeTypeSchema.safeParse({
    label: formData.get('label'),
    amount: parseFloat(formData.get('amount') as string),
    periodicity: formData.get('periodicity'),
    target: formData.get('target'),
  });

  if (!validatedFields.success) {
    return { error: validatedFields.error.issues[0].message };
  }

  const { label, amount, periodicity, target } = validatedFields.data;

  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES);
    const supabase = await createClient();
    
    const { error } = await supabase.from('fee_types').insert({
      school_id,
      label,
      amount,
      periodicity,
      target
    });

    if (error) throw error;

    revalidatePath('/admin/finance/frais');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function deleteFeeType(id: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES);
    const supabase = await createClient();
    
    const { error } = await supabase
      .from('fee_types')
      .delete()
      .eq('id', id)
      .eq('school_id', school_id);

    if (error) throw error;

    revalidatePath('/admin/finance/frais');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function deleteSchedule(id: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES);
    const supabase = await createClient();
    
    // Check if there are any payments attached to this schedule first
    const { count, error: countError } = await supabase
      .from('payments')
      .select('*', { count: 'exact', head: true })
      .eq('schedule_id', id);
      
    if (countError) throw countError;
    
    if (count && count > 0) {
      return { error: "Impossible de supprimer cette échéance car des paiements y sont déjà attachés." };
    }
    
    const { error } = await supabase
      .from('payment_schedules')
      .delete()
      .eq('id', id)
      .eq('school_id', school_id);

    if (error) throw error;

    revalidatePath('/admin/finance/echeances');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function addSchoolExpense(formData: FormData): Promise<ActionState> {
  try {
    const label = ((formData.get('label') as string) || '').trim()
    const category = ((formData.get('category') as string) || 'Fonctionnement').trim()
    const amount = parseFloat(formData.get('amount') as string)
    const paymentMethod = ((formData.get('payment_method') as string) || 'especes').trim()
    const beneficiary = ((formData.get('beneficiary') as string) || '').trim()
    const expenseDate = ((formData.get('expense_date') as string) || new Date().toISOString().split('T')[0]).trim()
    const notes = ((formData.get('notes') as string) || '').trim()

    if (!label || label.length < 2) {
      return { error: 'Le libellé de la dépense est requis (min. 2 caractères).' }
    }
    if (isNaN(amount) || amount <= 0) {
      return { error: 'Le montant de la dépense doit être supérieur à 0 FCFA.' }
    }

    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES)
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const adminSupabase = createAdminClient()
    const supabase = await createClient()
    await assertActiveSubscription(supabase, school_id)
    const { data: { user } } = await supabase.auth.getUser()

    const { error } = await adminSupabase.from('school_expenses').insert({
      school_id,
      category,
      label,
      amount,
      payment_method: paymentMethod,
      beneficiary: beneficiary || null,
      expense_date: expenseDate,
      notes: notes || null,
      recorded_by: user?.id || null,
    })

    if (error) throw error

    revalidatePath('/admin/finance/depenses')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { error: err.message || 'Erreur lors de l’enregistrement de la dépense.' }
  }
}

export async function deleteSchoolExpense(id: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId(ALLOWED_FINANCE_ROLES)
    const supabase = await createClient()
    await assertActiveSubscription(supabase, school_id)
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const adminSupabase = createAdminClient()

    const { error } = await adminSupabase
      .from('school_expenses')
      .delete()
      .eq('id', id)
      .eq('school_id', school_id)

    if (error) throw error

    revalidatePath('/admin/finance/depenses')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { error: err.message || 'Erreur lors de la suppression de la dépense.' }
  }
}
