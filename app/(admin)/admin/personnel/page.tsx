import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { PersonnelManager } from '@/components/admin/PersonnelManager'
import { DataErrorCard } from '@/components/shared/DataErrorCard'
import { checkAdminFeatureGate } from '@/lib/auth/plan-guard'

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
    .select('school_id, role')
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

  const featureGate = await checkAdminFeatureGate('hr_payroll')
  if (featureGate) return featureGate

  // Fetch all staff members for this school (excluding parents)
  const { data: staffList, error } = await supabase
    .from('user_school_roles')
    .select('id, full_name, role, phone, is_active, user_id')
    .eq('school_id', schoolId)
    .in('role', STAFF_ROLES)
    .order('created_at', { ascending: false })

  if (error) {
    return (
      <DataErrorCard
        title="Erreur de chargement"
        message="Impossible de récupérer la liste du personnel pour le moment. Veuillez rafraîchir la page."
      />
    )
  }

  return <PersonnelManager staffList={staffList || []} />
}
