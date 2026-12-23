'use client'

import { useRef, useState } from 'react'
import { Download, Loader2, MessageCircle, Printer, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { isCapacitorNative, saveOrSharePdf, triggerPrintOrNotify } from '@/lib/mobile-file-share'

type ReceiptData = {
  receiptNumber: string
  date: string
  studentName: string
  className: string
  paymentMethod: string
  label: string
  amountPaid: number
  remaining: number
  schoolName: string
  schoolLogo?: string
  directorSignature?: string
  schoolStamp?: string
  cashierName: string
}

const STOP_WORDS = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'et', 'l', 'd', 'au', 'aux'])

function getSchoolInitials(schoolName: string): string {
  const words = (schoolName || '')
    .trim()
    .split(/[\s'’-]+/)
    .filter(Boolean)
  const significant = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()))
  const source = significant.length >= 2 ? significant : words
  if (source.length === 0) return 'EC'
  if (source.length === 1) return source[0].slice(0, 2).toUpperCase()
  return `${source[0][0]}${source[1][0]}`.toUpperCase()
}

function formatPdfMoney(n: number): string {
  return Math.round(Number(n || 0))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function ReceiptPrint({ data, onClose }: { data: ReceiptData, onClose: () => void }) {
  const printRef = useRef<HTMLDivElement>(null)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const schoolInitials = getSchoolInitials(data.schoolName)

  const handleExportPdf = async () => {
    if (isExportingPdf) return
    setIsExportingPdf(true)
    try {
      const { jsPDF } = await import('jspdf')
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

      const drawVoucher = (topY: number, isSouche: boolean) => {
        // Cadre extérieur
        doc.setDrawColor(203, 213, 225)
        doc.setLineWidth(0.35)
        doc.roundedRect(14, topY, 182, 122, 2.5, 2.5)

        // Badge initiales école
        doc.setFillColor(236, 253, 245)
        doc.setDrawColor(16, 185, 129)
        doc.roundedRect(20, topY + 7, 15, 15, 2, 2, 'FD')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(11)
        doc.setTextColor(6, 95, 70)
        doc.text(schoolInitials, 27.5, topY + 16.2, { align: 'center' })

        // En-tête école
        doc.setTextColor(15, 23, 42)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(13)
        doc.text((data.schoolName || 'ÉTABLISSEMENT SCOLAIRE').toUpperCase(), 39, topY + 13)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9.5)
        doc.setTextColor(71, 85, 105)
        doc.text(isSouche ? 'Reçu de Paiement (SOUCHE ÉTABLISSEMENT)' : 'Reçu Officiel de Paiement', 39, topY + 19)

        // N° reçu et Date
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(9.5)
        doc.setTextColor(15, 23, 42)
        doc.text(`N° ${data.receiptNumber}`, 190, topY + 13, { align: 'right' })
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(100, 116, 139)
        doc.text(`Date : ${data.date}`, 190, topY + 19, { align: 'right' })

        // Ligne de séparation
        doc.setDrawColor(30, 41, 59)
        doc.setLineWidth(0.5)
        doc.line(20, topY + 26, 190, topY + 26)

        // Bloc Élève & Classe
        doc.setFillColor(248, 250, 252)
        doc.setDrawColor(226, 232, 240)
        doc.setLineWidth(0.25)
        doc.roundedRect(20, topY + 31, 170, 18, 1.5, 1.5, 'FD')

        doc.setFont('helvetica', 'bold')
        doc.setFontSize(7.5)
        doc.setTextColor(100, 116, 139)
        doc.text('ÉLÈVE', 25, topY + 37)
        doc.text('CLASSE', 125, topY + 37)

        doc.setFont('helvetica', 'bold')
        doc.setFontSize(10.5)
        doc.setTextColor(15, 23, 42)
        doc.text(data.studentName || '-', 25, topY + 44)
        doc.text(data.className || '-', 125, topY + 44)

        // Tableau Motif / Montant
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(71, 85, 105)
        doc.text('MOTIF DU VERSEMENT', 20, topY + 58)
        doc.text('MONTANT VERSÉ', 190, topY + 58, { align: 'right' })
        doc.setDrawColor(203, 213, 225)
        doc.line(20, topY + 60.5, 190, topY + 60.5)

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(10)
        doc.setTextColor(15, 23, 42)
        doc.text(data.label || 'Frais de scolarité', 20, topY + 68)
        doc.setFont('helvetica', 'bold')
        doc.text(`${formatPdfMoney(data.amountPaid)} FCFA`, 190, topY + 68, { align: 'right' })
        doc.setDrawColor(241, 245, 249)
        doc.line(20, topY + 72, 190, topY + 72)

        // Résumé Mode & Reste à payer
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(71, 85, 105)
        doc.text('Mode de paiement :', 115, topY + 80)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(15, 23, 42)
        doc.text(String(data.paymentMethod || 'Espèces'), 190, topY + 80, { align: 'right' })

        doc.setFont('helvetica', 'normal')
        doc.setTextColor(71, 85, 105)
        doc.text('Reste à payer :', 115, topY + 87)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(data.remaining > 0 ? 220 : 5, data.remaining > 0 ? 38 : 150, data.remaining > 0 ? 38 : 105)
        doc.text(`${formatPdfMoney(data.remaining)} FCFA`, 190, topY + 87, { align: 'right' })

        // Signatures
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(100, 116, 139)
        doc.text('SIGNATURE PARENT / ÉLÈVE', 45, topY + 100, { align: 'center' })
        doc.text((data.cashierName || 'LA CAISSE').toUpperCase(), 158, topY + 100, { align: 'center' })
        doc.setDrawColor(148, 163, 184)
        doc.line(25, topY + 113, 65, topY + 113)
        doc.line(138, topY + 113, 178, topY + 113)

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(148, 163, 184)
        doc.text('Document généré par Scogestia - ERP Scolaire', 105, topY + 119, { align: 'center' })
      }

      drawVoucher(14, false)

      // Ligne pointillée de découpe
      doc.setDrawColor(148, 163, 184)
      doc.setLineDashPattern([2, 2], 0)
      doc.line(14, 148, 196, 148)
      doc.setLineDashPattern([], 0)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      doc.setTextColor(148, 163, 184)
      doc.text('DÉCOUPER ICI', 105, 146.5, { align: 'center' })

      drawVoucher(156, true)

      const safeNum = (data.receiptNumber || 'recu').replace(/[^a-zA-Z0-9_-]/g, '_')
      const outcome = await saveOrSharePdf(
        doc,
        `Recu_${safeNum}.pdf`,
        `Reçu ${data.receiptNumber} - ${data.studentName}`,
        `Reçu de paiement ${data.receiptNumber} (${formatPdfMoney(data.amountPaid)} FCFA)`,
      )

      if (outcome === 'shared') {
        toast.success('Reçu PDF prêt à être partagé !')
      } else if (outcome === 'downloaded') {
        toast.success('Reçu PDF téléchargé !')
      }
    } catch (err) {
      console.error('Erreur génération PDF reçu:', err)
      toast.error('Impossible de générer le PDF du reçu.')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const handlePrint = () => {
    if (isCapacitorNative()) {
      void handleExportPdf()
      return
    }
    triggerPrintOrNotify((msg) => toast(msg, { icon: '📱' }))
  }

  const handleShareWhatsApp = () => {
    const text = `*${data.schoolName.toUpperCase()} — REÇU DE PAIEMENT*\n\n` +
      `📄 *Reçu N°* : ${data.receiptNumber}\n` +
      `👤 *Élève* : ${data.studentName} (${data.className})\n` +
      `📅 *Date* : ${data.date}\n` +
      `💰 *Montant versé* : ${data.amountPaid.toLocaleString('fr-FR')} FCFA\n` +
      `📌 *Motif* : ${data.label}\n` +
      `💳 *Mode* : ${data.paymentMethod}\n` +
      `⚖️ *Reste à payer* : ${data.remaining.toLocaleString('fr-FR')} FCFA\n\n` +
      `_Ce reçu certifie le versement enregistré. Merci de votre confiance._\n` +
      `*Scogestia ERP Scolaire*`

    const url = `https://wa.me/?text=${encodeURIComponent(text)}`
    if (isCapacitorNative()) {
      window.location.href = url
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const renderReceiptBox = (isSouche: boolean = false) => (
    <div className="relative bg-white print:p-0">
      {/* En-tête du reçu (École) */}
      <div className="flex justify-between items-start border-b-2 border-gray-800 pb-4 mb-4">
        <div className="flex items-center gap-4">
          {data.schoolLogo ? (
            <img src={data.schoolLogo} alt={data.schoolName} className="h-16 w-16 object-contain" />
          ) : (
            <div className="h-14 w-14 bg-emerald-50 border-2 border-emerald-600/30 rounded-xl flex items-center justify-center font-extrabold text-base tracking-tight text-emerald-800 shrink-0">
              {schoolInitials}
            </div>
          )}
          <div>
            <h2 className="text-xl font-black text-gray-900 uppercase tracking-tight">{data.schoolName}</h2>
            <p className="text-xs text-gray-600 font-medium">Reçu de Paiement {isSouche && <span className="text-gray-400 ml-2">(SOUCHE)</span>}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs font-bold text-gray-800">N° {data.receiptNumber}</p>
          <p className="text-xs text-gray-500 mt-1">Date : {data.date}</p>
        </div>
      </div>

      {/* Informations Élève */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mb-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] text-gray-500 uppercase tracking-wider font-semibold mb-1">Élève</p>
            <p className="font-bold text-gray-900 text-sm">{data.studentName}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-500 uppercase tracking-wider font-semibold mb-1">Classe</p>
            <p className="font-bold text-gray-900 text-sm">{data.className}</p>
          </div>
        </div>
      </div>

      {/* Détails du paiement */}
      <table className="w-full mb-4">
        <thead>
          <tr className="border-b border-gray-300">
            <th className="text-left py-1 text-[11px] text-gray-600 font-semibold uppercase">Motif du versement</th>
            <th className="text-right py-1 text-[11px] text-gray-600 font-semibold uppercase">Montant</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-gray-100">
            <td className="py-2 text-sm text-gray-800 font-medium">{data.label}</td>
            <td className="py-2 text-sm text-right font-bold text-gray-900">{data.amountPaid.toLocaleString('fr-FR')} FCFA</td>
          </tr>
        </tbody>
      </table>

      {/* Résumé Financier */}
      <div className="flex justify-end mb-4">
        <div className="w-56 space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-gray-600">Mode de paiement:</span>
            <span className="font-semibold text-gray-900 capitalize">{data.paymentMethod}</span>
          </div>
          <div className="flex justify-between text-xs pt-1 border-t border-gray-200">
            <span className="text-gray-600 font-medium">Reste à payer:</span>
            <span className="font-bold text-red-600">{data.remaining.toLocaleString('fr-FR')} FCFA</span>
          </div>
        </div>
      </div>

      {/* Signatures & Cachet */}
      <div className="flex justify-between items-end mt-8 pt-4">
        <div className="text-center">
          <p className="text-[11px] font-semibold text-gray-500 uppercase mb-6">Signature Parent / Élève</p>
          <div className="w-24 border-b border-gray-400 border-dashed mx-auto"></div>
        </div>

        <div className="text-center relative">
          <p className="text-[11px] font-semibold text-gray-500 uppercase mb-2">{data.cashierName}</p>

          <div className="h-24 w-full flex items-center justify-center gap-2 mx-auto">
            {data.directorSignature && (
              <img src={data.directorSignature} alt="Signature" className="h-full max-w-[120px] object-contain mix-blend-multiply" />
            )}
            {data.schoolStamp && (
              <img src={data.schoolStamp} alt="Cachet" className="h-full max-w-[120px] object-contain mix-blend-multiply" />
            )}
          </div>

          <div className="w-24 border-b border-gray-400 mx-auto mt-2 hidden print:block"></div>
        </div>
      </div>

      <div className="text-center mt-4 text-[10px] text-gray-400 print:block">
        Document généré par Scogestia - ERP Scolaire
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* En-tête de la modale (non imprimable) */}
        <div className="flex justify-between items-center p-4 border-b border-gray-200 bg-gray-50 print:hidden">
          <h3 className="font-bold text-gray-800">Reçu généré avec succès</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-800 p-1 rounded-lg hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Zone imprimable du reçu */}
        <div className="p-6 sm:p-8 overflow-y-auto bg-white print:p-0 print:m-0" ref={printRef} id="printable-receipt">
          {/* Style d'impression injecté */}
          <style dangerouslySetInnerHTML={{
            __html: `
            @media print {
              @page { margin: 15mm; size: A4 portrait; }
              body { 
                visibility: hidden !important; 
                background: white !important;
              }
              #printable-receipt {
                visibility: visible !important;
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
              }
              #printable-receipt * {
                visibility: visible !important;
              }
              .print\\:hidden {
                display: none !important;
              }
            }
          `}} />

          {renderReceiptBox(false)}

          {/* Ligne de découpe */}
          <div className="my-8 relative flex items-center print:my-12">
            <div className="flex-grow border-t-2 border-dashed border-gray-400"></div>
            <span className="mx-4 text-gray-400 text-xs tracking-[0.2em] font-medium uppercase">✂ Découper ici</span>
            <div className="flex-grow border-t-2 border-dashed border-gray-400"></div>
          </div>

          {renderReceiptBox(true)}
        </div>

        {/* Actions (non imprimables) */}
        <div className="p-4 bg-gray-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg flex items-center gap-1.5 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
            title="Envoyer les détails du reçu au parent par WhatsApp"
          >
            <MessageCircle size={16} />
            <span>WhatsApp</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg flex items-center gap-1.5 hover:bg-slate-100 transition-colors disabled:opacity-60 cursor-pointer"
              title="Télécharger ou partager le reçu en PDF"
            >
              {isExportingPdf ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              <span>{isExportingPdf ? 'Préparation…' : 'PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isExportingPdf}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 rounded-lg flex items-center gap-1.5 hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              <Printer size={15} />
              <span>Imprimer</span>
            </button>
            <button 
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
