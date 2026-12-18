'use client'

import React, { useRef, useState, useTransition } from 'react'
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Users,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { importStaffProfiles } from '@/app/actions/staff'
import {
  exportStaffDirectoryExcel,
  parseStaffExcelWorkbook,
  type ParsedStaffImportRow,
} from '@/lib/staff-profiles'

type Props = {
  isOpen: boolean
  schoolName: string
  onClose: () => void
  onImported: () => void
}

export function ImportStaffModal({ isOpen, schoolName, onClose, onImported }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [parsedRows, setParsedRows] = useState<ParsedStaffImportRow[]>([])
  const [detectedCols, setDetectedCols] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false)
  const [isSaving, startTransition] = useTransition()

  if (!isOpen) return null

  const resetState = () => {
    setFileName('')
    setParsedRows([])
    setDetectedCols([])
    setError(null)
  }

  const handleClose = () => {
    resetState()
    onClose()
  }

  const handleFile = async (file: File) => {
    setError(null)
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!ext || !['xlsx', 'xls', 'csv', 'ods'].includes(ext)) {
      setError('Format non supporté. Veuillez choisir un fichier .xlsx, .xls, .ods ou .csv.')
      return
    }
    try {
      const buf = await file.arrayBuffer()
      const res = parseStaffExcelWorkbook(buf, file.name)
      setFileName(file.name)
      setParsedRows(res.rows)
      setDetectedCols(res.detectedColumns)
    } catch (err: any) {
      setError(err?.message || 'Impossible de lire ce fichier Excel.')
    }
  }

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true)
    try {
      await exportStaffDirectoryExcel({
        staffList: [],
        schoolName,
        templateOnly: true,
      })
    } catch (err: any) {
      toast.error(err?.message || 'Impossible de générer le modèle Excel.')
    } finally {
      setIsDownloadingTemplate(false)
    }
  }

  const handleConfirmImport = () => {
    if (parsedRows.length === 0) return
    setError(null)
    startTransition(async () => {
      const res = await importStaffProfiles(parsedRows)
      if (res.error) {
        setError(res.error)
      } else {
        const parts: string[] = []
        if (res.createdCount) parts.push(`${res.createdCount} créé(s)`)
        if (res.updatedCount) parts.push(`${res.updatedCount} mis à jour`)
        toast.success(`Personnel importé : ${parts.join(' · ') || 'OK'}.`)
        onImported()
        handleClose()
      }
    })
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Importer les dossiers du personnel depuis Excel"
      onClick={handleClose}
    >
      <div
        className="flex w-full max-w-5xl max-h-[90vh] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#312E81] px-6 py-4 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <FileSpreadsheet className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Importer le Personnel depuis Excel
              </h2>
              <p className="text-xs text-indigo-100/85">
                Importez ou mettez à jour en masse : identité, diplômes, prise de service, poste, contacts &amp; banque.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer"
            className="rounded-xl bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs sm:text-sm font-semibold text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Modèle à télécharger */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900">
                Besoin d&apos;un modèle prêt à remplir ?
              </p>
              <p className="text-xs text-slate-600">
                Téléchargez le fichier Excel officiel avec les 21 colonnes (diplômes, catégorie, corps, 1er poste, banque, etc.).
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={isDownloadingTemplate}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-indigo-300 bg-white px-4 text-xs font-bold text-indigo-800 shadow-2xs hover:bg-indigo-50 transition-colors disabled:opacity-50"
            >
              {isDownloadingTemplate ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Télécharger modèle Excel
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv,.ods"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0]
              e.currentTarget.value = ''
              if (f) void handleFile(f)
            }}
          />

          {parsedRows.length === 0 ? (
            <div
              onDragOver={e => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={e => {
                e.preventDefault()
                setIsDragging(false)
                const f = e.dataTransfer.files?.[0]
                if (f) void handleFile(f)
              }}
              onClick={() => fileRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-slate-50'
              }`}
            >
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                <Upload className="h-7 w-7" />
              </div>
              <p className="text-sm font-extrabold text-slate-900">
                Cliquez pour sélectionner ou glissez-déposez votre fichier Excel
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Formats acceptés : .xlsx, .xls, .ods, .csv
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    {fileName} — {parsedRows.length} membre(s) détecté(s) · {detectedCols.length} colonne(s) reconnue(s)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetState}
                  className="text-xs font-bold text-slate-700 hover:text-slate-950 underline"
                >
                  Changer de fichier
                </button>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 max-h-[340px]">
                <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">N°</th>
                      <th className="px-3 py-2.5">Nom &amp; Prénom</th>
                      <th className="px-3 py-2.5">Sexe</th>
                      <th className="px-3 py-2.5">Matricule</th>
                      <th className="px-3 py-2.5">Fonction / Classe</th>
                      <th className="px-3 py-2.5">Diplômes (Acad / Prof)</th>
                      <th className="px-3 py-2.5">1er / Poste actuel</th>
                      <th className="px-3 py-2.5">Téléphone &amp; Banque</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((row, idx) => (
                      <tr key={`${row.rowIndex}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-semibold text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {row.full_name}
                          {row.date_of_birth && (
                            <div className="text-[10.5px] font-normal text-slate-500">
                              Né(e) : {row.date_of_birth}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-semibold">{row.gender || '—'}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{row.matricule || '—'}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800">
                            {row.job_function || '—'}
                            {row.corps ? ` • Corps ${row.corps}` : ''}
                          </div>
                          {row.assigned_class && (
                            <div className="text-[10.5px] text-indigo-700 font-semibold">
                              Classe : {row.assigned_class}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div>
                            {row.academic_diploma || '—'}
                            {row.academic_diploma_year ? ` (${row.academic_diploma_year})` : ''}
                            {row.category ? ` • Cat. ${row.category}` : ''}
                          </div>
                          <div className="text-slate-500">
                            {row.professional_diploma || '—'}
                            {row.professional_diploma_year ? ` (${row.professional_diploma_year})` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div>{row.first_post || '—'}{row.first_post_year ? ` (${row.first_post_year})` : ''}</div>
                          <div className="text-slate-500">{row.current_post || '—'}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold">{row.phone || '—'}</div>
                          <div className="text-slate-500">
                            {[row.bank_name, row.bank_account_number].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Users className="h-4 w-4 text-indigo-600" />
            <span>Les membres déjà enregistrés sont mis à jour automatiquement (sans doublon).</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSaving}
              className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={parsedRows.length === 0 || isSaving}
              onClick={handleConfirmImport}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSaving ? 'Importation...' : `Importer (${parsedRows.length} membre${parsedRows.length > 1 ? 's' : ''})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
