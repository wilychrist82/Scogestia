'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts"

export type MonthlyRevenuePoint = {
  name: string
  total: number
}

export function MRRChart({ data }: { data: MonthlyRevenuePoint[] }) {
  const hasRevenue = data.some((d) => d.total > 0)

  return (
    <Card className="col-span-4">
      <CardHeader>
        <CardTitle>Revenus SaaS encaissés (12 derniers mois)</CardTitle>
        <CardDescription>
          Encaissements mensuels confirmés via Chariow pour les abonnements des écoles (en FCFA).
        </CardDescription>
      </CardHeader>
      <CardContent className="pl-2">
        {!hasRevenue ? (
          <div className="h-[350px] flex flex-col items-center justify-center text-center px-6 text-slate-500">
            <p className="text-sm font-semibold text-slate-700">Aucun paiement confirmé sur les 12 derniers mois</p>
            <p className="text-xs text-slate-400 mt-1">
              Les encaissements Chariow validés apparaîtront automatiquement mois par mois ici.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
              <XAxis
                dataKey="name"
                stroke="#888888"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#888888"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => `${value / 1000}k`}
              />
              <Tooltip
                formatter={(value) => [`${Number(value ?? 0).toLocaleString('fr-FR')} FCFA`, 'Encaissé']}
                cursor={{ fill: '#f8fafc' }}
                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
              />
              <Bar
                dataKey="total"
                fill="var(--color-primary)"
                radius={[4, 4, 0, 0]}
                animationDuration={1500}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  )
}
