import { NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { chunkArray } from '@/lib/collections'
import {
  aggregatePaidBySchedule,
  buildReminderPushNotification,
  buildSentReminderSet,
  collectScheduleQueryKeys,
  formatLocalDate,
  remainingOf,
  type ExistingReminderRecord,
  type PaymentRecord,
  type ReminderScheduleRow,
  type ReminderType,
} from '@/lib/payment-reminders'

export const dynamic = 'force-dynamic'

const SCHEDULE_SELECT = `
  id,
  school_id,
  student_id,
  label,
  amount_due,
  due_date,
  student:students!inner(
    parent_phone,
    parent_links:parent_student_links(
      parent_user_id
    )
  )
`

async function fetchSentReminders(
  supabase: SupabaseClient,
  scheduleIds: string[],
): Promise<ExistingReminderRecord[]> {
  const rows: ExistingReminderRecord[] = []
  for (const chunk of chunkArray(scheduleIds, 200)) {
    const { data, error } = await supabase
      .from('payment_reminders')
      .select('due_id, type, status')
      .in('due_id', chunk)
      .eq('status', 'sent')

    if (error) {
      console.error('Erreur chargement payment_reminders:', error.message)
      continue
    }
    rows.push(...((data ?? []) as ExistingReminderRecord[]))
  }
  return rows
}

async function fetchPaymentsForSchedules(
  supabase: SupabaseClient,
  scheduleIds: string[],
): Promise<PaymentRecord[]> {
  const rows: PaymentRecord[] = []
  for (const chunk of chunkArray(scheduleIds, 200)) {
    const [bySchedule, byDue] = await Promise.all([
      supabase.from('payments').select('id, schedule_id, due_id, amount').in('schedule_id', chunk),
      supabase.from('payments').select('id, schedule_id, due_id, amount').in('due_id', chunk),
    ])

    if (bySchedule.error) console.error('Erreur chargement payments (schedule_id):', bySchedule.error.message)
    if (byDue.error) console.error('Erreur chargement payments (due_id):', byDue.error.message)

    if (bySchedule.data) rows.push(...(bySchedule.data as PaymentRecord[]))
    if (byDue.data) rows.push(...(byDue.data as PaymentRecord[]))
  }
  return rows
}

async function dispatchReminderBatch(params: {
  supabase: SupabaseClient
  type: ReminderType
  schedules: ReminderScheduleRow[]
  alreadySentIds: Set<string>
  paidBySchedule: Map<string, number>
}): Promise<{ sentIds: string[]; failedIds: string[] }> {
  const { supabase, type, schedules, alreadySentIds, paidBySchedule } = params

  const notificationsToInsert: Array<{
    school_id: string
    user_id: string
    title: string
    message: string
    type: string
    action_url: string
    is_read: boolean
  }> = []
  const trackedSchedules: Array<{ due_id: string }> = []

  for (const row of schedules) {
    if (alreadySentIds.has(row.id)) continue
    const remaining = remainingOf(row, paidBySchedule)
    if (remaining <= 0 || !row.school_id) continue

    const parentIds = Array.from(
      new Set(
        (row.student?.parent_links ?? [])
          .map((l) => l.parent_user_id)
          .filter((uid): uid is string => Boolean(uid)),
      ),
    )

    if (parentIds.length === 0) continue

    const { title, message } = buildReminderPushNotification(type, remaining, row.label)
    for (const parentUserId of parentIds) {
      notificationsToInsert.push({
        school_id: row.school_id,
        user_id: parentUserId,
        title,
        message,
        type: 'rappel',
        action_url: '/parent/paiements',
        is_read: false,
      })
    }
    trackedSchedules.push({ due_id: row.id })
  }

  if (trackedSchedules.length === 0) {
    return { sentIds: [], failedIds: [] }
  }

  let pushInsertFailed = false
  for (const notifChunk of chunkArray(notificationsToInsert, 200)) {
    const { error } = await supabase.from('notifications').insert(notifChunk)
    if (error) {
      pushInsertFailed = true
      console.error(`Erreur insertion notifications rappel (${type}):`, error.message)
    }
  }

  const reminderRows = trackedSchedules.map((item) => ({
    due_id: item.due_id,
    type,
    status: pushInsertFailed ? ('failed' as const) : ('sent' as const),
  }))

  for (const insertChunk of chunkArray(reminderRows, 200)) {
    const { error } = await supabase.from('payment_reminders').insert(insertChunk)
    if (error) {
      console.error(`Erreur insertion payment_reminders (${type}):`, error.message)
    }
  }

  return {
    sentIds: reminderRows.filter((r) => r.status === 'sent').map((r) => r.due_id),
    failedIds: reminderRows.filter((r) => r.status === 'failed').map((r) => r.due_id),
  }
}

export async function GET(request: Request) {
  try {
    // Sécurité : le cron exige CRON_SECRET (header Bearer, format Vercel Cron, ou ?token=)
    const url = new URL(request.url)
    const provided =
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
      url.searchParams.get('token')

    if (!process.env.CRON_SECRET || provided !== process.env.CRON_SECRET) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: 'Configuration Supabase manquante' }, { status: 500 })
    }

    const supabase = createClient(supabaseUrl, supabaseKey)

    const today = new Date()
    const jPlus3 = new Date(today)
    jPlus3.setDate(today.getDate() + 3)

    // 1. Cibler uniquement les échéances concernées (J-3 + retard) avant tout autre chargement
    const [
      { data: approachingData, error: approachingError },
      { data: overdueData, error: overdueError },
    ] = await Promise.all([
      supabase
        .from('payment_schedules')
        .select(SCHEDULE_SELECT)
        .neq('status', 'paye')
        .eq('due_date', formatLocalDate(jPlus3)),
      supabase
        .from('payment_schedules')
        .select(SCHEDULE_SELECT)
        .neq('status', 'paye')
        .lt('due_date', formatLocalDate(today)),
    ])

    if (approachingError) console.error('Erreur récupération J-3:', approachingError.message)
    if (overdueError) console.error('Erreur récupération overdue:', overdueError.message)

    const approaching = (approachingData ?? []) as unknown as ReminderScheduleRow[]
    const overdue = (overdueData ?? []) as unknown as ReminderScheduleRow[]
    const allSchedules = [...approaching, ...overdue]

    if (allSchedules.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'Aucune échéance à relancer',
        data: {
          stats: {
            'j-3_sent': 0,
            'j-3_failed': 0,
            overdue_sent: 0,
            overdue_failed: 0,
          },
        },
      })
    }

    // 2. Charger uniquement les relances et paiements liés aux échéances ciblées (zéro SMS, 100 % Push/In-App)
    const { scheduleIds } = collectScheduleQueryKeys(allSchedules)
    const [existingReminders, paymentRows] = await Promise.all([
      fetchSentReminders(supabase, scheduleIds),
      fetchPaymentsForSchedules(supabase, scheduleIds),
    ])

    const paidBySchedule = aggregatePaidBySchedule(paymentRows)
    const sentJ3Set = buildSentReminderSet(existingReminders, 'j-3')
    const sentOverdueSet = buildSentReminderSet(existingReminders, 'overdue')

    const [j3Outcome, overdueOutcome] = await Promise.all([
      dispatchReminderBatch({
        supabase,
        type: 'j-3',
        schedules: approaching,
        alreadySentIds: sentJ3Set,
        paidBySchedule,
      }),
      dispatchReminderBatch({
        supabase,
        type: 'overdue',
        schedules: overdue,
        alreadySentIds: sentOverdueSet,
        paidBySchedule,
      }),
    ])

    return NextResponse.json({
      success: true,
      message: 'Relances terminées avec succès',
      data: {
        stats: {
          'j-3_sent': j3Outcome.sentIds.length,
          'j-3_failed': j3Outcome.failedIds.length,
          overdue_sent: overdueOutcome.sentIds.length,
          overdue_failed: overdueOutcome.failedIds.length,
        },
      },
    })
  } catch (error: any) {
    console.error('Erreur API Cron:', error)
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500 },
    )
  }
}
