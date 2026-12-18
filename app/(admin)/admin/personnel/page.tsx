import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { redirect } from 'next/navigation'
import { PersonnelManager } from '@/components/admin/PersonnelManager'
import { DataErrorCard } from '@/components/shared/DataErrorCard'
import { sortClasses } from '@/lib/classes'
import { fetchAllRows } from '@/lib/supabase/pagination'
import { resolveTeacherByClassId } from '@/lib/class-titulaire'
import {
  formatStaffFullName,
  formatStaffRoleLabel,
  inferCategoryFromDiploma,
  normalizeStaffGender,
  normalizeStaffText,
  splitStaffFullName,
  type StaffMemberRecord,
} from '@/lib/staff-profiles'

export const dynamic = 'force-dynamic'

const STAFF_ROLES = [
  'admin',
  'comptable',
  'enseignant',
  'secretaire',
  'directeur',
  'censeur',
  'surveillant',
  'conseiller',
]

export default async function PersonnelPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/connexion')

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id, role, school:schools(name)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()

  if (!roleData?.school_id) {
    return (
      <DataErrorCard
        title="Établissement introuvable"
        message="Impossible d'identifier votre établissement. Veuillez vous reconnecter ou contacter l'assistance."
      />
    )
  }

  if (roleData.role === 'comptable') {
    return (
      <DataErrorCard
        title="Accès restreint"
        message="La gestion du personnel est exclusivement réservée à la direction de l'établissement."
      />
    )
  }

  const schoolId = roleData.school_id
  const schoolName = ((roleData.school as { name?: string | null } | null)?.name || 'Établissement Scolaire').trim()
  const serviceAdmin = createServiceRoleClient()

  const [
    { data: staffRoles, error: rolesError },
    { data: profilesData },
    { data: pendingInvitationsData },
    { data: classesData },
    { data: assignmentsData },
    studentsList,
    primaryGradesEnterers,
  ] = await Promise.all([
    supabase
      .from('user_school_roles')
      .select('id, full_name, role, phone, is_active, user_id')
      .eq('school_id', schoolId)
      .in('role', STAFF_ROLES)
      .order('created_at', { ascending: false }),
    serviceAdmin
      .from('staff_profiles')
      .select('*')
      .eq('school_id', schoolId),
    serviceAdmin
      .from('staff_invitation_codes')
      .select('id, role, full_name, phone, code, used_at, created_at')
      .eq('school_id', schoolId)
      .is('used_at', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('classes')
      .select('id, name, level, main_teacher_id')
      .eq('school_id', schoolId),
    serviceAdmin
      .from('teacher_class_subjects')
      .select('teacher_id, class_id')
      .eq('school_id', schoolId),
    fetchAllRows((from, to) =>
      serviceAdmin.from('students').select('id, class_id').eq('school_id', schoolId).order('id').range(from, to)
    ),
    fetchAllRows((from, to) =>
      serviceAdmin
        .from('primary_grades')
        .select('student_id, entered_by')
        .eq('school_id', schoolId)
        .not('entered_by', 'is', null)
        .order('id')
        .range(from, to)
    ),
  ])

  if (rolesError) {
    return (
      <DataErrorCard
        title="Erreur de chargement"
        message="Impossible de récupérer la liste du personnel pour le moment. Veuillez rafraîchir la page."
      />
    )
  }

  const sortedClasses = sortClasses(classesData || [])
  const classNameById = new Map(sortedClasses.map(c => [c.id, c.name]))
  const teacherClassesMap = new Map<string, string[]>()

  const { teacherUserIdByClassId } = resolveTeacherByClassId({
    classes: sortedClasses,
    staffRoles,
    staffProfiles: profilesData as any[],
    teacherAssignments: assignmentsData,
    students: studentsList,
    primaryGrades: primaryGradesEnterers,
  })

  for (const c of sortedClasses) {
    const resolvedUid = c.main_teacher_id || teacherUserIdByClassId[c.id]
    if (resolvedUid) {
      const list = teacherClassesMap.get(resolvedUid) || []
      if (!list.includes(c.name)) list.push(c.name)
      teacherClassesMap.set(resolvedUid, list)
    }
  }
  for (const a of assignmentsData || []) {
    if (a.teacher_id && a.class_id) {
      const clsName = classNameById.get(a.class_id)
      if (clsName) {
        const list = teacherClassesMap.get(a.teacher_id) || []
        if (!list.includes(clsName)) list.push(clsName)
        teacherClassesMap.set(a.teacher_id, list)
      }
    }
  }

  const profiles = (profilesData || []) as Array<Record<string, any>>
  const profileByRoleId = new Map<string, Record<string, any>>()
  const standaloneProfiles: Array<Record<string, any>> = []

  for (const p of profiles) {
    if (p.user_school_role_id) {
      profileByRoleId.set(p.user_school_role_id, p)
    } else {
      standaloneProfiles.push(p)
    }
  }

  const mergedStaff: StaffMemberRecord[] = []

  for (const sr of staffRoles || []) {
    const p = profileByRoleId.get(sr.id)
    const fallbackSplit = splitStaffFullName(sr.full_name)
    const lastName = (p?.last_name || fallbackSplit.last_name || '').trim().toUpperCase()
    const firstName = (p?.first_name || fallbackSplit.first_name || '').trim()
    const inferredClasses = sr.user_id ? (teacherClassesMap.get(sr.user_id) || []).join(', ') : ''

    mergedStaff.push({
      profile_id: p?.id || null,
      user_school_role_id: sr.id,
      user_id: sr.user_id,
      full_name: formatStaffFullName(lastName, firstName, sr.full_name),
      role: sr.role,
      is_active: sr.is_active,
      has_account: true,
      last_name: lastName,
      first_name: firstName,
      gender: normalizeStaffGender(p?.gender),
      matricule: p?.matricule || '',
      assigned_class: p?.assigned_class || inferredClasses,
      date_of_birth: p?.date_of_birth || '',
      academic_diploma: p?.academic_diploma || '',
      academic_diploma_year: p?.academic_diploma_year || '',
      professional_diploma: p?.professional_diploma || '',
      professional_diploma_year: p?.professional_diploma_year || '',
      category: p?.category || inferCategoryFromDiploma(p?.academic_diploma) || '',
      first_service_date: p?.first_service_date || '',
      first_post: p?.first_post || '',
      first_post_year: p?.first_post_year || '',
      current_post: p?.current_post || '',
      job_function: p?.job_function || formatStaffRoleLabel(sr.role),
      corps: p?.corps || '',
      phone: p?.phone || sr.phone || '',
      emergency_contact: p?.emergency_contact || '',
      bank_name: p?.bank_name || '',
      bank_account_number: p?.bank_account_number || '',
    })
  }

  for (const p of standaloneProfiles) {
    const lastName = (p.last_name || '').trim().toUpperCase()
    const firstName = (p.first_name || '').trim()
    const fullName = formatStaffFullName(lastName, firstName)
    const normFull = normalizeStaffText(fullName)
    const matchingInv = (pendingInvitationsData || []).find(
      inv => normalizeStaffText(inv.full_name) === normFull
    )

    mergedStaff.push({
      profile_id: p.id,
      user_school_role_id: null,
      user_id: p.user_id || null,
      invitation_id: matchingInv?.id || null,
      invitation_code: matchingInv?.code || null,
      full_name: fullName,
      role: p.role || 'enseignant',
      is_active: p.is_active ?? false,
      has_account: false,
      last_name: lastName,
      first_name: firstName,
      gender: normalizeStaffGender(p.gender),
      matricule: p.matricule || '',
      assigned_class: p.assigned_class || '',
      date_of_birth: p.date_of_birth || '',
      academic_diploma: p.academic_diploma || '',
      academic_diploma_year: p.academic_diploma_year || '',
      professional_diploma: p.professional_diploma || '',
      professional_diploma_year: p.professional_diploma_year || '',
      category: p.category || inferCategoryFromDiploma(p.academic_diploma) || '',
      first_service_date: p.first_service_date || '',
      first_post: p.first_post || '',
      first_post_year: p.first_post_year || '',
      current_post: p.current_post || '',
      job_function: p.job_function || formatStaffRoleLabel(p.role || 'enseignant'),
      corps: p.corps || '',
      phone: p.phone || matchingInv?.phone || '',
      emergency_contact: p.emergency_contact || '',
      bank_name: p.bank_name || '',
      bank_account_number: p.bank_account_number || '',
    })
  }

  // Inclure aussi toute invitation en attente déjà générée avant la création automatique de staff_profiles (sans doublon)
  const seenNormalizedNames = new Set(
    mergedStaff.map(m => normalizeStaffText(m.full_name)).filter(Boolean)
  )
  for (const inv of pendingInvitationsData || []) {
    const normInv = normalizeStaffText(inv.full_name)
    if (!normInv || seenNormalizedNames.has(normInv)) continue
    seenNormalizedNames.add(normInv)
    const split = splitStaffFullName(inv.full_name)
    mergedStaff.push({
      profile_id: null,
      user_school_role_id: null,
      user_id: null,
      invitation_id: inv.id,
      invitation_code: inv.code,
      full_name: formatStaffFullName(split.last_name, split.first_name, inv.full_name),
      role: inv.role || 'enseignant',
      is_active: false,
      has_account: false,
      last_name: split.last_name,
      first_name: split.first_name,
      gender: '',
      matricule: '',
      assigned_class: '',
      date_of_birth: '',
      academic_diploma: '',
      academic_diploma_year: '',
      professional_diploma: '',
      professional_diploma_year: '',
      category: '',
      first_service_date: '',
      first_post: '',
      first_post_year: '',
      current_post: '',
      job_function: formatStaffRoleLabel(inv.role || 'enseignant'),
      corps: '',
      phone: inv.phone || '',
      emergency_contact: '',
      bank_name: '',
      bank_account_number: '',
    })
  }

  mergedStaff.sort((a, b) => a.full_name.localeCompare(b.full_name, 'fr', { sensitivity: 'base' }))

  return (
    <PersonnelManager
      staffList={mergedStaff}
      schoolName={schoolName}
      availableClasses={sortedClasses.map(c => c.name)}
    />
  )
}
