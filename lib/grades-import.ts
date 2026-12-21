import * as XLSX from 'xlsx'
import {
  assignAlphabeticalTieRanks,
  compareStudentNamesAlpha,
  getCoefficientForSubject,
  getPrimarySubjectMaxScore,
  isPrimarySubjectAllowedForClass,
} from '@/lib/academic-curriculum'
import {
  AverageScale,
  ClassResultsReport,
  ComputedStudentRow,
  ExportClassItem,
  ExportColumnDef,
  ExportCycle,
  ExportStudentItem,
  ExportSubjectItem,
  FilterMode,
  getAppreciation,
  getLegendText,
  getPeriodLabel,
  normalizeGender,
  PrimaryPeriodKey,
  RecapGenderStats,
  SortMode,
  SubjectStatsRow,
} from '@/lib/grades-export'

export interface ParsedExcelColumn {
  colIndex: number
  rawHeader: string
  cleanName: string
  explicitCoef: number | null
  maxObservedScore: number
  suggestedMaxScore: number
  hasAnyGrade: boolean
}

export interface ParsedExcelStudentRow {
  rowIndex: number
  rowNumberLabel: string
  matricule: string
  fullName: string
  lastName: string
  firstName: string
  gender: 'M' | 'F' | ''
  /** Map colIndex -> numeric score (or null if blank/absent) */
  scoresByColIndex: Record<number, number | null>
  /** Also keyed by parsed column key `col_${colIndex}` */
  scores: Record<string, number | null>
}

export interface ParsedExcelSheetResult {
  sheetName: string
  allSheetNames: string[]
  detectedTitle: string | null
  detectedDivisor: number | null
  detectedPrimaryPeriod: PrimaryPeriodKey | null
  detectedSecondaryTerm: string | null
  columns: ParsedExcelColumn[]
  rows: ParsedExcelStudentRow[]
  warnings: string[]
}

export interface StudentMatchResult {
  excelRowIndex: number
  excelFullName: string
  matchedStudentId: string | null
  matchMethod: 'matricule' | 'exact_name' | 'reversed_name' | 'token_name' | 'fuzzy_name' | 'unique_surname' | 'unmatched'
}

export interface SubjectMappingItem {
  colKey: string
  colIndex: number
  excelName: string
  maxScore: number
  coefficient: number
  matchedSubjectId: string | null
  confidence: 'exact' | 'synonym' | 'partial' | 'unmatched'
}

export function normalizeImportText(raw?: string | null): string {
  return (raw || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function parseFrenchScore(raw: unknown): number | null {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null
  if (typeof raw === 'number') {
    if (!isFinite(raw) || isNaN(raw)) return null
    return Math.round(raw * 100) / 100
  }
  const str = String(raw).trim()
  if (!str || str.startsWith('#')) return null
  const lower = str.toLowerCase()
  if (
    lower === '-' ||
    lower === '—' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower.startsWith('abs') ||
    lower === 'nc' ||
    lower === 'dispense' ||
    lower === 'dispensé' ||
    lower === 'dispensee' ||
    lower === 'dispensée'
  ) {
    return null
  }
  // Remplacer virgule française et espaces insécables
  const cleaned = str.replace(/\s+/g, '').replace(',', '.')
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const num = parseFloat(cleaned)
    return isNaN(num) || !isFinite(num) ? null : Math.round(num * 100) / 100
  }
  return null
}

function splitFullName(rawFullName: string): { lastName: string; firstName: string; fullName: string } {
  const cleaned = rawFullName.replace(/\s+/g, ' ').trim()
  if (!cleaned) return { lastName: '', firstName: '', fullName: '' }

  const tokens = cleaned.split(' ')
  if (tokens.length === 1) {
    return {
      lastName: tokens[0].toUpperCase(),
      firstName: '',
      fullName: tokens[0].toUpperCase(),
    }
  }

  // Détecter les tokens entièrement en majuscules en début (ex: "LAWSON-AVUNSU Latevi", "DA SILVEIRA Koffi")
  const upperTokens: string[] = []
  let idx = 0
  while (idx < tokens.length - 1) {
    const tok = tokens[idx]
    const letters = tok.replace(/[^a-zA-ZÀ-ÿ]/g, '')
    if (letters.length > 0 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
      upperTokens.push(tok)
      idx++
    } else {
      break
    }
  }

  if (upperTokens.length > 0 && idx < tokens.length) {
    const last = upperTokens.join(' ')
    const first = tokens.slice(idx).join(' ')
    return {
      lastName: last,
      firstName: first,
      fullName: `${last} ${first}`.trim(),
    }
  }

  const last = tokens[0].toUpperCase()
  const first = tokens.slice(1).join(' ')
  return {
    lastName: last,
    firstName: first,
    fullName: `${last} ${first}`.trim(),
  }
}

type ColumnRole = 'num' | 'fullname' | 'lastname' | 'firstname' | 'gender' | 'matricule' | 'class' | 'computed' | 'discipline'

function classifyHeaderColumn(rawHeader: string): ColumnRole {
  const norm = normalizeImportText(rawHeader)
  if (!norm) return 'computed'

  if (
    norm === 'n' ||
    norm === 'no' ||
    norm === 'num' ||
    norm === 'numero' ||
    norm === 'ordre' ||
    norm === 'n d ordre' ||
    norm === 'n ordre' ||
    norm === 'no d ordre' ||
    norm === 'no ordre' ||
    norm === 'num d ordre' ||
    norm === 'num ordre' ||
    norm === 'numero d ordre' ||
    norm === 'numero ordre' ||
    norm === 'rang d ordre' ||
    /^(n|no|num|numero)\s+(d\s+|de\s+|du\s+|des\s+|l\s+)?(ordre|eleve|eleves|inscription|table|liste)$/.test(
      norm
    )
  ) {
    return 'num'
  }
  if (
    norm === 'nom et prenom' ||
    norm === 'nom et prenoms' ||
    norm === 'nom prenom' ||
    norm === 'nom prenoms' ||
    norm === 'noms et prenoms' ||
    norm === 'eleve' ||
    norm === 'eleves' ||
    norm === 'apprenant' ||
    norm === 'etudiant'
  ) {
    return 'fullname'
  }
  if (norm === 'nom' || norm === 'nom de famille' || norm === 'noms') {
    return 'lastname'
  }
  if (norm === 'prenom' || norm === 'prenoms') {
    return 'firstname'
  }
  if (norm === 'sexe' || norm === 'sex' || norm === 'genre' || norm === 'm f') {
    return 'gender'
  }
  if (norm === 'matricule' || norm === 'mat' || norm === 'code eleve' || norm === 'id eleve') {
    return 'matricule'
  }
  if (norm === 'classe') {
    return 'class'
  }

  // Colonnes de résultats déjà calculées ou colonnes techniques/tri (ignorées à la lecture des notes)
  if (
    norm === 'total' ||
    norm === 'total points' ||
    norm === 'total des points' ||
    norm === 'total general' ||
    norm === 'total pts' ||
    norm === 'points' ||
    norm === 'points obtenus' ||
    norm === 'point obtenu' ||
    norm === 'points obts' ||
    norm === 'pts' ||
    norm === 'somme' ||
    norm.startsWith('points ') ||
    norm === 'moyenne' ||
    norm === 'moy' ||
    norm === 'moyenne generale' ||
    norm === 'moyenne de classe' ||
    norm === 'moyenne 20' ||
    norm === 'moyenne 10' ||
    norm === 'moy 20' ||
    norm === 'moy 10' ||
    norm === 'moyenne brute' ||
    norm === 'rang' ||
    norm === 'rang final' ||
    norm === 'rang officiel' ||
    norm === 'rang num' ||
    norm === 'rang numerique' ||
    norm === 'classement' ||
    norm === 'rank' ||
    norm === 'appreciation' ||
    norm === 'appreciations' ||
    norm === 'observation' ||
    norm === 'observations' ||
    norm === 'remarque' ||
    norm === 'remarques' ||
    norm === 'commentaire' ||
    norm === 'commentaires' ||
    norm === 'decision' ||
    norm === 'mention' ||
    norm === 'statut' ||
    norm === 'status' ||
    norm === 'admis' ||
    norm === 'resultat' ||
    norm === 'resultats' ||
    norm === 'cle tri' ||
    norm === 'cle de tri' ||
    norm === 'cletri' ||
    norm === 'cle' ||
    norm === 'clef' ||
    norm === 'clef tri' ||
    norm === 'clef de tri' ||
    norm === 'cleftri' ||
    norm === 'colonne tri' ||
    norm === 'colonne de tri' ||
    norm === 'tri' ||
    norm === 'ordre tri' ||
    norm === 'ordre de tri' ||
    norm === 'sort' ||
    norm === 'sort key' ||
    norm === 'sortkey' ||
    norm === 'helper' ||
    norm === 'code tri' ||
    norm === 'num tri' ||
    norm === 'key' ||
    norm === 'index' ||
    norm === 'coef' ||
    norm === 'coefficient' ||
    norm.includes('cle tri') ||
    norm.includes('cle de tri') ||
    norm.includes('clef tri') ||
    norm.includes('clef de tri') ||
    norm.includes('sort key') ||
    norm.startsWith('cle ') ||
    norm.startsWith('clef ') ||
    /\btri$/.test(norm) ||
    norm.startsWith('moyenne ') ||
    norm.startsWith('total ') ||
    norm.startsWith('rang ')
  ) {
    return 'computed'
  }

  return 'discipline'
}

function isStopOrFooterRow(nameText: string): boolean {
  const norm = normalizeImportText(nameText)
  if (!norm) return true
  const exactFooters = new Set([
    'total',
    'moyenne',
    'moyenne classe',
    'plus forte moyenne',
    'plus faible moyenne',
    'admis',
    'pourcentage',
    'recapitulation',
    'observations',
    'bareme',
    'baremes',
    'note max',
    'notes max',
    'note maximale',
    'notes maximales',
    'sur',
    'max',
    'coef',
    'coeff',
    'coefficient',
    'coefficients',
    'points',
    'total points',
  ])
  if (exactFooters.has(norm)) return true
  const prefixes = [
    'appreciations',
    'appreciation ',
    'legende',
    'moyenne generale',
    'moyenne de la classe',
    'total classe',
    'total general',
    'effectif',
    'taux de reussite',
    'nb ',
    'fait a ',
    'le directeur',
    'la directrice',
    'le censeur',
    'bareme ',
    'note max',
    'coefficient',
    'sur ',
  ]
  return prefixes.some(p => norm.startsWith(p.trim()))
}

function extractCoefAndName(rawHeader: string): { cleanName: string; explicitCoef: number | null } {
  const cleaned = rawHeader.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  const coefMatch = cleaned.match(/\((?:coef|coeff|c)\.?\s*(\d+(?:[.,]\d+)?)\)/i)
  if (coefMatch) {
    const coefVal = parseFloat(coefMatch[1].replace(',', '.'))
    const cleanName = cleaned.replace(coefMatch[0], '').replace(/\s+/g, ' ').trim()
    return {
      cleanName: cleanName || cleaned,
      explicitCoef: !isNaN(coefVal) && coefVal > 0 ? coefVal : null,
    }
  }
  return { cleanName: cleaned, explicitCoef: null }
}

function detectMetadataFromText(
  texts: string[],
  fileName?: string
): {
  detectedDivisor: number | null
  detectedPrimaryPeriod: PrimaryPeriodKey | null
  detectedSecondaryTerm: string | null
} {
  const combined = [...texts, fileName || ''].join(' | ')
  const normCombined = normalizeImportText(combined)

  let detectedDivisor: number | null = null
  for (const txt of texts) {
    const divMatch = txt.match(
      /(?:moyenne\s*=\s*total\s*[÷\/]|total\s*[÷\/]|div(?:iseur|\.)?\s*[:=]?)\s*(\d+(?:[.,]\d+)?)/i
    )
    if (divMatch) {
      const parsed = parseFloat(divMatch[1].replace(',', '.'))
      if (!isNaN(parsed) && parsed > 0) {
        detectedDivisor = parsed
        break
      }
    }
  }

  const monthMap: Array<[string, PrimaryPeriodKey]> = [
    ['octobre', 'month_1'],
    ['novembre', 'month_2'],
    ['decembre', 'month_3'],
    ['janvier', 'month_4'],
    ['fevrier', 'month_5'],
    ['mars', 'month_6'],
    ['avril', 'month_7'],
    ['mai', 'month_8'],
    ['juin', 'month_9'],
  ]
  let detectedPrimaryPeriod: PrimaryPeriodKey | null = null
  for (const [mName, pKey] of monthMap) {
    if (normCombined.includes(mName)) {
      detectedPrimaryPeriod = pKey
      break
    }
  }
  if (!detectedPrimaryPeriod) {
    const mNumMatch = normCombined.match(/\bmois\s*([1-9])\b/)
    if (mNumMatch) {
      detectedPrimaryPeriod = `month_${mNumMatch[1]}` as PrimaryPeriodKey
    } else if (normCombined.includes('1er trimestre') || normCombined.includes('premier trimestre')) {
      detectedPrimaryPeriod = 'trim_1'
    } else if (normCombined.includes('2e trimestre') || normCombined.includes('2eme trimestre') || normCombined.includes('deuxieme trimestre')) {
      detectedPrimaryPeriod = 'trim_2'
    } else if (normCombined.includes('3e trimestre') || normCombined.includes('3eme trimestre') || normCombined.includes('troisieme trimestre')) {
      detectedPrimaryPeriod = 'trim_3'
    }
  }

  let detectedSecondaryTerm: string | null = null
  if (normCombined.includes('1er semestre') || normCombined.includes('premier semestre')) {
    detectedSecondaryTerm = '1er_semestre'
  } else if (normCombined.includes('2e semestre') || normCombined.includes('2eme semestre') || normCombined.includes('deuxieme semestre')) {
    detectedSecondaryTerm = '2e_semestre'
  } else if (normCombined.includes('1er trimestre') || normCombined.includes('premier trimestre')) {
    detectedSecondaryTerm = '1er_trimestre'
  } else if (normCombined.includes('2e trimestre') || normCombined.includes('2eme trimestre') || normCombined.includes('deuxieme trimestre')) {
    detectedSecondaryTerm = '2e_trimestre'
  } else if (normCombined.includes('3e trimestre') || normCombined.includes('3eme trimestre') || normCombined.includes('troisieme trimestre')) {
    detectedSecondaryTerm = '3e_trimestre'
  }

  return { detectedDivisor, detectedPrimaryPeriod, detectedSecondaryTerm }
}

export function listWorkbookSheetNames(arrayBuffer: ArrayBuffer): string[] {
  const wb = XLSX.read(arrayBuffer, { type: 'array', bookSheets: true })
  return wb.SheetNames || []
}

/**
 * Parse un fichier Excel (.xlsx, .xls, .csv, .ods) rempli par un enseignant
 * (compatible à 100% avec les feuilles du style "COMPOSITION MENSUELLE – OCTOBRE 2026"
 * avec bannière titre + ligne méta + groupes + en-têtes verticales, OU tableau simple ligne 1).
 */
export function parseExcelWorkbookGrades(
  arrayBuffer: ArrayBuffer,
  options?: {
    sheetName?: string
    fileName?: string
    className?: string
    classLevel?: string
  }
): ParsedExcelSheetResult {
  const isCsv = options?.fileName?.toLowerCase().endsWith('.csv')
  let wb: XLSX.WorkBook
  if (isCsv) {
    const rawText = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer)).replace(/^\uFEFF/, '')
    const firstLine = rawText.split(/\r?\n/)[0] || ''
    const fs = firstLine.includes(';') ? ';' : undefined
    wb = XLSX.read(rawText, { type: 'string', FS: fs, raw: true })
  } else {
    wb = XLSX.read(arrayBuffer, { type: 'array' })
  }
  const allSheetNames = wb.SheetNames || []
  if (allSheetNames.length === 0) {
    throw new Error('Le fichier Excel ne contient aucune feuille.')
  }

  // Par défaut, éviter "Récapitulation" si une feuille "Résultats" ou autre existe en premier
  let targetSheet = options?.sheetName
  if (!targetSheet || !allSheetNames.includes(targetSheet)) {
    const preferred = allSheetNames.find(
      name => !normalizeImportText(name).includes('recapitul') && !normalizeImportText(name).includes('merite')
    )
    targetSheet = preferred || allSheetNames[0]
  }

  const ws = wb.Sheets[targetSheet]
  const matrix = XLSX.utils.sheet_to_json<any[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
  })

  if (!matrix || matrix.length === 0) {
    throw new Error(`La feuille "${targetSheet}" est vide.`)
  }

  // Ignorer les colonnes masquées dans Excel (ex: colonnes techniques/de tri cachées comme "Clé tri")
  const hiddenColIndexes = new Set<number>()
  const wsCols = (ws as any)?.['!cols'] as Array<{ hidden?: boolean }> | undefined
  if (Array.isArray(wsCols)) {
    wsCols.forEach((colInfo, idx) => {
      if (colInfo && colInfo.hidden === true) {
        hiddenColIndexes.add(idx)
      }
    })
  }

  // 1. Trouver la ligne d'en-tête réelle (contient "Nom et Prénom", "Nom", "Élève", etc.)
  let headerRowIdx = -1
  let bestScore = -1

  const scanLimit = Math.min(20, matrix.length)
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] || []
    let rowScore = 0
    let hasNameCol = false
    let nonEmptyCount = 0

    for (let c = 0; c < row.length; c++) {
      if (hiddenColIndexes.has(c)) continue
      const cell = row[c]
      if (cell === null || cell === undefined) continue
      const txt = String(cell).trim()
      if (!txt) continue
      nonEmptyCount++
      const role = classifyHeaderColumn(txt)
      if (role === 'fullname' || role === 'lastname' || role === 'firstname') {
        hasNameCol = true
        rowScore += 10
      } else if (role === 'num' || role === 'gender' || role === 'matricule') {
        rowScore += 3
      } else if (role === 'computed') {
        rowScore += 2
      } else if (role === 'discipline') {
        rowScore += 1
      }
    }

    // Éviter la ligne de groupe ("ÉLÈVES" | "NOTES PAR DISCIPLINE" | "RÉSULTATS")
    const joinedNorm = normalizeImportText(row.filter(Boolean).join(' '))
    const hasExplicitNameField = row.some((cell, cIdx) => {
      if (hiddenColIndexes.has(cIdx) || cell === null || cell === undefined) return false
      const n = normalizeImportText(String(cell))
      return (
        n === 'nom et prenom' ||
        n === 'nom et prenoms' ||
        n === 'nom prenom' ||
        n === 'nom prenoms' ||
        n === 'noms et prenoms' ||
        n === 'nom' ||
        n === 'prenom'
      )
    })
    if (
      (joinedNorm.includes('notes par discipline') ||
        (joinedNorm.includes('eleves') && joinedNorm.includes('resultats'))) &&
      !hasExplicitNameField
    ) {
      continue
    }

    if (hasNameCol && nonEmptyCount >= 2 && rowScore > bestScore) {
      bestScore = rowScore
      headerRowIdx = r
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      `Impossible de détecter la ligne d'en-tête des élèves dans la feuille "${targetSheet}". Vérifiez qu'une colonne "Nom et Prénom" (ou "Nom" / "Prénom") existe.`
    )
  }

  // 2. Extraire métadonnées au-dessus de l'en-tête (Titre, Mois, Diviseur)
  const preambleTexts: string[] = []
  let detectedTitle: string | null = null
  for (let r = 0; r < headerRowIdx; r++) {
    const row = matrix[r] || []
    for (const cell of row) {
      if (cell === null || cell === undefined) continue
      const s = String(cell).replace(/\s+/g, ' ').trim()
      if (!s) continue
      const n = normalizeImportText(s)
      if (n === 'eleves' || n === 'notes par discipline' || n === 'resultats') continue
      preambleTexts.push(s)
      if (
        !detectedTitle &&
        s.length >= 6 &&
        !n.startsWith('classe') &&
        !n.includes('moyenne =')
      ) {
        detectedTitle = s
      }
    }
  }

  const { detectedDivisor, detectedPrimaryPeriod, detectedSecondaryTerm } = detectMetadataFromText(
    preambleTexts,
    options?.fileName
  )

  // 3. Analyser les colonnes à partir de headerRowIdx (gère aussi les en-têtes sur 2 lignes fusionnées)
  const rawHeaderRow = matrix[headerRowIdx] || []
  const nextHeaderCandidateRow = matrix[headerRowIdx + 1] || []
  const maxCols = matrix.reduce((m, row) => Math.max(m, (row || []).length), rawHeaderRow.length)

  const headerJoinedNorm = normalizeImportText(rawHeaderRow.filter(Boolean).join(' '))
  const nextRowHasName = nextHeaderCandidateRow.some((cell, idx) => {
    if (hiddenColIndexes.has(idx) || cell === null || cell === undefined) return false
    const role = classifyHeaderColumn(String(cell))
    return role === 'fullname' || role === 'lastname' || role === 'firstname'
  })
  const nextRowHasScoreOrGenderData = nextHeaderCandidateRow.some((cell, idx) => {
    if (hiddenColIndexes.has(idx) || cell === null || cell === undefined) return false
    if (typeof cell === 'number') return true
    if (parseFrenchScore(cell) !== null) return true
    const upperCell = rawHeaderRow[idx]
    const upperRole =
      upperCell !== null && upperCell !== undefined ? classifyHeaderColumn(String(upperCell)) : null
    if (upperRole === 'gender') {
      const g = normalizeImportText(String(cell))
      if (g === 'm' || g === 'f' || g === 'g' || g === 'h') return true
    }
    return false
  })
  const subheaderDiscUnderEmptyOrBannerCount = nextHeaderCandidateRow.filter((cell, idx) => {
    if (hiddenColIndexes.has(idx) || cell === null || cell === undefined) return false
    if (typeof cell !== 'string') return false
    const s = cell.trim()
    if (!s || parseFrenchScore(s) !== null) return false
    if (classifyHeaderColumn(s) !== 'discipline') return false
    const upper = rawHeaderRow[idx]
    const upperNorm =
      upper !== null && upper !== undefined ? normalizeImportText(String(upper)) : ''
    return (
      upperNorm === '' ||
      upperNorm === 'notes par discipline' ||
      upperNorm === 'disciplines' ||
      upperNorm === 'matieres'
    )
  }).length
  const hasMergedGroupInHeader =
    headerJoinedNorm.includes('notes par discipline') || headerJoinedNorm.includes('resultats')

  let dataStartRowIdx = headerRowIdx + 1
  const headerRow: any[] = []
  if (
    headerRowIdx + 1 < matrix.length &&
    !nextRowHasName &&
    !nextRowHasScoreOrGenderData &&
    (hasMergedGroupInHeader || subheaderDiscUnderEmptyOrBannerCount >= 2)
  ) {
    for (let c = 0; c < maxCols; c++) {
      const lower = nextHeaderCandidateRow[c]
      const upper = rawHeaderRow[c]
      const upperNorm = upper !== null && upper !== undefined ? normalizeImportText(String(upper)) : ''
      const isGroupBanner =
        upperNorm === 'eleves' ||
        upperNorm === 'notes par discipline' ||
        upperNorm === 'resultats'
      headerRow[c] =
        lower !== null && lower !== undefined && String(lower).trim() !== ''
          ? lower
          : isGroupBanner
            ? null
            : upper
    }
    dataStartRowIdx = headerRowIdx + 2
  } else {
    for (let c = 0; c < maxCols; c++) {
      headerRow[c] = rawHeaderRow[c]
    }
  }

  // Détecter la plage fusionnée "NOTES PAR DISCIPLINE" sur la ligne de groupe (si présente)
  let disciplineBandRange: { start: number; end: number } | null = null
  const groupRowIdx = dataStartRowIdx === headerRowIdx + 2 ? headerRowIdx : headerRowIdx - 1
  const wsMerges = (ws as any)?.['!merges'] as
    | Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>
    | undefined
  if (groupRowIdx >= 0 && Array.isArray(wsMerges)) {
    const grpRow = matrix[groupRowIdx] || []
    for (const mg of wsMerges) {
      if (mg.s.r <= groupRowIdx && mg.e.r >= groupRowIdx) {
        const val = grpRow[mg.s.c]
        const normVal = val !== null && val !== undefined ? normalizeImportText(String(val)) : ''
        if (
          normVal.includes('notes par discipline') ||
          normVal === 'disciplines' ||
          normVal === 'matieres'
        ) {
          disciplineBandRange = { start: mg.s.c, end: mg.e.c }
          break
        }
      }
    }
  }

  let numColIdx = -1
  let fullNameColIdx = -1
  let lastNameColIdx = -1
  let firstNameColIdx = -1
  let genderColIdx = -1
  let matriculeColIdx = -1
  let seenSummaryResultCols = 0
  let seenAppreciationCol = false
  const disciplineCandidates: Array<{ colIndex: number; rawHeader: string; cleanName: string; explicitCoef: number | null }> = []

  for (let c = 0; c < maxCols; c++) {
    if (hiddenColIndexes.has(c)) continue
    const rawCell = headerRow[c]
    if (rawCell === null || rawCell === undefined) continue
    const rawStr = String(rawCell).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
    if (!rawStr) continue

    const role = classifyHeaderColumn(rawStr)
    if (role === 'num' && numColIdx === -1) numColIdx = c
    else if (role === 'fullname' && fullNameColIdx === -1) fullNameColIdx = c
    else if (role === 'lastname' && lastNameColIdx === -1) lastNameColIdx = c
    else if (role === 'firstname' && firstNameColIdx === -1) firstNameColIdx = c
    else if (role === 'gender' && genderColIdx === -1) genderColIdx = c
    else if (role === 'matricule' && matriculeColIdx === -1) matriculeColIdx = c
    else if (role === 'computed') {
      if (disciplineCandidates.length > 0) {
        seenSummaryResultCols++
        const normComputed = normalizeImportText(rawStr)
        if (normComputed.includes('appreciation')) {
          seenAppreciationCol = true
        }
      }
    } else if (role === 'discipline') {
      // Ignorer toute colonne hors de la bande "NOTES PAR DISCIPLINE" ou située après le bloc résultats ("Total/Moyenne/Rang/Appréciation")
      if (disciplineBandRange && (c < disciplineBandRange.start || c > disciplineBandRange.end)) {
        continue
      }
      if (seenAppreciationCol || (disciplineCandidates.length > 0 && seenSummaryResultCols >= 2)) {
        continue
      }
      const { cleanName, explicitCoef } = extractCoefAndName(rawStr)
      disciplineCandidates.push({ colIndex: c, rawHeader: rawStr, cleanName, explicitCoef })
    }
  }

  const warnings: string[] = []
  if (disciplineCandidates.length === 0) {
    warnings.push('Aucune colonne de discipline/rubrique détectée dans le tableau.')
  }

  // 4. Lire les lignes élèves
  const parsedRows: ParsedExcelStudentRow[] = []
  const colMaxObserved: Record<number, number> = {}
  const colHasGrade: Record<number, boolean> = {}
  const explicitScaleByColIndex: Record<number, number> = {}

  const parseScaleCell = (raw: unknown): number | null => {
    if (typeof raw === 'number' && (raw === 10 || raw === 20)) return raw
    if (typeof raw === 'string') {
      const m = raw.trim().match(/^(?:\/|sur\s*)?(10|20)(?:\s*pts?)?$/i)
      if (m) return parseInt(m[1], 10)
    }
    return null
  }

  for (let r = dataStartRowIdx; r < matrix.length; r++) {
    const row = matrix[r] || []

    let rawFullName = ''
    let lastName = ''
    let firstName = ''

    if (fullNameColIdx !== -1) {
      rawFullName = String(row[fullNameColIdx] ?? '').replace(/\s+/g, ' ').trim()
      const split = splitFullName(rawFullName)
      lastName = split.lastName
      firstName = split.firstName
    } else {
      lastName = lastNameColIdx !== -1 ? String(row[lastNameColIdx] ?? '').replace(/\s+/g, ' ').trim() : ''
      firstName = firstNameColIdx !== -1 ? String(row[firstNameColIdx] ?? '').replace(/\s+/g, ' ').trim() : ''
      rawFullName = `${lastName} ${firstName}`.trim()
    }

    // Détecter une éventuelle sous-ligne de barèmes ("Barème", "Sur", ou nom vide) située avant les élèves
    if (parsedRows.length === 0 && (!rawFullName || isStopOrFooterRow(rawFullName))) {
      let scaleCellsCount = 0
      const candidateScales: Record<number, number> = {}
      for (const disc of disciplineCandidates) {
        const sc = parseScaleCell(row[disc.colIndex])
        if (sc !== null) {
          scaleCellsCount++
          candidateScales[disc.colIndex] = sc
        }
      }
      if (scaleCellsCount >= 2) {
        Object.assign(explicitScaleByColIndex, candidateScales)
        continue
      }
    }

    if (!rawFullName) continue

    // Arrêter / sauter les lignes de légende, barèmes ou totaux de bas de page
    if (isStopOrFooterRow(rawFullName)) continue

    // Vérifier aussi si toute la ligne ressemble à une ligne de légende (ex: N° vide et col 1 très long avec "Appréciations :")
    const rawNum = numColIdx !== -1 ? String(row[numColIdx] ?? '').trim() : ''
    if (rawFullName.includes(':') && rawFullName.length > 45) continue

    const genderRaw = genderColIdx !== -1 ? String(row[genderColIdx] ?? '').trim() : ''
    const matricule = matriculeColIdx !== -1 ? String(row[matriculeColIdx] ?? '').trim() : ''

    const scoresByColIndex: Record<number, number | null> = {}
    const scores: Record<string, number | null> = {}

    for (const disc of disciplineCandidates) {
      const parsedVal = parseFrenchScore(row[disc.colIndex])
      scoresByColIndex[disc.colIndex] = parsedVal
      scores[`col_${disc.colIndex}`] = parsedVal
      if (parsedVal !== null) {
        colHasGrade[disc.colIndex] = true
        if ((colMaxObserved[disc.colIndex] ?? 0) < parsedVal) {
          colMaxObserved[disc.colIndex] = parsedVal
        }
      }
    }

    parsedRows.push({
      rowIndex: r,
      rowNumberLabel: rawNum || String(parsedRows.length + 1),
      matricule,
      fullName: rawFullName,
      lastName: lastName || rawFullName.toUpperCase(),
      firstName,
      gender: normalizeGender(genderRaw),
      scoresByColIndex,
      scores,
    })
  }

  if (parsedRows.length === 0) {
    throw new Error(`Aucun élève valide trouvé sous les en-têtes dans la feuille "${targetSheet}".`)
  }

  const hasSeparateQuestionsCol = disciplineCandidates.some(dc => {
    const n = normalizeImportText(dc.cleanName)
    return n === 'questions' || n === 'question'
  })

  // Si un fichier primaire contient plusieurs lignes (>= 3) et qu'AUCUNE discipline de la feuille ne dépasse 10,
  // toutes les disciplines sont manifestement notées sur /10 (ex: CE1 14 matières /10 => Total ÷ 7, jamais 7,5).
  const anyColOver10 = disciplineCandidates.some(dc => (colMaxObserved[dc.colIndex] ?? 0) > 10)
  const colGradedCounts: Record<number, number> = {}
  for (const dc of disciplineCandidates) {
    let cnt = 0
    for (const r of parsedRows) {
      const v = r.scoresByColIndex[dc.colIndex]
      if (v !== null && v !== undefined && !isNaN(v)) cnt++
    }
    colGradedCounts[dc.colIndex] = cnt
  }
  const sheetIsAllOutOf10 = parsedRows.length >= 3 && !anyColOver10

  const columns: ParsedExcelColumn[] = disciplineCandidates.map(dc => {
    const maxObserved = colMaxObserved[dc.colIndex] ?? 0
    const gradedCnt = colGradedCounts[dc.colIndex] ?? 0
    const normCol = normalizeImportText(dc.cleanName)
    const isSplitDicteeOnly =
      hasSeparateQuestionsCol &&
      (normCol.includes('ecrire les mots') || normCol === 'dictee') &&
      !normCol.includes('question') &&
      !normCol.includes('copie')
    const curriculumMax = isSplitDicteeOnly
      ? 10
      : getPrimarySubjectMaxScore(dc.cleanName, options?.className, options?.classLevel)
    const explicitScale = explicitScaleByColIndex[dc.colIndex]
    const suggestedMaxScore =
      maxObserved > 10
        ? 20
        : explicitScale === 10 || explicitScale === 20
          ? explicitScale
          : sheetIsAllOutOf10 || (gradedCnt >= 10 && maxObserved <= 10)
            ? 10
            : curriculumMax
    return {
      colIndex: dc.colIndex,
      rawHeader: dc.rawHeader,
      cleanName: dc.cleanName,
      explicitCoef: dc.explicitCoef,
      maxObservedScore: maxObserved,
      suggestedMaxScore,
      hasAnyGrade: Boolean(colHasGrade[dc.colIndex]),
    }
  })

  return {
    sheetName: targetSheet,
    allSheetNames,
    detectedTitle,
    detectedDivisor,
    detectedPrimaryPeriod,
    detectedSecondaryTerm,
    columns,
    rows: parsedRows,
    warnings,
  }
}

type SubjectSynonymGroup = {
  excelAliases: string[]
  dbAliases: string[]
  forbidExcelTokens?: string[]
}

const SUBJECT_SYNONYM_GROUPS: SubjectSynonymGroup[] = [
  {
    excelAliases: ['copie'],
    dbAliases: ['copie'],
  },
  {
    excelAliases: ['dictee', 'ecrire les mots'],
    dbAliases: ['dictee', 'je sais ecrire les mots'],
    forbidExcelTokens: ['copie'],
  },
  {
    excelAliases: [
      'je produis un texte',
      'je sais produire un texte',
      'produire un texte',
      'redaction',
      'production ecrite',
      'expression ecrite',
      'constru',
    ],
    dbAliases: ['je produis un texte', 'je sais produire un texte', 'produire un texte', 'redaction'],
  },
  {
    excelAliases: ['etude de texte', 'etude texte', 'comprehension'],
    dbAliases: ['etude de texte', 'etude texte'],
  },
  {
    excelAliases: ['j apprends a lire', 'lecture', 'je sais lire'],
    dbAliases: ['lecture'],
  },
  {
    excelAliases: ['recitation', 'apprends a dire', 'je sais dire'],
    dbAliases: ['recitation', 'apprends a dire'],
  },
  {
    excelAliases: ['je sais parler', 'langage', 'apprends a parler'],
    dbAliases: ['je sais parler', 'langage'],
  },
  {
    excelAliases: ['calcul mental'],
    dbAliases: ['calcul mental'],
  },
  {
    excelAliases: ['calcul ecrit'],
    dbAliases: ['calcul ecrit'],
  },
  {
    excelAliases: ['probleme', 'problemes'],
    dbAliases: ['probleme'],
  },
  {
    excelAliases: ['science humaine', 'sciences humaines', 'histoire geographie', 'hist geo', 'hg'],
    dbAliases: ['sciences humaines', 'histoire geographie', 'histoire'],
  },
  {
    excelAliases: ['sciences et technologie', 'science et technologie', 'edusivip', 'sciences observation'],
    dbAliases: ['sciences et technologie', 'edusivip'],
  },
  {
    excelAliases: ['education sociale', 'ecm', 'education civique'],
    dbAliases: ['education sociale', 'ecm'],
  },
  {
    excelAliases: ['education artistique', 'arts plastiques', 'dessin', 'travaux manuels'],
    dbAliases: ['arts plastiques', 'dessin', 'education artistique', 'travaux manuels'],
  },
  {
    excelAliases: ['education musicale', 'chant', 'musique'],
    dbAliases: ['chant', 'education musicale', 'musique'],
  },
  {
    excelAliases: ['eps', 'sport', 'education physique'],
    dbAliases: ['eps', 'education physique'],
  },
  {
    excelAliases: ['anglais', 'english'],
    dbAliases: ['anglais'],
  },
  {
    excelAliases: ['espagnol'],
    dbAliases: ['espagnol'],
  },
  {
    excelAliases: ['allemand'],
    dbAliases: ['allemand'],
  },
  {
    excelAliases: ['francais'],
    dbAliases: ['francais'],
  },
  {
    excelAliases: ['mathematiques', 'maths', 'math'],
    dbAliases: ['mathematiques', 'math'],
  },
  {
    excelAliases: ['svt', 'sciences de la vie', 'biologie'],
    dbAliases: ['svt', 'biologie'],
  },
  {
    excelAliases: ['sciences physiques', 'physique chimie', 'physique', 'pc', 'sp'],
    dbAliases: ['sciences physiques', 'physique'],
  },
  {
    excelAliases: ['philosophie', 'philo'],
    dbAliases: ['philosophie'],
  },
]

const AMBIGUOUS_GENERIC_PARTIAL_HEADERS = new Set<string>([
  'sciences',
  'science',
  'education',
  'calcul',
  'texte',
  'langue',
  'langues',
  'je sais',
  'notes',
  'devoir',
  'devoirs',
  'composition',
  'epreuve',
  'matiere',
  'discipline',
])

/**
 * Teste si `normalizedAlias` correspond à `normalizedText` en respectant les frontières de mots
 * (évite qu'un alias court comme "sp", "pc" ou "hg" matche à l'intérieur d'un autre mot tel que "espagnol" ou "sport").
 */
function matchesNormalizedAlias(normalizedText: string, normalizedAlias: string): boolean {
  if (!normalizedText || !normalizedAlias) return false
  if (normalizedText === normalizedAlias) return true
  if (` ${normalizedText} `.includes(` ${normalizedAlias} `)) return true
  // Sous-chaîne autorisée uniquement pour des racines longues (>= 6 caractères, sans espace) ex: "constru"
  if (normalizedAlias.length >= 6 && !normalizedAlias.includes(' ')) {
    return normalizedText.includes(normalizedAlias)
  }
  return false
}

/**
 * Seule combinaison intentionnelle autorisée vers une même matière Scogestia :
 * les colonnes séparées "Je sais écrire les mots (Dictée)" + "Questions" -> matière combinée Dictée-Questions (/20).
 */
export function isIntentionalDicteeQuestionsPair(colNames: string[]): boolean {
  if (colNames.length !== 2) return false
  const norms = colNames.map(n => normalizeImportText(n))
  const hasDictee = norms.some(
    n =>
      (matchesNormalizedAlias(n, 'ecrire les mots') || matchesNormalizedAlias(n, 'dictee')) &&
      !matchesNormalizedAlias(n, 'copie')
  )
  const hasQuestions = norms.some(n => n === 'questions' || n === 'question')
  return hasDictee && hasQuestions
}

/**
 * Associe de manière 1-pour-1 les rubriques d'un fichier Excel aux matières de l'école dans Scogestia
 * en 3 passes globales (Exact -> Synonymes à frontières de mots -> Partiel non ambigu) pour éviter
 * qu'une colonne générique ou mal nommée ne vole la matière d'une colonne suivante.
 */
export function suggestSubjectMappings(
  parsedCols: ParsedExcelColumn[],
  dbSubjects: ExportSubjectItem[],
  classItem?: ExportClassItem | null,
  isPrimary: boolean = true
): SubjectMappingItem[] {
  const candidateSubjects = dbSubjects.filter(s => {
    const cyc = (s.cycle || '').toLowerCase()
    if (isPrimary) {
      if (cyc && cyc !== 'primaire' && cyc !== 'maternelle') return false
      return isPrimarySubjectAllowedForClass(s.name, classItem?.name, classItem?.level || undefined)
    }
    return cyc === 'secondaire'
  })

  const candidateMeta = candidateSubjects.map(s => ({
    subject: s,
    norm: normalizeImportText(s.name),
  }))

  const usedDbIds = new Set<string>()
  const hasSeparateQuestionsCol = parsedCols.some(c => {
    const n = normalizeImportText(c.cleanName)
    return n === 'questions' || n === 'question'
  })
  const hasSeparateDicteeCol = parsedCols.some(c => {
    const n = normalizeImportText(c.cleanName)
    return (
      (matchesNormalizedAlias(n, 'ecrire les mots') || matchesNormalizedAlias(n, 'dictee')) &&
      !matchesNormalizedAlias(n, 'question') &&
      !matchesNormalizedAlias(n, 'questions') &&
      !matchesNormalizedAlias(n, 'copie')
    )
  })
  const hasDedicatedDbQuestions = candidateMeta.some(
    c => c.norm === 'questions' || c.norm === 'question'
  )

  const colMeta = parsedCols.map(col => {
    const excelNorm = normalizeImportText(col.cleanName)
    const isCopieOnly =
      matchesNormalizedAlias(excelNorm, 'copie') && !matchesNormalizedAlias(excelNorm, 'dictee')
    const isDicteeSplitCol =
      (matchesNormalizedAlias(excelNorm, 'ecrire les mots') || matchesNormalizedAlias(excelNorm, 'dictee')) &&
      !matchesNormalizedAlias(excelNorm, 'question') &&
      !matchesNormalizedAlias(excelNorm, 'questions') &&
      !isCopieOnly
    const isDisallowedPrimary =
      isPrimary &&
      !isPrimarySubjectAllowedForClass(col.cleanName, classItem?.name, classItem?.level || undefined)
    return { col, excelNorm, isCopieOnly, isDicteeSplitCol, isDisallowedPrimary }
  })

  const assignments: Array<{ matchedSubjectId: string | null; confidence: SubjectMappingItem['confidence'] }> =
    parsedCols.map(() => ({ matchedSubjectId: null, confidence: 'unmatched' }))

  let matchedCombinedDicteeSubjectId: string | null = null

  const recordMatch = (idx: number, subjectId: string, confidence: SubjectMappingItem['confidence']) => {
    assignments[idx] = { matchedSubjectId: subjectId, confidence }
    usedDbIds.add(subjectId)
    if (colMeta[idx].isDicteeSplitCol) {
      const dbEntry = candidateMeta.find(c => c.subject.id === subjectId)
      if (dbEntry) {
        if (
          dbEntry.norm.includes('question') ||
          getPrimarySubjectMaxScore(dbEntry.subject.name, classItem?.name, classItem?.level || undefined) >= 20
        ) {
          matchedCombinedDicteeSubjectId = subjectId
        }
      }
    }
  }

  // PASSE 1 GLOBALE : Correspondances exactes sur toutes les colonnes d'abord
  for (let i = 0; i < colMeta.length; i++) {
    const { excelNorm, isDisallowedPrimary } = colMeta[i]
    if (isDisallowedPrimary || !excelNorm) continue
    const exact = candidateMeta.find(
      c => !usedDbIds.has(c.subject.id) && c.norm === excelNorm
    )
    if (exact) {
      recordMatch(i, exact.subject.id, 'exact')
    }
  }

  // PASSE 2 GLOBALE : Groupes de synonymes avec frontières de mots strictes
  for (let i = 0; i < colMeta.length; i++) {
    if (assignments[i].matchedSubjectId) continue
    const { excelNorm, isCopieOnly, isDisallowedPrimary } = colMeta[i]
    if (isDisallowedPrimary || !excelNorm) continue

    for (const group of SUBJECT_SYNONYM_GROUPS) {
      // Si la colonne Excel concerne "Copie" (sans "Dictée"), n'autoriser que le groupe Copie
      if (isCopieOnly && !group.excelAliases.includes('copie')) continue
      if (
        group.forbidExcelTokens &&
        group.forbidExcelTokens.some(tok => matchesNormalizedAlias(excelNorm, tok))
      ) {
        continue
      }

      const excelMatches = group.excelAliases.some(alias => matchesNormalizedAlias(excelNorm, alias))
      if (!excelMatches) continue

      const dbMatch = candidateMeta.find(c => {
        if (usedDbIds.has(c.subject.id)) return false
        return group.dbAliases.some(alias => matchesNormalizedAlias(c.norm, alias))
      })
      if (dbMatch) {
        recordMatch(i, dbMatch.subject.id, 'synonym')
        break
      }
    }
  }

  // PASSE 2b : Si Excel sépare "Je sais écrire les mots" et "Questions", et que Scogestia utilise la matière combinée
  //            "Je sais écrire les mots (dictée, questions)" sans matière "Questions" séparée, associer "Questions"
  //            à la même matière combinée pour additionner (/10 + /10 = /20) lors de l'enregistrement.
  for (let i = 0; i < colMeta.length; i++) {
    if (assignments[i].matchedSubjectId) continue
    const { excelNorm, isDisallowedPrimary } = colMeta[i]
    if (isDisallowedPrimary) continue
    if (
      isPrimary &&
      (excelNorm === 'questions' || excelNorm === 'question') &&
      hasSeparateDicteeCol &&
      !hasDedicatedDbQuestions
    ) {
      const combinedDb =
        (matchedCombinedDicteeSubjectId
          ? candidateMeta.find(c => c.subject.id === matchedCombinedDicteeSubjectId)
          : undefined) ||
        candidateMeta.find(
          c =>
            (matchesNormalizedAlias(c.norm, 'ecrire les mots') || matchesNormalizedAlias(c.norm, 'dictee')) &&
            c.norm.includes('question')
        )
      if (combinedDb) {
        assignments[i] = { matchedSubjectId: combinedDb.subject.id, confidence: 'synonym' }
        usedDbIds.add(combinedDb.subject.id)
      }
    }
  }

  // PASSE 3 GLOBALE : Correspondance partielle stricte & NON AMBIGUË uniquement
  for (let i = 0; i < colMeta.length; i++) {
    if (assignments[i].matchedSubjectId) continue
    const { excelNorm, isCopieOnly, isDisallowedPrimary } = colMeta[i]
    if (isDisallowedPrimary || isCopieOnly) continue
    if (excelNorm.length < 5 || AMBIGUOUS_GENERIC_PARTIAL_HEADERS.has(excelNorm)) continue

    const matchingCandidates = candidateMeta.filter(c => {
      if (usedDbIds.has(c.subject.id)) return false
      if (c.norm.length < 5) return false
      return (
        matchesNormalizedAlias(c.norm, excelNorm) ||
        matchesNormalizedAlias(excelNorm, c.norm)
      )
    })

    // N'associer automatiquement en Passe 3 que s'il n'existe QU'UN SEUL candidat non ambigu
    if (matchingCandidates.length === 1) {
      recordMatch(i, matchingCandidates[0].subject.id, 'partial')
    }
  }

  return colMeta.map(({ col, isDicteeSplitCol }, i) => {
    const { matchedSubjectId, confidence } = assignments[i]

    const coef = isPrimary
      ? 1
      : col.explicitCoef ??
      getCoefficientForSubject(
        col.cleanName,
        classItem?.name,
        classItem?.level || undefined,
        2
      )

    const isSplitDicteeOnly = hasSeparateQuestionsCol && isDicteeSplitCol

    const dynamicMaxScore = isPrimary
      ? col.maxObservedScore > 10
        ? 20
        : isSplitDicteeOnly || col.suggestedMaxScore === 10
          ? 10
          : getPrimarySubjectMaxScore(col.cleanName, classItem?.name, classItem?.level || undefined)
      : 20

    return {
      colKey: `col_${col.colIndex}`,
      colIndex: col.colIndex,
      excelName: col.cleanName,
      maxScore: dynamicMaxScore,
      coefficient: coef,
      matchedSubjectId,
      confidence,
    }
  })
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = tmp
    }
  }
  return dp[b.length]
}

function tokenMatchStrength(eTok: string, dTok: string): number {
  if (!eTok || !dTok) return 0
  if (eTok === dTok) return eTok.length >= 2 ? 1 : 0.85
  if (eTok.length === 1 && dTok.startsWith(eTok)) return 0.82
  if (dTok.length === 1 && eTok.startsWith(dTok)) return 0.82
  const minLen = Math.min(eTok.length, dTok.length)
  if (minLen >= 4 && (dTok.startsWith(eTok) || eTok.startsWith(dTok))) return 0.9
  const maxLen = Math.max(eTok.length, dTok.length)
  if (maxLen >= 4) {
    const dist = levenshteinDistance(eTok, dTok)
    const maxDist = maxLen >= 7 ? 2 : 1
    if (dist <= maxDist) {
      const sim = 1 - dist / maxLen
      if (sim >= 0.72) return sim
    }
  }
  return 0
}

/**
 * Associe chaque ligne élève du fichier Excel aux élèves inscrits dans la classe Scogestia.
 * Utilise plusieurs passes globales (matricule, nom exact, nom inversé, jetons + initiales, puis tolérance sûre)
 * afin qu'une correspondance approximative ne vole jamais une correspondance exacte d'une ligne ultérieure.
 */
export function matchStudentsToClass(
  excelRows: ParsedExcelStudentRow[],
  classStudents: ExportStudentItem[]
): StudentMatchResult[] {
  const results: StudentMatchResult[] = excelRows.map(row => ({
    excelRowIndex: row.rowIndex,
    excelFullName: row.fullName,
    matchedStudentId: null,
    matchMethod: 'unmatched',
  }))

  const usedIds = new Set<string>()
  const assign = (idx: number, stu: ExportStudentItem, method: StudentMatchResult['matchMethod']) => {
    usedIds.add(stu.id)
    results[idx].matchedStudentId = stu.id
    results[idx].matchMethod = method
  }

  // Passe 1 : par matricule
  excelRows.forEach((row, idx) => {
    if (!row.matricule) return
    const matNorm = row.matricule.trim().toLowerCase()
    const byMat = classStudents.find(
      s => !usedIds.has(s.id) && (s.matricule || '').trim().toLowerCase() === matNorm
    )
    if (byMat) assign(idx, byMat, 'matricule')
  })

  // Passe 2 : nom exact (LAST FIRST) et nom inversé (FIRST LAST), y compris espaces/particules collés
  excelRows.forEach((row, idx) => {
    if (results[idx].matchedStudentId) return
    const excelFullNorm = normalizeImportText(row.fullName)
    if (!excelFullNorm) return
    const excelCollapsed = excelFullNorm.replace(/\s+/g, '')

    const byExact = classStudents.find(s => {
      if (usedIds.has(s.id)) return false
      const lf = normalizeImportText(`${s.last_name} ${s.first_name}`)
      return lf === excelFullNorm || (excelCollapsed.length >= 6 && lf.replace(/\s+/g, '') === excelCollapsed)
    })
    if (byExact) {
      assign(idx, byExact, 'exact_name')
      return
    }

    const byReversed = classStudents.find(s => {
      if (usedIds.has(s.id)) return false
      const fl = normalizeImportText(`${s.first_name} ${s.last_name}`)
      return fl === excelFullNorm || (excelCollapsed.length >= 6 && fl.replace(/\s+/g, '') === excelCollapsed)
    })
    if (byReversed) assign(idx, byReversed, 'reversed_name')
  })

  // Passe 3 : correspondance par jetons (gère initiales comme "D.", prénoms intermédiaires et préfixes)
  excelRows.forEach((row, idx) => {
    if (results[idx].matchedStudentId) return
    const excelFullNorm = normalizeImportText(row.fullName)
    const excelAllTokens = excelFullNorm.split(' ').filter(Boolean)
    const excelLongTokens = excelAllTokens.filter(t => t.length >= 2)
    if (excelLongTokens.length < 2) return

    let bestCandidate: ExportStudentItem | null = null
    let bestScore = -1
    let secondBestScore = -1

    for (const s of classStudents) {
      if (usedIds.has(s.id)) continue
      const dbAllTokens = normalizeImportText(`${s.last_name} ${s.first_name}`).split(' ').filter(Boolean)
      const dbLongTokens = dbAllTokens.filter(t => t.length >= 2)
      if (dbLongTokens.length < 2) continue

      const allExcelInDb = excelAllTokens.every(et =>
        dbAllTokens.some(dt =>
          et.length === 1
            ? dt.startsWith(et)
            : et === dt || (et.length >= 4 && dt.startsWith(et)) || (dt.length >= 4 && et.startsWith(dt))
        )
      )
      const allDbInExcel = dbAllTokens.every(dt =>
        excelAllTokens.some(et =>
          dt.length === 1
            ? et.startsWith(dt)
            : et === dt || (et.length >= 4 && dt.startsWith(et)) || (dt.length >= 4 && et.startsWith(dt))
        )
      )

      if (!allExcelInDb && !allDbInExcel) continue

      const exactMatches = excelAllTokens.filter(et =>
        et.length >= 2 && dbAllTokens.includes(et)
      ).length
      const initialMatches = excelAllTokens.filter(
        et => et.length === 1 && dbAllTokens.some(dt => dt.startsWith(et))
      ).length
      const score = exactMatches * 2 + initialMatches - Math.abs(excelAllTokens.length - dbAllTokens.length) * 0.1

      if (score > bestScore) {
        secondBestScore = bestScore
        bestScore = score
        bestCandidate = s
      } else if (score > secondBestScore) {
        secondBestScore = score
      }
    }

    if (bestCandidate && bestScore > secondBestScore) {
      assign(idx, bestCandidate, 'token_name')
    }
  })

  // Passe 4 : correspondance tolérante sûre (nom de famille ancré + >= 2 jetons concordants, ex: noms composés ou fautes mineures)
  excelRows.forEach((row, idx) => {
    if (results[idx].matchedStudentId) return
    const excelTokens = normalizeImportText(row.fullName).split(' ').filter(Boolean)
    const excelLongTokens = excelTokens.filter(t => t.length >= 2)
    if (excelLongTokens.length < 2) return

    let bestCandidate: ExportStudentItem | null = null
    let bestScore = 0
    let secondBestScore = 0

    for (const s of classStudents) {
      if (usedIds.has(s.id)) continue
      const dbLastTokens = normalizeImportText(s.last_name).split(' ').filter(t => t.length >= 2)
      const dbFirstTokens = normalizeImportText(s.first_name).split(' ').filter(Boolean)
      const dbTokens = [...dbLastTokens, ...dbFirstTokens]
      if (dbTokens.length < 2) continue

      // Exiger que le nom de famille (ou au moins un jeton >= 3 du nom) corresponde fortement
      const lastAnchored = dbLastTokens.some(dLast =>
        excelLongTokens.some(eTok => tokenMatchStrength(eTok, dLast) >= 0.78)
      )
      if (!lastAnchored) continue

      // Appariement optimal 1-pour-1 glouton sur les jetons
      const pairs: Array<{ ei: number; di: number; w: number }> = []
      excelTokens.forEach((eTok, ei) => {
        dbTokens.forEach((dTok, di) => {
          const w = tokenMatchStrength(eTok, dTok)
          if (w > 0) pairs.push({ ei, di, w })
        })
      })
      pairs.sort((a, b) => b.w - a.w)

      const usedE = new Set<number>()
      const usedD = new Set<number>()
      let matchedWeight = 0
      let matchedCount = 0
      let longExactOrCloseCount = 0

      for (const p of pairs) {
        if (usedE.has(p.ei) || usedD.has(p.di)) continue
        usedE.add(p.ei)
        usedD.add(p.di)
        matchedWeight += p.w
        matchedCount++
        if (excelTokens[p.ei].length >= 2 && dbTokens[p.di].length >= 2) {
          longExactOrCloseCount++
        }
      }

      // Ne jamais matcher sur le seul nom de famille (évite les confusions entre frères/sœurs)
      if (matchedCount < 2 || longExactOrCloseCount < 2 && matchedWeight < 2.4) continue

      const excelWeightTotal = excelTokens.reduce((acc, t) => acc + (t.length === 1 ? 0.82 : 1), 0)
      const dbWeightTotal = dbTokens.reduce((acc, t) => acc + (t.length === 1 ? 0.82 : 1), 0)
      const coverageExcel = matchedWeight / Math.max(1, excelWeightTotal)
      const coverageDb = matchedWeight / Math.max(1, dbWeightTotal)
      const combinedScore = Math.max(coverageExcel, (coverageExcel + coverageDb) / 2)

      if (combinedScore >= 0.72 && (coverageExcel >= 0.68 || coverageDb >= 0.68)) {
        if (combinedScore > bestScore) {
          secondBestScore = bestScore
          bestScore = combinedScore
          bestCandidate = s
        } else if (combinedScore > secondBestScore) {
          secondBestScore = combinedScore
        }
      }
    }

    if (bestCandidate && bestScore - secondBestScore >= 0.08) {
      assign(idx, bestCandidate, 'fuzzy_name')
    }
  })

  // Passe 5 : repli sûr sur nom de famille strictement unique dans la classe
  // (ex: "KLUGA David" dans Excel ↔ "KLUGA Coffi Fortune" dans Scogestia lorsqu'il n'y a qu'un seul KLUGA dans la classe).
  // N'associe jamais si le nom de famille est partagé par plusieurs élèves de la classe (évite toute confusion frères/sœurs).
  const surnameUsageCount = new Map<string, number>()
  const dbSurnameTokensById = new Map<string, string[]>()
  for (const s of classStudents) {
    const lTokens = normalizeImportText(s.last_name).split(' ').filter(t => t.length >= 3)
    dbSurnameTokensById.set(s.id, lTokens)
    for (const tok of new Set(lTokens)) {
      surnameUsageCount.set(tok, (surnameUsageCount.get(tok) || 0) + 1)
    }
  }

  const isUniqueClassSurname = (stu: ExportStudentItem): boolean => {
    const lTokens = dbSurnameTokensById.get(stu.id) || []
    if (lTokens.length === 0) return false
    // Vérifier qu'aucun autre élève de la classe ne partage un jeton de nom de famille proche
    return lTokens.some(tok => {
      if ((surnameUsageCount.get(tok) || 0) !== 1) return false
      return !classStudents.some(
        other =>
          other.id !== stu.id &&
          (dbSurnameTokensById.get(other.id) || []).some(oTok => tokenMatchStrength(tok, oTok) >= 0.78)
      )
    })
  }

  const uniqueCandidatesByRow = new Map<number, { student: ExportStudentItem; strength: number }>()
  const rowClaimsByStudentId = new Map<string, number[]>()

  excelRows.forEach((row, idx) => {
    if (results[idx].matchedStudentId) return
    const excelTokens = normalizeImportText(row.fullName).split(' ').filter(t => t.length >= 3)
    if (excelTokens.length === 0) return

    let bestStu: ExportStudentItem | null = null
    let bestStrength = 0
    let secondBestStrength = 0

    for (const s of classStudents) {
      if (usedIds.has(s.id)) continue
      if (!isUniqueClassSurname(s)) continue
      const dbLastTokens = dbSurnameTokensById.get(s.id) || []
      let maxPair = 0
      for (const dLast of dbLastTokens) {
        for (const eTok of excelTokens) {
          const w = tokenMatchStrength(eTok, dLast)
          if (w > maxPair) maxPair = w
        }
      }
      if (maxPair >= 0.78) {
        if (maxPair > bestStrength) {
          secondBestStrength = bestStrength
          bestStrength = maxPair
          bestStu = s
        } else if (maxPair > secondBestStrength) {
          secondBestStrength = maxPair
        }
      }
    }

    if (bestStu && bestStrength - secondBestStrength >= 0.08) {
      uniqueCandidatesByRow.set(idx, { student: bestStu, strength: bestStrength })
      const claims = rowClaimsByStudentId.get(bestStu.id) || []
      claims.push(idx)
      rowClaimsByStudentId.set(bestStu.id, claims)
    }
  })

  for (const [idx, cand] of uniqueCandidatesByRow.entries()) {
    const claims = rowClaimsByStudentId.get(cand.student.id) || []
    if (claims.length === 1 && !usedIds.has(cand.student.id)) {
      assign(idx, cand.student, 'unique_surname')
    }
  }

  return results
}

function formatDivisorNumber(val: number): string {
  const rounded = Math.round(val * 100) / 100
  return rounded.toString().replace('.', ',')
}

/**
 * Construit un ClassResultsReport complet directement à partir d'un fichier Excel importé
 * (calcul automatique des totaux, moyennes, rangs avec ex-æquo, appréciations, stats G/F,
 * et extraction des admis par ordre de mérite du 1er au dernier).
 */
export function buildReportFromImportedData(params: {
  parsed: ParsedExcelSheetResult
  classItem: ExportClassItem
  cycle: ExportCycle
  primaryPeriod?: PrimaryPeriodKey
  secondaryTerm?: string
  scale?: AverageScale
  customDivisor?: number | null
  sortMode?: SortMode
  filterMode?: FilterMode
  customTitle?: string
  schoolName?: string
  academicYear?: string
  columnConfigOverrides?: Record<number, { maxScore?: number; coefficient?: number }>
  matchedStudentsByRowIndex?: Record<number, ExportStudentItem | null | undefined>
}): ClassResultsReport {
  const {
    parsed,
    classItem,
    cycle,
    primaryPeriod = parsed.detectedPrimaryPeriod || 'month_1',
    secondaryTerm = parsed.detectedSecondaryTerm || '1er_trimestre',
    sortMode = 'alphabetical',
    filterMode = 'all',
    schoolName = 'Établissement Scolaire',
    academicYear = '2026-2027',
    columnConfigOverrides,
    matchedStudentsByRowIndex,
  } = params

  const isPrimary = cycle === 'primaire' || cycle === 'maternelle'
  const scale: AverageScale = isPrimary ? params.scale || 20 : 20
  const passThreshold = scale === 10 ? 5 : 10

  // 1. Colonnes de disciplines issues exactement du fichier Excel importé
  const columns: ExportColumnDef[] = parsed.columns.map(c => {
    const ov = columnConfigOverrides?.[c.colIndex]
    const maxScore = ov?.maxScore ?? (isPrimary ? c.suggestedMaxScore : 20)
    const coefficient = isPrimary
      ? 1
      : ov?.coefficient ??
      c.explicitCoef ??
      getCoefficientForSubject(c.cleanName, classItem.name, classItem.level || undefined, 2)

    return {
      id: `col_${c.colIndex}`,
      name: c.cleanName,
      shortName: isPrimary ? c.cleanName : `${c.cleanName} (c.${coefficient})`,
      maxScore,
      coefficient,
      hasAnyGrade: c.hasAnyGrade,
    }
  })

  // 2. Barème et diviseur
  const activeColumns = columns.filter(c => c.hasAnyGrade)
  const columnsForDenominator = activeColumns.length > 0 ? activeColumns : columns

  let barèmeTotal = 0
  let divisor = 1
  if (isPrimary) {
    barèmeTotal = columnsForDenominator.reduce((acc, c) => acc + c.maxScore, 0)
    const autoDivisor = barèmeTotal > 0 ? barèmeTotal / scale : 1
    if (params.customDivisor && params.customDivisor > 0) {
      divisor = params.customDivisor
    } else if (
      scale === 20 &&
      parsed.detectedDivisor &&
      parsed.detectedDivisor > 0
    ) {
      divisor = parsed.detectedDivisor
    } else {
      divisor = autoDivisor
    }
  } else {
    barèmeTotal = columnsForDenominator.reduce((acc, c) => acc + c.coefficient, 0)
    divisor =
      params.customDivisor && params.customDivisor > 0
        ? params.customDivisor
        : barèmeTotal > 0
          ? barèmeTotal
          : 1
  }

  // 3. Totaux & Moyennes par élève
  const rawRows: ComputedStudentRow[] = parsed.rows.map((stu, idx) => {
    const scores: Record<string, number | null> = {}
    let totalPoints = 0
    let gradedCount = 0
    let studentCoefSum = 0

    for (const col of columns) {
      const val = stu.scores[col.id] ?? null
      scores[col.id] = val
      if (val !== null && val !== undefined && !isNaN(val)) {
        gradedCount++
        if (isPrimary) {
          totalPoints += val
        } else {
          totalPoints += val * col.coefficient
          studentCoefSum += col.coefficient
        }
      }
    }

    const isAbsent = gradedCount === 0
    const finalTotal = isAbsent ? null : Math.round((totalPoints + 1e-9) * 100) / 100

    let average: number | null = null
    if (!isAbsent && finalTotal !== null) {
      if (isPrimary) {
        average = divisor > 0 ? Math.round(((finalTotal / divisor) + 1e-9) * 100) / 100 : null
      } else {
        const effDiv =
          params.customDivisor && params.customDivisor > 0
            ? params.customDivisor
            : studentCoefSum > 0
              ? studentCoefSum
              : divisor
        average = effDiv > 0 ? Math.round(((finalTotal / effDiv) + 1e-9) * 100) / 100 : null
      }
    }

    const dbStu = matchedStudentsByRowIndex?.[stu.rowIndex] || null
    const resolvedLastName = (dbStu?.last_name || stu.lastName).trim()
    const resolvedFirstName = (dbStu?.first_name || stu.firstName).trim()
    const resolvedFullName = dbStu
      ? `${resolvedLastName} ${resolvedFirstName}`.replace(/\s+/g, ' ').trim() || stu.fullName
      : stu.fullName
    const rawGender = ((dbStu?.gender || stu.gender || '') as string).toUpperCase().trim()
    const resolvedGender: 'M' | 'F' | '' =
      rawGender === 'M' || rawGender === 'G' || rawGender.startsWith('GAR') || rawGender.startsWith('MASC')
        ? 'M'
        : rawGender === 'F' || rawGender.startsWith('FIL') || rawGender.startsWith('FEM')
          ? 'F'
          : ''
    const resolvedMatricule = (dbStu?.matricule || stu.matricule || '').trim()

    const appr = getAppreciation(average, scale)
    return {
      studentId: dbStu?.id || `excel_row_${idx}_${stu.rowIndex}`,
      lastName: resolvedLastName,
      firstName: resolvedFirstName,
      fullName: resolvedFullName,
      matricule: resolvedMatricule,
      gender: resolvedGender,
      scores,
      gradedCount,
      totalPoints: finalTotal,
      average,
      rankNum: null,
      rankText: '-',
      isExAequo: false,
      isPassing: average !== null && average >= passThreshold,
      isAbsent,
      appreciation: appr.label,
      appreciationBucket: appr.bucket,
    }
  })

  // 4. Rangs officiels avec ex-æquo départagés par ordre alphabétique (A, B, C...)
  const presentRows = rawRows
    .filter(r => !r.isAbsent && r.average !== null)
    .sort((a, b) => {
      if ((b.average ?? 0) !== (a.average ?? 0)) {
        return (b.average ?? 0) - (a.average ?? 0)
      }
      if ((b.totalPoints ?? 0) !== (a.totalPoints ?? 0)) {
        return (b.totalPoints ?? 0) - (a.totalPoints ?? 0)
      }
      return compareStudentNamesAlpha(a.fullName, b.fullName)
    })

  const ranked = assignAlphabeticalTieRanks(
    presentRows,
    (a, b) => a.average === b.average && Math.abs((a.totalPoints ?? 0) - (b.totalPoints ?? 0)) < 0.001
  )

  const rankById = new Map<string, { rankNum: number; rankText: string; isExAequo: boolean }>()
  for (const entry of ranked) {
    rankById.set(entry.item.studentId, {
      rankNum: entry.rankNum,
      rankText: entry.rankText,
      isExAequo: entry.isExAequo,
    })
  }

  const allRows: ComputedStudentRow[] = rawRows.map(r => {
    const rk = rankById.get(r.studentId)
    return rk ? { ...r, ...rk } : r
  })

  // 5. Ordre de mérite des élèves ayant la moyenne uniquement (départage alphabétique A, B, C...)
  const meritPassingRows = allRows
    .filter(r => !r.isAbsent && r.isPassing)
    .sort((a, b) => {
      if ((b.average ?? 0) !== (a.average ?? 0)) {
        return (b.average ?? 0) - (a.average ?? 0)
      }
      if ((b.totalPoints ?? 0) !== (a.totalPoints ?? 0)) {
        return (b.totalPoints ?? 0) - (a.totalPoints ?? 0)
      }
      return compareStudentNamesAlpha(a.fullName, b.fullName)
    })

  let displayRows =
    filterMode === 'passing_only'
      ? allRows.filter(r => !r.isAbsent && r.isPassing)
      : [...allRows]

  if (sortMode === 'merit') {
    displayRows = [...displayRows].sort((a, b) => {
      if (a.isAbsent && !b.isAbsent) return 1
      if (!a.isAbsent && b.isAbsent) return -1
      if (a.isAbsent && b.isAbsent) return a.fullName.localeCompare(b.fullName, 'fr')
      if ((b.average ?? 0) !== (a.average ?? 0)) {
        return (b.average ?? 0) - (a.average ?? 0)
      }
      if ((b.totalPoints ?? 0) !== (a.totalPoints ?? 0)) {
        return (b.totalPoints ?? 0) - (a.totalPoints ?? 0)
      }
      return a.fullName.localeCompare(b.fullName, 'fr')
    })
  } else {
    displayRows = [...displayRows].sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'))
  }

  // 6. Statistiques de récapitulation
  const countGender = (rows: ComputedStudentRow[]): RecapGenderStats => {
    let boys = 0
    let girls = 0
    let other = 0
    for (const r of rows) {
      if (r.gender === 'M') boys++
      else if (r.gender === 'F') girls++
      else other++
    }
    return { boys, girls, other, total: rows.length }
  }

  const presentAll = allRows.filter(r => !r.isAbsent)
  const absentAll = allRows.filter(r => r.isAbsent)
  const passingAll = presentAll.filter(r => r.isPassing)
  const failingAll = presentAll.filter(r => !r.isPassing)

  const classAverage =
    presentAll.length > 0
      ? Number(
        (presentAll.reduce((acc, r) => acc + (r.average ?? 0), 0) / presentAll.length).toFixed(2)
      )
      : null

  const passRatePct =
    presentAll.length > 0
      ? Number(((passingAll.length / presentAll.length) * 100).toFixed(1))
      : null

  const highestRow = presentRows[0] || null
  const lowestRow = presentRows.length > 0 ? presentRows[presentRows.length - 1] : null

  const bucketDefs: Array<{
    bucket: ComputedStudentRow['appreciationBucket']
    label: string
    rangeLabel: string
  }> = [
      {
        bucket: 'tres_bon',
        label: 'Très bon travail',
        rangeLabel: scale === 10 ? '≥ 9,00' : '≥ 18,00',
      },
      {
        bucket: 'bon',
        label: 'Bon travail',
        rangeLabel: scale === 10 ? '8,00 à 8,99' : '16,00 à 17,99',
      },
      {
        bucket: 'assez_bon',
        label: 'Assez bon travail',
        rangeLabel: scale === 10 ? '6,00 à 7,99' : '12,00 à 15,99',
      },
      {
        bucket: 'passable',
        label: 'Passable',
        rangeLabel: scale === 10 ? '5,00 à 5,99' : '10,00 à 11,99',
      },
      {
        bucket: 'mediocre',
        label: 'Travail médiocre',
        rangeLabel: scale === 10 ? '3,00 à 4,99' : '6,00 à 9,99',
      },
      {
        bucket: 'tres_insuffisant',
        label: 'Travail très insuffisant',
        rangeLabel: scale === 10 ? '< 3,00' : '< 6,00',
      },
      {
        bucket: 'absent',
        label: 'Absent(e)',
        rangeLabel: 'Non noté',
      },
    ]

  const appreciationBreakdown = bucketDefs.map(def => {
    const matched = allRows.filter(r => r.appreciationBucket === def.bucket)
    const gc = countGender(matched)
    return {
      bucket: def.bucket,
      label: def.label,
      rangeLabel: def.rangeLabel,
      boys: gc.boys,
      girls: gc.girls,
      total: gc.total,
      pct: allRows.length > 0 ? Number(((gc.total / allRows.length) * 100).toFixed(1)) : 0,
    }
  })

  const subjectStats: SubjectStatsRow[] = columns.map(col => {
    const vals: number[] = []
    for (const r of allRows) {
      const v = r.scores[col.id]
      if (v !== null && v !== undefined && !isNaN(v)) vals.push(v)
    }
    const halfMax = col.maxScore / 2
    const passingCount = vals.filter(v => v >= halfMax).length
    return {
      columnId: col.id,
      name: col.name,
      maxScore: col.maxScore,
      coefficient: col.coefficient,
      gradedCount: vals.length,
      minScore: vals.length > 0 ? Math.min(...vals) : null,
      maxFoundScore: vals.length > 0 ? Math.max(...vals) : null,
      average:
        vals.length > 0
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
          : null,
      passingCount,
      passRatePct:
        vals.length > 0 ? Number(((passingCount / vals.length) * 100).toFixed(1)) : null,
    }
  })

  const formulaLabel = isPrimary
    ? `Moyenne = Total ÷ ${formatDivisorNumber(divisor)}`
    : `Moyenne = Σ(Moy × Coef) ÷ ${formatDivisorNumber(divisor)}`

  const title =
    params.customTitle?.trim() ||
    parsed.detectedTitle ||
    `RÉSULTATS IMPORTÉS – ${classItem.name.toUpperCase()}`

  return {
    title,
    periodLabel: getPeriodLabel(isPrimary, primaryPeriod, secondaryTerm),
    className: classItem.name,
    schoolName,
    academicYear,
    cycle,
    isPrimary,
    scale,
    passThreshold,
    sortMode,
    filterMode,
    formulaLabel,
    divisor,
    barèmeTotal,
    columns,
    allRows,
    displayRows,
    meritPassingRows,
    stats: {
      enrolled: countGender(allRows),
      present: countGender(presentAll),
      absent: countGender(absentAll),
      passing: countGender(passingAll),
      failing: countGender(failingAll),
      passRatePct,
      classAverage,
      highestAverage: highestRow?.average ?? null,
      highestStudentName: highestRow?.fullName ?? null,
      lowestAverage: lowestRow?.average ?? null,
      lowestStudentName: lowestRow?.fullName ?? null,
      appreciationBreakdown,
      subjectStats,
    },
    legendText: getLegendText(scale),
  }
}
