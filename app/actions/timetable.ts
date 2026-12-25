'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { assertSchoolWritable } from '@/lib/subscription'

export type TimetableSlot = {
  id: string
  school_id: string
  class_id: string
  day_of_week: number // 1=Lun, 5=Ven, 6=Sam
  start_time: string  // "HH:MM"
  end_time: string    // "HH:MM"
  subject_name: string
  teacher_name: string | null
  room: string | null
  color: string
  created_at: string
  updated_at: string
}

export type SlotInput = Omit<TimetableSlot, 'id' | 'school_id' | 'created_at' | 'updated_at'>

type ActionResult = { success: boolean; error?: string; data?: any }

// ── Lire tous les créneaux d'une classe ──────────────────────────────────────
export async function getTimetableSlots(classId: string): Promise<TimetableSlot[]> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()

  if (!roleData?.school_id) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('timetable_slots')
    .select('*')
    .eq('school_id', roleData.school_id)
    .eq('class_id', classId)
    .order('day_of_week')
    .order('start_time')

  if (error) {
    console.error('[getTimetableSlots]', error)
    return []
  }

  return data || []
}

// ── Créer un créneau ─────────────────────────────────────────────────────────
export async function createTimetableSlot(
  classId: string,
  input: Omit<SlotInput, 'class_id'>
): Promise<ActionResult> {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Non authentifié' }

  // Récupérer l'école
  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id, role')
    .eq('user_id', user.id)
    .in('role', ['admin', 'comptable'])
    .limit(1)
    .maybeSingle()

  if (!roleData?.school_id) {
    return { success: false, error: 'Accès refusé. Seuls les administrateurs peuvent modifier l\'emploi du temps.' }
  }
  try {
    await assertSchoolWritable(supabase, roleData.school_id)
  } catch (err: any) {
    return { success: false, error: err.message }
  }

  // Validation des heures
  if (input.start_time >= input.end_time) {
    return { success: false, error: 'L\'heure de fin doit être après l\'heure de début.' }
  }

  const admin = createAdminClient()
  const { data: clsRow } = await admin
    .from('classes')
    .select('id')
    .eq('id', classId)
    .eq('school_id', roleData.school_id)
    .maybeSingle()

  if (!clsRow) {
    return { success: false, error: 'Classe introuvable dans votre établissement.' }
  }

  const { data, error } = await admin
    .from('timetable_slots')
    .insert({
      school_id: roleData.school_id,
      class_id: classId,
      day_of_week: input.day_of_week,
      start_time: input.start_time,
      end_time: input.end_time,
      subject_name: input.subject_name.trim(),
      teacher_name: input.teacher_name?.trim() || null,
      room: input.room?.trim() || null,
      color: input.color || '#065F46',
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23P01') {
      return { success: false, error: 'Ce créneau chevauche un créneau existant pour cette classe.' }
    }
    return { success: false, error: `Erreur: ${error.message}` }
  }

  revalidatePath('/admin/academique/emplois')
  return { success: true, data }
}

// ── Modifier un créneau ──────────────────────────────────────────────────────
export async function updateTimetableSlot(
  slotId: string,
  updates: Partial<Omit<SlotInput, 'class_id'>>
): Promise<ActionResult> {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Non authentifié' }

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .in('role', ['admin', 'comptable', 'super_admin'])
    .limit(1)
    .maybeSingle()

  if (!roleData?.school_id) {
    return { success: false, error: 'Accès refusé. Privilèges administratifs requis.' }
  }
  try {
    await assertSchoolWritable(supabase, roleData.school_id)
  } catch (err: any) {
    return { success: false, error: err.message }
  }

  if (updates.start_time && updates.end_time && updates.start_time >= updates.end_time) {
    return { success: false, error: 'L\'heure de fin doit être après l\'heure de début.' }
  }

  const safeUpdate: Record<string, any> = {}
  if (updates.day_of_week !== undefined) safeUpdate.day_of_week = updates.day_of_week
  if (updates.start_time !== undefined) safeUpdate.start_time = updates.start_time
  if (updates.end_time !== undefined) safeUpdate.end_time = updates.end_time
  if (updates.subject_name !== undefined) safeUpdate.subject_name = updates.subject_name.trim()
  if (updates.teacher_name !== undefined) safeUpdate.teacher_name = updates.teacher_name?.trim() || null
  if (updates.room !== undefined) safeUpdate.room = updates.room?.trim() || null
  if (updates.color !== undefined) safeUpdate.color = updates.color

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('timetable_slots')
    .update(safeUpdate)
    .eq('id', slotId)
    .eq('school_id', roleData.school_id)
    .select()
    .single()

  if (error) {
    if (error.code === '23P01') {
      return { success: false, error: 'Ce créneau chevauche un créneau existant.' }
    }
    console.error('Erreur updateTimetableSlot:', error)
    return { success: false, error: 'Impossible de modifier le créneau.' }
  }

  revalidatePath('/admin/academique/emplois')
  return { success: true, data }
}

// ── Supprimer un créneau ─────────────────────────────────────────────────────
export async function deleteTimetableSlot(slotId: string): Promise<ActionResult> {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Non authentifié' }

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .in('role', ['admin', 'comptable', 'super_admin'])
    .limit(1)
    .maybeSingle()

  if (!roleData?.school_id) {
    return { success: false, error: 'Accès refusé. Privilèges administratifs requis.' }
  }
  try {
    await assertSchoolWritable(supabase, roleData.school_id)
  } catch (err: any) {
    return { success: false, error: err.message }
  }

  const admin = createAdminClient()
  const { error } = await admin
    .from('timetable_slots')
    .delete()
    .eq('id', slotId)
    .eq('school_id', roleData.school_id)

  if (error) {
    console.error('Erreur deleteTimetableSlot:', error)
    return { success: false, error: 'Impossible de supprimer ce créneau.' }
  }

  revalidatePath('/admin/academique/emplois')
  return { success: true }
}
