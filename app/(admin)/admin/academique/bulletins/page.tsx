import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { redirect } from 'next/navigation'
import { BulletinsManager } from '@/components/admin/academique/BulletinsManager'
import { sortClasses } from '@/lib/classes'
import { DataErrorCard } from '@/components/shared/DataErrorCard'
import { ADMIN_SPACE_ROLES } from '@/lib/roles'
import { chunkArray } from '@/lib/collections'
import { ensureDefaultSubjects } from '@/lib/default-subjects'
import { fetchAllRows } from '@/lib/supabase/pagination'
import { getDefaultSchoolReentryDate } from '@/lib/academic-year'
import { canonicalClassKey } from '@/lib/student-import-utils'
import { formatStaffFullName } from '@/lib/staff-profiles'
import { parsePrimaryBulletinInfoRecord } from '@/lib/primary-bulletin-template'

export const dynamic = 'force-dynamic'

export default async function BulletinsPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/connexion')

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id, role, school:schools(name, logo_url, city, phone, stamp_url, signature_url, director_name)')
    .eq('user_id', user.id)
    .in('role', [...ADMIN_SPACE_ROLES, 'enseignant'])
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

  if (roleData.role === 'enseignant') {
    redirect('/enseignant/notes')
  }

  const schoolId = roleData.school_id
  const schoolDetails = roleData.school as {
    name?: string | null
    logo_url?: string | null
    city?: string | null
    phone?: string | null
    stamp_url?: string | null
    signature_url?: string | null
    director_name?: string | null
  } | null

  const serviceAdmin = createServiceRoleClient()

  const [
    { data: schoolFullRow },
    { data: classes },
    students,
    { data: rawSubjects },
    primaryGrades,
    secondaryGrades,
    { data: teacherAssignments },
    { data: staffRoles },
    { data: staffProfiles },
    { data: timetableTeachers },
  ] = await Promise.all([
    serviceAdmin.from('schools').select('*').eq('id', schoolId).maybeSingle(),
    supabase.from('classes').select('id, name, level, main_teacher_id').eq('school_id', schoolId).order('name'),
    fetchAllRows((from, to) =>
      supabase
        .from('students')
        .select('id, matricule, last_name, first_name, class_id, enrollment_date')
        .eq('school_id', schoolId)
        .order('last_name')
        .order('id')
        .range(from, to)
    ),
    supabase.from('subjects').select('*').eq('school_id', schoolId),
    fetchAllRows((from, to) =>
      supabase.from('primary_grades').select('*').eq('school_id', schoolId).order('id').range(from, to)
    ),
    fetchAllRows((from, to) =>
      supabase.from('secondary_grades').select('*').eq('school_id', schoolId).order('id').range(from, to)
    ),
    serviceAdmin.from('teacher_class_subjects').select('class_id, teacher_id').eq('school_id', schoolId),
    serviceAdmin.from('user_school_roles').select('user_id, full_name, role').eq('school_id', schoolId).neq('role', 'parent'),
    serviceAdmin.from('staff_profiles').select('last_name, first_name, assigned_class, user_id').eq('school_id', schoolId),
    serviceAdmin.from('timetable_slots').select('class_id, teacher_name').eq('school_id', schoolId).not('teacher_name', 'is', null),
  ])

  const teacherNameByUserId = new Map<string, string>()
  for (const t of staffRoles ?? []) {
    if (t.user_id && t.full_name && t.full_name.trim() !== '') {
      teacherNameByUserId.set(t.user_id, t.full_name.trim())
    }
  }
  for (const p of staffProfiles ?? []) {
    if (p.user_id && (p.last_name || p.first_name)) {
      const formatted = formatStaffFullName(p.last_name, p.first_name)
      if (formatted) teacherNameByUserId.set(p.user_id, formatted)
    }
  }

  const classIdByCanonicalName = new Map<string, string>()
  for (const clsRow of classes ?? []) {
    const key = canonicalClassKey(clsRow.name || '')
    if (key) classIdByCanonicalName.set(key, clsRow.id)
  }

  const teacherByClassId: Record<string, string> = {}
  // 1. Priorité au titulaire principal défini directement sur la classe (`classes.main_teacher_id`)
  for (const clsRow of classes ?? []) {
    if (clsRow.main_teacher_id) {
      const name = teacherNameByUserId.get(clsRow.main_teacher_id)
      if (name) teacherByClassId[clsRow.id] = name
    }
  }
  // 2. Fiche Personnel -> Informations complémentaires -> Classe tenue (`staff_profiles.assigned_class`)
  for (const p of staffProfiles ?? []) {
    if (!p.assigned_class) continue
    const tName = formatStaffFullName(p.last_name, p.first_name)
    if (!tName) continue
    const tokens = String(p.assigned_class)
      .split(/[,;/]+/)
      .map(s =>
        s
          .replace(/^\s*(?:classe\s*:?\s*|primaire\s*[-:]?\s*|maternelle\s*[-:]?\s*|secondaire\s*[-:]?\s*|coll[eè]ge\s*[-:]?\s*|lyc[eé]e\s*[-:]?\s*)/i, '')
          .trim()
      )
      .filter(Boolean)
    for (const tok of tokens) {
      const tokKey = canonicalClassKey(tok)
      if (!tokKey) continue
      let cId = classIdByCanonicalName.get(tokKey)
      if (!cId) {
        const byLevel = (classes ?? []).filter(c => canonicalClassKey(c.level || '') === tokKey)
        if (byLevel.length === 1) cId = byLevel[0].id
      }
      if (cId && !teacherByClassId[cId]) {
        teacherByClassId[cId] = tName
      }
    }
  }
  // 3. Repli sur l'enseignant affecté dans `teacher_class_subjects`
  for (const assign of teacherAssignments ?? []) {
    if (assign.class_id && assign.teacher_id && !teacherByClassId[assign.class_id]) {
      const name = teacherNameByUserId.get(assign.teacher_id)
      if (name) teacherByClassId[assign.class_id] = name
    }
  }
  // 3b. Repli sur le maître renseigné dans l'emploi du temps de la classe
  for (const slot of timetableTeachers ?? []) {
    const slotTeacher = (slot.teacher_name || '').trim()
    if (slot.class_id && slotTeacher && !teacherByClassId[slot.class_id]) {
      teacherByClassId[slot.class_id] = slotTeacher
    }
  }

  const subjects = await ensureDefaultSubjects(supabase, schoolId, rawSubjects)

  const studentIds = (students ?? []).map((s) => s.id)
  const studentChunks = chunkArray(studentIds, 200)

  const [rankResponses, infoResponses] = studentChunks.length > 0
    ? await Promise.all([
      Promise.all(
        studentChunks.map((chunk) =>
          supabase.from('primary_monthly_ranks').select('*').in('student_id', chunk),
        ),
      ),
      Promise.all(
        studentChunks.map((chunk) =>
          supabase.from('primary_bulletin_info').select('*').in('student_id', chunk),
        ),
      ),
    ])
    : [[], []]

  const primaryRanks = rankResponses.flatMap((res) => res.data ?? [])
  const primaryInfo = infoResponses.flatMap((res) => res.data ?? [])

  // 4. Repli final : si un nom de maître a déjà été saisi sur un bulletin d'élève de la classe, le propager à la classe
  const classIdByStudentId = new Map((students ?? []).map(s => [s.id, s.class_id]))
  for (const infoRec of primaryInfo) {
    const cId = classIdByStudentId.get(infoRec.student_id)
    if (cId && !teacherByClassId[cId]) {
      const parsed = parsePrimaryBulletinInfoRecord(infoRec)
      const savedTeacher = parsed.extras.teacherName?.trim()
      if (savedTeacher) {
        teacherByClassId[cId] = savedTeacher
      }
    }
  }

  const schoolRowObj = (schoolFullRow || {}) as Record<string, any>
  const schoolReentryDate =
    (typeof schoolRowObj.reentry_date === 'string' && schoolRowObj.reentry_date.trim()) ||
    getDefaultSchoolReentryDate(schoolRowObj.current_academic_year)

  return (
    <BulletinsManager
      classes={sortClasses(classes || [])}
      students={students || []}
      subjects={subjects}
      primaryGrades={primaryGrades || []}
      secondaryGrades={secondaryGrades || []}
      primaryRanks={primaryRanks}
      primaryInfo={primaryInfo}
      schoolName={schoolDetails?.name || 'École'}
      schoolLogo={schoolDetails?.logo_url || null}
      schoolStamp={schoolDetails?.stamp_url || null}
      schoolSignature={schoolDetails?.signature_url || null}
      schoolDirector={schoolDetails?.director_name || null}
      schoolCity={schoolDetails?.city || null}
      schoolPhone={schoolDetails?.phone || null}
      schoolId={schoolId}
      schoolReentryDate={schoolReentryDate}
      teacherByClassId={teacherByClassId}
    />
  )
}
