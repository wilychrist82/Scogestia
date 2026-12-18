import { canonicalClassKey } from '@/lib/student-import-utils'
import { formatStaffFullName } from '@/lib/staff-profiles'
import { parsePrimaryBulletinInfoRecord } from '@/lib/primary-bulletin-template'

export interface TitulaireClassInput {
  id: string
  name: string
  level?: string | null
  main_teacher_id?: string | null
}

export interface TitulaireStaffRoleInput {
  id?: string
  user_id?: string | null
  full_name?: string | null
  role?: string | null
}

export interface TitulaireStaffProfileInput {
  id?: string
  user_id?: string | null
  user_school_role_id?: string | null
  last_name?: string | null
  first_name?: string | null
  assigned_class?: string | null
  role?: string | null
}

export interface TitulaireAssignmentInput {
  class_id?: string | null
  teacher_id?: string | null
}

export interface TitulaireTimetableSlotInput {
  class_id?: string | null
  teacher_name?: string | null
}

export interface TitulaireStudentInput {
  id: string
  class_id?: string | null
}

export interface TitulairePrimaryGradeInput {
  student_id: string
  entered_by?: string | null
}

export interface TitulaireBulletinInfoInput {
  student_id: string
  appreciation?: string | null
  director_decision?: string | null
}

export function cleanAssignedClassTokens(raw?: string | null): string[] {
  if (!raw) return []
  return String(raw)
    .split(/[,;/]+/)
    .map((s) =>
      s
        .replace(
          /^\s*(?:classe\s*:?\s*|primaire\s*[-:]?\s*|maternelle\s*[-:]?\s*|secondaire\s*[-:]?\s*|coll[eè]ge\s*[-:]?\s*|lyc[eé]e\s*[-:]?\s*)/i,
          ''
        )
        .trim()
    )
    .filter(Boolean)
}

export function isPrimaryOrMaternelleClassItem(name?: string | null, level?: string | null): boolean {
  const full = `${level || ''} ${name || ''}`.toLowerCase()
  return [
    'cp1',
    'cp2',
    'cp',
    'ce1',
    'ce2',
    'ce',
    'cm1',
    'cm2',
    'cm',
    'ci',
    'primaire',
    'maternelle',
    's1',
    's2',
    'section1',
    'section2',
    'ps',
    'ms',
    'gs',
  ].some((k) => full.includes(k))
}

/**
 * Résout automatiquement le nom du titulaire (« Chargé du cours ») pour chaque classe :
 * 1. `classes.main_teacher_id`
 * 2. `staff_profiles.assigned_class`
 * 3. `teacher_class_subjects`
 * 4. `timetable_slots.teacher_name`
 * 5. `primary_bulletin_info` (`extras.teacherName` déjà saisi sur un élève de la classe)
 * 6. `primary_grades.entered_by` :
 *    - Enseignant unique ayant saisi les notes de la classe
 *    - Ou membre unique (ex: titulaire ayant créé le compte école) ayant saisi les notes d'UNE SEULE classe primaire
 *      et n'étant pas déjà titulaire d'une autre classe.
 */
export function resolveTeacherByClassId(params: {
  classes: TitulaireClassInput[]
  staffRoles?: TitulaireStaffRoleInput[] | null
  staffProfiles?: TitulaireStaffProfileInput[] | null
  teacherAssignments?: TitulaireAssignmentInput[] | null
  timetableSlots?: TitulaireTimetableSlotInput[] | null
  students?: TitulaireStudentInput[] | null
  primaryGrades?: TitulairePrimaryGradeInput[] | null
  primaryInfo?: TitulaireBulletinInfoInput[] | null
}): {
  teacherByClassId: Record<string, string>
  teacherUserIdByClassId: Record<string, string>
  teacherNameByUserId: Map<string, string>
} {
  const {
    classes,
    staffRoles = [],
    staffProfiles = [],
    teacherAssignments = [],
    timetableSlots = [],
    students = [],
    primaryGrades = [],
    primaryInfo = [],
  } = params

  const teacherNameByUserId = new Map<string, string>()
  const roleByUserId = new Map<string, string>()

  for (const r of staffRoles || []) {
    if (r.user_id) {
      if (r.role) roleByUserId.set(r.user_id, r.role)
      if (r.full_name && r.full_name.trim() !== '') {
        teacherNameByUserId.set(r.user_id, r.full_name.trim())
      }
    }
  }

  for (const p of staffProfiles || []) {
    if (p.user_id && (p.last_name || p.first_name)) {
      const formatted = formatStaffFullName(p.last_name, p.first_name)
      if (formatted) teacherNameByUserId.set(p.user_id, formatted)
    }
  }

  const classIdByCanonicalName = new Map<string, string>()
  for (const clsRow of classes) {
    const key = canonicalClassKey(clsRow.name || '')
    if (key) classIdByCanonicalName.set(key, clsRow.id)
  }

  const teacherByClassId: Record<string, string> = {}
  const teacherUserIdByClassId: Record<string, string> = {}
  const explicitlyAssignedUsers = new Set<string>()

  // 1. classes.main_teacher_id
  for (const clsRow of classes) {
    if (clsRow.main_teacher_id) {
      const name = teacherNameByUserId.get(clsRow.main_teacher_id)
      if (name) {
        teacherByClassId[clsRow.id] = name
        teacherUserIdByClassId[clsRow.id] = clsRow.main_teacher_id
        explicitlyAssignedUsers.add(clsRow.main_teacher_id)
      }
    }
  }

  // 2. staff_profiles.assigned_class
  for (const p of staffProfiles || []) {
    const tokens = cleanAssignedClassTokens(p.assigned_class)
    if (tokens.length === 0) continue
    const tName =
      formatStaffFullName(p.last_name, p.first_name) ||
      (p.user_id ? teacherNameByUserId.get(p.user_id) || '' : '')
    if (!tName) continue

    for (const tok of tokens) {
      const tokKey = canonicalClassKey(tok)
      if (!tokKey) continue
      let cId = classIdByCanonicalName.get(tokKey)
      if (!cId) {
        const byLevel = classes.filter((c) => canonicalClassKey(c.level || '') === tokKey)
        if (byLevel.length === 1) cId = byLevel[0].id
      }
      if (cId) {
        if (p.user_id) explicitlyAssignedUsers.add(p.user_id)
        if (!teacherByClassId[cId]) {
          teacherByClassId[cId] = tName
          if (p.user_id) teacherUserIdByClassId[cId] = p.user_id
        }
      }
    }
  }

  // 3. teacher_class_subjects
  for (const assign of teacherAssignments || []) {
    if (assign.class_id && assign.teacher_id) {
      explicitlyAssignedUsers.add(assign.teacher_id)
      if (!teacherByClassId[assign.class_id]) {
        const name = teacherNameByUserId.get(assign.teacher_id)
        if (name) {
          teacherByClassId[assign.class_id] = name
          teacherUserIdByClassId[assign.class_id] = assign.teacher_id
        }
      }
    }
  }

  // 4. timetable_slots.teacher_name
  for (const slot of timetableSlots || []) {
    const slotTeacher = (slot.teacher_name || '').trim()
    if (slot.class_id && slotTeacher && !teacherByClassId[slot.class_id]) {
      teacherByClassId[slot.class_id] = slotTeacher
    }
  }

  // 5. primary_bulletin_info (nom déjà saisi sur un élève de la classe)
  const classIdByStudentId = new Map<string, string>()
  for (const s of students || []) {
    if (s.id && s.class_id) classIdByStudentId.set(s.id, s.class_id)
  }

  for (const infoRec of primaryInfo || []) {
    const cId = classIdByStudentId.get(infoRec.student_id)
    if (cId && !teacherByClassId[cId]) {
      const parsed = parsePrimaryBulletinInfoRecord(infoRec)
      const savedTeacher = parsed.extras.teacherName?.trim()
      if (savedTeacher) {
        teacherByClassId[cId] = savedTeacher
      }
    }
  }

  // 6. primary_grades.entered_by : détection automatique du titulaire ayant saisi les notes de sa classe
  if ((primaryGrades || []).length > 0 && classIdByStudentId.size > 0) {
    const enterersByClassId = new Map<string, Set<string>>()
    const classesByEnterer = new Map<string, Set<string>>()

    for (const g of primaryGrades || []) {
      if (!g.entered_by) continue
      const cId = classIdByStudentId.get(g.student_id)
      if (!cId) continue

      let clsSet = enterersByClassId.get(cId)
      if (!clsSet) {
        clsSet = new Set<string>()
        enterersByClassId.set(cId, clsSet)
      }
      clsSet.add(g.entered_by)

      let usrSet = classesByEnterer.get(g.entered_by)
      if (!usrSet) {
        usrSet = new Set<string>()
        classesByEnterer.set(g.entered_by, usrSet)
      }
      usrSet.add(cId)
    }

    for (const clsRow of classes) {
      if (teacherByClassId[clsRow.id]) continue
      if (!isPrimaryOrMaternelleClassItem(clsRow.name, clsRow.level)) continue

      const enterers = Array.from(enterersByClassId.get(clsRow.id) || [])
      if (enterers.length === 0) continue

      // 6a. Enseignant unique ayant saisi les notes de cette classe
      const teacherEnterers = enterers.filter(
        (uid) =>
          roleByUserId.get(uid) === 'enseignant' &&
          teacherNameByUserId.has(uid) &&
          !explicitlyAssignedUsers.has(uid)
      )
      if (teacherEnterers.length === 1) {
        const uid = teacherEnterers[0]
        teacherByClassId[clsRow.id] = teacherNameByUserId.get(uid)!
        teacherUserIdByClassId[clsRow.id] = uid
        continue
      }

      // 6b. Titulaire ayant créé le compte (ex: ATTIVI Akou en CE2) qui n'a saisi les notes QUE d'une seule classe primaire
      if (enterers.length === 1) {
        const uid = enterers[0]
        const enteredClasses = classesByEnterer.get(uid)
        const name = teacherNameByUserId.get(uid)
        if (name && enteredClasses && enteredClasses.size === 1 && !explicitlyAssignedUsers.has(uid)) {
          teacherByClassId[clsRow.id] = name
          teacherUserIdByClassId[clsRow.id] = uid
        }
      }
    }
  }

  return {
    teacherByClassId,
    teacherUserIdByClassId,
    teacherNameByUserId,
  }
}
