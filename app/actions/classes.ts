'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { revalidatePath } from 'next/cache'
import { assertActiveSubscription } from '@/lib/subscription'
import { canonicalClassKey } from '@/lib/student-import-utils'
import { formatStaffFullName, formatStaffRoleLabel, normalizeStaffText, splitStaffFullName } from '@/lib/staff-profiles'

export type ActionState = {
  error?: string
  success?: boolean
} | null

async function getActiveSchoolId() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')

  const { data: roleData, error } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .in('role', ['admin', 'super_admin', 'directeur', 'censeur', 'secretaire'])
    .limit(1)
    .maybeSingle()

  if (error || !roleData) throw new Error('Action réservée aux administrateurs')
  await assertActiveSubscription(supabase, roleData.school_id)
  return roleData.school_id
}

function getFallbackAcademicYear() {
  const date = new Date()
  const year = date.getFullYear()
  const month = date.getMonth()
  return month < 7 ? `${year - 1}-${year}` : `${year}-${year + 1}`
}

async function syncClassTitulaire(params: {
  school_id: string
  classId: string
  className: string
  titulaireKey?: string | null
}) {
  const { school_id, classId, className, titulaireKey } = params
  if (titulaireKey === undefined) return
  const serviceClient = createServiceRoleClient()
  const targetClsKey = canonicalClassKey(className)

  let nextMainTeacherUserId: string | null = null
  let selectedProfileId: string | null = null

  const cleanKey = (titulaireKey || '').trim()
  if (cleanKey.startsWith('user:')) {
    const candidateUserId = cleanKey.slice('user:'.length) || null
    if (candidateUserId) {
      const { data: memberRow } = await serviceClient
        .from('user_school_roles')
        .select('user_id')
        .eq('user_id', candidateUserId)
        .eq('school_id', school_id)
        .limit(1)
        .maybeSingle()
      nextMainTeacherUserId = memberRow?.user_id || null
    }
  } else if (cleanKey.startsWith('profile:')) {
    selectedProfileId = cleanKey.slice('profile:'.length) || null
    if (selectedProfileId) {
      const { data: pRow } = await serviceClient
        .from('staff_profiles')
        .select('user_id')
        .eq('id', selectedProfileId)
        .eq('school_id', school_id)
        .maybeSingle()
      nextMainTeacherUserId = pRow?.user_id || null
    }
  }

  await serviceClient
    .from('classes')
    .update({ main_teacher_id: nextMainTeacherUserId })
    .eq('id', classId)
    .eq('school_id', school_id)

  // Synchroniser staff_profiles.assigned_class
  const { data: allProfiles } = await serviceClient
    .from('staff_profiles')
    .select('id, user_id, assigned_class')
    .eq('school_id', school_id)

  if (allProfiles) {
    const targetProf = selectedProfileId
      ? allProfiles.find((p) => p.id === selectedProfileId)
      : nextMainTeacherUserId
        ? allProfiles.find((p) => p.user_id === nextMainTeacherUserId)
        : undefined

    // Retirer cette classe des autres profils qui la détenaient
    for (const p of allProfiles) {
      if (targetProf && p.id === targetProf.id) continue
      if (!p.assigned_class) continue
      const tokens = String(p.assigned_class)
        .split(/[,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const filtered = tokens.filter((t) => canonicalClassKey(t) !== targetClsKey)
      if (filtered.length !== tokens.length) {
        await serviceClient
          .from('staff_profiles')
          .update({ assigned_class: filtered.length > 0 ? filtered.join(', ') : null })
          .eq('id', p.id)
          .eq('school_id', school_id)
      }
    }

    if (targetProf) {
      const tokens = String(targetProf.assigned_class || '')
        .split(/[,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (!tokens.some((t) => canonicalClassKey(t) === targetClsKey)) {
        await serviceClient
          .from('staff_profiles')
          .update({ assigned_class: [...tokens, className].join(', ') })
          .eq('id', targetProf.id)
          .eq('school_id', school_id)
      }
    } else if (nextMainTeacherUserId) {
      const { data: roleRow } = await serviceClient
        .from('user_school_roles')
        .select('id, full_name, role, phone, is_active')
        .eq('school_id', school_id)
        .eq('user_id', nextMainTeacherUserId)
        .neq('role', 'parent')
        .limit(1)
        .maybeSingle()

      if (roleRow) {
        const split = splitStaffFullName(roleRow.full_name)
        await serviceClient.from('staff_profiles').insert({
          school_id,
          user_school_role_id: roleRow.id,
          user_id: nextMainTeacherUserId,
          role: roleRow.role,
          is_active: roleRow.is_active ?? true,
          last_name: split.last_name,
          first_name: split.first_name,
          phone: roleRow.phone || null,
          assigned_class: className,
          job_function: formatStaffRoleLabel(roleRow.role),
        })
      }
    }
  }
}

export async function createClass(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const name = formData.get('className') as string
  const level = formData.get('classLevel') as string
  const capacityStr = formData.get('capacity') as string
  const capacity = capacityStr ? parseInt(capacityStr) : null
  const titulaireKey = formData.has('titulaireKey') ? (formData.get('titulaireKey') as string) : undefined

  if (!name || !level) {
    return { error: 'Veuillez remplir les champs obligatoires (nom, niveau).' }
  }

  try {
    const school_id = await getActiveSchoolId()
    const supabase = await createClient()
    const serviceClient = createServiceRoleClient()

    await assertActiveSubscription(supabase, school_id)

    const { data: schoolData } = await supabase
      .from('schools')
      .select('current_academic_year')
      .eq('id', school_id)
      .maybeSingle()

    const academic_year =
      (formData.get('academic_year') as string)?.trim() ||
      schoolData?.current_academic_year ||
      getFallbackAcademicYear()

    const { data: createdCls, error } = await serviceClient
      .from('classes')
      .insert({
        school_id,
        name,
        level,
        capacity,
        academic_year,
      })
      .select('id')
      .single()

    if (error) {
      return { error: `Erreur lors de la création : ${error.message}` }
    }

    if (createdCls?.id && titulaireKey !== undefined) {
      await syncClassTitulaire({
        school_id,
        classId: createdCls.id,
        className: name,
        titulaireKey,
      })
    }

    revalidatePath('/admin/classes')
    revalidatePath('/admin/personnel')
    revalidatePath('/admin/academique/bulletins')
    revalidatePath('/admin')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function updateClass(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const id = formData.get('classId') as string
  const name = formData.get('className') as string
  const level = formData.get('classLevel') as string
  const capacityStr = formData.get('capacity') as string
  const capacity = capacityStr ? parseInt(capacityStr) : null
  const titulaireKey = formData.has('titulaireKey') ? (formData.get('titulaireKey') as string) : undefined

  if (!id || !name || !level) {
    return { error: 'Veuillez remplir les champs obligatoires.' }
  }

  try {
    const school_id = await getActiveSchoolId()
    const serviceClient = createServiceRoleClient()

    const { error } = await serviceClient
      .from('classes')
      .update({ name, level, capacity })
      .eq('id', id)
      .eq('school_id', school_id)

    if (error) {
      return { error: `Erreur lors de la modification : ${error.message}` }
    }

    if (titulaireKey !== undefined) {
      await syncClassTitulaire({
        school_id,
        classId: id,
        className: name,
        titulaireKey,
      })
    }

    revalidatePath('/admin/classes')
    revalidatePath('/admin/personnel')
    revalidatePath('/admin/academique/bulletins')
    revalidatePath('/admin')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function deleteClass(classId: string): Promise<ActionState> {
  try {
    const school_id = await getActiveSchoolId()
    const supabase = await createClient()

    const { error } = await supabase
      .from('classes')
      .delete()
      .eq('id', classId)
      .eq('school_id', school_id)

    if (error) {
      return { error: `Erreur lors de la suppression : ${error.message}` }
    }

    revalidatePath('/admin/classes')
    revalidatePath('/admin')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function saveClassTitulaireByName(
  classId: string,
  teacherName: string
): Promise<ActionState> {
  if (!classId) return { error: 'Classe introuvable.' }
  try {
    const school_id = await getActiveSchoolId()
    const serviceClient = createServiceRoleClient()

    const { data: clsRow } = await serviceClient
      .from('classes')
      .select('id, name')
      .eq('id', classId)
      .eq('school_id', school_id)
      .maybeSingle()

    if (!clsRow) return { error: 'Classe introuvable.' }

    const cleanName = (teacherName || '').trim()
    if (!cleanName) {
      await syncClassTitulaire({
        school_id,
        classId: clsRow.id,
        className: clsRow.name,
        titulaireKey: '',
      })
      revalidatePath('/admin/academique/bulletins')
      revalidatePath('/admin/classes')
      revalidatePath('/admin/personnel')
      return { success: true }
    }

    const normInput = normalizeStaffText(cleanName)
    const splitInput = splitStaffFullName(cleanName)
    const normReversed = normalizeStaffText(`${splitInput.first_name} ${splitInput.last_name}`)

    const [{ data: roles }, { data: profiles }] = await Promise.all([
      serviceClient
        .from('user_school_roles')
        .select('id, user_id, full_name, role')
        .eq('school_id', school_id)
        .neq('role', 'parent'),
      serviceClient
        .from('staff_profiles')
        .select('id, user_id, last_name, first_name')
        .eq('school_id', school_id),
    ])

    const matchedProf = (profiles || []).find((p) => {
      const pNorm = normalizeStaffText(formatStaffFullName(p.last_name, p.first_name))
      return Boolean(pNorm && (pNorm === normInput || pNorm === normReversed))
    })

    if (matchedProf) {
      await syncClassTitulaire({
        school_id,
        classId: clsRow.id,
        className: clsRow.name,
        titulaireKey: matchedProf.user_id ? `user:${matchedProf.user_id}` : `profile:${matchedProf.id}`,
      })
    } else {
      const matchedRole = (roles || []).find((r) => {
        const rNorm = normalizeStaffText(r.full_name)
        return Boolean(rNorm && (rNorm === normInput || rNorm === normReversed))
      })

      if (matchedRole?.user_id) {
        await syncClassTitulaire({
          school_id,
          classId: clsRow.id,
          className: clsRow.name,
          titulaireKey: `user:${matchedRole.user_id}`,
        })
      } else {
        const { data: createdProf } = await serviceClient
          .from('staff_profiles')
          .insert({
            school_id,
            role: 'enseignant',
            is_active: false,
            last_name: splitInput.last_name,
            first_name: splitInput.first_name,
            assigned_class: clsRow.name,
            job_function: 'Enseignant',
          })
          .select('id')
          .maybeSingle()

        if (createdProf?.id) {
          await syncClassTitulaire({
            school_id,
            classId: clsRow.id,
            className: clsRow.name,
            titulaireKey: `profile:${createdProf.id}`,
          })
        }
      }
    }

    revalidatePath('/admin/academique/bulletins')
    revalidatePath('/admin/classes')
    revalidatePath('/admin/personnel')
    return { success: true }
  } catch (err: any) {
    return { error: err?.message || 'Erreur lors de la sauvegarde du chargé du cours.' }
  }
}
