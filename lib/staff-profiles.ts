import * as XLSX from 'xlsx'
import { saveOrShareBlob } from '@/lib/mobile-file-share'

export type StaffGender = 'M' | 'F' | ''

export interface StaffProfileFields {
  last_name: string
  first_name: string
  gender: StaffGender
  matricule: string
  assigned_class: string
  date_of_birth: string
  academic_diploma: string
  academic_diploma_year: string
  professional_diploma: string
  professional_diploma_year: string
  category: string
  first_service_date: string
  first_post: string
  first_post_year: string
  current_post: string
  job_function: string
  corps: string
  phone: string
  emergency_contact: string
  bank_name: string
  bank_account_number: string
}

export interface StaffMemberRecord extends StaffProfileFields {
  /** Identifiant de la fiche `staff_profiles` (si déjà enregistrée) */
  profile_id: string | null
  /** Identifiant dans `user_school_roles` (null si importé uniquement comme fiche RH sans compte) */
  user_school_role_id: string | null
  /** Identifiant `auth.users` (null si pas encore de compte activé) */
  user_id: string | null
  /** Identifiant d'invitation en attente dans `staff_invitation_codes` */
  invitation_id?: string | null
  /** Code d'invitation en attente (6 caractères) */
  invitation_code?: string | null
  full_name: string
  role: string
  is_active: boolean
  has_account: boolean
}

export const STAFF_JOB_FUNCTION_OPTIONS = [
  'Directeur',
  'Directrice',
  'Adjoint',
  'Adjointe',
] as const

export const STAFF_CORPS_LIST = [
  'I',
  'IS',
  'IA',
  'IAS',
  'MA',
  'MP',
  'DPE',
] as const

export const STAFF_ACADEMIC_DIPLOMAS = [
  'CEPD',
  'BEPC',
  'BAC 1',
  'BAC 2',
  'BAC + 2',
  'Licence',
  'Master',
  'Doctorat',
] as const

export const STAFF_PROFESSIONAL_DIPLOMAS = [
  'CAP',
  'DPE',
] as const

export const STAFF_CATEGORIES = [
  'A1',
  'A2',
  'A3',
  'A',
  'B',
  'C',
  'D',
] as const

export const STAFF_YEAR_OPTIONS: string[] = Array.from(
  { length: 2030 - 1980 + 1 },
  (_, i) => String(1980 + i)
)

/**
 * Déduit automatiquement la catégorie de la Fonction Publique / Enseignement selon le diplôme académique :
 * - CEPD / CEP -> D
 * - BEPC / BAC 1 -> C
 * - BAC 2 -> B
 * - BAC + 2 (BTS / DEUG / DUT) -> A3
 * - Licence -> A2
 * - Master / Doctorat -> A1
 */
export function inferCategoryFromDiploma(academicDiploma?: string | null): string {
  const raw = (academicDiploma || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (!raw) return ''
  if (raw.includes('master') || raw.includes('doctorat') || raw.includes('dea') || raw.includes('dess')) {
    return 'A1'
  }
  if (raw.includes('licence') || raw.includes('maitrise')) {
    return 'A2'
  }
  if (raw.includes('bac + 2') || raw.includes('bac+2') || raw.includes('bts') || raw.includes('dut') || raw.includes('deug')) {
    return 'A3'
  }
  if (raw === 'bac 2' || raw === 'bac2' || raw === 'bac' || raw.includes('baccalaureat')) {
    return 'B'
  }
  if (raw.includes('bepc') || raw === 'bac 1' || raw === 'bac1' || raw.includes('probatoire')) {
    return 'C'
  }
  if (raw.includes('cepd') || raw === 'cep') {
    return 'D'
  }
  return ''
}

export type StaffCycleGroupKey = 'primaire' | 'maternelle' | 'secondaire'

export interface StaffCycleClassGroup {
  key: StaffCycleGroupKey
  label: string
  items: string[]
}

const DEFAULT_CYCLE_CLASSES: Record<StaffCycleGroupKey, string[]> = {
  primaire: ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
  maternelle: ['Section 1', 'Section 2', 'Petite Section', 'Moyenne Section', 'Grande Section'],
  secondaire: ['6ème', '5ème', '4ème', '3ème', '2nde', '1ère', 'Terminale'],
}

function classifyClassCycle(className: string): StaffCycleGroupKey {
  const n = (className || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const compact = n.replace(/[^a-z0-9]/g, '')
  if (
    compact.includes('section') ||
    compact === 's1' ||
    compact === 's2' ||
    compact === 'ps' ||
    compact === 'ms' ||
    compact === 'gs' ||
    n.includes('maternelle') ||
    n.includes('garderie') ||
    n.includes('creche')
  ) {
    return 'maternelle'
  }
  if (
    compact.startsWith('6e') ||
    compact.startsWith('5e') ||
    compact.startsWith('4e') ||
    compact.startsWith('3e') ||
    compact.startsWith('2nd') ||
    compact.startsWith('1er') ||
    compact.startsWith('1re') ||
    compact.startsWith('tle') ||
    compact.startsWith('term') ||
    n.includes('seconde') ||
    n.includes('premiere') ||
    n.includes('terminale') ||
    n.includes('college') ||
    n.includes('lycee')
  ) {
    return 'secondaire'
  }
  return 'primaire'
}

/**
 * Regroupe les classes disponibles dans l'ordre strict : 1. Primaire, 2. Maternelle, 3. Secondaire,
 * en fusionnant les classes réelles de l'école avec les sections standards.
 */
export function groupClassesByCycleForStaff(availableClasses: string[]): StaffCycleClassGroup[] {
  const buckets: Record<StaffCycleGroupKey, string[]> = {
    primaire: [],
    maternelle: [],
    secondaire: [],
  }

  const addUnique = (cycle: StaffCycleGroupKey, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    if (!buckets[cycle].some(existing => existing.toLowerCase() === trimmed.toLowerCase())) {
      buckets[cycle].push(trimmed)
    }
  }

  for (const cls of availableClasses) {
    addUnique(classifyClassCycle(cls), cls)
  }

  for (const cycle of ['primaire', 'maternelle', 'secondaire'] as StaffCycleGroupKey[]) {
    if (buckets[cycle].length === 0) {
      for (const std of DEFAULT_CYCLE_CLASSES[cycle]) {
        addUnique(cycle, std)
      }
    } else {
      for (const std of DEFAULT_CYCLE_CLASSES[cycle]) {
        addUnique(cycle, std)
      }
    }
  }

  return [
    { key: 'primaire', label: 'Primaire', items: buckets.primaire },
    { key: 'maternelle', label: 'Maternelle', items: buckets.maternelle },
    { key: 'secondaire', label: 'Secondaire', items: buckets.secondaire },
  ]
}

/**
 * Adapte automatiquement la fonction occupée selon le sexe choisi :
 * - Homme (M) : Directeur ou Adjoint
 * - Femme (F) : Directrice ou Adjointe
 */
export function adaptFunctionToGender(jobFunction: string, gender: StaffGender): string {
  const trimmed = (jobFunction || '').trim()
  if (!trimmed || !gender) return trimmed
  const lower = trimmed.toLowerCase()
  if (gender === 'M') {
    if (lower === 'directrice') return 'Directeur'
    if (lower === 'adjointe') return 'Adjoint'
  } else if (gender === 'F') {
    if (lower === 'directeur') return 'Directrice'
    if (lower === 'adjoint') return 'Adjointe'
  }
  return trimmed
}

export const STAFF_ROLE_LABELS: Record<string, string> = {
  admin: 'Administrateur',
  directeur: 'Directeur',
  censeur: 'Censeur',
  enseignant: 'Enseignant',
  comptable: 'Comptable',
  secretaire: 'Secrétaire',
  surveillant: 'Surveillant',
  conseiller: 'Conseiller',
}

export function formatStaffRoleLabel(role: string): string {
  return STAFF_ROLE_LABELS[role] || role || 'Personnel'
}

export function normalizeStaffText(raw?: string | null): string {
  return (raw || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function normalizeStaffGender(raw?: string | null): StaffGender {
  const n = normalizeStaffText(raw)
  if (!n) return ''
  if (n === 'm' || n === 'h' || n.startsWith('masc') || n === 'homme' || n === 'garcon') return 'M'
  if (n === 'f' || n.startsWith('fem') || n === 'femme' || n === 'fille') return 'F'
  return ''
}

export function splitStaffFullName(fullName?: string | null): {
  last_name: string
  first_name: string
} {
  const cleaned = (fullName || '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return { last_name: '', first_name: '' }
  const parts = cleaned.split(' ')
  if (parts.length === 1) {
    return { last_name: parts[0].toUpperCase(), first_name: '' }
  }
  const upperPrefix: string[] = []
  let idx = 0
  while (idx < parts.length - 1) {
    const tok = parts[idx]
    const letters = tok.replace(/[^a-zA-ZÀ-ÿ]/g, '')
    if (letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
      upperPrefix.push(tok)
      idx++
    } else {
      break
    }
  }
  if (upperPrefix.length > 0 && idx < parts.length) {
    return {
      last_name: upperPrefix.join(' '),
      first_name: parts.slice(idx).join(' '),
    }
  }
  const lastTok = parts[parts.length - 1]
  const lastLetters = lastTok.replace(/[^a-zA-ZÀ-ÿ]/g, '')
  if (lastLetters.length > 1 && lastLetters === lastLetters.toUpperCase() && lastLetters !== lastLetters.toLowerCase()) {
    return {
      last_name: lastTok,
      first_name: parts.slice(0, -1).join(' '),
    }
  }
  return {
    last_name: parts[0].toUpperCase(),
    first_name: parts.slice(1).join(' '),
  }
}

export function formatStaffFullName(lastName?: string | null, firstName?: string | null, fallback?: string | null): string {
  const l = (lastName || '').trim().toUpperCase()
  const f = (firstName || '').trim()
  const combined = [l, f].filter(Boolean).join(' ').trim()
  return combined || (fallback || '').trim() || 'Membre du personnel'
}

const DOSSIER_KEYS: (keyof StaffProfileFields)[] = [
  'last_name',
  'first_name',
  'gender',
  'matricule',
  'assigned_class',
  'date_of_birth',
  'academic_diploma',
  'academic_diploma_year',
  'professional_diploma',
  'professional_diploma_year',
  'category',
  'first_service_date',
  'first_post',
  'first_post_year',
  'current_post',
  'job_function',
  'corps',
  'phone',
  'emergency_contact',
  'bank_name',
  'bank_account_number',
]

export function computeStaffDossierCompletion(staff: Partial<StaffProfileFields>): {
  filled: number
  total: number
  percent: number
} {
  const total = DOSSIER_KEYS.length
  let filled = 0
  for (const key of DOSSIER_KEYS) {
    const val = (staff[key] || '').toString().trim()
    if (val !== '') filled++
  }
  return {
    filled,
    total,
    percent: Math.round((filled / total) * 100),
  }
}

export function inferStaffRoleFromFunction(jobFunction?: string | null, fallbackRole = 'enseignant'): string {
  const n = normalizeStaffText(jobFunction)
  if (!n) return fallbackRole
  if (n.includes('direct')) return 'directeur'
  if (n.includes('censeur')) return 'censeur'
  if (n.includes('comptab')) return 'comptable'
  if (n.includes('secret')) return 'secretaire'
  if (n.includes('surveill')) return 'surveillant'
  if (n.includes('conseil')) return 'conseiller'
  if (n.includes('admin')) return 'admin'
  if (n.includes('enseign') || n.includes('maitr') || n.includes('prof') || n.includes('institut') || n.includes('adjoint')) return 'enseignant'
  return fallbackRole
}

export interface ParsedStaffImportRow extends StaffProfileFields {
  rowIndex: number
  role: string
  full_name: string
}

const EXCEL_HEADER_ALIASES: Array<{
  field: keyof StaffProfileFields | 'full_name' | 'role'
  aliases: string[]
}> = [
  { field: 'full_name', aliases: ['nom et prenom', 'nom et prenoms', 'noms et prenoms', 'nom complet', 'identite', 'personnel'] },
  { field: 'last_name', aliases: ['nom', 'nom de famille', 'noms'] },
  { field: 'first_name', aliases: ['prenom', 'prenoms'] },
  { field: 'gender', aliases: ['sexe', 'genre', 'sex'] },
  { field: 'matricule', aliases: ['matricule', 'n matricule', 'numero matricule', 'no matricule', 'mat'] },
  { field: 'assigned_class', aliases: ['classe', 'classe tenue', 'classe affectee', 'section'] },
  { field: 'date_of_birth', aliases: ['date de naissance', 'date naissance', 'ne le', 'nee le', 'ddn'] },
  { field: 'academic_diploma', aliases: ['diplome academique', 'diplomes academiques', 'dipl academique', 'dipl acad'] },
  { field: 'academic_diploma_year', aliases: ['annee diplome academique', 'annee diplome acad', 'annee d obtention du diplome academique', 'annee obtention diplome academique', 'annee acad'] },
  { field: 'professional_diploma', aliases: ['diplome professionnel', 'diplomes professionnels', 'dipl professionnel', 'dipl prof'] },
  { field: 'professional_diploma_year', aliases: ['annee diplome professionnel', 'annee diplome prof', 'annee d obtention du diplome professionnel', 'annee obtention diplome professionnel', 'annee prof'] },
  { field: 'category', aliases: ['categorie', 'cat', 'categorie fonction publique'] },
  { field: 'first_service_date', aliases: ['premiere prise de service', '1ere prise de service', 'date premiere prise de service', 'date 1ere prise de service', 'prise de service'] },
  { field: 'first_post', aliases: ['premier poste', '1er poste', 'poste initial'] },
  { field: 'first_post_year', aliases: ['annee premier poste', 'annee d obtention du premier poste', 'annee obtention premier poste', 'annee 1er poste'] },
  { field: 'current_post', aliases: ['poste actuel', 'affectation actuelle', 'etablissement actuel'] },
  { field: 'job_function', aliases: ['fonction occupee', 'fonction', 'qualite', 'statut agent', 'adjoint directeur'] },
  { field: 'corps', aliases: ['corps', 'corps enseignant'] },
  { field: 'role', aliases: ['role', 'role systeme', 'profil acces'] },
  { field: 'phone', aliases: ['telephone', 'numero de telephone', 'n telephone', 'tel', 'contact'] },
  { field: 'emergency_contact', aliases: ['personne a prevenir', 'contact urgence', 'a prevenir', 'personne urgence'] },
  { field: 'bank_name', aliases: ['banque', 'etablissement bancaire', 'nom banque'] },
  { field: 'bank_account_number', aliases: ['numero bancaire', 'n bancaire', 'numero de compte', 'compte bancaire', 'rib', 'iban'] },
]

function formatExcelCellValue(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const d = String(raw.getDate()).padStart(2, '0')
    const m = String(raw.getMonth() + 1).padStart(2, '0')
    const y = raw.getFullYear()
    return `${d}/${m}/${y}`
  }
  if (typeof raw === 'number' && !isNaN(raw)) {
    if (raw > 7300 && raw < 60000 && Number.isInteger(raw)) {
      const parsed = XLSX.SSF.parse_date_code(raw)
      if (parsed && parsed.y >= 1920 && parsed.y <= 2050) {
        return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`
      }
    }
    return String(raw).trim()
  }
  return String(raw).replace(/\s+/g, ' ').trim()
}

function matchStaffColumnField(header: string): (keyof StaffProfileFields | 'full_name' | 'role') | null {
  const norm = normalizeStaffText(header)
  if (!norm) return null
  for (const entry of EXCEL_HEADER_ALIASES) {
    if (entry.aliases.some(a => norm === a)) {
      return entry.field
    }
  }
  for (const entry of EXCEL_HEADER_ALIASES) {
    if (entry.aliases.some(a => a.length >= 5 && (norm.includes(a) || a.includes(norm)))) {
      return entry.field
    }
  }
  return null
}

/**
 * Parse un fichier Excel (.xlsx, .xls, .csv, .ods) contenant la liste et les dossiers du personnel.
 */
export function parseStaffExcelWorkbook(
  arrayBuffer: ArrayBuffer,
  fileName?: string
): { rows: ParsedStaffImportRow[]; detectedColumns: string[] } {
  const isCsv = fileName?.toLowerCase().endsWith('.csv')
  let wb: XLSX.WorkBook
  if (isCsv) {
    const rawText = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer)).replace(/^\uFEFF/, '')
    const firstLine = rawText.split(/\r?\n/)[0] || ''
    wb = XLSX.read(rawText, { type: 'string', FS: firstLine.includes(';') ? ';' : undefined, raw: true })
  } else {
    wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true })
  }

  const sheetName = wb.SheetNames?.[0]
  if (!sheetName) {
    throw new Error('Le fichier Excel ne contient aucune feuille.')
  }

  const ws = wb.Sheets[sheetName]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null })
  if (!matrix || matrix.length === 0) {
    throw new Error('La feuille Excel est vide.')
  }

  let headerRowIdx = -1
  let bestMatches = 0
  const scanLimit = Math.min(20, matrix.length)

  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] || []
    let matchCount = 0
    let hasNameCol = false
    for (const cell of row) {
      if (cell === null || cell === undefined) continue
      const field = matchStaffColumnField(String(cell))
      if (field) {
        matchCount++
        if (field === 'last_name' || field === 'first_name' || field === 'full_name') {
          hasNameCol = true
        }
      }
    }
    if (hasNameCol && matchCount > bestMatches) {
      bestMatches = matchCount
      headerRowIdx = r
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Impossible de détecter les en-têtes du personnel. Vérifiez la présence d’une colonne « Nom » (ou « Nom et Prénom »).'
    )
  }

  const headerRow = matrix[headerRowIdx] || []
  const colToField = new Map<number, keyof StaffProfileFields | 'full_name' | 'role'>()
  const detectedColumns: string[] = []

  headerRow.forEach((cell, colIdx) => {
    if (cell === null || cell === undefined) return
    const rawHeader = String(cell).trim()
    const field = matchStaffColumnField(rawHeader)
    if (field && !Array.from(colToField.values()).includes(field)) {
      colToField.set(colIdx, field)
      detectedColumns.push(rawHeader)
    }
  })

  const parsedRows: ParsedStaffImportRow[] = []

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] || []
    const getVal = (f: keyof StaffProfileFields | 'full_name' | 'role'): string => {
      for (const [colIdx, mapped] of colToField.entries()) {
        if (mapped === f) return formatExcelCellValue(row[colIdx])
      }
      return ''
    }

    let lastName = getVal('last_name')
    let firstName = getVal('first_name')
    const combinedName = getVal('full_name')

    if ((!lastName || !firstName) && combinedName) {
      const split = splitStaffFullName(combinedName)
      if (!lastName) lastName = split.last_name
      if (!firstName) firstName = split.first_name
    }

    if (!lastName && !firstName) continue

    const jobFunction = getVal('job_function')
    const academicDiploma = getVal('academic_diploma')
    const explicitCategory = getVal('category').toUpperCase()
    const resolvedCategory = explicitCategory || inferCategoryFromDiploma(academicDiploma)
    const rawRole = normalizeStaffText(getVal('role'))
    const role = rawRole
      ? inferStaffRoleFromFunction(rawRole, 'enseignant')
      : inferStaffRoleFromFunction(jobFunction, 'enseignant')

    const fullName = formatStaffFullName(lastName, firstName)

    parsedRows.push({
      rowIndex: r + 1,
      last_name: lastName.toUpperCase(),
      first_name: firstName,
      full_name: fullName,
      gender: normalizeStaffGender(getVal('gender')),
      matricule: getVal('matricule'),
      assigned_class: getVal('assigned_class'),
      date_of_birth: getVal('date_of_birth'),
      academic_diploma: academicDiploma,
      academic_diploma_year: getVal('academic_diploma_year'),
      professional_diploma: getVal('professional_diploma'),
      professional_diploma_year: getVal('professional_diploma_year'),
      category: resolvedCategory,
      first_service_date: getVal('first_service_date'),
      first_post: getVal('first_post'),
      first_post_year: getVal('first_post_year'),
      current_post: getVal('current_post'),
      job_function: jobFunction,
      corps: getVal('corps').toUpperCase(),
      role,
      phone: getVal('phone'),
      emergency_contact: getVal('emergency_contact'),
      bank_name: getVal('bank_name'),
      bank_account_number: getVal('bank_account_number'),
    })
  }

  if (parsedRows.length === 0) {
    throw new Error('Aucun membre du personnel valide trouvé sous les en-têtes.')
  }

  return { rows: parsedRows, detectedColumns }
}

const STAFF_EXCEL_COLUMNS: Array<{
  header: string
  key: keyof StaffProfileFields
  width: number
  group: 'IDENTITÉ & FONCTION' | 'QUALIFICATIONS & CATÉGORIE' | 'CARRIÈRE & AFFECTATION' | 'CONTACTS & BANQUE'
}> = [
  { header: 'Nom', key: 'last_name', width: 19, group: 'IDENTITÉ & FONCTION' },
  { header: 'Prénom', key: 'first_name', width: 21, group: 'IDENTITÉ & FONCTION' },
  { header: 'Sexe', key: 'gender', width: 7, group: 'IDENTITÉ & FONCTION' },
  { header: 'N° Matricule', key: 'matricule', width: 15, group: 'IDENTITÉ & FONCTION' },
  { header: 'Date de naissance', key: 'date_of_birth', width: 16, group: 'IDENTITÉ & FONCTION' },
  { header: 'Classe tenue', key: 'assigned_class', width: 14, group: 'IDENTITÉ & FONCTION' },
  { header: 'Fonction occupée', key: 'job_function', width: 16, group: 'IDENTITÉ & FONCTION' },
  { header: 'Corps', key: 'corps', width: 10, group: 'IDENTITÉ & FONCTION' },
  { header: 'Diplôme académique', key: 'academic_diploma', width: 18, group: 'QUALIFICATIONS & CATÉGORIE' },
  { header: 'Année diplôme acad.', key: 'academic_diploma_year', width: 16, group: 'QUALIFICATIONS & CATÉGORIE' },
  { header: 'Catégorie', key: 'category', width: 11, group: 'QUALIFICATIONS & CATÉGORIE' },
  { header: 'Diplôme professionnel', key: 'professional_diploma', width: 18, group: 'QUALIFICATIONS & CATÉGORIE' },
  { header: 'Année diplôme prof.', key: 'professional_diploma_year', width: 16, group: 'QUALIFICATIONS & CATÉGORIE' },
  { header: '1ère prise de service', key: 'first_service_date', width: 18, group: 'CARRIÈRE & AFFECTATION' },
  { header: '1er poste', key: 'first_post', width: 22, group: 'CARRIÈRE & AFFECTATION' },
  { header: 'Année 1er poste', key: 'first_post_year', width: 15, group: 'CARRIÈRE & AFFECTATION' },
  { header: 'Poste actuel', key: 'current_post', width: 22, group: 'CARRIÈRE & AFFECTATION' },
  { header: 'Téléphone', key: 'phone', width: 17, group: 'CONTACTS & BANQUE' },
  { header: 'Personne à prévenir', key: 'emergency_contact', width: 26, group: 'CONTACTS & BANQUE' },
  { header: 'Banque', key: 'bank_name', width: 15, group: 'CONTACTS & BANQUE' },
  { header: 'Numéro bancaire', key: 'bank_account_number', width: 24, group: 'CONTACTS & BANQUE' },
]

export async function exportStaffDirectoryExcel(params: {
  staffList: StaffMemberRecord[]
  schoolName?: string
  templateOnly?: boolean
}): Promise<void> {
  const { staffList, schoolName = 'Établissement Scolaire', templateOnly = false } = params
  const ExcelJSModule = await import('exceljs')
  const ExcelJS = (ExcelJSModule as unknown as { default?: typeof import('exceljs') }).default || ExcelJSModule

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Scogestia'
  wb.created = new Date()

  const ws = wb.addWorksheet('Personnel', {
    views: [{ state: 'frozen', ySplit: 7, xSplit: 3 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 },
    },
  })

  const totalCols = STAFF_EXCEL_COLUMNS.length + 1 // 22 colonnes (N° + 21 champs)
  const midCol = Math.floor(totalCols / 2)

  // Lignes 1 & 2 : En-tête Institutionnel Officiel (Gauche : Établissement / Droite : République Togolaise)
  ws.mergeCells(1, 1, 1, midCol)
  const leftTop = ws.getCell(1, 1)
  leftTop.value = 'MINISTÈRE DES ENSEIGNEMENTS PRIMAIRE ET SECONDAIRE'
  leftTop.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } }
  leftTop.alignment = { horizontal: 'left', vertical: 'middle' }

  ws.mergeCells(1, midCol + 1, 1, totalCols)
  const rightTop = ws.getCell(1, midCol + 1)
  rightTop.value = 'RÉPUBLIQUE TOGOLAISE'
  rightTop.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1E293B' } }
  rightTop.alignment = { horizontal: 'right', vertical: 'middle' }
  ws.getRow(1).height = 18

  ws.mergeCells(2, 1, 2, midCol)
  const leftSub = ws.getCell(2, 1)
  leftSub.value = `ÉTABLISSEMENT : ${schoolName.toUpperCase()}`
  leftSub.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1B365D' } }
  leftSub.alignment = { horizontal: 'left', vertical: 'middle' }

  ws.mergeCells(2, midCol + 1, 2, totalCols)
  const rightSub = ws.getCell(2, midCol + 1)
  rightSub.value = 'Travail - Liberté - Patrie'
  rightSub.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } }
  rightSub.alignment = { horizontal: 'right', vertical: 'middle' }
  ws.getRow(2).height = 18

  // Ligne 3 : Espace fin respirant
  ws.getRow(3).height = 6

  // Ligne 4 : Bannière Titre Officiel (Bleu Marine Profond #1B365D + filet Or)
  ws.mergeCells(4, 1, 4, totalCols)
  const bannerCell = ws.getCell(4, 1)
  bannerCell.value = templateOnly
    ? `MODÈLE OFFICIEL D'IMPORTATION DU PERSONNEL — ${schoolName.toUpperCase()}`
    : `ÉTAT NOMINATIF ET DOSSIERS DU PERSONNEL — ${schoolName.toUpperCase()}`
  bannerCell.font = { name: 'Calibri', size: 13.5, bold: true, color: { argb: 'FFFFFFFF' } }
  bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } }
  bannerCell.alignment = { horizontal: 'center', vertical: 'middle' }
  bannerCell.border = {
    top: { style: 'medium', color: { argb: 'FF0F172A' } },
    bottom: { style: 'medium', color: { argb: 'FFD97706' } },
  }
  ws.getRow(4).height = 30

  // Ligne 5 : Barre de synthèse statistique
  ws.mergeCells(5, 1, 5, totalCols)
  const metaCell = ws.getCell(5, 1)
  const countMen = staffList.filter(s => s.gender === 'M').length
  const countWomen = staffList.filter(s => s.gender === 'F').length
  metaCell.value = templateOnly
    ? 'Complétez une ligne par membre (enseignant ou administration) puis importez ce fichier dans Scogestia.'
    : `Effectif total : ${staffList.length} membre(s)   |   Hommes (M) : ${countMen}   |   Femmes (F) : ${countWomen}   |   Édité le ${new Date().toLocaleDateString('fr-FR')}`
  metaCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } }
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
  metaCell.alignment = { horizontal: 'center', vertical: 'middle' }
  metaCell.border = {
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  }
  ws.getRow(5).height = 22

  // Ligne 6 : Bandeaux de groupes fusionnés par section RH
  const groupColors: Record<string, string> = {
    'IDENTITÉ & FONCTION': 'FF1E3A8A',
    'QUALIFICATIONS & CATÉGORIE': 'FF065F46',
    'CARRIÈRE & AFFECTATION': 'FF92400E',
    'CONTACTS & BANQUE': 'FF0F172A',
  }

  ws.getRow(6).height = 22
  const numGroupCell = ws.getCell(6, 1)
  numGroupCell.value = ''
  numGroupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }

  let gStart = 2
  while (gStart <= totalCols) {
    const grpName = STAFF_EXCEL_COLUMNS[gStart - 2].group
    let gEnd = gStart
    while (gEnd + 1 <= totalCols && STAFF_EXCEL_COLUMNS[gEnd - 1].group === grpName) {
      gEnd++
    }
    if (gEnd > gStart) {
      ws.mergeCells(6, gStart, 6, gEnd)
    }
    const gCell = ws.getCell(6, gStart)
    gCell.value = grpName
    gCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } }
    gCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: groupColors[grpName] || 'FF1E293B' },
    }
    gCell.alignment = { horizontal: 'center', vertical: 'middle' }
    for (let c = gStart; c <= gEnd; c++) {
      ws.getCell(6, c).border = {
        top: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        bottom: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        left: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        right: { style: 'thin', color: { argb: 'FFFFFFFF' } },
      }
    }
    gStart = gEnd + 1
  }

  // Ligne 7 : En-têtes des 22 colonnes
  const headers = ['N°', ...STAFF_EXCEL_COLUMNS.map(c => c.header)]
  const headerRow = ws.getRow(7)
  headers.forEach((h, i) => {
    headerRow.getCell(i + 1).value = h
  })
  headerRow.height = 28
  headerRow.eachCell(cell => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF64748B' } },
      right: { style: 'thin', color: { argb: 'FF64748B' } },
    }
  })

  ws.columns = [
    { width: 6 },
    ...STAFF_EXCEL_COLUMNS.map(c => ({ width: c.width })),
  ]

  const rowsToWrite: StaffProfileFields[] = templateOnly
    ? [
        {
          last_name: 'KODJO',
          first_name: 'Afiavi',
          gender: 'F',
          matricule: 'Privé',
          assigned_class: 'CE1',
          date_of_birth: '14/05/1989',
          academic_diploma: 'Licence',
          academic_diploma_year: '2012',
          professional_diploma: 'CAP',
          professional_diploma_year: '2015',
          category: 'A2',
          first_service_date: '01/10/2015',
          first_post: 'EPP Agodéké',
          first_post_year: '2015',
          current_post: schoolName,
          job_function: 'Adjointe',
          corps: 'I',
          phone: '+228 90 00 00 00',
          emergency_contact: 'KODJO Komi (+228 91 00 00 00)',
          bank_name: 'UTB',
          bank_account_number: 'TG001 01001 0000123456 78',
        },
      ]
    : staffList

  const centeredKeys = new Set<keyof StaffProfileFields>([
    'gender',
    'matricule',
    'date_of_birth',
    'assigned_class',
    'corps',
    'category',
    'academic_diploma_year',
    'professional_diploma_year',
    'first_service_date',
    'first_post_year',
  ])

  rowsToWrite.forEach((item, idx) => {
    const resolvedItemCategory = item.category || inferCategoryFromDiploma(item.academic_diploma)
    const values = [
      idx + 1,
      ...STAFF_EXCEL_COLUMNS.map(c =>
        c.key === 'category' ? resolvedItemCategory : item[c.key] || ''
      ),
    ]
    const dataRow = ws.addRow(values)
    dataRow.height = 21
    const isEven = idx % 2 === 1
    dataRow.eachCell((cell, colNumber) => {
      const colMeta = colNumber >= 2 ? STAFF_EXCEL_COLUMNS[colNumber - 2] : null
      const isBoldCol = colNumber === 2 || colMeta?.key === 'category' || colMeta?.key === 'corps'
      cell.font = {
        name: 'Calibri',
        size: 10,
        color: { argb: 'FF0F172A' },
        bold: isBoldCol,
        italic: colMeta?.key === 'corps' && String(cell.value) === 'I',
      }
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
      }
      cell.alignment = {
        horizontal:
          colNumber === 1 || (colMeta && centeredKeys.has(colMeta.key))
            ? 'center'
            : 'left',
        vertical: 'middle',
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      }
    })
  })

  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const fileName = templateOnly
    ? 'Modele_Officiel_Personnel_Scogestia.xlsx'
    : `Etat_Personnel_${schoolName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`
  await saveOrShareBlob({ blob, filename: fileName, title: fileName })
}
