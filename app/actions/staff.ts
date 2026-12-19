'use server'

import crypto from 'crypto'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { revalidatePath } from 'next/cache'
import { sortClasses } from '@/lib/classes'
import { assertSchoolWritable } from '@/lib/subscription'
import { canonicalClassKey } from '@/lib/student-import-utils'
import { authRateLimit, checkRateLimit } from '@/lib/ratelimit'
import {
  formatStaffFullName,
  formatStaffRoleLabel,
  inferCategoryFromDiploma,
  normalizeStaffGender,
  normalizeStaffText,
  splitStaffFullName,
  type ParsedStaffImportRow,
  type StaffProfileFields,
} from '@/lib/staff-profiles'

export type ActionState = {
  error?: string;
  success?: boolean;
  code?: string;
} | null;

const ALLOWED_STAFF_ASSIGNABLE_ROLES = new Set([
  'enseignant',
  'comptable',
  'secretaire',
  'directeur',
  'censeur',
  'surveillant',
  'conseiller',
  'admin',
])

const PRIVILEGED_STAFF_ROLES = new Set(['admin', 'directeur'])

async function getActiveSchoolContext(requireAdmin = true) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifié');

  let query = supabase
    .from('user_school_roles')
    .select('school_id, role')
    .eq('user_id', user.id);

  if (requireAdmin) {
    query = query.in('role', ['admin', 'super_admin', 'directeur', 'censeur', 'secretaire']);
  }

  const { data: roleData, error } = await query.limit(1).maybeSingle();

  if (error || !roleData) {
    throw new Error(requireAdmin ? 'Action réservée aux administrateurs de l\'établissement.' : 'École introuvable');
  }
  if (requireAdmin) {
    await assertSchoolWritable(supabase, roleData.school_id);
  }
  return {
    school_id: roleData.school_id as string,
    actorRole: roleData.role as string,
    actorUserId: user.id,
  };
}

async function getActiveSchoolId(requireAdmin = true) {
  const ctx = await getActiveSchoolContext(requireAdmin);
  return ctx.school_id;
}

export async function inviteStaff(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const fullName = formData.get('fullName') as string;
  const email = formData.get('email') as string;
  const phone = formData.get('phone') as string;
  const role = formData.get('role') as string;
  const password = formData.get('password') as string;
  const assignedClass = ((formData.get('assignedClass') as string) || '').trim();

  if (!fullName || !role) {
    return { error: 'Veuillez remplir les champs obligatoires (nom, rôle).' };
  }
  if (!ALLOWED_STAFF_ASSIGNABLE_ROLES.has(role)) {
    return { error: 'Rôle invalide ou non autorisé.' };
  }

  // Identifier for user
  const identifier = email || phone;
  if (!identifier && password) {
    return { error: 'Veuillez fournir un email ou un téléphone pour créer un compte avec mot de passe.' };
  }

  try {
    const { school_id, actorRole } = await getActiveSchoolContext(true);
    if (PRIVILEGED_STAFF_ROLES.has(role) && !['admin', 'super_admin'].includes(actorRole)) {
      return { error: "Seul l'administrateur principal peut attribuer un rôle de direction ou d'administrateur." };
    }
    const serviceClient = createServiceRoleClient();
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (password) {
      // OPTION A: Création manuelle avec mot de passe
      const isEmail = identifier.includes('@');
      const createOptions = isEmail
        ? { email: identifier, password, email_confirm: true, user_metadata: { full_name: fullName } }
        : { phone: identifier, password, phone_confirm: true, user_metadata: { full_name: fullName } };

      const { data: newUser, error: createError } = await serviceClient.auth.admin.createUser(createOptions);

      if (createError) {
        return { error: `Erreur de création du compte : ${createError.message}` };
      }

      // Add to user_school_roles
      const { data: upsertedRole, error: dbError } = await serviceClient
        .from('user_school_roles')
        .upsert({
          user_id: newUser.user.id,
          school_id,
          role,
          full_name: fullName,
          phone: phone || null,
          is_active: true
        }, { onConflict: 'user_id, school_id, role' })
        .select('id')
        .maybeSingle();

      if (dbError) {
        return { error: `Erreur lors de l'attribution du rôle : ${dbError.message}` };
      }

      // Créer ou lier immédiatement la fiche staff_profiles pour qu'elle apparaisse complète
      const split = splitStaffFullName(fullName);
      if (upsertedRole?.id) {
        await serviceClient
          .from('staff_profiles')
          .upsert(
            {
              school_id,
              user_school_role_id: upsertedRole.id,
              user_id: newUser.user.id,
              role,
              is_active: true,
              last_name: split.last_name,
              first_name: split.first_name,
              phone: phone || null,
              assigned_class: assignedClass || null,
              job_function: formatStaffRoleLabel(role),
            },
            { onConflict: 'user_school_role_id' }
          );
      }

      if (assignedClass) {
        const { data: schoolClasses } = await serviceClient
          .from('classes')
          .select('id, name, level')
          .eq('school_id', school_id);
        const matched = matchAssignedClassTokensToClasses(assignedClass, schoolClasses || []);
        for (const cls of matched) {
          await serviceClient
            .from('classes')
            .update({ main_teacher_id: newUser.user.id })
            .eq('id', cls.id)
            .eq('school_id', school_id);
        }
      }

      revalidatePath('/admin/personnel');
      revalidatePath('/admin/classes');
      revalidatePath('/admin/academique/bulletins');
      return { success: true };

    } else {
      // OPTION B: Génération de lien d'invitation
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let code = '';
      let isUnique = false;

      while (!isUnique) {
        code = '';
        for (let i = 0; i < 6; i++) {
          code += chars.charAt(crypto.randomInt(0, chars.length));
        }
        const { count } = await serviceClient
          .from('staff_invitation_codes')
          .select('id', { count: 'exact', head: true })
          .eq('code', code);

        if (count === 0) isUnique = true;
      }

      const { error: insertError } = await serviceClient
        .from('staff_invitation_codes')
        .insert({
          school_id,
          role,
          full_name: fullName,
          email: email || null,
          phone: phone || null,
          code: code,
          created_by: user?.id
        });

      if (insertError) {
        return { error: `Erreur de génération du code : ${insertError.message}` };
      }

      // Enregistrer immédiatement dans staff_profiles afin que le personnel invité apparaisse tout de suite dans la liste !
      const split = splitStaffFullName(fullName);
      const normTarget = normalizeStaffText(fullName);
      const { data: existingProfiles } = await serviceClient
        .from('staff_profiles')
        .select('id, last_name, first_name')
        .eq('school_id', school_id);

      const existingMatched = (existingProfiles || []).find(
        (p) => normalizeStaffText(`${p.last_name} ${p.first_name}`) === normTarget
      );

      if (!existingMatched) {
        await serviceClient.from('staff_profiles').insert({
          school_id,
          role,
          is_active: false,
          last_name: split.last_name,
          first_name: split.first_name,
          phone: phone || null,
          assigned_class: assignedClass || null,
          job_function: formatStaffRoleLabel(role),
        });
      } else if (assignedClass) {
        await serviceClient
          .from('staff_profiles')
          .update({ assigned_class: assignedClass })
          .eq('id', existingMatched.id)
          .eq('school_id', school_id);
      }

      revalidatePath('/admin/personnel');
      revalidatePath('/admin/classes');
      revalidatePath('/admin/academique/bulletins');
      return { success: true, code: code };
    }
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function activateStaffAccount(prevState: any, formData: FormData): Promise<{ error?: string, success?: boolean }> {
  const identifier = (formData.get('identifier') as string || '').trim();
  const code = (formData.get('code') as string || '').trim().toUpperCase();
  const password = formData.get('password') as string;

  if (!identifier || !code || !password) {
    return { error: 'Veuillez remplir tous les champs.' };
  }

  const headerList = await headers();
  const ip = headerList.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
  const rateLimit = await checkRateLimit(authRateLimit, `activate_staff_${ip}`);
  if (!rateLimit.success) {
    return { error: 'Trop de tentatives. Veuillez réessayer plus tard.' };
  }

  const supabase = await createClient();
  const adminClient = createServiceRoleClient();

  // 1. Vérifier la validité du code d'invitation AVANT toute création de compte Auth
  const { data: inv, error: invError } = await adminClient
    .from('staff_invitation_codes')
    .select('*')
    .eq('code', code)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (invError || !inv) {
    return { error: 'Le code d\'activation est invalide, expiré ou déjà utilisé.' };
  }

  const isEmail = identifier.includes('@');
  const signUpOptions = isEmail
    ? { email: identifier, password }
    : { phone: identifier, password };

  const { error: authError } = await supabase.auth.signUp(signUpOptions);

  if (authError && !authError.message.includes('already registered')) {
    return { error: `Erreur d'inscription: ${authError.message}` };
  }

  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword(signUpOptions);

  if (signInError) {
    return { error: `Erreur de connexion: ${signInError.message}` };
  }

  const staffUserId = signInData.user?.id;
  if (!staffUserId) return { error: 'Erreur inattendue.' };

  const { error: rpcError } = await adminClient.rpc('consume_staff_invitation', {
    invitation_code: code,
    staff_user_id: staffUserId
  });

  if (rpcError) {
    return { error: `Erreur d'activation: ${rpcError.message}` };
  }

  // Relier automatiquement la fiche staff_profiles créée lors de l'invitation au nouveau user_school_roles
  const { data: createdRoleRow } = await adminClient
    .from('user_school_roles')
    .select('id')
    .eq('user_id', staffUserId)
    .eq('school_id', inv.school_id)
    .limit(1)
    .maybeSingle();

  if (createdRoleRow?.id) {
    const invNorm = normalizeStaffText(inv.full_name);
    const { data: unlinkedProfiles } = await adminClient
      .from('staff_profiles')
      .select('id, last_name, first_name')
      .eq('school_id', inv.school_id)
      .is('user_school_role_id', null);

    const matchedProf = (unlinkedProfiles || []).find(
      (p) => normalizeStaffText(`${p.last_name} ${p.first_name}`) === invNorm
    );
    if (matchedProf) {
      await adminClient
        .from('staff_profiles')
        .update({
          user_school_role_id: createdRoleRow.id,
          user_id: staffUserId,
          is_active: true,
        })
        .eq('id', matchedProf.id);
    }
  }

  return { success: true };
}

export async function deleteStaff(staffId: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    const { error } = await serviceClient
      .from('user_school_roles')
      .delete()
      .eq('id', staffId)
      .eq('school_id', school_id);

    if (error) {
      return { error: `Erreur lors de la suppression : ${error.message}` };
    }

    await serviceClient
      .from('staff_profiles')
      .delete()
      .eq('user_school_role_id', staffId)
      .eq('school_id', school_id);

    revalidatePath('/admin/personnel');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function editStaff(staffRoleId: string, formData: FormData): Promise<ActionState> {
  const fullName = formData.get('fullName') as string;
  const role = formData.get('role') as string;
  const phone = formData.get('phone') as string;
  const password = formData.get('password') as string;
  const hasAssignedClassField = formData.has('assignedClass');
  const assignedClass = ((formData.get('assignedClass') as string) || '').trim();

  if (!fullName || !role) {
    return { error: 'Nom et rôle sont obligatoires.' };
  }
  if (!ALLOWED_STAFF_ASSIGNABLE_ROLES.has(role)) {
    return { error: 'Rôle invalide ou non autorisé.' };
  }

  try {
    const { school_id, actorRole } = await getActiveSchoolContext(true);
    const isTopAdmin = ['admin', 'super_admin'].includes(actorRole);
    const serviceClient = createServiceRoleClient();

    // Récupérer l'user_id et le rôle actuel (en vérifiant qu'il appartient bien à cette école)
    const { data: roleData, error: fetchError } = await serviceClient
      .from('user_school_roles')
      .select('user_id, role')
      .eq('id', staffRoleId)
      .eq('school_id', school_id)
      .single();

    if (fetchError || !roleData) {
      return { error: 'Membre introuvable.' };
    }

    if (roleData.role === 'super_admin') {
      return { error: 'Impossible de modifier un compte Super Admin.' };
    }

    if ((PRIVILEGED_STAFF_ROLES.has(role) || PRIVILEGED_STAFF_ROLES.has(roleData.role)) && !isTopAdmin) {
      return { error: "Seul l'administrateur principal peut modifier ce niveau de rôle." };
    }

    if (password && roleData.user_id) {
      if (!isTopAdmin) {
        return { error: "Seul l'administrateur principal peut réinitialiser un mot de passe." };
      }
      // Vérifier que cet utilisateur n'appartient pas à d'autres établissements
      const { count: otherSchoolsCount } = await serviceClient
        .from('user_school_roles')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', roleData.user_id)
        .neq('school_id', school_id);

      if ((otherSchoolsCount ?? 0) > 0) {
        return {
          error:
            "Ce compte est rattaché à plusieurs établissements : demandez à l'utilisateur d'utiliser « Mot de passe oublié ».",
        };
      }

      const { error: updateAuthError } = await serviceClient.auth.admin.updateUserById(
        roleData.user_id,
        { password: password }
      );
      if (updateAuthError) {
        return { error: `Erreur lors de la modification du mot de passe : ${updateAuthError.message}` };
      }
    }

    const { error } = await serviceClient
      .from('user_school_roles')
      .update({
        full_name: fullName,
        role,
        phone: phone || null
      })
      .eq('id', staffRoleId)
      .eq('school_id', school_id);

    if (error) {
      return { error: `Erreur de modification : ${error.message}` };
    }

    if (hasAssignedClassField) {
      const split = splitStaffFullName(fullName);
      await serviceClient
        .from('staff_profiles')
        .upsert(
          {
            school_id,
            user_school_role_id: staffRoleId,
            user_id: roleData.user_id || null,
            role,
            is_active: true,
            last_name: split.last_name,
            first_name: split.first_name,
            phone: phone || null,
            assigned_class: assignedClass || null,
            job_function: formatStaffRoleLabel(role),
          },
          { onConflict: 'user_school_role_id' }
        );

      if (roleData.user_id) {
        const { data: schoolClasses } = await serviceClient
          .from('classes')
          .select('id, name, level, main_teacher_id')
          .eq('school_id', school_id);
        const matched = matchAssignedClassTokensToClasses(assignedClass, schoolClasses || []);
        const matchedIds = new Set(matched.map((c) => c.id));

        for (const cls of matched) {
          await serviceClient
            .from('classes')
            .update({ main_teacher_id: roleData.user_id })
            .eq('id', cls.id)
            .eq('school_id', school_id);
        }
        for (const cls of schoolClasses || []) {
          if (cls.main_teacher_id === roleData.user_id && !matchedIds.has(cls.id)) {
            await serviceClient
              .from('classes')
              .update({ main_teacher_id: null })
              .eq('id', cls.id)
              .eq('school_id', school_id);
          }
        }
      }
    }

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function getTeacherAssignments(teacherUserId: string) {
  try {
    const { school_id, actorRole, actorUserId } = await getActiveSchoolContext(false);
    if (actorRole === 'parent') return [];
    if (actorRole === 'enseignant' && actorUserId !== teacherUserId) return [];
    const serviceClient = createServiceRoleClient();

    const [{ data: tcsData, error }, { data: mainClasses }] = await Promise.all([
      serviceClient
        .from('teacher_class_subjects')
        .select('id, class_id, subject_name, coefficient, classes(name, level)')
        .eq('school_id', school_id)
        .eq('teacher_id', teacherUserId)
        .order('created_at', { ascending: false }),
      serviceClient
        .from('classes')
        .select('id, name, level')
        .eq('school_id', school_id)
        .eq('main_teacher_id', teacherUserId),
    ]);

    if (error) throw new Error(error.message);

    const list: any[] = [...(tcsData || [])];
    const coveredClassIds = new Set(list.map((item) => item.class_id));
    for (const cls of mainClasses || []) {
      if (!coveredClassIds.has(cls.id)) {
        list.push({
          id: `main_${cls.id}`,
          class_id: cls.id,
          subject_name: 'Titulaire de la classe (Chargé du cours)',
          coefficient: 1,
          classes: { name: cls.name, level: cls.level },
        });
      }
    }
    return list;
  } catch (err: any) {
    console.error(err);
    return [];
  }
}

function isPrimaryOrMaternelleClass(name?: string | null, level?: string | null): boolean {
  const full = `${level || ''} ${name || ''}`.toLowerCase();
  return ['cp1', 'cp2', 'cp', 'ce1', 'ce2', 'ce', 'cm1', 'cm2', 'cm', 'ci', 'primaire', 'maternelle', 's1', 's2', 'section1', 'section2', 'ps', 'ms', 'gs'].some(
    (k) => full.includes(k)
  );
}

function matchAssignedClassTokensToClasses(
  assignedClassRaw: string | null | undefined,
  schoolClasses: Array<{ id: string; name: string; level?: string | null }>
): Array<{ id: string; name: string; level?: string | null }> {
  const raw = (assignedClassRaw || '').trim();
  if (!raw) return [];

  const tokens = raw
    .split(/[,;/]+/)
    .map((t) =>
      t
        .replace(/^\s*(?:classe\s*:?\s*|primaire\s*[-:]?\s*|maternelle\s*[-:]?\s*|secondaire\s*[-:]?\s*|coll[eè]ge\s*[-:]?\s*|lyc[eé]e\s*[-:]?\s*)/i, '')
        .trim()
    )
    .filter(Boolean);

  const matched: Array<{ id: string; name: string; level?: string | null }> = [];
  const seenIds = new Set<string>();

  for (const tok of tokens) {
    const tokKey = canonicalClassKey(tok);
    if (!tokKey) continue;
    const exact = schoolClasses.find((c) => canonicalClassKey(c.name) === tokKey);
    if (exact && !seenIds.has(exact.id)) {
      seenIds.add(exact.id);
      matched.push(exact);
      continue;
    }
    const byLevel = schoolClasses.filter((c) => canonicalClassKey(c.level || '') === tokKey);
    if (byLevel.length === 1 && !seenIds.has(byLevel[0].id)) {
      seenIds.add(byLevel[0].id);
      matched.push(byLevel[0]);
    }
  }

  return matched;
}

export async function assignTeacherToClass(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const teacherUserId = formData.get('teacherUserId') as string;
  const classId = formData.get('classId') as string;
  const subjectName = formData.get('subjectName') as string;

  if (!teacherUserId || !classId || !subjectName) {
    return { error: 'Veuillez sélectionner une classe et une matière.' };
  }

  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    const { data: targetCls } = await serviceClient
      .from('classes')
      .select('id, name, level, main_teacher_id')
      .eq('id', classId)
      .eq('school_id', school_id)
      .maybeSingle();

    if (!targetCls) {
      return { error: 'Classe introuvable dans cet établissement.' };
    }

    const { data: memberCheck } = await serviceClient
      .from('user_school_roles')
      .select('id')
      .eq('school_id', school_id)
      .eq('user_id', teacherUserId)
      .neq('role', 'parent')
      .limit(1)
      .maybeSingle();

    if (!memberCheck) {
      return { error: "Ce membre du personnel n'appartient pas à cet établissement." };
    }

    const { data: existingAssign } = await serviceClient
      .from('teacher_class_subjects')
      .select('id')
      .eq('school_id', school_id)
      .eq('teacher_id', teacherUserId)
      .eq('class_id', classId)
      .eq('subject_name', subjectName)
      .maybeSingle();

    if (!existingAssign) {
      const { error } = await serviceClient
        .from('teacher_class_subjects')
        .insert({
          school_id,
          teacher_id: teacherUserId,
          class_id: classId,
          subject_name: subjectName,
        });

      if (error) {
        if (error.code === '23505') {
          return { error: 'Cette affectation existe déjà.' };
        }
        return { error: `Erreur d'affectation : ${error.message}` };
      }
    }

    // Si classe primaire/maternelle (ou sans titulaire), définir cet enseignant/directeur comme titulaire principal
    if (targetCls && (isPrimaryOrMaternelleClass(targetCls.name, targetCls.level) || !targetCls.main_teacher_id)) {
      await serviceClient
        .from('classes')
        .update({ main_teacher_id: teacherUserId })
        .eq('id', targetCls.id)
        .eq('school_id', school_id);
    }

    // Synchroniser aussi staff_profiles.assigned_class pour affichage immédiat partout
    if (targetCls?.name) {
      const { data: prof } = await serviceClient
        .from('staff_profiles')
        .select('id, assigned_class')
        .eq('school_id', school_id)
        .eq('user_id', teacherUserId)
        .maybeSingle();

      if (prof) {
        const currentTokens = (prof.assigned_class || '')
          .split(/[,;/]+/)
          .map((s: string) => s.trim())
          .filter(Boolean);
        const alreadyIn = currentTokens.some(
          (t: string) => canonicalClassKey(t) === canonicalClassKey(targetCls.name)
        );
        if (!alreadyIn) {
          const nextAssigned = [...currentTokens, targetCls.name].join(', ');
          await serviceClient
            .from('staff_profiles')
            .update({ assigned_class: nextAssigned })
            .eq('id', prof.id)
            .eq('school_id', school_id);
        }
      }
    }

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function removeTeacherAssignment(assignmentId: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    let teacherUserId: string | null = null;
    let classId: string | null = null;

    if (assignmentId.startsWith('main_')) {
      classId = assignmentId.slice('main_'.length);
      const { data: clsRow } = await serviceClient
        .from('classes')
        .select('id, name, main_teacher_id')
        .eq('id', classId)
        .eq('school_id', school_id)
        .maybeSingle();

      teacherUserId = clsRow?.main_teacher_id || null;
      await serviceClient
        .from('classes')
        .update({ main_teacher_id: null })
        .eq('id', classId)
        .eq('school_id', school_id);
    } else {
      const { data: existingRow } = await serviceClient
        .from('teacher_class_subjects')
        .select('teacher_id, class_id')
        .eq('id', assignmentId)
        .eq('school_id', school_id)
        .maybeSingle();

      teacherUserId = existingRow?.teacher_id || null;
      classId = existingRow?.class_id || null;

      const { error } = await serviceClient
        .from('teacher_class_subjects')
        .delete()
        .eq('id', assignmentId)
        .eq('school_id', school_id);

      if (error) {
        return { error: `Erreur lors de la suppression : ${error.message}` };
      }

      if (teacherUserId && classId) {
        const { count } = await serviceClient
          .from('teacher_class_subjects')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', school_id)
          .eq('teacher_id', teacherUserId)
          .eq('class_id', classId);

        if ((count ?? 0) === 0) {
          await serviceClient
            .from('classes')
            .update({ main_teacher_id: null })
            .eq('id', classId)
            .eq('school_id', school_id)
            .eq('main_teacher_id', teacherUserId);
        }
      }
    }

    if (teacherUserId && classId) {
      const { data: clsInfo } = await serviceClient
        .from('classes')
        .select('name')
        .eq('id', classId)
        .eq('school_id', school_id)
        .maybeSingle();

      if (clsInfo?.name) {
        const { data: prof } = await serviceClient
          .from('staff_profiles')
          .select('id, assigned_class')
          .eq('school_id', school_id)
          .eq('user_id', teacherUserId)
          .maybeSingle();

        if (prof?.assigned_class) {
          const remaining = String(prof.assigned_class)
            .split(/[,;/]+/)
            .map((s) => s.trim())
            .filter((s) => s && canonicalClassKey(s) !== canonicalClassKey(clsInfo.name));
          await serviceClient
            .from('staff_profiles')
            .update({ assigned_class: remaining.length > 0 ? remaining.join(', ') : null })
            .eq('id', prof.id)
            .eq('school_id', school_id);
        }
      }
    }

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function getSchoolClassesAndSubjects() {
  try {
    const school_id = await getActiveSchoolId(false);
    const supabase = await createClient();

    const [classesRes, subjectsRes] = await Promise.all([
      supabase.from('classes').select('id, name, level').eq('school_id', school_id).order('name'),
      supabase.from('subjects').select('id, name, cycle').eq('school_id', school_id).order('name')
    ]);

    return {
      classes: sortClasses(classesRes.data || []),
      subjects: subjectsRes.data || []
    };
  } catch (err: any) {
    console.error(err);
    return { classes: [], subjects: [] };
  }
}

export async function saveStaffProfile(
  payload: {
    profileId?: string | null;
    userSchoolRoleId?: string | null;
    role: string;
  } & StaffProfileFields
): Promise<{ error?: string; success?: boolean; profileId?: string }> {
  const lastName = (payload.last_name || '').trim().toUpperCase();
  const firstName = (payload.first_name || '').trim();
  if (!lastName && !firstName) {
    return { error: 'Le nom ou le prénom est obligatoire.' };
  }

  try {
    const { school_id, actorRole: callerRole } = await getActiveSchoolContext();
    const serviceClient = createServiceRoleClient();
    const fullName = formatStaffFullName(lastName, firstName);
    const cleanRole = (payload.role || 'enseignant').trim() || 'enseignant';

    if (!ALLOWED_STAFF_ASSIGNABLE_ROLES.has(cleanRole)) {
      return { error: 'Rôle invalide ou non autorisé.' };
    }

    const isTopAdmin = callerRole === 'admin' || callerRole === 'super_admin';

    let userId: string | null = null;
    if (payload.userSchoolRoleId) {
      const { data: roleRow } = await serviceClient
        .from('user_school_roles')
        .select('id, user_id, role')
        .eq('id', payload.userSchoolRoleId)
        .eq('school_id', school_id)
        .maybeSingle();

      if (roleRow) {
        if (!isTopAdmin && roleRow.role !== cleanRole && PRIVILEGED_STAFF_ROLES.has(cleanRole)) {
          return { error: 'Seul l\'administrateur principal peut attribuer ce rôle.' };
        }
        if (!isTopAdmin && PRIVILEGED_STAFF_ROLES.has(roleRow.role) && roleRow.role !== cleanRole) {
          return { error: 'Seul l\'administrateur principal peut modifier le rôle d\'un administrateur ou directeur.' };
        }
        userId = roleRow.user_id;
        await serviceClient
          .from('user_school_roles')
          .update({
            full_name: fullName,
            role: cleanRole,
            phone: payload.phone?.trim() || null,
          })
          .eq('id', roleRow.id)
          .eq('school_id', school_id);
      }
    } else if (!isTopAdmin && PRIVILEGED_STAFF_ROLES.has(cleanRole)) {
      return { error: 'Seul l\'administrateur principal peut créer un profil avec ce rôle.' };
    }

    const dbPayload = {
      school_id,
      user_school_role_id: payload.userSchoolRoleId || null,
      user_id: userId,
      role: cleanRole,
      last_name: lastName,
      first_name: firstName,
      gender: normalizeStaffGender(payload.gender) || null,
      matricule: payload.matricule?.trim() || null,
      assigned_class: payload.assigned_class?.trim() || null,
      date_of_birth: payload.date_of_birth?.trim() || null,
      academic_diploma: payload.academic_diploma?.trim() || null,
      academic_diploma_year: payload.academic_diploma_year?.trim() || null,
      professional_diploma: payload.professional_diploma?.trim() || null,
      professional_diploma_year: payload.professional_diploma_year?.trim() || null,
      category:
        payload.category?.trim().toUpperCase() ||
        inferCategoryFromDiploma(payload.academic_diploma) ||
        null,
      first_service_date: payload.first_service_date?.trim() || null,
      first_post: payload.first_post?.trim() || null,
      first_post_year: payload.first_post_year?.trim() || null,
      current_post: payload.current_post?.trim() || null,
      job_function: payload.job_function?.trim() || null,
      corps: payload.corps?.trim() || null,
      phone: payload.phone?.trim() || null,
      emergency_contact: payload.emergency_contact?.trim() || null,
      bank_name: payload.bank_name?.trim() || null,
      bank_account_number: payload.bank_account_number?.trim() || null,
    };

    const writeProfile = async (
      dataToSave: Record<string, any>
    ): Promise<{ id?: string; error?: { message: string; code?: string } | null }> => {
      if (payload.profileId) {
        const { data: updated, error } = await serviceClient
          .from('staff_profiles')
          .update(dataToSave)
          .eq('id', payload.profileId)
          .eq('school_id', school_id)
          .select('id')
          .maybeSingle();
        return { id: updated?.id || payload.profileId, error };
      }
      if (payload.userSchoolRoleId) {
        const { data: existing } = await serviceClient
          .from('staff_profiles')
          .select('id')
          .eq('user_school_role_id', payload.userSchoolRoleId)
          .eq('school_id', school_id)
          .maybeSingle();

        if (existing?.id) {
          const { error } = await serviceClient
            .from('staff_profiles')
            .update(dataToSave)
            .eq('id', existing.id)
            .eq('school_id', school_id);
          return { id: existing.id, error };
        }
      }
      const { data: inserted, error } = await serviceClient
        .from('staff_profiles')
        .insert(dataToSave)
        .select('id')
        .single();
      return { id: inserted?.id, error };
    };

    // Synchroniser classes.main_teacher_id & teacher_class_subjects pour que la classe attribuée
    // (ex: Directeur ou Enseignant titulaire du CE2) apparaisse immédiatement dans Classes et sur les Bulletins
    const { data: schoolClasses } = await serviceClient
      .from('classes')
      .select('id, name, level, main_teacher_id')
      .eq('school_id', school_id);

    const matchedClasses = matchAssignedClassTokensToClasses(
      payload.assigned_class,
      schoolClasses || []
    );
    const matchedClassIds = new Set(matchedClasses.map((c) => c.id));

    if (userId && schoolClasses) {
      for (const cls of matchedClasses) {
        await serviceClient
          .from('classes')
          .update({ main_teacher_id: userId })
          .eq('id', cls.id)
          .eq('school_id', school_id);

        if (isPrimaryOrMaternelleClass(cls.name, cls.level)) {
          const { count } = await serviceClient
            .from('teacher_class_subjects')
            .select('id', { count: 'exact', head: true })
            .eq('school_id', school_id)
            .eq('teacher_id', userId)
            .eq('class_id', cls.id);

          if ((count ?? 0) === 0) {
            await serviceClient.from('teacher_class_subjects').insert({
              school_id,
              teacher_id: userId,
              class_id: cls.id,
              subject_name: 'Toutes les matières',
            });
          }
        }
      }

      // Retirer main_teacher_id des classes précédemment détenues par cet utilisateur mais retirées de assigned_class
      for (const cls of schoolClasses) {
        if (cls.main_teacher_id === userId && !matchedClassIds.has(cls.id)) {
          await serviceClient
            .from('classes')
            .update({ main_teacher_id: null })
            .eq('id', cls.id)
            .eq('school_id', school_id);

          if (isPrimaryOrMaternelleClass(cls.name, cls.level)) {
            await serviceClient
              .from('teacher_class_subjects')
              .delete()
              .eq('school_id', school_id)
              .eq('teacher_id', userId)
              .eq('class_id', cls.id)
              .eq('subject_name', 'Toutes les matières');
          }
        }
      }
    }

    let resWrite = await writeProfile(dbPayload);
    if (resWrite.error && /category/i.test(resWrite.error.message || '')) {
      const { category: _omitCategory, ...fallbackPayload } = dbPayload;
      resWrite = await writeProfile(fallbackPayload);
    }
    if (resWrite.error) {
      // Si la table optionnelle staff_profiles n'est pas encore créée mais que le compte et la classe ont été mis à jour, ne pas bloquer
      if (userId && /staff_profiles/i.test(resWrite.error.message || '')) {
        revalidatePath('/admin/personnel');
        revalidatePath('/admin/classes');
        revalidatePath('/admin/academique/bulletins');
        return { success: true };
      }
      return { error: `Erreur d'enregistrement : ${resWrite.error.message}` };
    }
    const savedId = resWrite.id;

    // Si un autre profil staff_profiles détenait exactement cette classe primaire unique, nettoyer le doublon pour éviter toute ambiguïté sur le titulaire
    if (savedId && matchedClasses.length > 0) {
      const primaryKeysHeld = new Set(
        matchedClasses
          .filter((c) => isPrimaryOrMaternelleClass(c.name, c.level))
          .map((c) => canonicalClassKey(c.name))
      );
      if (primaryKeysHeld.size > 0) {
        const { data: otherProfiles } = await serviceClient
          .from('staff_profiles')
          .select('id, assigned_class')
          .eq('school_id', school_id)
          .neq('id', savedId);

        for (const op of otherProfiles || []) {
          if (!op.assigned_class) continue;
          const opTokens = String(op.assigned_class)
            .split(/[,;/]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          const filtered = opTokens.filter((t) => !primaryKeysHeld.has(canonicalClassKey(t)));
          if (filtered.length !== opTokens.length) {
            await serviceClient
              .from('staff_profiles')
              .update({ assigned_class: filtered.length > 0 ? filtered.join(', ') : null })
              .eq('id', op.id)
              .eq('school_id', school_id);
          }
        }
      }
    }

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true, profileId: savedId };
  } catch (err: any) {
    return { error: err?.message || 'Erreur inattendue lors de la sauvegarde du dossier.' };
  }
}

export async function deleteStaffProfileOnly(
  profileId?: string | null,
  invitationId?: string | null
): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    if (profileId) {
      const { error } = await serviceClient
        .from('staff_profiles')
        .delete()
        .eq('id', profileId)
        .eq('school_id', school_id);
      if (error) return { error: `Erreur lors de la suppression : ${error.message}` };
    }

    if (invitationId) {
      await serviceClient
        .from('staff_invitation_codes')
        .delete()
        .eq('id', invitationId)
        .eq('school_id', school_id);
    }

    revalidatePath('/admin/personnel');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors de la suppression.' };
  }
}

export async function importStaffProfiles(
  rows: ParsedStaffImportRow[]
): Promise<{ error?: string; success?: boolean; createdCount?: number; updatedCount?: number }> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: 'Aucune ligne du personnel à importer.' };
  }

  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    const [{ data: existingProfiles }, { data: existingRoles }] = await Promise.all([
      serviceClient.from('staff_profiles').select('*').eq('school_id', school_id),
      serviceClient
        .from('user_school_roles')
        .select('id, user_id, full_name, role, phone, is_active')
        .eq('school_id', school_id)
        .neq('role', 'parent'),
    ]);

    const profiles = existingProfiles || [];
    const roles = existingRoles || [];
    const normalizePhone = (p?: string | null) => (p || '').replace(/\D+/g, '');

    let createdCount = 0;
    let updatedCount = 0;

    for (const row of rows) {
      const lastName = (row.last_name || '').trim().toUpperCase();
      const firstName = (row.first_name || '').trim();
      const fullName = formatStaffFullName(lastName, firstName);
      const normFull = normalizeStaffText(`${lastName} ${firstName}`);
      const normReversed = normalizeStaffText(`${firstName} ${lastName}`);
      const rowMat = normalizeStaffText(row.matricule);
      const rowPhone = normalizePhone(row.phone);

      const matchedProfile = profiles.find((p) => {
        if (rowMat && normalizeStaffText(p.matricule) === rowMat) return true;
        if (rowPhone.length >= 6 && normalizePhone(p.phone) === rowPhone) return true;
        const pNorm = normalizeStaffText(`${p.last_name} ${p.first_name}`);
        return Boolean(normFull && (pNorm === normFull || pNorm === normReversed));
      });

      const matchedRole =
        (matchedProfile?.user_school_role_id
          ? roles.find((r) => r.id === matchedProfile.user_school_role_id)
          : undefined) ||
        roles.find((r) => {
          if (rowPhone.length >= 6 && normalizePhone(r.phone) === rowPhone) return true;
          const rNorm = normalizeStaffText(r.full_name);
          return Boolean(normFull && (rNorm === normFull || rNorm === normReversed));
        });

      const recordData = {
        school_id,
        user_school_role_id: matchedRole?.id || matchedProfile?.user_school_role_id || null,
        user_id: matchedRole?.user_id || matchedProfile?.user_id || null,
        role: matchedRole?.role || row.role || matchedProfile?.role || 'enseignant',
        is_active: matchedRole?.is_active ?? matchedProfile?.is_active ?? true,
        last_name: lastName || matchedProfile?.last_name || '',
        first_name: firstName || matchedProfile?.first_name || '',
        gender: normalizeStaffGender(row.gender) || matchedProfile?.gender || null,
        matricule: row.matricule?.trim() || matchedProfile?.matricule || null,
        assigned_class: row.assigned_class?.trim() || matchedProfile?.assigned_class || null,
        date_of_birth: row.date_of_birth?.trim() || matchedProfile?.date_of_birth || null,
        academic_diploma: row.academic_diploma?.trim() || matchedProfile?.academic_diploma || null,
        academic_diploma_year: row.academic_diploma_year?.trim() || matchedProfile?.academic_diploma_year || null,
        professional_diploma: row.professional_diploma?.trim() || matchedProfile?.professional_diploma || null,
        professional_diploma_year: row.professional_diploma_year?.trim() || matchedProfile?.professional_diploma_year || null,
        category:
          row.category?.trim().toUpperCase() ||
          inferCategoryFromDiploma(row.academic_diploma || matchedProfile?.academic_diploma) ||
          matchedProfile?.category ||
          null,
        first_service_date: row.first_service_date?.trim() || matchedProfile?.first_service_date || null,
        first_post: row.first_post?.trim() || matchedProfile?.first_post || null,
        first_post_year: row.first_post_year?.trim() || matchedProfile?.first_post_year || null,
        current_post: row.current_post?.trim() || matchedProfile?.current_post || null,
        job_function: row.job_function?.trim() || matchedProfile?.job_function || null,
        corps: row.corps?.trim() || matchedProfile?.corps || null,
        phone: row.phone?.trim() || matchedProfile?.phone || matchedRole?.phone || null,
        emergency_contact: row.emergency_contact?.trim() || matchedProfile?.emergency_contact || null,
        bank_name: row.bank_name?.trim() || matchedProfile?.bank_name || null,
        bank_account_number: row.bank_account_number?.trim() || matchedProfile?.bank_account_number || null,
      };

      if (matchedProfile) {
        let { error } = await serviceClient
          .from('staff_profiles')
          .update(recordData)
          .eq('id', matchedProfile.id)
          .eq('school_id', school_id);
        if (error && error.message?.includes("'category'")) {
          const { category: _omitCategory, ...fallbackData } = recordData;
          const retry = await serviceClient
            .from('staff_profiles')
            .update(fallbackData)
            .eq('id', matchedProfile.id)
            .eq('school_id', school_id);
          error = retry.error;
        }
        if (error) return { error: `Erreur mise à jour (${fullName}) : ${error.message}` };
        updatedCount++;
      } else {
        let { data: inserted, error } = await serviceClient
          .from('staff_profiles')
          .insert(recordData)
          .select('*')
          .single();
        if (error && error.message?.includes("'category'")) {
          const { category: _omitCategory, ...fallbackData } = recordData;
          const retry = await serviceClient
            .from('staff_profiles')
            .insert(fallbackData)
            .select('*')
            .single();
          inserted = retry.data;
          error = retry.error;
        }
        if (error) return { error: `Erreur insertion (${fullName}) : ${error.message}` };
        if (inserted) profiles.push(inserted);
        createdCount++;
      }

      if (matchedRole) {
        await serviceClient
          .from('user_school_roles')
          .update({
            full_name: fullName,
            phone: recordData.phone,
          })
          .eq('id', matchedRole.id)
          .eq('school_id', school_id);
      }
    }

    revalidatePath('/admin/personnel');
    return { success: true, createdCount, updatedCount };
  } catch (err: any) {
    return { error: err?.message || "Erreur inattendue lors de l'importation du personnel." };
  }
}

/**
 * Permet de modifier le nom, téléphone, rôle, classe attribuée (et éventuellement d'activer le compte avec un mot de passe)
 * pour un membre du personnel qui n'a pas encore de ligne `user_school_roles` (invité en attente ou fiche importée).
 */
export async function editStaffProfileAccess(
  target: { profileId?: string | null; invitationId?: string | null },
  formData: FormData,
): Promise<ActionState> {
  const fullName = ((formData.get('fullName') as string) || '').trim();
  const phone = ((formData.get('phone') as string) || '').trim();
  const email = ((formData.get('email') as string) || '').trim();
  const role = ((formData.get('role') as string) || '').trim();
  const password = ((formData.get('password') as string) || '').trim();
  const hasAssignedClassField = formData.has('assignedClass');
  const assignedClass = ((formData.get('assignedClass') as string) || '').trim();

  if (!fullName || !role) {
    return { error: 'Le nom et le rôle sont obligatoires.' };
  }
  if (!ALLOWED_STAFF_ASSIGNABLE_ROLES.has(role)) {
    return { error: 'Rôle invalide ou non autorisé.' };
  }
  if (password && password.length < 6) {
    return { error: 'Le mot de passe doit contenir au moins 6 caractères.' };
  }

  try {
    const { school_id, actorRole } = await getActiveSchoolContext();
    const isTopAdmin = actorRole === 'admin' || actorRole === 'super_admin';
    if (!isTopAdmin && PRIVILEGED_STAFF_ROLES.has(role)) {
      return { error: "Seul l'administrateur principal peut attribuer ce rôle." };
    }

    const serviceClient = createServiceRoleClient();
    const split = splitStaffFullName(fullName);
    let profileId = target.profileId || null;

    if (profileId) {
      const { data: existingProf } = await serviceClient
        .from('staff_profiles')
        .select('id, assigned_class')
        .eq('id', profileId)
        .eq('school_id', school_id)
        .maybeSingle();

      if (!existingProf) {
        return { error: 'Fiche personnel introuvable dans cet établissement.' };
      }

      const updatePayload: Record<string, any> = {
        last_name: split.last_name,
        first_name: split.first_name,
        phone: phone || null,
        role,
        job_function: formatStaffRoleLabel(role),
        updated_at: new Date().toISOString(),
      };
      if (hasAssignedClassField) {
        updatePayload.assigned_class = assignedClass || null;
      }

      const { error: profErr } = await serviceClient
        .from('staff_profiles')
        .update(updatePayload)
        .eq('id', profileId)
        .eq('school_id', school_id);

      if (profErr) {
        return { error: `Erreur de mise à jour : ${profErr.message}` };
      }
    } else {
      const { data: createdProf, error: createProfErr } = await serviceClient
        .from('staff_profiles')
        .insert({
          school_id,
          role,
          is_active: false,
          last_name: split.last_name,
          first_name: split.first_name,
          phone: phone || null,
          assigned_class: assignedClass || null,
          job_function: formatStaffRoleLabel(role),
        })
        .select('id')
        .single();

      if (createProfErr) {
        return { error: `Erreur de création de fiche : ${createProfErr.message}` };
      }
      profileId = createdProf?.id || null;
    }

    if (target.invitationId) {
      await serviceClient
        .from('staff_invitation_codes')
        .update({
          full_name: fullName,
          phone: phone || null,
          role,
        })
        .eq('id', target.invitationId)
        .eq('school_id', school_id);
    }

    // Si un mot de passe est fourni, activer directement le compte de connexion
    if (password) {
      const cleanPhone = phone.replace(/\s+/g, '');
      const normalizedPhone = cleanPhone
        ? cleanPhone.startsWith('+')
          ? cleanPhone
          : `+228${cleanPhone}`
        : '';

      if (!email && !normalizedPhone) {
        return { error: 'Veuillez renseigner un numéro de téléphone ou un e-mail pour créer le compte.' };
      }

      const authPayload = email
        ? { email, password, email_confirm: true, user_metadata: { full_name: fullName } }
        : { phone: normalizedPhone, password, phone_confirm: true, user_metadata: { full_name: fullName } };

      const { data: newUserData, error: authErr } = await serviceClient.auth.admin.createUser(authPayload);
      if (authErr || !newUserData.user) {
        return { error: `Erreur création du compte : ${authErr?.message || 'inconnue'}` };
      }

      const newUserId = newUserData.user.id;
      const { data: roleRow, error: roleInsertErr } = await serviceClient
        .from('user_school_roles')
        .insert({
          user_id: newUserId,
          school_id,
          role,
          full_name: fullName,
          phone: phone || null,
          is_active: true,
        })
        .select('id')
        .single();

      if (roleInsertErr) {
        return { error: `Erreur attribution du rôle : ${roleInsertErr.message}` };
      }

      if (profileId) {
        await serviceClient
          .from('staff_profiles')
          .update({
            user_id: newUserId,
            user_school_role_id: roleRow?.id || null,
            is_active: true,
          })
          .eq('id', profileId)
          .eq('school_id', school_id);
      }

      if (target.invitationId) {
        await serviceClient
          .from('staff_invitation_codes')
          .update({ used_at: new Date().toISOString() })
          .eq('id', target.invitationId)
          .eq('school_id', school_id);
      }

      if (assignedClass) {
        const { data: schoolClasses } = await serviceClient
          .from('classes')
          .select('id, name, level')
          .eq('school_id', school_id);
        const matched = matchAssignedClassTokensToClasses(assignedClass, schoolClasses || []);
        for (const cls of matched) {
          await serviceClient
            .from('classes')
            .update({ main_teacher_id: newUserId })
            .eq('id', cls.id)
            .eq('school_id', school_id);
        }
      }
    }

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors de la modification du membre.' };
  }
}

export async function getStaffProfileAssignments(profileId: string) {
  try {
    const { school_id, actorRole } = await getActiveSchoolContext(false);
    if (actorRole === 'parent') return [];
    const serviceClient = createServiceRoleClient();

    const [{ data: prof }, { data: schoolClasses }] = await Promise.all([
      serviceClient
        .from('staff_profiles')
        .select('id, assigned_class')
        .eq('id', profileId)
        .eq('school_id', school_id)
        .maybeSingle(),
      serviceClient
        .from('classes')
        .select('id, name, level')
        .eq('school_id', school_id),
    ]);

    if (!prof?.assigned_class) return [];

    const tokens = String(prof.assigned_class)
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    return tokens.map((token) => {
      const matched = (schoolClasses || []).find(
        (c) => canonicalClassKey(c.name) === canonicalClassKey(token),
      );
      return {
        id: `profile_${profileId}__${token}`,
        class_id: matched?.id || token,
        subject_name: 'Titulaire de la classe (Chargé du cours)',
        coefficient: 1,
        classes: {
          name: matched?.name || token,
          level: matched?.level || null,
        },
      };
    });
  } catch (err: any) {
    console.error(err);
    return [];
  }
}

export async function assignClassToStaffProfile(
  profileId: string | null,
  classId: string,
  fallbackInvitationId?: string | null,
): Promise<{ error?: string; success?: boolean; profileId?: string }> {
  if ((!profileId && !fallbackInvitationId) || !classId) {
    return { error: 'Veuillez sélectionner une classe.' };
  }
  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    const { data: targetCls } = await serviceClient
      .from('classes')
      .select('id, name')
      .eq('id', classId)
      .eq('school_id', school_id)
      .maybeSingle();

    if (!targetCls) return { error: 'Classe introuvable dans cet établissement.' };

    const resolvedProfileId = profileId;
    let currentAssigned = '';

    if (resolvedProfileId) {
      const { data: prof } = await serviceClient
        .from('staff_profiles')
        .select('id, assigned_class')
        .eq('id', resolvedProfileId)
        .eq('school_id', school_id)
        .maybeSingle();

      if (!prof) return { error: 'Fiche personnel introuvable.' };
      currentAssigned = prof.assigned_class || '';
    } else if (fallbackInvitationId) {
      const { data: inv } = await serviceClient
        .from('staff_invitation_codes')
        .select('id, full_name, role, phone')
        .eq('id', fallbackInvitationId)
        .eq('school_id', school_id)
        .maybeSingle();

      if (!inv) return { error: 'Invitation introuvable dans cet établissement.' };
      const split = splitStaffFullName(inv.full_name || '');
      const { data: created, error: createErr } = await serviceClient
        .from('staff_profiles')
        .insert({
          school_id,
          role: inv.role || 'enseignant',
          is_active: false,
          last_name: split.last_name,
          first_name: split.first_name,
          phone: inv.phone || null,
          assigned_class: targetCls.name,
          job_function: formatStaffRoleLabel(inv.role || 'enseignant'),
        })
        .select('id')
        .single();

      if (createErr || !created) {
        return { error: `Erreur création fiche : ${createErr?.message || 'inconnue'}` };
      }

      revalidatePath('/admin/personnel');
      revalidatePath('/admin/classes');
      revalidatePath('/admin/academique/bulletins');
      return { success: true, profileId: created.id };
    }

    const currentTokens = currentAssigned
      .split(/[,;/]+/)
      .map((s: string) => s.trim())
      .filter(Boolean);

    const alreadyIn = currentTokens.some(
      (t: string) => canonicalClassKey(t) === canonicalClassKey(targetCls.name),
    );
    if (alreadyIn) {
      return { error: 'Cette classe est déjà attribuée à ce membre.' };
    }

    const nextAssigned = [...currentTokens, targetCls.name].join(', ');
    const { error } = await serviceClient
      .from('staff_profiles')
      .update({ assigned_class: nextAssigned, updated_at: new Date().toISOString() })
      .eq('id', resolvedProfileId!)
      .eq('school_id', school_id);

    if (error) return { error: `Erreur d'affectation : ${error.message}` };

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true, profileId: resolvedProfileId! };
  } catch (err: any) {
    return { error: err?.message || "Erreur lors de l'affectation." };
  }
}

export async function removeClassFromStaffProfile(
  profileId: string,
  className: string,
): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId();
    const serviceClient = createServiceRoleClient();

    const { data: prof } = await serviceClient
      .from('staff_profiles')
      .select('id, assigned_class')
      .eq('id', profileId)
      .eq('school_id', school_id)
      .maybeSingle();

    if (!prof) return { error: 'Fiche personnel introuvable.' };

    const remaining = String(prof.assigned_class || '')
      .split(/[,;/]+/)
      .map((s) => s.trim())
      .filter((s) => s && canonicalClassKey(s) !== canonicalClassKey(className));

    const { error } = await serviceClient
      .from('staff_profiles')
      .update({
        assigned_class: remaining.length > 0 ? remaining.join(', ') : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', prof.id)
      .eq('school_id', school_id);

    if (error) return { error: `Erreur de suppression : ${error.message}` };

    revalidatePath('/admin/personnel');
    revalidatePath('/admin/classes');
    revalidatePath('/admin/academique/bulletins');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors du retrait de la classe.' };
  }
}
