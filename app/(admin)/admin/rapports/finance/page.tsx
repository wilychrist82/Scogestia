import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { FinanceRapportsManager } from '@/components/admin/rapports/FinanceRapportsManager'
import { DataErrorCard } from '@/components/shared/DataErrorCard'
import { checkAdminFeatureGate } from '@/lib/auth/plan-guard'

export const dynamic = 'force-dynamic'

export default async function FinanceRapportsPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/connexion')

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('school_id')
    .eq('user_id', user.id)
    .limit(1).maybeSingle()

  if (!roleData?.school_id) {
    return <DataErrorCard title="Établissement introuvable" message="Impossible d'identifier votre établissement. Veuillez vous reconnecter ou contacter l'assistance." />
  }

  const schoolId = roleData.school_id

  const featureGate = await checkAdminFeatureGate('advanced_analytics')
  if (featureGate) return featureGate

  // Récupérer tous les paiements
  const { data: payments } = await supabase
    .from('payments')
    .select('amount, paid_at, created_at, payment_method, students (class_id, classes (name))')
    .eq('school_id', schoolId)

  // Agréger par mois
  const paymentsByMonthMap: Record<string, number> = {}
  let totalEnthousiasme = 0 // Total encaissé

  payments?.forEach(p => {
    // Dans Scogestia, toute ligne de paiement enregistrée est un encaissement valide
    const pStatus = (p as any).status
    if (!pStatus || pStatus === 'success' || pStatus === 'completed' || pStatus === 'paye') {
      const amount = Number(p.amount) || 0
      totalEnthousiasme += amount
      const dateStr = (p as any).paid_at || (p as any).created_at || (p as any).payment_date
      const date = dateStr ? new Date(dateStr) : new Date()
      const monthYear = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` // YYYY-MM
      
      if (!paymentsByMonthMap[monthYear]) paymentsByMonthMap[monthYear] = 0
      paymentsByMonthMap[monthYear] += amount
    }
  })

  // Format array for chart
  const months = Object.keys(paymentsByMonthMap).sort()
  const monthlyData = months.map(m => {
    // Format YYYY-MM to MMM YYYY (e.g. Sept 2026)
    const [year, month] = m.split('-')
    const date = new Date(parseInt(year), parseInt(month) - 1, 1)
    const formattedMonth = date.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })
    return {
      month: formattedMonth,
      rawMonth: m,
      amount: paymentsByMonthMap[m]
    }
  })

  // Agréger par classe
  const paymentsByClassMap: Record<string, number> = {}
  payments?.forEach(p => {
    const pStatus = (p as any).status
    if (!pStatus || pStatus === 'success' || pStatus === 'completed' || pStatus === 'paye') {
      const std = Array.isArray(p.students) ? p.students[0] : p.students;
      const cls = std ? (Array.isArray((std as any).classes) ? (std as any).classes[0] : (std as any).classes) : null;
      const className = cls?.name || 'Non assigné';
      if (!paymentsByClassMap[className]) paymentsByClassMap[className] = 0
      paymentsByClassMap[className] += Number(p.amount) || 0
    }
  })

  const classData = Object.keys(paymentsByClassMap).map(className => ({
    name: className,
    amount: paymentsByClassMap[className]
  }))

  return (
    <FinanceRapportsManager 
      monthlyData={monthlyData}
      classData={classData}
      totalCollected={totalEnthousiasme}
    />
  )
}
