'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { sendSms } from '@/lib/sms'
import { sendEmail } from '@/lib/emails/send'
import { isOwnerEmail } from '@/lib/owner'
import { ADMIN_MANAGEMENT_ROLES, ALL_STAFF_ROLES } from '@/lib/roles'
import { assertSchoolWritable } from '@/lib/subscription'

function escapeHtml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export async function sendCommunication(formData: FormData) {
  const supabase = await createClient()
  
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non autorisé' }

  const adminClient = createAdminClient()

  const [{ data: callerRoles }, { data: superAdminRow }] = await Promise.all([
    adminClient
      .from('user_school_roles')
      .select('school_id, role')
      .eq('user_id', user.id),
    adminClient
      .from('super_admins')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle(),
  ])

  const isPlatformOwner = Boolean(superAdminRow) || isOwnerEmail(user.email)
  const rolesList = callerRoles || []

  const studentId = formData.get('studentId') as string | null
  let targetSchoolId: string | undefined
  let callerRole: string | null = null

  if (studentId) {
    const { data: student } = await adminClient
      .from('students')
      .select('school_id')
      .eq('id', studentId)
      .maybeSingle()

    if (!student?.school_id) {
      return { error: 'Élève introuvable' }
    }

    const matchingSchoolRole =
      rolesList.find(
        r => r.school_id === student.school_id && (ALL_STAFF_ROLES as readonly string[]).includes(r.role)
      ) || rolesList.find(r => r.school_id === student.school_id)

    if (matchingSchoolRole) {
      targetSchoolId = student.school_id
      callerRole = matchingSchoolRole.role
    } else if (isPlatformOwner) {
      targetSchoolId = student.school_id
      callerRole = 'super_admin'
    } else {
      const { data: parentLink } = await adminClient
        .from('parent_student_links')
        .select('id')
        .eq('parent_user_id', user.id)
        .eq('student_id', studentId)
        .limit(1)
        .maybeSingle()

      if (!parentLink) {
        return { error: 'Accès non autorisé pour cet élève.' }
      }
      targetSchoolId = student.school_id
      callerRole = 'parent'
    }
  } else {
    const preferredRole =
      rolesList.find(r => (ADMIN_MANAGEMENT_ROLES as readonly string[]).includes(r.role)) ||
      rolesList.find(r => r.role === 'enseignant') ||
      rolesList[0]

    targetSchoolId = preferredRole?.school_id
    callerRole = preferredRole?.role || (isPlatformOwner ? 'super_admin' : null)
  }

  if (!targetSchoolId) return { error: 'École introuvable' }

  if (!isPlatformOwner) {
    try {
      await assertSchoolWritable(adminClient, targetSchoolId)
    } catch (err: any) {
      return { error: err.message }
    }
  }

  const recipientType = formData.get('recipientType') as string
  const selectedClass = formData.get('selectedClass') as string
  const selectedParent = formData.get('selectedParent') as string
  const selectedEnseignant = formData.get('selectedEnseignant') as string
  const studentName = formData.get('studentName') as string | null
  const subject = formData.get('subject') as string || 'Message vocal'
  const message = formData.get('message') as string || 'Message vocal'
  const shouldSendSms = formData.get('sendSms') === 'true'
  const audioUrl = formData.get('audioUrl') as string | null
  const fileUrl = formData.get('fileUrl') as string | null
  const fileType = formData.get('fileType') as string | null
  const originalFileName = formData.get('originalFileName') as string | null

  // Contrôle strict des types de destinataires autorisés par rôle
  const isManagement =
    isPlatformOwner ||
    Boolean(callerRole && (ADMIN_MANAGEMENT_ROLES as readonly string[]).includes(callerRole))
  const isTeacher = callerRole === 'enseignant'
  const isParent = callerRole === 'parent'

  const allowedRecipientTypes = isManagement
    ? ['all', 'all_teachers', 'class', 'parent', 'enseignant', 'admin']
    : isTeacher
      ? ['parent', 'admin', 'class']
      : isParent
        ? ['admin', 'enseignant']
        : []

  if (!allowedRecipientTypes.includes(recipientType)) {
    return { error: 'Action non autorisée pour votre rôle.' }
  }

  if (!subject && !audioUrl && !fileUrl) {
    return { error: 'L\'objet, l\'audio ou un fichier est requis' }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Résolution & vérification multi-tenant du recipient_id selon le type
  // ─────────────────────────────────────────────────────────────────────────
  let recipientId: string | null = null
  let parentUserIds: string[] = []

  if (recipientType === 'class') {
    if (!selectedClass) return { error: 'La classe est requise' }
    const { data: classRow } = await adminClient
      .from('classes')
      .select('id')
      .eq('id', selectedClass)
      .eq('school_id', targetSchoolId)
      .maybeSingle()

    if (!classRow) {
      return { error: 'Classe introuvable dans cet établissement.' }
    }
    recipientId = classRow.id

  } else if (recipientType === 'parent') {
    if (!selectedParent) return { error: 'L\'élève/parent est requis' }

    const { data: studentInSchool } = await adminClient
      .from('students')
      .select('id')
      .eq('id', selectedParent)
      .eq('school_id', targetSchoolId)
      .maybeSingle()

    if (studentInSchool) {
      // selectedParent est un student_id de cette école → on trouve le(s) parent(s) lié(s)
      const { data: links, error: linksError } = await adminClient
        .from('parent_student_links')
        .select('parent_user_id')
        .eq('student_id', selectedParent)

      if (linksError) {
        console.error('Error fetching parent_student_links:', linksError)
      }

      if (links && links.length > 0) {
        parentUserIds = Array.from(new Set(links.map(l => l.parent_user_id).filter(Boolean)))
      }
    } else {
      // Sinon, vérifions que selectedParent est directement un user_id parent de CETTE école
      const { data: userRole } = await adminClient
        .from('user_school_roles')
        .select('user_id')
        .eq('user_id', selectedParent)
        .eq('school_id', targetSchoolId)
        .eq('role', 'parent')
        .limit(1)
        .maybeSingle()

      if (!userRole?.user_id) {
        return { error: 'Élève ou parent introuvable dans cet établissement.' }
      }
      parentUserIds = [userRole.user_id]
    }

    if (parentUserIds.length === 0) {
      return { error: 'Aucun compte parent n\'est encore activé pour cet élève.' }
    }

    recipientId = parentUserIds[0]

  } else if (recipientType === 'enseignant') {
    if (!selectedEnseignant) return { error: 'L\'enseignant est requis' }
    const { data: teacherRole } = await adminClient
      .from('user_school_roles')
      .select('user_id')
      .eq('user_id', selectedEnseignant)
      .eq('school_id', targetSchoolId)
      .in('role', [...ALL_STAFF_ROLES])
      .limit(1)
      .maybeSingle()

    if (!teacherRole) {
      return { error: 'Enseignant introuvable dans cet établissement.' }
    }
    recipientId = selectedEnseignant

  } else if (recipientType === 'admin') {
    // Pas de recipient_id unique, on notifie tous les admins de l'école
    recipientId = null

  } else if (recipientType === 'all') {
    // Tous les parents
    recipientId = null

  } else if (recipientType === 'all_teachers') {
    // Tous les enseignants
    recipientId = null
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Insertion en base (adminClient pour bypasser RLS — sécurisé car on a
  // déjà vérifié l'identité de l'utilisateur via supabase.auth.getUser())
  // ─────────────────────────────────────────────────────────────────────────
  const contentToStore = fileUrl ? `${message}|||FILE|||${fileUrl}|||${fileType}|||${originalFileName || ''}` : message

  if (recipientType === 'parent' && parentUserIds.length > 0) {
    const records = parentUserIds.map(pId => ({
      school_id: targetSchoolId,
      sender_id: user.id,
      recipient_type: recipientType,
      recipient_id: pId,
      subject,
      content: contentToStore,
      audio_url: audioUrl
    }))

    const { error: insertError } = await adminClient.from('communications').insert(records)
    if (insertError) {
      console.error('Error inserting communication:', insertError)
      return { error: 'Erreur lors de l\'envoi du message' }
    }
  } else {
    const { error: insertError } = await adminClient.from('communications').insert({
      school_id: targetSchoolId,
      sender_id: user.id,
      recipient_type: recipientType,
      recipient_id: recipientId,
      subject,
      content: contentToStore,
      audio_url: audioUrl
    })

    if (insertError) {
      console.error('Error inserting communication:', insertError)
      return { error: 'Erreur lors de l\'envoi du message' }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Résolution des utilisateurs à notifier
  // ─────────────────────────────────────────────────────────────────────────
  try {
    let usersToNotify: string[] = []

    if (recipientType === 'parent' && parentUserIds.length > 0) {
      // Notifier tous les comptes parents liés à cet élève
      usersToNotify = parentUserIds

    } else if (recipientType === 'enseignant' && recipientId) {
      // Notifier l'enseignant spécifique
      usersToNotify = [recipientId]

    } else if (recipientType === 'admin') {
      // Notifier tous les admins/gestionnaires de l'école (rôles enum valides: admin, super_admin, comptable)
      const { data: adminUsers, error: adminErr } = await adminClient
        .from('user_school_roles')
        .select('user_id')
        .eq('school_id', targetSchoolId)
        .in('role', ['admin', 'super_admin', 'comptable'])

      if (adminErr) {
        console.error('Error fetching admin users for notification:', adminErr)
      }

      let adminIds = (adminUsers || []).map(u => u.user_id)

      // Si aucun admin local n'est configuré ou pour garantir que les super admins SaaS sont notifiés
      if (adminIds.length === 0) {
        const { data: superAdmins } = await adminClient
          .from('super_admins')
          .select('user_id')
        if (superAdmins && superAdmins.length > 0) {
          adminIds = superAdmins.map(sa => sa.user_id)
        }
      }

      usersToNotify = adminIds

    } else if (recipientType === 'all') {
      // Notifier tous les parents de l'école
      const { data: parentUsers } = await adminClient
        .from('user_school_roles')
        .select('user_id')
        .eq('school_id', targetSchoolId)
        .eq('role', 'parent')
      if (parentUsers) usersToNotify = parentUsers.map(u => u.user_id)

    } else if (recipientType === 'all_teachers') {
      // Notifier tous les enseignants de l'école
      const { data: teacherUsers } = await adminClient
        .from('user_school_roles')
        .select('user_id')
        .eq('school_id', targetSchoolId)
        .eq('role', 'enseignant')
      if (teacherUsers) usersToNotify = teacherUsers.map(u => u.user_id)

    } else if (recipientType === 'class') {
      // Notifier les parents des élèves de la classe
      const { data: studentsInClass } = await adminClient
        .from('students')
        .select('id')
        .eq('class_id', selectedClass)
      
      if (studentsInClass && studentsInClass.length > 0) {
        const studentIds = studentsInClass.map(s => s.id)
        const { data: linkData } = await adminClient
          .from('parent_student_links')
          .select('parent_user_id')
          .in('student_id', studentIds)
        if (linkData) usersToNotify = linkData.map(l => l.parent_user_id)
      }
    }

    // Exclure ABSOLUMENT l'expéditeur des destinataires
    usersToNotify = Array.from(new Set(usersToNotify)).filter(uid => Boolean(uid) && uid !== user.id)

    // Insérer les notifications
    if (usersToNotify.length > 0) {
      // Récupérer le nom et rôle de l'expéditeur
      const { data: senderRole } = await adminClient
        .from('user_school_roles')
        .select('full_name, role')
        .eq('user_id', user.id)
        .eq('school_id', targetSchoolId)
        .limit(1)
        .maybeSingle()

      const senderName = senderRole?.full_name || 'Utilisateur'
      const roleLabel = senderRole?.role === 'parent'
        ? (studentName ? `Parent de ${studentName}` : 'Parent')
        : senderRole?.role === 'enseignant'
          ? 'Enseignant'
          : 'Administration'

      const notifTitle = `Message de ${senderName} (${roleLabel})`

      let notifBody = audioUrl ? '🎤 Nouveau message vocal' : (subject || 'Vous avez reçu un nouveau message')
      if (message && message !== 'Message vocal' && message !== 'Message enseignant' && message !== 'Message parent' && message !== 'Message parent → enseignant') {
        const cleanContent = message.split('|||FILE|||')[0].trim()
        if (cleanContent) {
          notifBody = cleanContent.length > 100 ? `${cleanContent.substring(0, 100)}...` : cleanContent
        }
      }

      // Récupérer les rôles des destinataires pour router vers le bon lien
      const { data: recipientsRoles } = await adminClient
        .from('user_school_roles')
        .select('user_id, role')
        .in('user_id', usersToNotify)
        .eq('school_id', targetSchoolId)

      const roleMap = new Map((recipientsRoles || []).map(r => [r.user_id, r.role]))

      const notificationsToInsert = usersToNotify.map(uid => {
        const targetRole = roleMap.get(uid)
        let actionUrl = '/parent/messages'
        if (targetRole === 'enseignant') actionUrl = '/enseignant/messages'
        else if ((ADMIN_MANAGEMENT_ROLES as readonly string[]).includes(targetRole || '')) actionUrl = '/admin/communication'

        return {
          user_id: uid,
          school_id: targetSchoolId,
          title: notifTitle,
          message: notifBody,
          type: 'message',
          action_url: actionUrl
        }
      })

      const { error: notifInsertErr } = await adminClient.from('notifications').insert(notificationsToInsert)
      if (notifInsertErr) {
        console.error('Error inserting notifications in sendCommunication:', notifInsertErr)
      }
    }
  } catch (notifErr) {
    console.error('Error creating notifications:', notifErr)
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Envoi SMS (si demandé)
  // ─────────────────────────────────────────────────────────────────────────
  if (shouldSendSms) {
    try {
      let parentIdsToSms: string[] = []

      if (recipientType === 'all') {
        const { data } = await supabase
          .from('user_school_roles')
          .select('user_id')
          .eq('school_id', targetSchoolId)
          .eq('role', 'parent')
        if (data) parentIdsToSms = data.map(d => d.user_id)

      } else if (recipientType === 'class') {
        const studentsRes = await adminClient
          .from('students')
          .select('id')
          .eq('class_id', selectedClass)
          .eq('school_id', targetSchoolId)
        const studentIds = studentsRes.data?.map(s => s.id) || []
        if (studentIds.length > 0) {
          const { data } = await adminClient
            .from('parent_student_links')
            .select('parent_user_id')
            .in('student_id', studentIds)
          if (data) parentIdsToSms = data.map(d => d.parent_user_id)
        }

      } else if (recipientType === 'parent' && parentUserIds.length > 0) {
        parentIdsToSms = parentUserIds
      }

      if (parentIdsToSms.length > 0) {
        parentIdsToSms = Array.from(new Set(parentIdsToSms))

        const { data: parentsData } = await adminClient
          .from('user_school_roles')
          .select('phone')
          .in('user_id', parentIdsToSms)
          .eq('school_id', targetSchoolId)

        const phones = parentsData?.map(p => p.phone).filter(Boolean) as string[] || []
        
        Promise.all(phones.map(phone => sendSms(phone, `[${subject}] ${message}`)))
          .catch(err => console.error("Erreur SMS:", err))
      }
    } catch (smsError) {
      console.error('Error in SMS logic:', smsError)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Envoi Email groupé (pour les annonces 'all' et 'class')
  // ─────────────────────────────────────────────────────────────────────────
  const shouldSendGroupEmail = ['all', 'class'].includes(recipientType) && !audioUrl
  if (shouldSendGroupEmail) {
    try {
      let parentUserIds: string[] = []

      if (recipientType === 'all') {
        const { data } = await adminClient
          .from('user_school_roles')
          .select('user_id')
          .eq('school_id', targetSchoolId)
          .eq('role', 'parent')
        if (data) parentUserIds = data.map(d => d.user_id)

      } else if (recipientType === 'class' && selectedClass) {
        const { data: studentsInClass } = await adminClient
          .from('students')
          .select('id')
          .eq('class_id', selectedClass)
          .eq('school_id', targetSchoolId)
        if (studentsInClass?.length) {
          const { data: links } = await adminClient
            .from('parent_student_links')
            .select('parent_user_id')
            .in('student_id', studentsInClass.map(s => s.id))
          if (links) parentUserIds = links.map(l => l.parent_user_id)
        }
      }

      if (parentUserIds.length > 0) {
        // Récupérer les emails des parents depuis auth.users via adminClient
        const emailsToSend: string[] = []
        for (const uid of Array.from(new Set(parentUserIds))) {
          try {
            const { data: u } = await adminClient.auth.admin.getUserById(uid)
            if (u?.user?.email) emailsToSend.push(u.user.email)
          } catch {}
        }

        if (emailsToSend.length > 0) {
          // Envoi par batch de 50 (limite Resend)
          const batches = []
          for (let i = 0; i < emailsToSend.length; i += 50) {
            batches.push(emailsToSend.slice(i, i + 50))
          }

          const { data: schoolData } = await adminClient
            .from('schools').select('name').eq('id', targetSchoolId).maybeSingle()
          const schoolName = (schoolData as { name?: string } | null)?.name || 'Scogestia'
          const safeSchoolName = escapeHtml(schoolName)
          const safeSubject = escapeHtml(subject)
          const safeMessageHtml = escapeHtml(message).replace(/\n/g, '<br/>')

          const emailHtml = `
            <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;">
              <div style="background:#065F46;color:#fff;padding:16px 24px;border-radius:12px 12px 0 0;">
                <h2 style="margin:0;font-size:18px;">📢 Annonce — ${safeSchoolName}</h2>
              </div>
              <div style="background:#f8f9ff;padding:24px;border:1px solid #e2e8f0;border-radius:0 0 12px 12px;">
                <h3 style="color:#0b1c30;margin-top:0;">${safeSubject}</h3>
                <p style="color:#3f4944;line-height:1.7;">${safeMessageHtml}</p>
                <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;"/>
                <p style="color:#94a3b8;font-size:12px;margin:0;">
                  Ce message vous a été envoyé par ${safeSchoolName} via Scogestia.
                  <a href="${process.env.NEXT_PUBLIC_SITE_URL || ''}/parent" style="color:#065F46;">Voir dans l'application →</a>
                </p>
              </div>
            </div>
          `

          Promise.all(
            batches.map(batch =>
              sendEmail({ to: batch, subject: `[${schoolName}] ${subject}`, html: emailHtml })
            )
          ).catch(err => console.error('[Group Email Error]', err))
        }
      }
    } catch (emailErr) {
      console.error('Error in group email logic:', emailErr)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Revalidation des pages concernées
  // ─────────────────────────────────────────────────────────────────────────
  revalidatePath('/admin/communication')
  revalidatePath('/parent/messages')
  revalidatePath('/enseignant/messages')

  return { success: true }
}

export async function deleteCommunication(id: string, type: 'for_me' | 'for_everyone') {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non autorisé' }

  // 1. Récupérer le message pour vérifier s'il existe et si l'utilisateur en a accès
  const adminClient = createAdminClient()
  const { data: message, error: getError } = await adminClient
    .from('communications')
    .select('id, sender_id, school_id, deleted_by, is_deleted_for_everyone')
    .eq('id', id)
    .single()

  if (getError || !message) return { error: 'Message introuvable' }

  // Vérifier l'appartenance à l'école du message (sauf si auteur)
  if (message.sender_id !== user.id) {
    const { data: memberRole } = await adminClient
      .from('user_school_roles')
      .select('id')
      .eq('user_id', user.id)
      .eq('school_id', message.school_id)
      .limit(1)
      .maybeSingle()

    if (!memberRole) {
      return { error: 'Accès non autorisé pour ce message' }
    }
  }

  // 2. Traitement selon le type
  try {
    await assertSchoolWritable(adminClient, message.school_id)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }

  if (type === 'for_everyone') {
    // Seul l'auteur peut effacer pour tous
    if (message.sender_id !== user.id) return { error: 'Vous ne pouvez pas effacer ce message pour tout le monde' }
    
    const { error: updateError } = await adminClient
      .from('communications')
      .update({ is_deleted_for_everyone: true })
      .eq('id', id)
      .eq('school_id', message.school_id)
      
    if (updateError) return { error: 'Erreur lors de la suppression' }
  } else if (type === 'for_me') {
    // Si l'utilisateur a déjà supprimé, on ne fait rien
    const currentDeletedBy = message.deleted_by || []
    if (!currentDeletedBy.includes(user.id)) {
      const { error: updateError } = await adminClient
        .from('communications')
        .update({ deleted_by: [...currentDeletedBy, user.id] })
        .eq('id', id)
        .eq('school_id', message.school_id)
        
      if (updateError) return { error: 'Erreur lors de la suppression' }
    }
  }

  revalidatePath('/admin/communication')
  revalidatePath('/parent/messages')
  revalidatePath('/enseignant/messages')

  return { success: true }
}

export async function markAsRead(ids: string[]) {
  if (!ids || ids.length === 0) return { success: true }
  
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non autorisé' }

  const adminClient = await createAdminClient()
  
  // 1. Récupérer les écoles auxquelles l'utilisateur a accès
  const { data: userRoles } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)

  const userSchoolIds = new Set(userRoles?.map(r => r.school_id) || [])

  // 2. On récupère les messages concernés pour voir la liste `read_by` actuelle et l'école
  const { data: messages } = await adminClient
    .from('communications')
    .select('id, read_by, school_id')
    .in('id', ids)
    
  if (!messages || messages.length === 0) return { success: true }

  // 3. Mise à jour de chaque message avec contrôle de multi-tenance
  for (const msg of messages) {
    if (msg.school_id && !userSchoolIds.has(msg.school_id)) continue

    const currentReadBy = msg.read_by || []
    if (!currentReadBy.includes(user.id)) {
      const { error: readErr } = await adminClient
        .from('communications')
        .update({ read_by: [...currentReadBy, user.id] })
        .eq('id', msg.id)
        .eq('school_id', msg.school_id)

      if (readErr) {
        console.error('Erreur markAsRead communications:', readErr)
      }
    }
  }

  // Ne pas faire de revalidatePath ici sinon la page va clignoter sans cesse
  return { success: true }
}

async function verifyAdminForSchool(
  user: { id: string; email?: string },
  targetSchoolId?: string
): Promise<{ schoolId: string | null; error?: string }> {
  const adminClient = createAdminClient()
  const ADMIN_ROLES = ['admin', 'super_admin', 'comptable', 'directeur']

  // 1. Détection Super Admin du SaaS : table super_admins OU liste blanche exacte (env)
  const { data: superAdminRow } = await adminClient
    .from('super_admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()
  const isPlatformOwner = Boolean(superAdminRow) || isOwnerEmail(user.email)

  // 2. Récupérer les rôles de l'utilisateur avec adminClient (sans blocage RLS)
  const { data: userRoles, error: rolesError } = await adminClient
    .from('user_school_roles')
    .select('school_id, role')
    .eq('user_id', user.id)

  if (rolesError) {
    console.error('Error fetching user_school_roles in verifyAdminForSchool:', rolesError)
  }

  // Si une école cible est explicitement spécifiée
  if (targetSchoolId) {
    if (isPlatformOwner) {
      return { schoolId: targetSchoolId }
    }
    const matchingRole = userRoles?.find(
      r => r.school_id === targetSchoolId && ADMIN_ROLES.includes(r.role)
    )
    if (matchingRole) {
      return { schoolId: targetSchoolId }
    }
    return { schoolId: null, error: "Permission refusée. Vous n'avez pas les droits d'administration sur cette école." }
  }

  // Si pas d'école cible, utiliser la première école où l'utilisateur est administrateur
  const adminRole = userRoles?.find(r => ADMIN_ROLES.includes(r.role))
  if (adminRole?.school_id) {
    return { schoolId: adminRole.school_id }
  }

  return { schoolId: null, error: "Permission refusée. Seul un administrateur peut modifier l'historique." }
}

export async function deleteCommunicationPermanently(id: string, schoolId?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const authResult = await verifyAdminForSchool(user, schoolId)
  if (authResult.error || !authResult.schoolId) {
    return { error: authResult.error || 'Permission refusée' }
  }

  const adminClient = createAdminClient()
  try {
    await assertSchoolWritable(adminClient, authResult.schoolId)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }
  const { error } = await adminClient
    .from('communications')
    .delete()
    .eq('id', id)
    .eq('school_id', authResult.schoolId)

  if (error) {
    console.error('Error deleting communication:', error)
    return { error: 'Erreur lors de la suppression du message' }
  }

  revalidatePath('/admin/communication')
  revalidatePath('/admin/communication/historique')
  revalidatePath('/parent/messages')
  revalidatePath('/enseignant/messages')

  return { success: true }
}

export async function deleteMultipleCommunications(ids: string[], schoolId?: string) {
  if (!ids || ids.length === 0) return { success: true }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const authResult = await verifyAdminForSchool(user, schoolId)
  if (authResult.error || !authResult.schoolId) {
    return { error: authResult.error || 'Permission refusée' }
  }

  const adminClient = createAdminClient()
  try {
    await assertSchoolWritable(adminClient, authResult.schoolId)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }
  const { error } = await adminClient
    .from('communications')
    .delete()
    .in('id', ids)
    .eq('school_id', authResult.schoolId)

  if (error) {
    console.error('Error deleting communications:', error)
    return { error: 'Erreur lors de la suppression des messages' }
  }

  revalidatePath('/admin/communication')
  revalidatePath('/admin/communication/historique')
  revalidatePath('/parent/messages')
  revalidatePath('/enseignant/messages')

  return { success: true }
}

export async function clearAllCommunicationsHistory(schoolId?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const authResult = await verifyAdminForSchool(user, schoolId)
  if (authResult.error || !authResult.schoolId) {
    return { error: authResult.error || 'Permission refusée' }
  }

  const adminClient = createAdminClient()
  try {
    await assertSchoolWritable(adminClient, authResult.schoolId)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }
  const { error } = await adminClient
    .from('communications')
    .delete()
    .eq('school_id', authResult.schoolId)

  if (error) {
    console.error('Error clearing communications:', error)
    return { error: "Erreur lors du nettoyage de l'historique" }
  }

  revalidatePath('/admin/communication')
  revalidatePath('/admin/communication/historique')
  revalidatePath('/parent/messages')
  revalidatePath('/enseignant/messages')

  return { success: true }
}


