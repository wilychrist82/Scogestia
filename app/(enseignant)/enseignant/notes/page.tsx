import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { TeacherNotesWrapper } from '@/components/enseignant/TeacherNotesWrapper'
import { sortClasses } from '@/lib/classes'
import { getPrimarySubjectOrder } from '@/lib/academic-curriculum'
import { fetchAllRows } from '@/lib/supabase/pagination'

export const dynamic = 'force-dynamic'

export default async function EnseignantNotesPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/connexion')

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id, school:schools(name, current_academic_year)')
    .eq('user_id', user.id)
    .eq('role', 'enseignant')
    .limit(1).maybeSingle()

  if (!roleData) redirect('/')

  const schoolId = roleData.school_id

  // 1. Récupérer uniquement les classes et matières assignées à ce prof
  const { data: assignments } = await supabase
    .from('teacher_class_subjects')
    .select(`
      class_id,
      subject_name,
      classes ( name, level )
    `)
    .eq('teacher_id', user.id)

  if (!assignments || assignments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center">
        <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mb-4 border border-blue-100">
          <span className="text-3xl">📚</span>
        </div>
        <h2 className="text-xl font-bold text-slate-800 mb-2">Aucune classe assignée</h2>
        <p className="text-sm text-slate-500 max-w-sm">Vous n'avez pas encore de classe ou de matière assignée par l'administration.</p>
      </div>
    )
  }

  // Fetch actual subjects from DB to get their cycle and ID
  const { data: allSubjects } = await supabase
    .from('subjects')
    .select('*')
    .eq('school_id', schoolId)

  // Dedupliquer les classes et matières
  const classesMap = new Map()
  const subjectsMap = new Map()

  assignments.forEach((a: any) => {
    if (!classesMap.has(a.class_id)) {
      classesMap.set(a.class_id, { id: a.class_id, name: a.classes?.name, level: a.classes?.level })
    }
  })

  // Detect if teacher teaches any primary/maternelle class
  const hasPrimaryClass = Array.from(classesMap.values()).some((c: any) => {
    const full = ((c.level || '') + ' ' + (c.name || '')).toLowerCase()
    return ['cp1', 'cp2', 'cp', 'ce1', 'ce2', 'ce', 'cm1', 'cm2', 'cm', 'ci', 'primaire', 'maternelle', 's1', 's2', 'section1', 'section2', 'ps', 'ms', 'gs'].some(k => full.includes(k))
  })

  // If teacher has primary classes, they teach all primary/maternelle subjects
  if (hasPrimaryClass && allSubjects) {
    allSubjects
      .filter(s => !s.cycle || s.cycle === 'primaire' || s.cycle === 'maternelle')
      .forEach(s => subjectsMap.set(s.id, s))

    const hasEtude = Array.from(subjectsMap.values()).some((s: any) => {
      const n = (s.name || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
      return n === 'etude de texte' || n.includes('etude de texte') || n.includes('etude texte')
    })
    if (!hasEtude) {
      const { data: insertedEtude } = await supabase
        .from('subjects')
        .insert({
          school_id: schoolId,
          name: 'Étude de texte',
          cycle: 'primaire',
          category: 'Français',
          coefficient: 1
        })
        .select('*')
        .maybeSingle()

      if (insertedEtude) {
        subjectsMap.set(insertedEtude.id, insertedEtude)
      }
    }
  }

  // For secondary classes, match assigned subject names to actual subject records
  assignments.forEach((a: any) => {
    const realSubject = allSubjects?.find(s => s.name === a.subject_name)
    if (realSubject) {
      if (!subjectsMap.has(realSubject.id)) {
        subjectsMap.set(realSubject.id, realSubject)
      }
    }
  })

  const classes = sortClasses(Array.from(classesMap.values()))
  const assignedSubjects = Array.from(subjectsMap.values()).sort((a: any, b: any) => {
    return getPrimarySubjectOrder(a.name) - getPrimarySubjectOrder(b.name)
  })

  const classIds = classes.map(c => c.id)

  // 2. Récupérer les élèves des classes assignées (paginé)
  const students = await fetchAllRows((from, to) =>
    supabase
      .from('students')
      .select('id, last_name, first_name, matricule, class_id, gender')
      .eq('school_id', schoolId)
      .in('class_id', classIds)
      .eq('status', 'actif')
      .order('last_name', { ascending: true })
      .order('id')
      .range(from, to)
  )

  // 3. Récupérer uniquement les notes des élèves des classes assignées (paginé)
  const studentIds = (students || []).map((s: any) => s.id).filter(Boolean)
  const [primaryGrades, secondaryGrades] =
    studentIds.length > 0
      ? await Promise.all([
        fetchAllRows((from, to) =>
          supabase
            .from('primary_grades')
            .select('*')
            .eq('school_id', schoolId)
            .in('student_id', studentIds)
            .order('id')
            .range(from, to)
        ),
        fetchAllRows((from, to) =>
          supabase
            .from('secondary_grades')
            .select('*')
            .eq('school_id', schoolId)
            .in('student_id', studentIds)
            .order('id')
            .range(from, to)
        ),
      ])
      : [[], []]

  const schoolObj = (roleData as any)?.school

  return (
    <TeacherNotesWrapper
      classes={classes}
      assignedSubjects={assignedSubjects}
      students={(students as any) || []}
      primaryGrades={primaryGrades || []}
      secondaryGrades={secondaryGrades || []}
      schoolName={schoolObj?.name || 'Établissement Scolaire'}
      academicYear={schoolObj?.current_academic_year || undefined}
    />
  )
}
