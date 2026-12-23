'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { isCapacitorNative } from '@/lib/mobile-file-share'
import {
  SchoolIdCardTogoPreview,
  TOGO_CARD_DESIGN_WIDTH,
} from '@/components/admin/SchoolIdCardTogoPreview'
import {
  SchoolIdCardClassicPreview,
  CLASSIC_CARD_DESIGN_WIDTH,
} from '@/components/admin/SchoolIdCardClassicPreview'
import {
  SchoolIdCardRibbon,
  type PalettePresetId,
  type PreflightSummary,
  type StudioRibbonTab,
  type StudioViewMode,
} from '@/components/admin/SchoolIdCardRibbon'
import {
  IdCardPrintPages,
  SchoolIdCardPrintSheetPreview,
  buildPaperPages,
  type PaperLayout,
  type PaperZoom,
} from '@/components/admin/SchoolIdCardPrintSheetPreview'
import {
  buildStudentQrPayload,
  FALLBACK_TOGO_TYPOGRAPHY,
  sanitizeIeppText,
  TOGO_DEFAULT_ZONE_COLORS,
  type CardTemplateId,
} from '@/lib/pdf/togo-iepp-card'

function syncColorsForTemplate(
  tpl: CardTemplateId,
  prev: CardTypographyConfig
): CardTypographyConfig {
  const baseExam = prev.examCenter || FALLBACK_TOGO_TYPOGRAPHY.examCenter!
  const baseMatricule = prev.studentMatricule || FALLBACK_TOGO_TYPOGRAPHY.studentMatricule!
  const baseClass = prev.studentClass || FALLBACK_TOGO_TYPOGRAPHY.studentClass!
  if (tpl === 'togo_iepp') {
    const needsPaletteUpgrade = (prev.togoPaletteVersion || 0) < 2
    const isClassicSchoolRed = prev.schoolName.color.toUpperCase() === '#B41218'
    const isClassicOrOldFooter =
      prev.footerInfo.color.toUpperCase() === '#A5181C' ||
      prev.footerInfo.color.toUpperCase() === '#0E1B52'
    return {
      ...prev,
      togoPaletteVersion: 2,
      schoolName:
        isClassicSchoolRed || needsPaletteUpgrade
          ? { ...prev.schoolName, color: TOGO_DEFAULT_ZONE_COLORS.schoolName }
          : prev.schoolName,
      headerOfficial:
        prev.headerOfficial.color.toUpperCase() === '#0F1D5F'
          ? { ...prev.headerOfficial, uppercase: true, color: TOGO_DEFAULT_ZONE_COLORS.headerOfficial }
          : prev.headerOfficial,
      examCenter: baseExam,
      bannerTitle:
        prev.bannerTitle.color.toUpperCase() === '#122AB9' || needsPaletteUpgrade
          ? {
              ...prev.bannerTitle,
              italic: false,
              underline: false,
              color: TOGO_DEFAULT_ZONE_COLORS.bannerTitle,
            }
          : prev.bannerTitle,
      studentMatricule: needsPaletteUpgrade
        ? { ...baseMatricule, color: TOGO_DEFAULT_ZONE_COLORS.studentMatricule }
        : baseMatricule,
      studentName:
        prev.studentName.color.toUpperCase() === '#99121C' ||
        prev.studentName.color.toUpperCase() === '#0E1B52' ||
        needsPaletteUpgrade
          ? { ...prev.studentName, color: TOGO_DEFAULT_ZONE_COLORS.studentName }
          : prev.studentName,
      studentDetails: needsPaletteUpgrade
        ? { ...prev.studentDetails, color: TOGO_DEFAULT_ZONE_COLORS.studentDetails }
        : { ...prev.studentDetails, color: prev.studentDetails.color || '#0F172A' },
      studentClass: needsPaletteUpgrade
        ? { ...baseClass, color: TOGO_DEFAULT_ZONE_COLORS.studentClass }
        : baseClass,
      footerInfo:
        isClassicOrOldFooter || needsPaletteUpgrade
          ? { ...prev.footerInfo, italic: false, color: TOGO_DEFAULT_ZONE_COLORS.footerInfo }
          : prev.footerInfo,
    }
  }
  return {
    ...prev,
    schoolName:
      prev.schoolName.color.toUpperCase() === TOGO_DEFAULT_ZONE_COLORS.schoolName
        ? { ...prev.schoolName, color: '#B41218' }
        : prev.schoolName,
    headerOfficial:
      prev.headerOfficial.color.toUpperCase() === TOGO_DEFAULT_ZONE_COLORS.headerOfficial
        ? { ...prev.headerOfficial, uppercase: false, color: '#0F1D5F' }
        : prev.headerOfficial,
    bannerTitle:
      prev.bannerTitle.color.toUpperCase() === TOGO_DEFAULT_ZONE_COLORS.bannerTitle
        ? { ...prev.bannerTitle, italic: true, underline: true, color: '#122AB9' }
        : prev.bannerTitle,
    studentName:
      prev.studentName.color.toUpperCase() === TOGO_DEFAULT_ZONE_COLORS.studentName ||
      prev.studentName.color.toUpperCase() === '#0E1B52'
        ? { ...prev.studentName, color: '#99121C' }
        : prev.studentName,
    footerInfo:
      prev.footerInfo.color.toUpperCase() === TOGO_DEFAULT_ZONE_COLORS.footerInfo ||
      prev.footerInfo.color.toUpperCase() === '#0E1B52'
        ? { ...prev.footerInfo, italic: true, color: '#A5181C' }
        : prev.footerInfo,
  }
}
import {
  X,
  Camera,
  Loader2,
  IdCard,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Search,
  Printer,
  CheckSquare,
  Square,
  Save,
  Building2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Upload,
  Trash2,
  Stamp,
  PenTool,
  Image as ImageIcon,
  Layers,
  Palette,
  Type,
  Bold,
  Italic,
  Underline,
  RotateCcw,
  Minus,
  Plus,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import toast from 'react-hot-toast'
import {
  generateClassStudentIdCardsPDF,
  StudentDocumentData,
  CardTypographyConfig,
  CardZoneTextStyle,
  CardFontFamily,
  DEFAULT_CARD_TYPOGRAPHY,
} from '@/lib/pdf/student-documents'
import { updateSchoolAssetUrl } from '@/app/actions/parametres'

/**
 * Traite n'importe quelle capture ou image (66 Ko, 90 Ko, jusqu'à 15 Mo) de Cachet, Signature ou Logo :
 * - Supprime automatiquement le fond blanc papier sur les captures de cachet/signature
 * - Recadre automatiquement les marges vides autour du cachet/signature pour qu'il soit bien grand et lisible
 * - Retourne immédiatement un DataURL PNG haute netteté + un Blob PNG léger prêt à sauvegarder
 */
async function processAssetImageFile(
  file: File,
  type: 'logo' | 'stamp' | 'signature'
): Promise<{ dataUrl: string; blob: Blob }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image'))
    reader.readAsDataURL(file)
  })

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const maxDim = 650
        let w = img.naturalWidth || 300
        let h = img.naturalHeight || 300
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h)
          w = Math.max(1, Math.round(w * ratio))
          h = Math.max(1, Math.round(h * ratio))
        }

        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, blob: file })
          return
        }

        ctx.drawImage(img, 0, 0, w, h)

        // Pour un cachet ou une signature (souvent importé depuis une capture d'écran sur fond blanc/gris clair) :
        // on rend le fond blanc transparent et on recadre au plus près du dessin !
        if (type === 'stamp' || type === 'signature') {
          const imgData = ctx.getImageData(0, 0, w, h)
          const d = imgData.data
          let minX = w
          let minY = h
          let maxX = 0
          let maxY = 0
          let foundInk = false

          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const idx = (y * w + x) * 4
              const r = d[idx]
              const g = d[idx + 1]
              const b = d[idx + 2]
              const a = d[idx + 3]

              // Si le pixel est blanc ou gris très clair (fond papier d'une capture)
              if (a > 0 && r > 234 && g > 234 && b > 234) {
                d[idx + 3] = 0
              } else if (a > 25) {
                foundInk = true
                if (x < minX) minX = x
                if (y < minY) minY = y
                if (x > maxX) maxX = x
                if (y > maxY) maxY = y
              }
            }
          }

          ctx.putImageData(imgData, 0, 0)

          if (foundInk && maxX > minX && maxY > minY) {
            const pad = 6
            const cropX = Math.max(0, minX - pad)
            const cropY = Math.max(0, minY - pad)
            const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2)
            const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2)

            const croppedCanvas = document.createElement('canvas')
            croppedCanvas.width = cropW
            croppedCanvas.height = cropH
            const croppedCtx = croppedCanvas.getContext('2d')
            if (croppedCtx) {
              croppedCtx.drawImage(
                canvas,
                cropX,
                cropY,
                cropW,
                cropH,
                0,
                0,
                cropW,
                cropH
              )
              const finalDataUrl = croppedCanvas.toDataURL('image/png')
              croppedCanvas.toBlob((b) => {
                resolve({ dataUrl: finalDataUrl, blob: b || file })
              }, 'image/png')
              return
            }
          }
        }

        const finalDataUrl = canvas.toDataURL('image/png')
        canvas.toBlob((b) => {
          resolve({ dataUrl: finalDataUrl, blob: b || file })
        }, 'image/png')
      } catch {
        resolve({ dataUrl: rawDataUrl, blob: file })
      }
    }
    img.onerror = () => resolve({ dataUrl: rawDataUrl, blob: file })
    img.src = rawDataUrl
  })
}

export type StudioStudentItem = {
  id: string
  matricule: string
  first_name: string
  last_name: string
  gender: string | null
  date_of_birth: string | null
  birth_place?: string | null
  blood_group?: string | null
  address?: string | null
  parent_phone?: string | null
  avatar_url?: string | null
}

type SchoolMeta = {
  id?: string | null
  name?: string | null
  city?: string | null
  phone?: string | null
  email?: string | null
  current_academic_year?: string | null
  director_name?: string | null
  logo_url?: string | null
  stamp_url?: string | null
  signature_url?: string | null
}

type Props = {
  isOpen: boolean
  onClose?: () => void
  className: string
  classLevel?: string | null
  academicYear?: string | null
  students: StudioStudentItem[]
  initialActiveStudentId?: string | null
  onActiveStudentChange?: (studentId: string) => void
  schoolInfo?: SchoolMeta | null
  onStudentsUpdated?: () => void
  mode?: 'modal' | 'embedded'
}

const STORAGE_KEY = 'scogestia_idcard_studio_config_v3'

type TypographyZoneKey =
  | 'schoolName'
  | 'headerOfficial'
  | 'examCenter'
  | 'bannerTitle'
  | 'studentMatricule'
  | 'studentName'
  | 'studentDetails'
  | 'studentClass'
  | 'footerInfo'

const TYPOGRAPHY_ZONE_TABS: { key: TypographyZoneKey; label: string; basePt: number }[] = [
  { key: 'schoolName', label: "Nom de l'École", basePt: 9.5 },
  { key: 'headerOfficial', label: 'En-tête (MEPST, IEPP...)', basePt: 6.8 },
  { key: 'examCenter', label: "Centre d'Écrit", basePt: 6.4 },
  { key: 'bannerTitle', label: 'Titre Bandeau', basePt: 7.1 },
  { key: 'studentMatricule', label: 'Matricule', basePt: 6.6 },
  { key: 'studentName', label: 'Nom & Prénoms Élève', basePt: 7.8 },
  { key: 'studentDetails', label: 'Date, Lieu & Sexe', basePt: 7.5 },
  { key: 'studentClass', label: 'Classe', basePt: 6.8 },
  { key: 'footerInfo', label: 'Année & Directeur', basePt: 7.6 },
]

const FONT_FAMILY_OPTIONS: { value: CardFontFamily; label: string; cssFont: string }[] = [
  { value: 'times', label: 'Times New Roman (Officiel)', cssFont: '"Times New Roman", Times, serif' },
  { value: 'georgia', label: 'Georgia (Prestige)', cssFont: 'Georgia, Cambria, serif' },
  { value: 'palatino', label: 'Palatino (Élégant)', cssFont: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { value: 'helvetica', label: 'Arial / Helvetica (Moderne)', cssFont: 'Arial, Helvetica, sans-serif' },
  { value: 'verdana', label: 'Verdana (Large & Lisible)', cssFont: 'Verdana, Geneva, sans-serif' },
  { value: 'courier', label: 'Courier (Administratif)', cssFont: '"Courier New", Courier, monospace' },
]

const QUICK_COLOR_PALETTE = [
  { hex: '#006B38', name: 'Vert Impérial' },
  { hex: '#0F172A', name: 'Noir Officiel' },
  { hex: '#FFFFFF', name: 'Blanc Pur' },
  { hex: '#B41218', name: 'Rouge École' },
  { hex: '#99121C', name: 'Bordeaux Élève' },
  { hex: '#122AB9', name: 'Bleu Royal' },
  { hex: '#0F1D5F', name: 'Bleu Marine' },
  { hex: '#007A33', name: 'Vert Togo' },
  { hex: '#D94619', name: 'Orange Officiel' },
  { hex: '#B45309', name: 'Or Foncé' },
  { hex: '#4338CA', name: 'Indigo' },
]

const BANNER_BG_PALETTE = [
  { hex: '#FDE0C6', name: 'Pêche Officiel' },
  { hex: '#DBEAFE', name: 'Bleu Clair' },
  { hex: '#DCFCE7', name: 'Vert Clair' },
  { hex: '#FEF3C7', name: 'Or Clair' },
  { hex: '#FCE7F3', name: 'Rose Clair' },
  { hex: '#FFFFFF', name: 'Blanc Pur' },
]

function getZoneCssStyle(
  zone: CardZoneTextStyle,
  basePx: number,
  overrideColor?: string
): React.CSSProperties {
  const fontObj =
    FONT_FAMILY_OPTIONS.find((f) => f.value === zone.fontFamily) || FONT_FAMILY_OPTIONS[0]
  const scale = Math.max(0.65, Math.min(1.6, zone.sizeScale || 1))
  return {
    fontFamily: fontObj.cssFont,
    fontSize: `${(basePx * scale).toFixed(1)}px`,
    fontWeight: zone.bold ? 900 : 400,
    fontStyle: zone.italic ? 'italic' : 'normal',
    textDecoration: zone.underline ? 'underline' : 'none',
    textTransform: zone.uppercase ? 'uppercase' : 'none',
    color: overrideColor || zone.color,
  }
}

export type CardThemeOption = {
  id: string
  name: string
  url: string | null
}

const DEFAULT_CARD_THEMES: CardThemeOption[] = [
  {
    id: 'classic',
    name: 'Classique Officiel (Sans image de fond)',
    url: null,
  },
  {
    id: 'theme-1',
    name: 'Thème 1 — Horizon Bleu Urbain',
    url: '/card-themes/theme-1-horizon-bleu.jpg',
  },
  {
    id: 'theme-2',
    name: 'Thème 2 — Prestige Rouge & Or',
    url: '/card-themes/theme-2-prestige-rouge-or.jpg',
  },
  {
    id: 'theme-3',
    name: 'Thème 3 — Royal Bleu & Or',
    url: '/card-themes/theme-3-royal-bleu-or.jpg',
  },
  {
    id: 'theme-4',
    name: 'Thème 4 — Institutionnel Marine & Or',
    url: '/card-themes/theme-4-marine-or.jpg',
  },
  {
    id: 'theme-5',
    name: 'Thème 5 — Azur Cristallin',
    url: '/card-themes/theme-5-azur-cristal.jpg',
  },
  {
    id: 'theme-6',
    name: 'Thème 6 — Floral Saphir & Or',
    url: '/card-themes/theme-6-floral-saphir-or.jpg',
  },
  {
    id: 'theme-7',
    name: 'Thème 7 — Rubans Rouge & Marine',
    url: '/card-themes/theme-7-rubans-rouge-marine.jpg',
  },
  {
    id: 'theme-8',
    name: "Thème 8 — Ruban d'Or & Bleu Royal",
    url: '/card-themes/theme-8-ruban-or-bleu.jpg',
  },
  {
    id: 'theme-9',
    name: 'Thème 9 — Cadre Impérial Marine & Or',
    url: '/card-themes/theme-9-cadre-imperial.jpg',
  },
  {
    id: 'theme-10',
    name: 'Thème 10 — Royal Fleur de Lys & Or',
    url: '/card-themes/theme-10-fleur-de-lys-or.jpg',
  },
  {
    id: 'theme-11',
    name: 'Thème 11 — Futuriste Azur & Croissance',
    url: '/card-themes/theme-11-futuriste-azur.jpg',
  },
  {
    id: 'theme-12',
    name: "Thème 12 — Médaille d'Or & Bleu Nuit",
    url: '/card-themes/theme-12-medaille-or-marine.jpg',
  },
  {
    id: 'theme-13',
    name: 'Thème 13 — Cadre Turquoise & Marine',
    url: '/card-themes/theme-13-cadre-turquoise-marine.jpg',
  },
  {
    id: 'theme-14',
    name: 'Thème 14 — Géométrique Bleu & Orange',
    url: '/card-themes/theme-14-geometrique-bleu-orange.jpg',
  },
  {
    id: 'theme-15',
    name: 'Thème 15 — Tech Institutionnel Bleu & Or',
    url: '/card-themes/theme-15-tech-bleu-or.jpg',
  },
]

const MONTHS_FR = [
  { value: '01', label: '01 - Janvier' },
  { value: '02', label: '02 - Février' },
  { value: '03', label: '03 - Mars' },
  { value: '04', label: '04 - Avril' },
  { value: '05', label: '05 - Mai' },
  { value: '06', label: '06 - Juin' },
  { value: '07', label: '07 - Juillet' },
  { value: '08', label: '08 - Août' },
  { value: '09', label: '09 - Septembre' },
  { value: '10', label: '10 - Octobre' },
  { value: '11', label: '11 - Novembre' },
  { value: '12', label: '12 - Décembre' },
]

const DAYS_LIST = Array.from({ length: 31 }, (_, i) =>
  String(i + 1).padStart(2, '0')
)

const CURRENT_YEAR = new Date().getFullYear()
const YEARS_LIST = Array.from({ length: 40 }, (_, i) =>
  String(CURRENT_YEAR - 2 - i)
)

/**
 * Sélecteur de Date de Naissance intuitif à 3 menus (Jour / Mois / Année)
 */
function BirthDateSelect({
  value,
  onChange,
  compact = false,
}: {
  value: string | null | undefined
  onChange: (isoDate: string) => void
  compact?: boolean
}) {
  const clean = (value || '').slice(0, 10)
  const parts = clean.split('-')
  const yearVal = parts[0]?.length === 4 ? parts[0] : ''
  const monthVal = parts[1]?.length === 2 ? parts[1] : ''
  const dayVal = parts[2]?.length === 2 ? parts[2] : ''

  const handlePartChange = (part: 'day' | 'month' | 'year', newVal: string) => {
    const y = part === 'year' ? newVal : yearVal || '2012'
    const m = part === 'month' ? newVal : monthVal || '01'
    const d = part === 'day' ? newVal : dayVal || '01'
    if (!newVal && !yearVal && !monthVal && !dayVal) {
      onChange('')
      return
    }
    onChange(`${y}-${m}-${d}`)
  }

  const selectClass = compact
    ? 'rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-bold text-slate-800 focus:border-blue-700 outline-none'
    : 'rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 focus:border-blue-700 outline-none'

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={dayVal}
        onChange={(e) => handlePartChange('day', e.target.value)}
        className={selectClass}
        title="Jour de naissance"
      >
        <option value="">Jour</option>
        {DAYS_LIST.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <select
        value={monthVal}
        onChange={(e) => handlePartChange('month', e.target.value)}
        className={selectClass}
        title="Mois de naissance"
      >
        <option value="">Mois</option>
        {MONTHS_FR.map((m) => (
          <option key={m.value} value={m.value}>
            {compact ? m.value : m.label}
          </option>
        ))}
      </select>

      <select
        value={yearVal}
        onChange={(e) => handlePartChange('year', e.target.value)}
        className={selectClass}
        title="Année de naissance"
      >
        <option value="">Année</option>
        {YEARS_LIST.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  )
}

/**
 * Tri alphabétique strict par Nom puis Prénoms
 */
function sortStudentsAlphabetically(list: StudioStudentItem[]): StudioStudentItem[] {
  return [...list].sort((a, b) => {
    const lastCmp = (a.last_name || '').localeCompare(b.last_name || '', 'fr', {
      sensitivity: 'base',
    })
    if (lastCmp !== 0) return lastCmp
    return (a.first_name || '').localeCompare(b.first_name || '', 'fr', {
      sensitivity: 'base',
    })
  })
}

/**
 * Scène d'aperçu : adapte automatiquement la taille de la carte à la largeur disponible
 * (jusqu'à ×1,9) afin que l'aperçu soit toujours grand, net et entièrement visible.
 */
function CardStage({
  designWidth,
  zoom,
  children,
}: {
  designWidth: number
  zoom: number
  children: React.ReactNode
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [hostWidth, setHostWidth] = useState(0)

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const update = () => setHostWidth(el.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const fit = hostWidth > 0 ? Math.max(0.6, Math.min(1.9, (hostWidth - 48) / designWidth)) : 1
  const scale = Number((fit * zoom).toFixed(3))

  return (
    <div
      ref={hostRef}
      className="overflow-x-auto rounded-xl border border-slate-200 bg-[linear-gradient(45deg,#f1f5f9_25%,transparent_25%,transparent_75%,#f1f5f9_75%),linear-gradient(45deg,#f1f5f9_25%,transparent_25%,transparent_75%,#f1f5f9_75%)] bg-[length:20px_20px] bg-[position:0_0,10px_10px] bg-slate-50 p-6"
    >
      <div
        className="mx-auto drop-shadow-[0_10px_24px_rgba(15,23,42,0.22)]"
        style={{ width: designWidth, zoom: scale }}
      >
        {children}
      </div>
    </div>
  )
}

export function SchoolIdCardStudioModal({
  isOpen,
  onClose,
  className,
  classLevel = null,
  academicYear = null,
  students: initialStudents,
  initialActiveStudentId = null,
  onActiveStudentChange,
  schoolInfo = null,
  onStudentsUpdated,
  mode = 'modal',
}: Props) {
  const [localStudents, setLocalStudents] = useState<StudioStudentItem[]>(() =>
    sortStudentsAlphabetically(
      initialStudents.map((s) => ({
        ...s,
        birth_place: s.birth_place || schoolInfo?.city || '',
      }))
    )
  )
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialStudents.map((s) => s.id))
  )
  const [activeStudentId, setActiveStudentId] = useState<string>(
    initialActiveStudentId || ''
  )
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [uploadingAssetType, setUploadingAssetType] = useState<
    'logo' | 'stamp' | 'signature' | null
  >(null)
  const [dirtyStudentIds, setDirtyStudentIds] = useState<Set<string>>(new Set())
  const [isSavingCurrent, setIsSavingCurrent] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'missing_photo' | 'missing_info'>('all')
  const [showStudentList, setShowStudentList] = useState(false)

  // Personnalisation complète des Polices, Styles (Gras, Italique, Souligné, Majuscules), Tailles et Couleurs
  const [typographyConfig, setTypographyConfig] = useState<CardTypographyConfig>(
    () => DEFAULT_CARD_TYPOGRAPHY
  )
  const [activeTypoZone, setActiveTypoZone] = useState<TypographyZoneKey>('schoolName')

  // Personnalisation de couleur Lettre par Lettre (ex: M-E-P-S-T, Nom de l'École, Inspection, Bandeau...)
  type LetterColorFieldKey =
    | 'ministryAcronym'
    | 'schoolName'
    | 'inspectionName'
    | 'bannerTitle'
    | 'examCenter'
    | 'republicTitle'
  const [letterColorField, setLetterColorField] =
    useState<LetterColorFieldKey>('ministryAcronym')
  const [selectedLetterIndex, setSelectedLetterIndex] = useState<number>(0)

  const updateZoneTypography = (
    zoneKey: TypographyZoneKey,
    patch: Partial<CardZoneTextStyle>
  ) => {
    setTypographyConfig((prev) => {
      const baseZone = prev[zoneKey] || FALLBACK_TOGO_TYPOGRAPHY[zoneKey]!
      return {
        ...prev,
        [zoneKey]: {
          ...baseZone,
          ...patch,
        },
      }
    })
  }

  const applyFontFamilyToAllZones = (fontFamily: CardFontFamily) => {
    setTypographyConfig((prev) => ({
      ...prev,
      schoolName: { ...prev.schoolName, fontFamily },
      headerOfficial: { ...prev.headerOfficial, fontFamily },
      examCenter: {
        ...(prev.examCenter || FALLBACK_TOGO_TYPOGRAPHY.examCenter!),
        fontFamily,
      },
      bannerTitle: { ...prev.bannerTitle, fontFamily },
      studentMatricule: {
        ...(prev.studentMatricule || FALLBACK_TOGO_TYPOGRAPHY.studentMatricule!),
        fontFamily,
      },
      studentName: { ...prev.studentName, fontFamily },
      studentDetails: { ...prev.studentDetails, fontFamily },
      studentClass: {
        ...(prev.studentClass || FALLBACK_TOGO_TYPOGRAPHY.studentClass!),
        fontFamily,
      },
      footerInfo: { ...prev.footerInfo, fontFamily },
    }))
    toast.success('Police appliquée à toute la carte !')
  }

  const resetTypographyToDefault = () => {
    setTypographyConfig(syncColorsForTemplate(cardTemplate, DEFAULT_CARD_TYPOGRAPHY))
    toast.success('Polices, tailles et couleurs réinitialisées au modèle officiel !')
  }

  // Modèle sélectionné ('classic' = Thèmes Studio MEPST, 'togo_iepp' = Modèle Officiel IEPP / Centre d'écrit)
  const [cardTemplate, setCardTemplate] = useState<CardTemplateId>('classic')
  const [showTogoStampAuto, setShowTogoStampAuto] = useState<boolean>(true)
  const [schoolPhone, setSchoolPhone] = useState<string>(schoolInfo?.phone || '')
  const [directorPhone, setDirectorPhone] = useState<string>('')
  const [activeRibbonTab, setActiveRibbonTab] = useState<StudioRibbonTab>('accueil')
  const [ribbonCollapsed, setRibbonCollapsed] = useState<boolean>(false)
  const [viewMode, setViewMode] = useState<StudioViewMode>('edit')
  const [paperLayout, setPaperLayout] = useState<PaperLayout>('sheet')
  const [paperZoom, setPaperZoom] = useState<PaperZoom>('fit')
  const [effectivePaperZoom, setEffectivePaperZoom] = useState<number>(0.7)
  const [showCropMarks, setShowCropMarks] = useState<boolean>(true)
  const [showSlotNumbers, setShowSlotNumbers] = useState<boolean>(false)
  const [showMmGrid, setShowMmGrid] = useState<boolean>(false)
  const [useSampleCardOnSheet, setUseSampleCardOnSheet] = useState<boolean>(false)
  const [onlyWithPhotoForPrint, setOnlyWithPhotoForPrint] = useState<boolean>(false)
  const [isPrinting, setIsPrinting] = useState<boolean>(false)
  const [previewZoom, setPreviewZoom] = useState<number>(1)
  const photoInputRef = useRef<HTMLInputElement | null>(null)
  const studentListSectionRef = useRef<HTMLDivElement | null>(null)

  const applyPalettePreset = (preset: PalettePresetId) => {
    if (preset === 'togo_official') {
      setTypographyConfig((prev) =>
        syncColorsForTemplate('togo_iepp', {
          ...prev,
          togoPaletteVersion: 0,
        })
      )
      toast.success('Palette « Officiel Togo IEPP » appliquée !')
      return
    }
    if (preset === 'classic_institutional') {
      setTypographyConfig(syncColorsForTemplate('classic', DEFAULT_CARD_TYPOGRAPHY))
      toast.success('Palette « Classique Institutionnel » appliquée !')
      return
    }
    setTypographyConfig((prev) => ({
      ...prev,
      schoolName: {
        ...prev.schoolName,
        color: cardTemplate === 'togo_iepp' ? '#FFFFFF' : '#0F172A',
      },
      headerOfficial: { ...prev.headerOfficial, color: '#0F172A' },
      examCenter: { ...(prev.examCenter || FALLBACK_TOGO_TYPOGRAPHY.examCenter!), color: '#334155' },
      bannerTitle: { ...prev.bannerTitle, color: '#B45309' },
      studentMatricule: {
        ...(prev.studentMatricule || FALLBACK_TOGO_TYPOGRAPHY.studentMatricule!),
        color: '#334155',
      },
      studentName: { ...prev.studentName, color: '#0F172A' },
      studentDetails: { ...prev.studentDetails, color: '#334155' },
      studentClass: {
        ...(prev.studentClass || FALLBACK_TOGO_TYPOGRAPHY.studentClass!),
        color: '#006B38',
      },
      footerInfo: { ...prev.footerInfo, color: '#B45309' },
    }))
    toast.success('Palette « Sobre Noir & Or » appliquée !')
  }

  // Champs 100% modifiables de la carte (aucune inspection imposée par défaut : chaque IEPP complète la sienne)
  const [ministryAcronym, setMinistryAcronym] = useState('MEPST')
  const [republicTitle, setRepublicTitle] = useState('REPUBLIQUE TOGOLAISE')
  const [republicMotto, setRepublicMotto] = useState('Travail-Liberté-Patrie')
  const [inspectionName, setInspectionName] = useState('')
  const [schoolNameOverride, setSchoolNameOverride] = useState(
    schoolInfo?.name || 'ÉTABLISSEMENT SCOLAIRE'
  )
  const [examCenter, setExamCenter] = useState(
    schoolInfo?.city || schoolInfo?.name || ''
  )
  const [cardBannerTitle, setCardBannerTitle] = useState("CARTE D'IDENTITE SCOLAIRE")
  const [directorName, setDirectorName] = useState(
    schoolInfo?.director_name || ''
  )
  const [cardAcademicYear, setCardAcademicYear] = useState(
    schoolInfo?.current_academic_year || academicYear || '2025-2026'
  )
  const [classNameOverride, setClassNameOverride] = useState(className)

  const getFieldRawText = (fieldKey: LetterColorFieldKey): string => {
    switch (fieldKey) {
      case 'ministryAcronym':
        return (
          typographyConfig.headerOfficial.uppercase
            ? ministryAcronym.trim().toUpperCase()
            : ministryAcronym.trim()
        ).slice(0, 12)
      case 'schoolName':
        return (
          typographyConfig.schoolName.uppercase
            ? schoolNameOverride.trim().toUpperCase()
            : schoolNameOverride.trim()
        ).slice(0, 34)
      case 'inspectionName':
        return (
          typographyConfig.headerOfficial.uppercase
            ? inspectionName.trim().toUpperCase()
            : inspectionName.trim()
        ).slice(0, 38)
      case 'bannerTitle':
        return (
          typographyConfig.bannerTitle.uppercase
            ? cardBannerTitle.trim().toUpperCase()
            : cardBannerTitle.trim()
        ).slice(0, 34)
      case 'examCenter':
        return examCenter.trim().slice(0, 26)
      case 'republicTitle':
        return (
          typographyConfig.headerOfficial.uppercase
            ? republicTitle.trim().toUpperCase()
            : republicTitle.trim()
        ).slice(0, 28)
    }
  }

  const getFieldDefaultColor = (fieldKey: LetterColorFieldKey): string => {
    if (fieldKey === 'schoolName') return typographyConfig.schoolName.color
    if (fieldKey === 'bannerTitle') return typographyConfig.bannerTitle.color
    if (fieldKey === 'examCenter') {
      return typographyConfig.examCenter?.color || TOGO_DEFAULT_ZONE_COLORS.examCenter
    }
    if (fieldKey === 'republicTitle') return '#0F172A'
    return typographyConfig.headerOfficial.color
  }

  const getFieldLetterColors = (fieldKey: LetterColorFieldKey, text: string): string[] => {
    const saved = typographyConfig.letterColors?.[fieldKey]
    const fallback = getFieldDefaultColor(fieldKey)
    const defaultMepst =
      fieldKey === 'ministryAcronym' && text.toUpperCase() === 'MEPST'
        ? ['#0F172A', '#0F172A', '#DC2626', '#F59E0B', '#1D4ED8']
        : undefined
    const chars = Array.from(text)
    return chars.map((_, idx) => {
      if (Array.isArray(saved) && saved[idx]) return saved[idx]
      if (defaultMepst && defaultMepst[idx]) return defaultMepst[idx]
      return fallback
    })
  }

  const handleSetLetterColor = (colorHex: string) => {
    const currentText = getFieldRawText(letterColorField)
    if (!currentText) return
    const currentColors = getFieldLetterColors(letterColorField, currentText)
    const safeIdx = Math.min(Math.max(0, selectedLetterIndex), currentColors.length - 1)
    const nextColors = [...currentColors]
    nextColors[safeIdx] = colorHex

    setTypographyConfig((prev) => ({
      ...prev,
      letterColors: {
        ...(prev.letterColors || {}),
        [letterColorField]: nextColors,
      },
    }))

    // Avancer automatiquement le curseur sur la lettre suivante (sans boucler au début !)
    if (safeIdx < currentColors.length - 1) {
      let nextIdx = safeIdx + 1
      while (nextIdx < currentColors.length - 1 && currentText[nextIdx] === ' ') {
        nextIdx++
      }
      setSelectedLetterIndex(nextIdx)
    }
  }

  const handleResetFieldLetterColors = (fieldKey: LetterColorFieldKey) => {
    setTypographyConfig((prev) => {
      const nextMap = { ...(prev.letterColors || {}) }
      if (fieldKey === 'ministryAcronym' && ministryAcronym.trim().toUpperCase() === 'MEPST') {
        nextMap.ministryAcronym = ['#0F172A', '#0F172A', '#DC2626', '#F59E0B', '#1D4ED8']
      } else {
        delete nextMap[fieldKey]
      }
      return {
        ...prev,
        letterColors: nextMap,
      }
    })
    setSelectedLetterIndex(0)
  }

  const renderMulticolorPreview = (
    text: string,
    fieldKey: LetterColorFieldKey,
    fallbackColor: string
  ) => {
    const saved = typographyConfig.letterColors?.[fieldKey]
    const defaultMepst =
      fieldKey === 'ministryAcronym' && text.trim().toUpperCase() === 'MEPST'
        ? ['#0F172A', '#0F172A', '#DC2626', '#F59E0B', '#1D4ED8']
        : undefined
    const colors =
      Array.isArray(saved) && saved.some(Boolean) ? saved : defaultMepst

    if (!colors || colors.length === 0) {
      return <>{text}</>
    }
    return (
      <>
        {Array.from(text).map((ch, idx) => (
          <span key={idx} style={{ color: colors[idx] || fallbackColor }}>
            {ch}
          </span>
        ))}
      </>
    )
  }

  // Assets officiels (chargés automatiquement depuis Paramètres `schools`, ou importables ici)
  const [schoolId, setSchoolId] = useState<string | null>(schoolInfo?.id || null)
  const [logoUrl, setLogoUrl] = useState<string>(schoolInfo?.logo_url || '')
  const [stampUrl, setStampUrl] = useState<string>(schoolInfo?.stamp_url || '')
  const [signatureUrl, setSignatureUrl] = useState<string>(
    schoolInfo?.signature_url || ''
  )
  const [showVectorEmblemIfNoLogo, setShowVectorEmblemIfNoLogo] = useState<boolean>(true)
  const [showVectorStampIfNoStamp, setShowVectorStampIfNoStamp] = useState<boolean>(false)

  // Gestion des Thèmes d'arrière-plan de la carte (navigation Précédent / Suivant SANS boucler au début)
  const [customThemes, setCustomThemes] = useState<CardThemeOption[]>([])
  const allThemes = useMemo(
    () => [...DEFAULT_CARD_THEMES, ...customThemes],
    [customThemes]
  )
  const [activeThemeIndex, setActiveThemeIndex] = useState<number>(0)
  const activeTheme = allThemes[activeThemeIndex] || DEFAULT_CARD_THEMES[0]

  const handlePrevTheme = () => {
    setActiveThemeIndex((prev) => Math.max(0, prev - 1))
  }

  const handleNextTheme = () => {
    setActiveThemeIndex((prev) => Math.min(allThemes.length - 1, prev + 1))
  }

  const handleUploadCustomTheme = async (file?: File | null) => {
    if (!file) return
    try {
      const reader = new FileReader()
      reader.onload = () => {
        const dataUrl = reader.result as string
        const newTheme: CardThemeOption = {
          id: `custom-${Date.now()}`,
          name: `Thème Perso (${file.name.replace(/\.[^.]+$/, '').slice(0, 18)})`,
          url: dataUrl,
        }
        setCustomThemes((prev) => {
          const next = [...prev, newTheme]
          setActiveThemeIndex(DEFAULT_CARD_THEMES.length + next.length - 1)
          return next
        })
        toast.success('Nouveau thème ajouté et appliqué sur la carte !')
      }
      reader.readAsDataURL(file)
    } catch {
      toast.error("Impossible de charger l'image de thème.")
    }
  }

  // Initialisation et tri alphabétique des élèves (avec pré-remplissage intelligent des informations de chaque élève)
  useEffect(() => {
    const sorted = sortStudentsAlphabetically(
      initialStudents.map((s) => ({
        ...s,
        birth_place: s.birth_place || schoolInfo?.city || '',
      }))
    )
    setLocalStudents(sorted)
    setSelectedIds(new Set(sorted.map((s) => s.id)))
    if (sorted.length > 0) {
      setActiveStudentId((prev) => {
        if (initialActiveStudentId && sorted.some((s) => s.id === initialActiveStudentId)) {
          return initialActiveStudentId
        }
        return sorted.some((s) => s.id === prev) ? prev : sorted[0].id
      })
    }
  }, [initialStudents, schoolInfo?.city])

  useEffect(() => {
    if (
      initialActiveStudentId &&
      localStudents.some((s) => s.id === initialActiveStudentId) &&
      initialActiveStudentId !== activeStudentId
    ) {
      setActiveStudentId(initialActiveStudentId)
    }
  }, [initialActiveStudentId, localStudents])

  const selectStudentById = (id: string) => {
    setActiveStudentId(id)
    onActiveStudentChange?.(id)
  }

  useEffect(() => {
    setClassNameOverride(className)
  }, [className])

  // Synchronisation automatique avec les paramètres de l'école (Logo, Cachet, Signature, Directeur)
  useEffect(() => {
    if (!isOpen) return

    // Vérifier d'abord si l'utilisateur a déjà importé un cachet/signature/logo mémorisé localement
    let localSaved: Record<string, any> = {}
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw) localSaved = JSON.parse(raw)
      } catch {
        // Ignore
      }
    }

    if (localSaved.logoUrl) setLogoUrl(localSaved.logoUrl)
    else if (schoolInfo?.logo_url) setLogoUrl(schoolInfo.logo_url)

    if (localSaved.stampUrl) setStampUrl(localSaved.stampUrl)
    else if (schoolInfo?.stamp_url) setStampUrl(schoolInfo.stamp_url)

    if (localSaved.signatureUrl) setSignatureUrl(localSaved.signatureUrl)
    else if (schoolInfo?.signature_url) setSignatureUrl(schoolInfo.signature_url)

    if (typeof localSaved.directorName === 'string' && localSaved.directorName.trim()) {
      setDirectorName(localSaved.directorName)
    } else if (schoolInfo?.director_name) {
      setDirectorName(schoolInfo.director_name)
    }
    if (schoolInfo?.name) setSchoolNameOverride(schoolInfo.name)

    // Requête directe vers `user_school_roles` + `schools` pour récupérer les paramètres de l'école
    const fetchLatestSchoolSettings = async () => {
      try {
        const supabase = createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) return

        const { data: roleRow } = await supabase
          .from('user_school_roles')
          .select('school_id, phone')
          .eq('user_id', user.id)
          .limit(1)
          .maybeSingle()

        const targetSchoolId = roleRow?.school_id || schoolInfo?.id
        if (!targetSchoolId) return
        setSchoolId(targetSchoolId)

        if (roleRow?.phone) {
          setDirectorPhone(roleRow.phone)
        } else {
          const { data: dirRoleRow } = await supabase
            .from('user_school_roles')
            .select('phone')
            .eq('school_id', targetSchoolId)
            .in('role', ['school_admin', 'super_admin'])
            .not('phone', 'is', null)
            .limit(1)
            .maybeSingle()
          if (dirRoleRow?.phone) {
            setDirectorPhone(dirRoleRow.phone)
          }
        }

        const { data: schoolRow } = await supabase
          .from('schools')
          .select(
            'id, name, city, phone, current_academic_year, director_name, logo_url, stamp_url, signature_url'
          )
          .eq('id', targetSchoolId)
          .maybeSingle()

        if (schoolRow) {
          if (!localSaved.logoUrl && schoolRow.logo_url) setLogoUrl(schoolRow.logo_url)
          if (!localSaved.stampUrl && schoolRow.stamp_url) setStampUrl(schoolRow.stamp_url)
          if (!localSaved.signatureUrl && schoolRow.signature_url) {
            setSignatureUrl(schoolRow.signature_url)
          }
          if (
            schoolRow.director_name &&
            !(typeof localSaved.directorName === 'string' && localSaved.directorName.trim())
          ) {
            setDirectorName(schoolRow.director_name)
          }
          if (schoolRow.name) setSchoolNameOverride(schoolRow.name)
          if (schoolRow.phone) setSchoolPhone(schoolRow.phone)
          if (schoolRow.current_academic_year) {
            setCardAcademicYear(schoolRow.current_academic_year)
          }
        }
      } catch {
        // Ignore
      }
    }

    fetchLatestSchoolSettings()
  }, [isOpen])

  // Charger les textes personnalisés mémorisés dans localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (parsed.cardTemplate === 'togo_iepp' || parsed.cardTemplate === 'classic') {
          setCardTemplate(parsed.cardTemplate)
        }
        if (typeof parsed.showTogoStampAuto === 'boolean') {
          setShowTogoStampAuto(parsed.showTogoStampAuto)
        }
        if (parsed.ministryAcronym !== undefined) setMinistryAcronym(parsed.ministryAcronym)
        if (parsed.republicTitle !== undefined) setRepublicTitle(parsed.republicTitle)
        if (parsed.republicMotto !== undefined) setRepublicMotto(parsed.republicMotto)
        if (parsed.inspectionName !== undefined) {
          setInspectionName(sanitizeIeppText(parsed.inspectionName))
        }
        if (parsed.examCenter !== undefined) setExamCenter(parsed.examCenter)
        if (parsed.cardBannerTitle !== undefined) setCardBannerTitle(parsed.cardBannerTitle)
        if (typeof parsed.directorName === 'string' && parsed.directorName.trim()) {
          setDirectorName(parsed.directorName)
        }
        if (typeof parsed.schoolPhone === 'string' && parsed.schoolPhone.trim()) {
          setSchoolPhone(parsed.schoolPhone)
        }
        if (typeof parsed.directorPhone === 'string' && parsed.directorPhone.trim()) {
          setDirectorPhone(parsed.directorPhone)
        }
        if (typeof parsed.showCropMarks === 'boolean') {
          setShowCropMarks(parsed.showCropMarks)
        }
        if (parsed.logoUrl) setLogoUrl(parsed.logoUrl)
        if (parsed.stampUrl) setStampUrl(parsed.stampUrl)
        if (parsed.signatureUrl) setSignatureUrl(parsed.signatureUrl)
        if (typeof parsed.activeThemeIndex === 'number') {
          setActiveThemeIndex(parsed.activeThemeIndex)
        }
        if (Array.isArray(parsed.customThemes)) {
          setCustomThemes(parsed.customThemes)
        }
        if (parsed.typographyConfig) {
          const mergedTypo: CardTypographyConfig = {
            ...DEFAULT_CARD_TYPOGRAPHY,
            ...parsed.typographyConfig,
            examCenter: {
              ...FALLBACK_TOGO_TYPOGRAPHY.examCenter!,
              ...(parsed.typographyConfig.examCenter || {}),
            },
            studentMatricule: {
              ...FALLBACK_TOGO_TYPOGRAPHY.studentMatricule!,
              ...(parsed.typographyConfig.studentMatricule || {}),
            },
            studentClass: {
              ...FALLBACK_TOGO_TYPOGRAPHY.studentClass!,
              ...(parsed.typographyConfig.studentClass || {}),
            },
          }
          setTypographyConfig(
            parsed.cardTemplate === 'togo_iepp'
              ? syncColorsForTemplate('togo_iepp', {
                  ...mergedTypo,
                  // Si l'utilisateur vient de l'ancienne version sans studentClass enregistré, appliquer Rouge/Bleu/Noir/Vert par défaut
                  studentName: !parsed.typographyConfig.studentClass
                    ? FALLBACK_TOGO_TYPOGRAPHY.studentName
                    : mergedTypo.studentName,
                })
              : mergedTypo
          )
        } else if (parsed.cardTemplate === 'togo_iepp') {
          setTypographyConfig((prev) => syncColorsForTemplate('togo_iepp', prev))
        }
        if (parsed.cardTemplate === 'togo_iepp') {
          setLetterColorField('bannerTitle')
        }
      }
    } catch {
      // Ignore
    }
  }, [])

  const persistHeaderConfig = (overrides?: {
    cardTemplate?: CardTemplateId
    showTogoStampAuto?: boolean
    directorName?: string
    logoUrl?: string
    stampUrl?: string
    signatureUrl?: string
  }) => {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          cardTemplate:
            overrides?.cardTemplate !== undefined ? overrides.cardTemplate : cardTemplate,
          showTogoStampAuto:
            overrides?.showTogoStampAuto !== undefined
              ? overrides.showTogoStampAuto
              : showTogoStampAuto,
          ministryAcronym,
          republicTitle,
          republicMotto,
          inspectionName,
          examCenter,
          cardBannerTitle,
          directorName:
            overrides?.directorName !== undefined ? overrides.directorName : directorName,
          schoolPhone,
          directorPhone,
          showCropMarks,
          activeThemeIndex,
          customThemes,
          typographyConfig,
          logoUrl: overrides?.logoUrl !== undefined ? overrides.logoUrl : logoUrl,
          stampUrl: overrides?.stampUrl !== undefined ? overrides.stampUrl : stampUrl,
          signatureUrl:
            overrides?.signatureUrl !== undefined ? overrides.signatureUrl : signatureUrl,
        })
      )
    } catch {
      // Ignore
    }
  }

  // Upload direct du Logo, du Cachet ou de la Signature (supporte captures 66 Ko, 90 Ko, jusqu'à 15 Mo)
  const handleSchoolAssetUpload = async (
    type: 'logo' | 'stamp' | 'signature',
    file?: File | null
  ) => {
    if (!file) return
    if (file.size > 15 * 1024 * 1024) {
      toast.error("L'image est trop volumineuse (max 15 Mo).")
      return
    }

    try {
      setUploadingAssetType(type)

      // 1. Traitement immédiat côté navigateur (détourage du fond blanc de capture + recadrage)
      const processed = await processAssetImageFile(file, type)

      // Affichage immédiat sur la carte + mémorisation locale garantie
      if (type === 'logo') {
        setLogoUrl(processed.dataUrl)
        persistHeaderConfig({ logoUrl: processed.dataUrl })
      } else if (type === 'stamp') {
        setStampUrl(processed.dataUrl)
        persistHeaderConfig({ stampUrl: processed.dataUrl })
      } else {
        setSignatureUrl(processed.dataUrl)
        persistHeaderConfig({ signatureUrl: processed.dataUrl })
      }

      // 2. Envoi du PNG optimisé sur Supabase Storage + synchronisation avec `schools` (Paramètres)
      const supabase = createClient()
      const folder = schoolId ? `school_${schoolId}/${type}` : `school_assets/${type}`
      const fileName = `${folder}/${type}_${Date.now()}.png`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, processed.blob, {
          upsert: true,
          contentType: 'image/png',
        })

      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage
          .from('avatars')
          .getPublicUrl(fileName)

        const remoteUrl = publicUrlData?.publicUrl
        if (remoteUrl) {
          if (type === 'logo') {
            setLogoUrl(remoteUrl)
            persistHeaderConfig({ logoUrl: remoteUrl })
          } else if (type === 'stamp') {
            setStampUrl(remoteUrl)
            persistHeaderConfig({ stampUrl: remoteUrl })
          } else {
            setSignatureUrl(remoteUrl)
            persistHeaderConfig({ signatureUrl: remoteUrl })
          }
          await updateSchoolAssetUrl(type, remoteUrl)
        }
      } else {
        // Même si le bucket refuse, on sauvegarde le DataURL dans `schools` pour que ça marche partout
        await updateSchoolAssetUrl(type, processed.dataUrl)
      }

      const labelFr =
        type === 'logo'
          ? "Logo de l'école"
          : type === 'stamp'
            ? 'Cachet officiel'
            : 'Signature du Directeur'
      toast.success(`${labelFr} importé et appliqué sur la carte !`)
    } catch (err) {
      console.error(err)
      toast.error("Erreur lors de l'import du fichier.")
    } finally {
      setUploadingAssetType(null)
    }
  }

  const activeIndex = useMemo(() => {
    const idx = localStudents.findIndex((s) => s.id === activeStudentId)
    return idx >= 0 ? idx : 0
  }, [localStudents, activeStudentId])

  const activeStudent = useMemo(() => {
    return (
      localStudents[activeIndex] ||
      localStudents[0] || {
        id: 'demo',
        matricule: '25-001',
        first_name: 'Rachida',
        last_name: 'ADAM',
        gender: 'F',
        date_of_birth: '2014-06-19',
        birth_place: schoolInfo?.city || 'Lomé',
        avatar_url: null,
      }
    )
  }, [localStudents, activeIndex, schoolInfo?.city])

  const filteredStudents = useMemo(() => {
    return localStudents.filter((s) => {
      const q = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !q ||
        s.first_name.toLowerCase().includes(q) ||
        s.last_name.toLowerCase().includes(q) ||
        (s.matricule || '').toLowerCase().includes(q)

      if (!matchesSearch) return false
      if (filterMode === 'missing_photo') return !s.avatar_url
      if (filterMode === 'missing_info') {
        return !s.date_of_birth || !s.birth_place || !s.gender
      }
      return true
    })
  }, [localStudents, searchQuery, filterMode])

  const photosReadyCount = useMemo(
    () => localStudents.filter((s) => Boolean(s.avatar_url)).length,
    [localStudents]
  )

  // Liste des élèves cochés dans l'ordre alphabétique et découpage en lots de 10 (sans compléter la dernière page !)
  const selectedStudentsOrdered = useMemo(
    () => localStudents.filter((s) => selectedIds.has(s.id)),
    [localStudents, selectedIds]
  )

  const batchesOfTen = useMemo(() => {
    const batches: {
      pageNumber: number
      startIndex: number
      endIndex: number
      students: StudioStudentItem[]
    }[] = []
    for (let i = 0; i < selectedStudentsOrdered.length; i += 10) {
      const slice = selectedStudentsOrdered.slice(i, i + 10)
      batches.push({
        pageNumber: Math.floor(i / 10) + 1,
        startIndex: i + 1,
        endIndex: i + slice.length,
        students: slice,
      })
    }
    return batches
  }, [selectedStudentsOrdered])

  const handleFieldChange = (
    studentId: string,
    field: 'first_name' | 'last_name' | 'date_of_birth' | 'birth_place' | 'gender' | 'matricule',
    value: string
  ) => {
    setLocalStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, [field]: value } : s))
    )
    setDirtyStudentIds((prev) => {
      const next = new Set(prev)
      next.add(studentId)
      return next
    })
  }

  const handlePhotoUpload = async (studentId: string, file?: File | null) => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      toast.error("L'image est trop volumineuse (max 5 Mo).")
      return
    }

    try {
      setUploadingId(studentId)
      setActiveStudentId(studentId)
      const supabase = createClient()

      const ext = file.name.split('.').pop() || 'jpg'
      const fileName = `${studentId}-${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true })

      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName)

      const newAvatarUrl = publicUrlData.publicUrl

      const { error: updateError } = await supabase
        .from('students')
        .update({ avatar_url: newAvatarUrl })
        .eq('id', studentId)

      if (updateError) throw updateError

      setLocalStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, avatar_url: newAvatarUrl } : s))
      )
      toast.success('Photo de l’élève enregistrée !')
      onStudentsUpdated?.()
    } catch (err) {
      console.error(err)
      toast.error("Erreur lors de l'envoi de la photo.")
    } finally {
      setUploadingId(null)
    }
  }

  // Enregistre l'élève actif (et/ou tous les élèves modifiés) dans Supabase
  const saveStudentToDb = async (studentId: string) => {
    const st = localStudents.find((s) => s.id === studentId)
    if (!st) return false
    try {
      setIsSavingCurrent(true)
      const supabase = createClient()
      const { error } = await supabase
        .from('students')
        .update({
          first_name: st.first_name.trim(),
          last_name: st.last_name.trim(),
          date_of_birth: st.date_of_birth || null,
          birth_place: st.birth_place?.trim() || null,
          gender: st.gender || null,
          matricule: st.matricule?.trim() || st.matricule,
        })
        .eq('id', studentId)

      if (error) throw error

      setDirtyStudentIds((prev) => {
        const next = new Set(prev)
        next.delete(studentId)
        return next
      })
      onStudentsUpdated?.()
      return true
    } catch (err) {
      console.error(err)
      toast.error("Erreur lors de l'enregistrement de l'élève.")
      return false
    } finally {
      setIsSavingCurrent(false)
    }
  }

  const saveAllModifiedStudentsToDb = async () => {
    if (dirtyStudentIds.size === 0) return true
    try {
      setIsSavingCurrent(true)
      const supabase = createClient()
      const idsToSave = Array.from(dirtyStudentIds)

      await Promise.all(
        idsToSave.map(async (id) => {
          const st = localStudents.find((s) => s.id === id)
          if (!st) return
          await supabase
            .from('students')
            .update({
              first_name: st.first_name.trim(),
              last_name: st.last_name.trim(),
              date_of_birth: st.date_of_birth || null,
              birth_place: st.birth_place?.trim() || null,
              gender: st.gender || null,
              matricule: st.matricule?.trim() || st.matricule,
            })
            .eq('id', id)
        })
      )

      setDirtyStudentIds(new Set())
      onStudentsUpdated?.()
      return true
    } catch (err) {
      console.error(err)
      toast.error('Erreur lors de la sauvegarde des informations élèves.')
      return false
    } finally {
      setIsSavingCurrent(false)
    }
  }

  const handlePrevStudent = () => {
    if (activeIndex <= 0) return
    const prevIdx = activeIndex - 1
    const prevStudent = localStudents[prevIdx]
    selectStudentById(prevStudent.id)
    toast.success(
      `Élève ${prevIdx + 1}/${localStudents.length} : ${prevStudent.last_name.toUpperCase()} ${prevStudent.first_name}`
    )
  }

  const handleNextStudent = () => {
    if (activeIndex >= localStudents.length - 1) return
    const nextIdx = activeIndex + 1
    const nextStudent = localStudents[nextIdx]
    selectStudentById(nextStudent.id)
    toast.success(
      `Élève ${nextIdx + 1}/${localStudents.length} : ${nextStudent.last_name.toUpperCase()} ${nextStudent.first_name} (Infos pré-remplies)`
    )
  }

  // Enregistrer la carte actuelle et passer automatiquement à l'élève suivant (sans recommencer au début sur le dernier élève)
  const handleSaveAndNextStudent = async () => {
    if (!activeStudent) return
    persistHeaderConfig()
    const ok = await saveStudentToDb(activeStudent.id)
    if (!ok) return

    if (activeIndex < localStudents.length - 1) {
      const nextStudent = localStudents[activeIndex + 1]
      selectStudentById(nextStudent.id)
      toast.success(
        `Carte enregistrée ! Passage à l'élève ${activeIndex + 2}/${localStudents.length} : ${nextStudent.last_name.toUpperCase()} ${nextStudent.first_name}`
      )
    } else {
      toast.success(
        `Dernière carte de la classe (${localStudents.length}/${localStudents.length}) enregistrée avec succès !`
      )
    }
  }

  const buildDocDataForStudent = (s: StudioStudentItem): StudentDocumentData => ({
    studentId: s.id,
    matricule: s.matricule || 'N/A',
    firstName: s.first_name,
    lastName: s.last_name,
    dateOfBirth: s.date_of_birth,
    birthPlace: s.birth_place || '',
    gender: s.gender,
    bloodGroup: s.blood_group || null,
    className: classNameOverride.trim() || className,
    classLevel,
    parentPhone: s.parent_phone || null,
    address: s.address || null,
    avatarUrl: s.avatar_url || null,
    schoolName: schoolNameOverride.trim(),
    schoolCity: schoolInfo?.city || null,
    schoolPhone: (schoolPhone || schoolInfo?.phone || '').trim() || null,
    directorPhone: directorPhone.trim() || null,
    schoolEmail: schoolInfo?.email || null,
    academicYear: cardAcademicYear.trim(),
    directorName: directorName.trim(),
    schoolLogoUrl: logoUrl || null,
    schoolStampUrl: stampUrl || null,
    schoolSignatureUrl: signatureUrl || null,
    inspectionName: inspectionName.trim(),
    examCenter: examCenter.trim(),
    ministryAcronym: ministryAcronym.trim(),
    republicTitle: republicTitle.trim(),
    republicMotto: republicMotto.trim(),
    cardBannerTitle: cardBannerTitle.trim(),
    hideFallbackEmblem: !showVectorEmblemIfNoLogo,
    hideFallbackStamp:
      cardTemplate === 'togo_iepp' ? !showTogoStampAuto : !showVectorStampIfNoStamp,
    themeBackgroundUrl: activeTheme?.url || null,
    typography: typographyConfig,
    cardTemplate,
  })

  // Génère soit tous les lots de 10 (ex: 47 élèves -> 10, 10, 10, 10, 7), soit un lot spécifique de 10 (ou le reste)
  const handleGenerateSheets = async (
    targetStudents: StudioStudentItem[],
    batchLabel?: string,
    pdfOptions?: { centerSingleCard?: boolean }
  ) => {
    if (targetStudents.length === 0) {
      toast.error('Veuillez sélectionner au moins un élève.')
      return
    }

    try {
      setIsGenerating(true)
      persistHeaderConfig()

      if (dirtyStudentIds.size > 0) {
        await saveAllModifiedStudentsToDb()
      }

      const docs = targetStudents.map(buildDocDataForStudent)
      const label = batchLabel
        ? `${classNameOverride || className}_${batchLabel}`
        : classNameOverride || className
      await generateClassStudentIdCardsPDF(label, docs, {
        showCropMarks,
        centerSingleCard: pdfOptions?.centerSingleCard,
      })

      const pagesCount = Math.ceil(docs.length / 10)
      const lastPageCount = docs.length % 10 === 0 ? 10 : docs.length % 10
      toast.success(
        pagesCount > 1
          ? `PDF généré : ${docs.length} cartes sur ${pagesCount} pages (dont ${lastPageCount} carte(s) sur la dernière page) !`
          : `Planche PDF générée : ${docs.length} carte(s) sur la page A4 !`
      )
    } catch (err) {
      console.error(err)
      toast.error('Erreur lors de la génération du PDF.')
    } finally {
      setIsGenerating(false)
    }
  }

  const printableStudents = useMemo(
    () =>
      onlyWithPhotoForPrint
        ? selectedStudentsOrdered.filter((s) => Boolean(s.avatar_url))
        : selectedStudentsOrdered,
    [selectedStudentsOrdered, onlyWithPhotoForPrint]
  )

  const qrPayloadPreview = useMemo(
    () =>
      buildStudentQrPayload({
        matricule: activeStudent.matricule || 'N/A',
        lastName: activeStudent.last_name,
        firstName: activeStudent.first_name,
        dateOfBirth: activeStudent.date_of_birth,
        birthPlace: activeStudent.birth_place,
        gender: activeStudent.gender,
        className: classNameOverride || className,
        schoolName: (schoolNameOverride || 'ÉTABLISSEMENT SCOLAIRE').trim(),
        academicYear: cardAcademicYear,
        inspectionName: sanitizeIeppText(inspectionName),
        examCenter,
        schoolPhone: (schoolPhone || schoolInfo?.phone || '').trim() || null,
        directorPhone: directorPhone.trim() || null,
      }),
    [
      activeStudent,
      classNameOverride,
      className,
      schoolNameOverride,
      cardAcademicYear,
      inspectionName,
      examCenter,
      schoolPhone,
      schoolInfo?.phone,
      directorPhone,
    ]
  )

  const preflight = useMemo<PreflightSummary>(() => {
    const list = printableStudents
    const photosReady = list.filter((s) => Boolean(s.avatar_url)).length
    const infoComplete = list.filter(
      (s) => Boolean(s.date_of_birth && (s.birth_place || '').trim() && (s.gender || '').trim())
    ).length
    const incompleteStudentsCount = list.filter(
      (s) =>
        !s.avatar_url ||
        !s.date_of_birth ||
        !(s.birth_place || '').trim() ||
        !(s.gender || '').trim()
    ).length
    return {
      totalSelected: list.length,
      photosReady,
      infoComplete,
      hasIeppAndCenter: Boolean(sanitizeIeppText(inspectionName) && examCenter.trim()),
      hasStampOrSignature: Boolean(
        stampUrl ||
          signatureUrl ||
          (cardTemplate === 'togo_iepp' ? showTogoStampAuto : showVectorStampIfNoStamp)
      ),
      incompleteStudentsCount,
    }
  }, [
    printableStudents,
    inspectionName,
    examCenter,
    stampUrl,
    signatureUrl,
    cardTemplate,
    showTogoStampAuto,
    showVectorStampIfNoStamp,
  ])

  const paperPagesForPrint = useMemo(
    () => buildPaperPages(paperLayout, printableStudents, activeStudent, useSampleCardOnSheet),
    [paperLayout, printableStudents, activeStudent, useSampleCardOnSheet]
  )

  const handleQuickSave = async () => {
    persistHeaderConfig()
    if (dirtyStudentIds.size > 0) {
      const ok = await saveAllModifiedStudentsToDb()
      if (ok) toast.success('Modifications enregistrées avec succès !')
    } else {
      const ok = await saveStudentToDb(activeStudent.id)
      if (ok) toast.success('Réglages et carte active enregistrés !')
    }
  }

  const handleDirectPrint = () => {
    if (typeof window === 'undefined' || paperPagesForPrint.length === 0) return
    if (isCapacitorNative()) {
      const targetList = printableStudents.length > 0 ? printableStudents : [activeStudent]
      void handleGenerateSheets(targetList, undefined, {
        centerSingleCard: targetList.length === 1,
      })
      return
    }
    setIsPrinting(true)
    document.body.classList.add('idcard-printing')
    const cleanup = () => {
      document.body.classList.remove('idcard-printing')
      setIsPrinting(false)
      window.removeEventListener('afterprint', cleanup)
    }
    window.addEventListener('afterprint', cleanup)
    window.setTimeout(() => {
      window.print()
      window.setTimeout(cleanup, 1200)
    }, 80)
  }

  // Raccourcis clavier (Ctrl+S pour enregistrer, ← / → pour naviguer entre élèves)
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        persistHeaderConfig()
        void saveStudentToDb(activeStudent.id).then((ok) => {
          if (ok) toast.success('Carte enregistrée (Ctrl+S)')
        })
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        e.preventDefault()
        selectStudentById(localStudents[activeIndex - 1].id)
      } else if (e.key === 'ArrowRight' && activeIndex < localStudents.length - 1) {
        e.preventDefault()
        selectStudentById(localStudents[activeIndex + 1].id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // Nettoyage de la classe d'impression au démontage
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.classList.remove('idcard-printing')
      }
    }
  }, [])

  const renderCardForStudent = (student: StudioStudentItem, variant: 'studio' | 'paper') => {
    if (cardTemplate === 'togo_iepp') {
      return (
        <SchoolIdCardTogoPreview
          student={student}
          inspectionName={inspectionName}
          schoolName={schoolNameOverride}
          examCenter={examCenter}
          cardBannerTitle={cardBannerTitle}
          academicYear={cardAcademicYear}
          className={classNameOverride || className}
          directorName={directorName}
          schoolPhone={schoolPhone || schoolInfo?.phone || null}
          directorPhone={directorPhone || null}
          logoUrl={logoUrl}
          stampUrl={stampUrl}
          signatureUrl={signatureUrl}
          showVectorEmblemIfNoLogo={showVectorEmblemIfNoLogo}
          showVectorStampIfNoStamp={showTogoStampAuto}
          typography={typographyConfig}
          variant={variant}
          onPhotoTrigger={variant === 'studio' ? () => photoInputRef.current?.click() : undefined}
        />
      )
    }
    return (
      <SchoolIdCardClassicPreview
        student={student}
        typography={typographyConfig}
        ministryAcronym={ministryAcronym}
        republicTitle={republicTitle}
        republicMotto={republicMotto}
        inspectionName={inspectionName}
        schoolName={schoolNameOverride}
        examCenter={examCenter}
        cardBannerTitle={cardBannerTitle}
        academicYear={cardAcademicYear}
        className={classNameOverride || className}
        directorName={directorName}
        logoUrl={logoUrl}
        stampUrl={stampUrl}
        signatureUrl={signatureUrl}
        showVectorEmblemIfNoLogo={showVectorEmblemIfNoLogo}
        showVectorStampIfNoStamp={showVectorStampIfNoStamp}
        themeUrl={activeTheme?.url || null}
        variant={variant}
        onPhotoFile={variant === 'studio' ? (f) => handlePhotoUpload(student.id, f) : undefined}
        isUploadingPhoto={variant === 'studio' && uploadingId === student.id}
      />
    )
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredStudents.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredStudents.map((s) => s.id)))
    }
  }

  const toggleStudentSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (!isOpen) return null

  const selectedCount = printableStudents.length
  const pagesCount = Math.max(1, Math.ceil(selectedCount / 10))
  const remainderOnLastPage =
    selectedCount === 0 ? 0 : selectedCount % 10 === 0 ? 10 : selectedCount % 10

  const wrapperClass =
    mode === 'embedded'
      ? 'w-full'
      : 'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto'

  const cardContainerClass =
    mode === 'embedded'
      ? 'relative w-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col'
      : 'relative w-full max-w-6xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[95vh] animate-in fade-in zoom-in-95 duration-200'

  return (
    <div className={wrapperClass}>
      <div className={cardContainerClass}>
        {/* Bandeau Supérieur (uniquement en mode modal) */}
        {mode === 'modal' && (
          <div className="relative flex items-center justify-between gap-4 bg-gradient-to-r from-[#1E293B] via-[#312E81] to-[#4338CA] px-5 py-3.5 text-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur-md">
                <IdCard className="h-5 w-5 text-amber-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                    Studio Officiel — Cartes d&apos;Identité Scolaires
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-300/30">
                    <Sparkles className="h-3 w-3" />
                    10 Cartes / Page A4 • Recto Seul • Ordre Alphabétique
                  </span>
                </div>
                <p className="text-xs text-blue-100/90 mt-0.5">
                  Classe : <strong className="text-white">{className}</strong> • Polices, tailles, gras, italique, souligné, couleurs, thèmes, logo, cachet & signature 100% personnalisables.
                </p>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
                title="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        )}

        {/* Contenu Principal Défilant */}
        <div className={mode === 'embedded' ? 'p-4 sm:p-5 space-y-5 bg-slate-50/70' : 'flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50/70'}>
          {/* RUBAN INFOGRAPHIQUE PRO (STYLE MICROSOFT WORD — 5 ONGLETS & BARRE D'ACCÈS RAPIDE) */}
          <SchoolIdCardRibbon
            activeTab={activeRibbonTab}
            onTabChange={setActiveRibbonTab}
            collapsed={ribbonCollapsed}
            onToggleCollapse={() => setRibbonCollapsed((c) => !c)}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            hasUnsavedChanges={dirtyStudentIds.size > 0}
            isSaving={isSavingCurrent}
            onQuickSave={handleQuickSave}
            onQuickPrint={handleDirectPrint}
            previewZoom={previewZoom}
            onZoomChange={setPreviewZoom}
            onQuickExportSingle={() =>
              handleGenerateSheets(
                [activeStudent],
                `${activeStudent.last_name}_${activeStudent.first_name}`,
                { centerSingleCard: true }
              )
            }
            onQuickExportBatch={() => handleGenerateSheets(printableStudents)}
            isGenerating={isGenerating}
            selectedCount={selectedCount}
            cardTemplate={cardTemplate}
            onSelectTemplate={(tpl) => {
              setCardTemplate(tpl)
              setTypographyConfig((prev) => syncColorsForTemplate(tpl, prev))
              if (tpl === 'togo_iepp' && letterColorField === 'ministryAcronym') {
                setLetterColorField('bannerTitle')
              } else if (tpl === 'classic' && letterColorField === 'bannerTitle') {
                setLetterColorField('ministryAcronym')
              }
              persistHeaderConfig({ cardTemplate: tpl })
              toast.success(
                tpl === 'togo_iepp'
                  ? "Modèle 2 (Carte Pro) sélectionné !"
                  : 'Modèle 1 (Classique Studio / Thèmes) sélectionné !'
              )
            }}
            ministryAcronym={ministryAcronym}
            onMinistryAcronymChange={setMinistryAcronym}
            inspectionName={inspectionName}
            onInspectionNameChange={setInspectionName}
            schoolName={schoolNameOverride}
            onSchoolNameChange={setSchoolNameOverride}
            examCenter={examCenter}
            onExamCenterChange={setExamCenter}
            academicYear={cardAcademicYear}
            onAcademicYearChange={setCardAcademicYear}
            directorName={directorName}
            onDirectorNameChange={setDirectorName}
            schoolPhone={schoolPhone}
            onSchoolPhoneChange={setSchoolPhone}
            directorPhone={directorPhone}
            onDirectorPhoneChange={setDirectorPhone}
            cardBannerTitle={cardBannerTitle}
            onCardBannerTitleChange={setCardBannerTitle}
            republicTitle={republicTitle}
            onRepublicTitleChange={setRepublicTitle}
            republicMotto={republicMotto}
            onRepublicMottoChange={setRepublicMotto}
            typographyConfig={typographyConfig}
            activeTypoZone={activeTypoZone}
            onActiveTypoZoneChange={setActiveTypoZone}
            zoneTabs={TYPOGRAPHY_ZONE_TABS}
            fontOptions={FONT_FAMILY_OPTIONS}
            quickColorPalette={QUICK_COLOR_PALETTE}
            bannerBgPalette={BANNER_BG_PALETTE}
            onUpdateZoneTypography={updateZoneTypography}
            onApplyFontFamilyToAll={applyFontFamilyToAllZones}
            onSetBannerBgColor={(hex) =>
              setTypographyConfig((prev) => ({
                ...prev,
                bannerBgColor: hex,
              }))
            }
            onResetTypography={resetTypographyToDefault}
            onApplyPalettePreset={applyPalettePreset}
            letterColorField={letterColorField}
            onLetterColorFieldChange={setLetterColorField}
            selectedLetterIndex={selectedLetterIndex}
            onSelectLetterIndex={setSelectedLetterIndex}
            activeLetterText={getFieldRawText(letterColorField)}
            activeLetterColors={getFieldLetterColors(
              letterColorField,
              getFieldRawText(letterColorField)
            )}
            letterFallbackColor={getFieldDefaultColor(letterColorField)}
            onSetLetterColor={handleSetLetterColor}
            onResetFieldLetterColors={handleResetFieldLetterColors}
            logoUrl={logoUrl}
            stampUrl={stampUrl}
            signatureUrl={signatureUrl}
            uploadingAssetType={uploadingAssetType}
            showVectorEmblemIfNoLogo={showVectorEmblemIfNoLogo}
            onToggleVectorEmblem={setShowVectorEmblemIfNoLogo}
            showVectorStampAuto={
              cardTemplate === 'togo_iepp' ? showTogoStampAuto : showVectorStampIfNoStamp
            }
            onToggleVectorStampAuto={(checked) => {
              if (cardTemplate === 'togo_iepp') {
                setShowTogoStampAuto(checked)
                persistHeaderConfig({ showTogoStampAuto: checked })
              } else {
                setShowVectorStampIfNoStamp(checked)
              }
            }}
            onUploadAsset={handleSchoolAssetUpload}
            onClearAsset={(type) => {
              if (type === 'logo') {
                setLogoUrl('')
                persistHeaderConfig({ logoUrl: '' })
                updateSchoolAssetUrl('logo', null)
                setShowVectorEmblemIfNoLogo(false)
              } else if (type === 'stamp') {
                setStampUrl('')
                persistHeaderConfig({ stampUrl: '', showTogoStampAuto: false })
                updateSchoolAssetUrl('stamp', null)
                setShowVectorStampIfNoStamp(false)
                setShowTogoStampAuto(false)
              } else {
                setSignatureUrl('')
                persistHeaderConfig({ signatureUrl: '' })
                updateSchoolAssetUrl('signature', null)
              }
            }}
            activeThemeIndex={activeThemeIndex}
            allThemes={allThemes}
            onPrevTheme={handlePrevTheme}
            onNextTheme={handleNextTheme}
            onUploadCustomTheme={handleUploadCustomTheme}
            qrPayloadPreview={qrPayloadPreview}
            paperLayout={paperLayout}
            onPaperLayoutChange={setPaperLayout}
            showCropMarks={showCropMarks}
            onShowCropMarksChange={setShowCropMarks}
            showSlotNumbers={showSlotNumbers}
            onShowSlotNumbersChange={setShowSlotNumbers}
            showMmGrid={showMmGrid}
            onShowMmGridChange={setShowMmGrid}
            useSampleCardOnSheet={useSampleCardOnSheet}
            onUseSampleCardOnSheetChange={setUseSampleCardOnSheet}
            onlyWithPhotoForPrint={onlyWithPhotoForPrint}
            onOnlyWithPhotoForPrintChange={setOnlyWithPhotoForPrint}
            preflight={preflight}
            onShowIncompleteStudents={() => {
              setFilterMode('missing_info')
              setShowStudentList(true)
              window.setTimeout(() => {
                studentListSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }, 60)
            }}
          />

          {/* MODE APERÇU PAPIER A4 (FEUILLE BLANCHE 210×297 MM AVANT IMPRESSION) OU MODE ÉDITION CARTE */}
          {viewMode === 'paper' ? (
            <SchoolIdCardPrintSheetPreview
              students={printableStudents}
              singleStudent={activeStudent}
              layout={paperLayout}
              onLayoutChange={setPaperLayout}
              designWidth={
                cardTemplate === 'togo_iepp' ? TOGO_CARD_DESIGN_WIDTH : CLASSIC_CARD_DESIGN_WIDTH
              }
              renderCard={(st) => renderCardForStudent(st, 'paper')}
              templateLabel={
                cardTemplate === 'togo_iepp' ? 'Modèle 2 : Carte Pro' : 'Modèle 1 : Classique'
              }
              showCropMarks={showCropMarks}
              onShowCropMarksChange={setShowCropMarks}
              showSlotNumbers={showSlotNumbers}
              onShowSlotNumbersChange={setShowSlotNumbers}
              showMmGrid={showMmGrid}
              onShowMmGridChange={setShowMmGrid}
              useSampleCard={useSampleCardOnSheet}
              activeStudentId={activeStudent.id}
              onSelectStudent={(id) => {
                selectStudentById(id)
                setViewMode('edit')
                toast.success("Élève sélectionné pour édition rapide !")
              }}
              zoom={paperZoom}
              onZoomChange={setPaperZoom}
              onEffectiveZoomChange={setEffectivePaperZoom}
              onDownloadPdf={() => {
                if (paperLayout === 'single') {
                  void handleGenerateSheets(
                    [activeStudent],
                    `${activeStudent.last_name}_${activeStudent.first_name}`,
                    { centerSingleCard: true }
                  )
                } else {
                  const list = useSampleCardOnSheet
                    ? Array.from({ length: 10 }, () => activeStudent)
                    : printableStudents
                  void handleGenerateSheets(list)
                }
              }}
              onPrint={handleDirectPrint}
              isGenerating={isGenerating}
              isPrinting={isPrinting}
            />
          ) : (
          /* ESPACE DE TRAVAIL INFOGRAPHIQUE : CANVAS HAUTE PRÉCISION (GAUCHE) + FICHE ÉLÈVE ACTIF (DROITE) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ZONE GAUCHE : aperçu de la carte */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-sm font-semibold text-slate-900">Aperçu de la carte</h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    Élève {activeIndex + 1} sur {localStudents.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={handlePrevStudent}
                    className="flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-40"
                    title="Revenir à l'élève précédent (←)"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Précédent
                  </button>

                  <select
                    value={activeStudent.id}
                    onChange={(e) => selectStudentById(e.target.value)}
                    className="h-8 max-w-[240px] cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 shadow-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  >
                    {localStudents.map((s, idx) => (
                      <option key={s.id} value={s.id}>
                        {idx + 1}/{localStudents.length} — {s.last_name.toUpperCase()} {s.first_name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={activeIndex >= localStudents.length - 1}
                    onClick={handleNextStudent}
                    className="flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-xs font-medium text-white shadow-sm transition-colors hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40"
                    title="Passer à l'élève suivant (→)"
                  >
                    Suivant
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Barre de thème rapide (Modèle 1 uniquement) */}
              {cardTemplate === 'classic' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-slate-500" />
                    <span className="text-xs font-medium text-slate-800">
                      Thème : {activeTheme.name}
                    </span>
                    <span className="text-xs text-slate-400">
                      ({activeThemeIndex + 1}/{allThemes.length})
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeThemeIndex <= 0}
                      onClick={handlePrevTheme}
                      className="flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Précédent
                    </button>
                    <button
                      type="button"
                      disabled={activeThemeIndex >= allThemes.length - 1}
                      onClick={handleNextTheme}
                      className="flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Suivant
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <label className="flex h-7 cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleUploadCustomTheme(e.target.files?.[0])}
                      />
                      <Upload className="h-3 w-3" />
                      Ajouter un fond
                    </label>
                  </div>
                </div>
              )}

              {/* Scène : la carte est agrandie automatiquement pour occuper toute la largeur disponible */}
              <CardStage
                designWidth={cardTemplate === 'togo_iepp' ? TOGO_CARD_DESIGN_WIDTH : CLASSIC_CARD_DESIGN_WIDTH}
                zoom={previewZoom}
              >
                {renderCardForStudent(activeStudent, 'studio')}
              </CardStage>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>Format carte PVC 94 × 53,5 mm · planche de 10 cartes A4</span>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-900"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {activeStudent.avatar_url
                    ? "Changer la photo de l'élève"
                    : "Ajouter la photo de l'élève"}
                </button>
              </div>
            </div>

            {/* ZONE DROITE (5 cols) : Fiche Rapide Élève Actif & Boutons Enregistrer */}
            <div className="lg:col-span-5 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              {/* FORMULAIRE DE SAISIE RAPIDE DE L'ÉLÈVE ACTIF + BOUTONS « ENREGISTRER » & « SUIVANT » */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-blue-700 text-white text-xs font-semibold">
                      {activeIndex + 1}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">
                      Élève actif : {activeStudent.last_name.toUpperCase()}{' '}
                      {activeStudent.first_name}
                    </span>
                  </div>

                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingId === activeStudent.id}
                      onChange={(e) =>
                        handlePhotoUpload(activeStudent.id, e.target.files?.[0])
                      }
                    />
                    {uploadingId === activeStudent.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-blue-700" />
                    )}
                    {activeStudent.avatar_url
                      ? 'Remplacer la photo de cet élève'
                      : 'Uploader la photo de cet élève'}
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Nom de l&apos;élève (MAJUSCULE)
                    </label>
                    <input
                      type="text"
                      value={activeStudent.last_name}
                      onChange={(e) =>
                        handleFieldChange(activeStudent.id, 'last_name', e.target.value)
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Prénoms de l&apos;élève
                    </label>
                    <input
                      type="text"
                      value={activeStudent.first_name}
                      onChange={(e) =>
                        handleFieldChange(activeStudent.id, 'first_name', e.target.value)
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Sexe
                    </label>
                    <select
                      value={activeStudent.gender?.toUpperCase() || ''}
                      onChange={(e) =>
                        handleFieldChange(activeStudent.id, 'gender', e.target.value)
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="">—</option>
                      <option value="F">F (Fille)</option>
                      <option value="M">M (Garçon)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Classe
                    </label>
                    <input
                      type="text"
                      value={classNameOverride}
                      onChange={(e) => setClassNameOverride(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  {/* Sélecteur Jour / Mois / Année */}
                  <div className="sm:col-span-7">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Date de naissance (Jour / Mois / Année)
                    </label>
                    <BirthDateSelect
                      value={activeStudent.date_of_birth}
                      onChange={(iso) =>
                        handleFieldChange(activeStudent.id, 'date_of_birth', iso)
                      }
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Lieu de naissance (à ...)
                    </label>
                    <input
                      type="text"
                      value={activeStudent.birth_place || ''}
                      onChange={(e) =>
                        handleFieldChange(activeStudent.id, 'birth_place', e.target.value)
                      }
                      placeholder={schoolInfo?.city || 'Ex: Lomé'}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>

                {/* Boutons d'action : Précédent / Enregistrer / Suivant / Enregistrer & Élève Suivant (Sans retour au début sur le dernier) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeIndex <= 0}
                      onClick={handlePrevStudent}
                      className="flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-40"
                      title="Revenir à la carte de l'élève précédent"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Précédent
                    </button>

                    <span className="text-[11px] font-semibold text-slate-600 px-1.5">
                      Élève <strong>{activeIndex + 1} / {localStudents.length}</strong>
                    </span>

                    <button
                      type="button"
                      disabled={activeIndex >= localStudents.length - 1}
                      onClick={handleNextStudent}
                      className="flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-40"
                      title="Passer à la carte de l'élève suivant"
                    >
                      Suivant
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() =>
                        handleGenerateSheets(
                          [activeStudent],
                          `${activeStudent.last_name}_${activeStudent.first_name}`,
                          { centerSingleCard: true }
                        )
                      }
                      className="flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      title="Générer uniquement la carte de cet élève en PDF"
                    >
                      <Printer className="h-3.5 w-3.5 text-blue-700" />
                      Carte PDF
                    </button>

                    <button
                      type="button"
                      disabled={isSavingCurrent}
                      onClick={async () => {
                        persistHeaderConfig()
                        const ok = await saveStudentToDb(activeStudent.id)
                        if (ok) toast.success('Carte de l’élève enregistrée !')
                      }}
                      className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold transition-colors flex items-center gap-1.5"
                    >
                      {isSavingCurrent ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5 text-emerald-700" />
                      )}
                      Enregistrer
                    </button>

                    <button
                      type="button"
                      disabled={isSavingCurrent}
                      onClick={handleSaveAndNextStudent}
                      className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-all flex items-center gap-1.5"
                      title={
                        activeIndex < localStudents.length - 1
                          ? "Enregistrer cette carte et passer immédiatement à l'élève suivant"
                          : 'Enregistrer la dernière carte de la classe'
                      }
                    >
                      {isSavingCurrent ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Save className="h-3.5 w-3.5" />
                          <span>
                            {activeIndex < localStudents.length - 1
                              ? 'Enregistrer & Élève Suivant'
                              : 'Enregistrer (Dernier élève)'}
                          </span>
                          {activeIndex < localStudents.length - 1 && (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* SECTION 3 : Liste Complète des Élèves de la Classe (Masquée par défaut, affichable en 1 clic) */}
          <div
            ref={studentListSectionRef}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowStudentList((prev) => !prev)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-2xs transition-all flex items-center gap-2"
                >
                  <Layers className="h-3.5 w-3.5 text-amber-300" />
                  <span>
                    {showStudentList
                      ? `Masquer la liste des élèves (${localStudents.length}) ▴`
                      : `Afficher la liste des élèves de la classe (${localStudents.length} élèves) ▾`}
                  </span>
                </button>

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                    photosReadyCount === localStudents.length
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {photosReadyCount === localStudents.length ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  {photosReadyCount}/{localStudents.length} avec photo
                </span>

                {showStudentList && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set(localStudents.map((s) => s.id)))}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700"
                    >
                      Tout cocher
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(
                          new Set(localStudents.filter((s) => Boolean(s.avatar_url)).map((s) => s.id))
                        )
                      }
                      className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800"
                    >
                      Avec photo uniquement
                    </button>
                  </div>
                )}
              </div>

              {showStudentList && (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative w-full sm:w-52">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Rechercher un élève..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-blue-700"
                    />
                  </div>

                  <div className="flex items-center rounded-xl bg-slate-100 p-0.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setFilterMode('all')}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        filterMode === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                      }`}
                    >
                      Tous ({localStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterMode('missing_photo')}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        filterMode === 'missing_photo'
                          ? 'bg-white text-amber-800 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Sans photo ({localStudents.length - photosReadyCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterMode('missing_info')}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        filterMode === 'missing_info'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Infos à compléter
                    </button>
                  </div>
                </div>
              )}
            </div>

            {showStudentList && (
              <div className="overflow-x-auto max-h-[260px] overflow-y-auto border-t border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                    <tr>
                      <th className="py-2 px-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className="inline-flex items-center justify-center text-blue-700"
                          title="Tout sélectionner / désélectionner"
                        >
                          {selectedIds.size === filteredStudents.length &&
                          filteredStudents.length > 0 ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="py-2 px-2 w-10">N°</th>
                      <th className="py-2 px-3">Photo</th>
                      <th className="py-2 px-3">Nom (Ordre A-Z)</th>
                      <th className="py-2 px-3">Prénoms</th>
                      <th className="py-2 px-3">Date de Naissance (J/M/A)</th>
                      <th className="py-2 px-3">Lieu de naissance</th>
                      <th className="py-2 px-3 text-center">Sexe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {filteredStudents.map((st, idx) => {
                      const isSelected = selectedIds.has(st.id)
                      const isActive = activeStudent.id === st.id
                      const isUploadingThis = uploadingId === st.id

                      return (
                        <tr
                          key={st.id}
                          onClick={() => selectStudentById(st.id)}
                          className={`transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-300'
                              : isSelected
                                ? 'hover:bg-slate-50'
                                : 'opacity-60 bg-slate-50/40'
                          }`}
                        >
                          <td
                            className="py-2 px-3 text-center"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleStudentSelection(st.id)
                            }}
                          >
                            {isSelected ? (
                              <CheckSquare className="h-4 w-4 text-blue-700 inline" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400 inline" />
                            )}
                          </td>

                          <td className="py-2 px-2 font-bold text-slate-500">{idx + 1}</td>

                          {/* Upload Photo en 1 clic */}
                          <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                            <label className="inline-flex items-center gap-2 cursor-pointer group">
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploadingThis}
                                onChange={(e) => handlePhotoUpload(st.id, e.target.files?.[0])}
                              />
                              <div className="h-9 w-8 rounded-md border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center relative">
                                {st.avatar_url ? (
                                  <img
                                    src={st.avatar_url}
                                    alt={st.first_name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <Camera className="h-3.5 w-3.5 text-slate-400" />
                                )}
                                {isUploadingThis && (
                                  <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                                    <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                                  </div>
                                )}
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold text-[10.5px] ${
                                  st.avatar_url
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                                }`}
                              >
                                {st.avatar_url ? 'Photo OK' : '+ Photo'}
                              </span>
                            </label>
                          </td>

                          <td className="py-2 px-3 font-semibold uppercase text-red-800">
                            {st.last_name}
                          </td>

                          <td className="py-2 px-3 font-bold text-slate-900">
                            {st.first_name}
                          </td>

                          <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                            <BirthDateSelect
                              compact
                              value={st.date_of_birth}
                              onChange={(iso) =>
                                handleFieldChange(st.id, 'date_of_birth', iso)
                              }
                            />
                          </td>

                          <td className="py-2 px-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={st.birth_place || ''}
                              onChange={(e) =>
                                handleFieldChange(st.id, 'birth_place', e.target.value)
                              }
                              placeholder={schoolInfo?.city || 'Ex: Lomé'}
                              className="w-full max-w-[120px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 focus:border-blue-700 outline-none"
                            />
                          </td>

                          <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={st.gender?.toUpperCase() || ''}
                              onChange={(e) =>
                                handleFieldChange(st.id, 'gender', e.target.value)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-700 outline-none"
                            >
                              <option value="">—</option>
                              <option value="F">F</option>
                              <option value="M">M</option>
                            </select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Barre d'État Inférieure (Status Bar façon Word / Affinity Publisher) */}
        <div className="border-t border-slate-200 bg-slate-900 text-slate-200 px-4 py-2.5 flex flex-col lg:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 flex-wrap text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              {cardTemplate === 'togo_iepp' ? 'Modèle 2 : Carte Pro' : 'Modèle 1 : Classique'}
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <strong className="text-white">
                {selectedCount} carte{selectedCount > 1 ? 's' : ''}
              </strong>{' '}
              →{' '}
              <strong className="text-amber-300">
                {pagesCount} page{pagesCount > 1 ? 's' : ''} A4
              </strong>
              {pagesCount > 1 && (
                <span className="text-slate-400">
                  {' '}
                  (10/page + {remainderOnLastPage} sur la dernière)
                </span>
              )}
            </span>
            <span className="text-slate-600 hidden sm:inline">|</span>
            <span className="hidden sm:inline text-slate-300">
              Photos : <strong className="text-emerald-300">{photosReadyCount}/{localStudents.length}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap w-full lg:w-auto justify-end">
            {/* Curseur de zoom dans la barre d'état */}
            <div className="hidden sm:flex items-center gap-1.5 bg-white/5 rounded-lg px-2 py-1 ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => {
                  if (viewMode === 'paper') {
                    setPaperZoom(Math.max(0.4, Number((effectivePaperZoom - 0.1).toFixed(2))))
                  } else {
                    setPreviewZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))
                  }
                }}
                className="text-slate-300 hover:text-white"
                title="Dézoomer"
              >
                <Minus className="h-3 w-3" />
              </button>
              <input
                type="range"
                min={viewMode === 'paper' ? 0.4 : 0.75}
                max={viewMode === 'paper' ? 1.25 : 1.3}
                step={0.05}
                value={viewMode === 'paper' ? effectivePaperZoom : previewZoom}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (viewMode === 'paper') setPaperZoom(v)
                  else setPreviewZoom(v)
                }}
                className="w-20 accent-amber-300 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  if (viewMode === 'paper') {
                    setPaperZoom(Math.min(1.25, Number((effectivePaperZoom + 0.1).toFixed(2))))
                  } else {
                    setPreviewZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))
                  }
                }}
                className="text-slate-300 hover:text-white"
                title="Zoomer"
              >
                <Plus className="h-3 w-3" />
              </button>
              <span className="text-[10.5px] font-mono font-bold text-amber-200 min-w-[36px] text-right">
                {Math.round((viewMode === 'paper' ? effectivePaperZoom : previewZoom) * 100)}%
              </span>
            </div>

            {mode === 'modal' && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-slate-200 text-xs font-bold hover:bg-white/10 transition-colors"
              >
                Fermer
              </button>
            )}

            <button
              type="button"
              disabled={isGenerating || selectedCount === 0}
              onClick={() => handleGenerateSheets(printableStudents)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 text-xs sm:text-sm font-semibold shadow-md hover:brightness-105 transition-all flex items-center gap-2 disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              Générer le PDF ({selectedCount} carte{selectedCount > 1 ? 's' : ''})
            </button>
          </div>
        </div>
      </div>

      {/* CONTENEUR D'IMPRESSION DIRECTE A4 (masqué à l'écran, visible uniquement lors de window.print()) */}
      <div className="idcard-print-root" aria-hidden={!isPrinting}>
        <IdCardPrintPages
          pages={paperPagesForPrint}
          layout={paperLayout}
          designWidth={
            cardTemplate === 'togo_iepp' ? TOGO_CARD_DESIGN_WIDTH : CLASSIC_CARD_DESIGN_WIDTH
          }
          renderCard={(st) => renderCardForStudent(st, 'paper')}
          showCropMarks={showCropMarks}
        />
      </div>
    </div>
  )
}
