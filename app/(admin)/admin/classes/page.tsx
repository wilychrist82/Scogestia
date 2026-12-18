import { ClassesManager, type StaffTitulaireOption } from '@/components/admin/ClassesManager'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { redirect } from 'next/navigation'
import { sortClasses } from '@/lib/classes'
import { canonicalClassKey } from '@/lib/student-import-utils'
import { formatStaffFullName, formatStaffRoleLabel, normalizeStaffText } from '@/lib/staff-profiles'

import { DataErrorCard } from '@/components/shared/DataErrorCard'

export const dynamic = 'force-dynamic' // Ensure fresh data

export default async function ClassesPage() {
  const supabase = await createClient()

  // 1. Get authenticated user
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect('/connexion')
  }

  // 2. Resolve the active school_id for this admin
  const { data: roleData, error: roleError } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .limit(1).maybeSingle()

  if (roleError || !roleData?.school_id) {
    return <DataErrorCard title="Établissement introuvable" message="Impossible d'identifier votre établissement. Veuillez vous reconnecter ou contacter l'assistance." />
  }

  const schoolId = roleData.school_id
  const serviceAdmin = createServiceRoleClient()

  // 3. Fetch classes + staff directory for titulaire resolution
  const [
    { data: classes, error: classesError },
    { data: staffRoles },
    { data: staffProfiles },
    { data: teacherAssignments },
  ] = await Promise.all([
    supabase
      .from('classes')
      .select(`
        id,
        name,
        level,
        capacity,
        academic_year,
        main_teacher_id,
        students (count)
      `)
      .eq('school_id', schoolId)
      .order('name', { ascending: true }),
    serviceAdmin
      .from('user_school_roles')
      .select('id, user_id, full_name, role')
      .eq('school_id', schoolId)
      .neq('role', 'parent'),
    serviceAdmin
      .from('staff_profiles')
      .select('id, user_id, user_school_role_id, last_name, first_name, role, job_function, assigned_class')
      .eq('school_id', schoolId),
    serviceAdmin
      .from('teacher_class_subjects')
      .select('class_id, teacher_id')
      .eq('school_id', schoolId),
  ])

  if (classesError) {
    return <DataErrorCard title="Erreur de chargement" message="Impossible de récupérer les classes pour le moment. Veuillez rafraîchir la page ou réessayer ultérieurement." />
  }

  const nameByUserId = new Map<string, string>()
  const staffOptions: StaffTitulaireOption[] = []
  const seenOptionNames = new Set<string>()

  const profileByRoleId = new Map<string, any>()
  for (const p of staffProfiles || []) {
    if (p.user_school_role_id) profileByRoleId.set(p.user_school_role_id, p)
  }

  for (const r of staffRoles || []) {
    const prof = profileByRoleId.get(r.id)
    const displayName = prof
      ? formatStaffFullName(prof.last_name, prof.first_name, r.full_name)
      : (r.full_name || '').trim()
    if (!displayName || !r.user_id) continue
    nameByUserId.set(r.user_id, displayName)
    const fnLabel = prof?.job_function || formatStaffRoleLabel(r.role)
    staffOptions.push({
      key: `user:${r.user_id}`,
      name: displayName,
      roleLabel: fnLabel,
    })
    seenOptionNames.add(normalizeStaffText(displayName))
  }

  for (const p of staffProfiles || []) {
    if (p.user_id && nameByUserId.has(p.user_id)) continue
    const displayName = formatStaffFullName(p.last_name, p.first_name)
    if (!displayName || seenOptionNames.has(normalizeStaffText(displayName))) continue
    seenOptionNames.add(normalizeStaffText(displayName))
    staffOptions.push({
      key: p.user_id ? `user:${p.user_id}` : `profile:${p.id}`,
      name: displayName,
      roleLabel: p.job_function || formatStaffRoleLabel(p.role || 'enseignant'),
    })
  }

  const formattedClasses = (classes || []).map((c: any) => {
    const clsKey = canonicalClassKey(c.name || '')
    let titulaireName: string | null = null
    let titulaireKey: string = ''

    if (c.main_teacher_id && nameByUserId.get(c.main_teacher_id)) {
      titulaireName = nameByUserId.get(c.main_teacher_id) || null
      titulaireKey = `user:${c.main_teacher_id}`
    }

    if (!titulaireName) {
      const matchedProf = (staffProfiles || []).find((p) => {
        if (!p.assigned_class) return false
        return String(p.assigned_class)
          .split(/[,;/]+/)
          .some((tok) => {
            const clean = tok
              .replace(/^\s*(?:classe\s*:?\s*|primaire\s*[-:]?\s*|maternelle\s*[-:]?\s*|secondaire\s*[-:]?\s*)/i, '')
              .trim()
            return canonicalClassKey(clean) === clsKey
          })
      })
      if (matchedProf) {
        titulaireName = formatStaffFullName(matchedProf.last_name, matchedProf.first_name) || null
        titulaireKey = matchedProf.user_id ? `user:${matchedProf.user_id}` : `profile:${matchedProf.id}`
      }
    }

    if (!titulaireName) {
      const assign = (teacherAssignments || []).find((a) => a.class_id === c.id && a.teacher_id)
      if (assign?.teacher_id && nameByUserId.get(assign.teacher_id)) {
        titulaireName = nameByUserId.get(assign.teacher_id) || null
        titulaireKey = `user:${assign.teacher_id}`
      }
    }

    return {
      id: c.id,
      name: c.name,
      level: c.level,
      capacity: c.capacity,
      academic_year: c.academic_year,
      main_teacher_id: c.main_teacher_id,
      titulaire_name: titulaireName,
      titulaire_key: titulaireKey,
      student_count: c.students?.[0]?.count ?? 0,
    }
  })

  return (
    <ClassesManager classes={sortClasses(formattedClasses)} staffOptions={staffOptions} />
  )
}
