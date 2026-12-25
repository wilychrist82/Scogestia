'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FileSpreadsheet, FileText, Printer, Download, Loader2, ChevronDown } from 'lucide-react'
import toast from 'react-hot-toast'
import { isCapacitorNative, saveOrShareBlob, saveOrSharePdf, triggerPrintOrNotify } from '@/lib/mobile-file-share'

type Props = {
  data: any[]
  filename: string
  headers?: { key: string; label: string }[]
  /** Titre affiché dans les exports */
  title?: string
}

export function ExportButtons({ data, filename, headers, title }: Props) {
  const [loading, setLoading] = useState<'csv' | 'excel' | 'print' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const isEmpty = !data || data.length === 0

  // ── CSV ───────────────────────────────────────────────────────────────────
  const exportCSV = async () => {
    if (isEmpty) return
    setLoading('csv')
    try {
      const keys = headers ? headers.map(h => h.key) : Object.keys(data[0])
      const columnLabels = headers ? headers.map(h => h.label) : keys
      let csvContent = columnLabels.join(';') + '\n'
      data.forEach(row => {
        const rowData = keys.map(key => {
          let cellData = row[key]
          if (cellData === null || cellData === undefined) cellData = ''
          return `"${String(cellData).replace(/"/g, '""')}"`
        })
        csvContent += rowData.join(';') + '\n'
      })
      const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], { type: 'text/csv;charset=utf-8;' })
      await saveOrShareBlob({ blob, filename: `${filename}_${today()}.csv`, title: title ?? filename })
    } finally {
      setLoading(null)
      setMenuOpen(false)
    }
  }

  // ── Excel ─────────────────────────────────────────────────────────────────
  const exportExcel = async () => {
    if (isEmpty) return
    setLoading('excel')
    try {
      const { downloadAoaExcel } = await import('@/lib/excel-export-utils')
      const keys = headers ? headers.map(h => h.key) : Object.keys(data[0])
      const columnLabels = headers ? headers.map(h => h.label) : keys

      const rows = [
        columnLabels,
        ...data.map(row => keys.map(k => {
          const v = row[k]
          return v === null || v === undefined ? '' : v
        }))
      ]

      await downloadAoaExcel({
        sheetName: title || filename,
        fileName: `${filename}_${today()}.xlsx`,
        rows,
        colWidths: columnLabels.map(() => 22),
        headerRowIndex: 1,
      })
    } catch (err) {
      console.error('[Excel Export Error]', err)
    } finally {
      setLoading(null)
      setMenuOpen(false)
    }
  }

  // ── Print / PDF ───────────────────────────────────────────────────────────
  const exportTablePdf = async () => {
    if (isEmpty) return
    setLoading('print')
    try {
      const { jsPDF } = await import('jspdf')
      const keys = headers ? headers.map(h => h.key) : Object.keys(data[0])
      const columnLabels = headers ? headers.map(h => h.label) : keys
      const isWide = columnLabels.length > 5
      const doc = new jsPDF({
        orientation: isWide ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
      })

      const pageW = doc.internal.pageSize.getWidth()
      const pageH = doc.internal.pageSize.getHeight()
      const marginX = 12
      const usableW = pageW - marginX * 2
      const colW = usableW / Math.max(1, columnLabels.length)

      const drawHeader = (startY: number) => {
        doc.setFillColor(15, 23, 42)
        doc.rect(marginX, startY, usableW, 8, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(255, 255, 255)
        columnLabels.forEach((lbl, idx) => {
          const clipped = String(lbl || '').slice(0, 22)
          doc.text(clipped, marginX + idx * colW + 2, startY + 5.3)
        })
        return startY + 8
      }

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(13)
      doc.setTextColor(15, 23, 42)
      doc.text(String(title || filename), marginX, 15)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(100, 116, 139)
      doc.text(`Exporté le ${today()} · ${data.length} ligne(s)`, marginX, 20.5)

      let y = drawHeader(25)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)

      data.forEach((row, rIdx) => {
        if (y + 7 > pageH - 12) {
          doc.addPage()
          y = drawHeader(14)
          doc.setFont('helvetica', 'normal')
          doc.setFontSize(8)
        }
        if (rIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252)
          doc.rect(marginX, y, usableW, 6.8, 'F')
        }
        doc.setTextColor(30, 41, 59)
        keys.forEach((k, cIdx) => {
          const rawVal = row[k]
          const val = rawVal === null || rawVal === undefined ? '' : String(rawVal)
          doc.text(val.slice(0, 26), marginX + cIdx * colW + 2, y + 4.6)
        })
        doc.setDrawColor(226, 232, 240)
        doc.line(marginX, y + 6.8, marginX + usableW, y + 6.8)
        y += 6.8
      })

      await saveOrSharePdf(doc, `${filename}_${today()}.pdf`, title ?? filename)
    } catch (err) {
      console.error('[PDF Export Error]', err)
      toast.error('Impossible de générer le PDF.')
    } finally {
      setLoading(null)
      setMenuOpen(false)
    }
  }

  const handlePrint = () => {
    if (isCapacitorNative()) {
      void exportTablePdf()
      return
    }
    setLoading('print')
    setTimeout(() => {
      triggerPrintOrNotify((msg) => toast(msg, { icon: '📱' }))
      setLoading(null)
      setMenuOpen(false)
    }, 150)
  }

  return (
    <div className="relative print:hidden">
      {/* Main export button */}
      <div className="flex items-center gap-0">
        {/* Primary action: Excel */}
        <button
          onClick={exportExcel}
          disabled={isEmpty || loading !== null}
          className="group flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-l-xl transition-all duration-300 disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            background: isEmpty ? 'rgba(0,0,0,0.04)' : 'linear-gradient(135deg,#217346,#1a5c38)',
            color: isEmpty ? 'var(--color-on-surface-variant)' : '#ffffff',
            boxShadow: isEmpty ? 'none' : '0 2px 12px rgba(33,115,70,0.3)',
          }}
        >
          {loading === 'excel' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-4 h-4" />
          )}
          Excel
        </button>

        {/* Divider */}
        <div
          className="w-px self-stretch"
          style={{ background: 'rgba(255,255,255,0.2)' }}
        />

        {/* Dropdown trigger */}
        <button
          onClick={() => setMenuOpen(v => !v)}
          disabled={isEmpty || loading !== null}
          className="flex items-center px-2 py-2 text-sm rounded-r-xl transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
          style={{
            background: isEmpty ? 'rgba(0,0,0,0.04)' : 'linear-gradient(135deg,#217346,#1a5c38)',
            color: isEmpty ? 'var(--color-on-surface-variant)' : '#ffffff',
            boxShadow: isEmpty ? 'none' : '0 2px 12px rgba(33,115,70,0.3)',
          }}
        >
          <ChevronDown
            className="w-4 h-4 transition-transform duration-200"
            style={{ transform: menuOpen ? 'rotate(180deg)' : 'none' }}
          />
        </button>
      </div>

      {/* Dropdown menu */}
      <AnimatePresence>
        {menuOpen && (
          <>
            {/* Backdrop */}
            <div
              className="fixed inset-0 z-40"
              onClick={() => setMenuOpen(false)}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -4 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              className="absolute right-0 top-[calc(100%+6px)] z-50 min-w-[180px]"
            >
              {/* Outer bezel */}
              <div
                className="rounded-xl p-0.5 shadow-2xl"
                style={{
                  background: 'linear-gradient(135deg,rgba(255,255,255,0.15),rgba(255,255,255,0.05))',
                }}
              >
                {/* Inner */}
                <div
                  className="rounded-[10px] overflow-hidden"
                  style={{
                    background: 'linear-gradient(160deg,#0f1823,#0b0f19)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <ExportMenuItem
                    icon={<FileText className="w-4 h-4 text-blue-400" />}
                    label="Exporter CSV"
                    sublabel="Séparateur point-virgule, UTF-8"
                    loading={loading === 'csv'}
                    onClick={exportCSV}
                  />
                  <ExportMenuItem
                    icon={<FileSpreadsheet className="w-4 h-4 text-green-400" />}
                    label="Exporter Excel"
                    sublabel="Format .xlsx compatible Office"
                    loading={loading === 'excel'}
                    onClick={exportExcel}
                  />
                  <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />
                  <ExportMenuItem
                    icon={<Printer className="w-4 h-4 text-slate-400" />}
                    label="Imprimer / PDF"
                    sublabel="Via la boîte de dialogue système"
                    loading={loading === 'print'}
                    onClick={handlePrint}
                  />
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Helper ────────────────────────────────────────────────────────────────────
function ExportMenuItem({
  icon, label, sublabel, loading, onClick,
}: {
  icon: React.ReactNode
  label: string
  sublabel: string
  loading: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="w-full flex items-center gap-3 px-4 py-3 text-left group transition-all duration-200 hover:bg-white/5 disabled:opacity-50"
    >
      <span className="flex-shrink-0">
        {loading ? <Loader2 className="w-4 h-4 animate-spin text-emerald-400" /> : icon}
      </span>
      <div>
        <p className="text-xs font-semibold text-white">{label}</p>
        <p className="text-[10px] text-slate-500">{sublabel}</p>
      </div>
      <Download className="w-3 h-3 ml-auto text-slate-600 group-hover:text-emerald-400 transition-colors" />
    </button>
  )
}

function today() {
  return new Date().toISOString().split('T')[0]
}
