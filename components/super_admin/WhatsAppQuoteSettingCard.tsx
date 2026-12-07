'use client'

import React, { useState, useTransition } from 'react'
import { MessageCircle, Save, Loader2 } from 'lucide-react'
import { updatePlatformWhatsAppNumber } from '@/app/actions/super_admin'
import toast from 'react-hot-toast'

export function WhatsAppQuoteSettingCard({ initialNumber }: { initialNumber: string }) {
  const [number, setNumber] = useState(initialNumber)
  const [isPending, startTransition] = useTransition()

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await updatePlatformWhatsAppNumber(number)
      if (res?.error) {
        toast.error(res.error)
      } else {
        toast.success('Numéro WhatsApp devis Premium enregistré !')
      }
    })
  }

  return (
    <form
      onSubmit={handleSave}
      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
          <MessageCircle size={18} />
        </div>
        <div>
          <p className="text-sm font-bold text-slate-900">
            Numéro WhatsApp — Demandes de devis Plan Premium
          </p>
          <p className="text-xs text-slate-500">
            Format international sans « + » (ex: 22892102868). Utilisé par le bouton « Demander un devis ».
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="22892102868"
          className="h-9 w-44 rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-emerald-600 outline-none"
        />
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>Enregistrer</span>
        </button>
      </div>
    </form>
  )
}
