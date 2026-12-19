import { getAllSchools, getPlatformSettingsForSuperAdmin } from '@/app/actions/super_admin'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { SchoolRowActions } from '@/components/super_admin/SchoolRowActions'
import { WhatsAppQuoteSettingCard } from '@/components/super_admin/WhatsAppQuoteSettingCard'
import { inferPlanDetails } from '@/lib/subscription'

export const dynamic = 'force-dynamic'

export default async function SuperAdminSchools() {
  const [schools, platformSettings] = await Promise.all([
    getAllSchools(),
    getPlatformSettingsForSuperAdmin(),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Écoles (Clients)</h1>
        <p className="text-gray-500">
          Gestion des abonnements, dérogations effectif, tarifs fondateurs et accès des écoles
        </p>
      </div>

      <WhatsAppQuoteSettingCard initialNumber={platformSettings.whatsappNumber} />

      <Card>
        <CardHeader>
          <CardTitle>Liste des écoles inscrites</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-500 uppercase bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3">École</th>
                  <th className="px-4 py-3">Élèves / Limite</th>
                  <th className="px-4 py-3">Plan &amp; Dérogations</th>
                  <th className="px-4 py-3">Échéance</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {schools.map((school: any) => {
                  const subRaw = school.saas_subscriptions
                  const sub = Array.isArray(subRaw) ? subRaw[0] : subRaw
                  const endDate = sub?.current_period_end ? new Date(sub.current_period_end) : null
                  const isTrial = sub?.status === 'trial'
                  const isExpired =
                    !school.is_test_school &&
                    (school.subscription_status === 'suspended' ||
                      (endDate ? endDate < new Date() : school.subscription_status !== 'active'))
                  const canonicalPlanMax = inferPlanDetails(school.subscription_plan || 'starter').maxStudents
                  const effectiveMax = school.is_test_school
                    ? school.student_limit_override ?? 999999
                    : school.student_limit_override ?? canonicalPlanMax

                  return (
                    <tr key={school.id} className="border-b hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {school.name}
                        <div className="text-xs text-gray-500 font-normal">
                          {school.slug} · {school.city || 'N/A'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <span className="font-bold text-slate-900">{school.students_count ?? 0}</span> /{' '}
                        {effectiveMax >= 999999 ? 'Illimité' : effectiveMax}
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="uppercase text-[10px]">
                            {school.subscription_plan === 'starter' ? 'standard' : school.subscription_plan}
                          </Badge>
                          {isTrial && !school.is_test_school && (
                            <Badge className="bg-sky-100 text-sky-800 border-none text-[10px]">
                              Essai 14j
                            </Badge>
                          )}
                          {school.is_test_school && (
                            <Badge className="bg-indigo-100 text-indigo-800 border-none text-[10px]">
                              École Test
                            </Badge>
                          )}
                          {school.student_limit_override && (
                            <Badge className="bg-amber-100 text-amber-800 border-none text-[10px]">
                              Dérog: {school.student_limit_override}
                            </Badge>
                          )}
                          {school.founder_discount_percent > 0 && (
                            <Badge className="bg-emerald-100 text-emerald-800 border-none text-[10px]">
                              Fondateur -{school.founder_discount_percent}%
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {school.is_test_school ? (
                          <span className="text-indigo-700 font-semibold">Préservé (Test)</span>
                        ) : endDate ? (
                          <span className={isExpired ? 'text-red-600 font-semibold' : 'text-gray-600'}>
                            {endDate.toLocaleDateString('fr-FR')} {isExpired && '(Expiré)'}
                          </span>
                        ) : (
                          <span className="text-gray-400">Non définie</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {school.is_test_school || (!isExpired && school.subscription_status === 'active') ? (
                          <Badge className="bg-green-100 text-green-700 hover:bg-green-200 border-none">
                            Actif
                          </Badge>
                        ) : school.subscription_status === 'suspended' ? (
                          <Badge className="bg-red-100 text-red-700 hover:bg-red-200 border-none">
                            Suspendu
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-200 border-none">
                            Expiré
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <SchoolRowActions
                          schoolId={school.id}
                          schoolName={school.name}
                          currentPlan={school.subscription_plan}
                          currentBillingCycle={school.billing_cycle}
                          currentStatus={school.subscription_status}
                          isTestSchool={Boolean(school.is_test_school)}
                          studentLimitOverride={school.student_limit_override ?? null}
                          founderDiscountPercent={school.founder_discount_percent ?? null}
                          founderDiscountExpiresAt={school.founder_discount_expires_at ?? null}
                          overrideNotes={school.override_notes ?? null}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
