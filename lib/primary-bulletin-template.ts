/**
 * Modèle officiel du relevé / bulletin scolaire du Primaire (carte scolaire Togolaise)
 * et sérialisation sûre des champs éditables (observations, signatures, admission, etc.).
 */

export type PrimaryTemplateRowKey =
  | 'lecture'
  | 'education_sociale'
  | 'education_musicale'
  | 'copie'
  | 'recitation'
  | 'calcul_mental'
  | 'probleme'
  | 'calcul_ecrit'
  | 'langage'
  | 'edusivip'
  | 'dictee'
  | 'arts_plastiques'
  | 'etude_texte'
  | 'redaction'
  | 'sciences_humaines'
  | 'anglais'
  | 'autre'

export interface PrimaryTemplateRowDef {
  key: PrimaryTemplateRowKey
  label: string
  virtualSubjectId: string
  defaultCreateName: string
  defaultCategory: string
  mathGroup?: 'start' | 'middle' | 'end'
  isOther?: boolean
  matchFn: (normalizedName: string) => boolean
}

function normName(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export const PRIMARY_BULLETIN_TEMPLATE_ROWS: PrimaryTemplateRowDef[] = [
  {
    key: 'lecture',
    label: 'Je sais lire (Lecture)',
    virtualSubjectId: 'virtual-lecture',
    defaultCreateName: 'Lecture',
    defaultCategory: 'Français',
    matchFn: (n) => n.includes('lecture') && !n.includes('etude') && !n.includes('comprehension'),
  },
  {
    key: 'education_sociale',
    label: 'Education sociale (Ecm)',
    virtualSubjectId: 'virtual-education-sociale',
    defaultCreateName: 'Education Sociale (ECM)',
    defaultCategory: 'Sciences',
    matchFn: (n) => n.includes('education sociale') || n === 'ecm' || /\becm\b/.test(n),
  },
  {
    key: 'education_musicale',
    label: 'Education musicale (Chant)',
    virtualSubjectId: 'virtual-chant',
    defaultCreateName: 'Chant',
    defaultCategory: 'Divers',
    matchFn: (n) => n.includes('chant') || n.includes('musicale') || n.includes('musique'),
  },
  {
    key: 'copie',
    label: 'Je sais écrire les mots (Copie)',
    virtualSubjectId: 'virtual-copie',
    defaultCreateName: 'Je sais écrire les mots (Copie)',
    defaultCategory: 'Français',
    matchFn: (n) => n.includes('copie') && !n.includes('dictee'),
  },
  {
    key: 'recitation',
    label: "J'apprends à dire (Récitation)",
    virtualSubjectId: 'virtual-recitation',
    defaultCreateName: 'Récitation',
    defaultCategory: 'Divers',
    matchFn: (n) => n.includes('recitation') || n.includes('apprends a dire') || n.includes('je sais dire'),
  },
  {
    key: 'calcul_mental',
    label: 'Calcul mental',
    virtualSubjectId: 'virtual-calcul-mental',
    defaultCreateName: 'Calcul mental',
    defaultCategory: 'Mathématiques',
    mathGroup: 'start',
    matchFn: (n) => n.includes('calcul mental'),
  },
  {
    key: 'probleme',
    label: 'Problème',
    virtualSubjectId: 'virtual-probleme',
    defaultCreateName: 'Problème',
    defaultCategory: 'Mathématiques',
    mathGroup: 'middle',
    matchFn: (n) => n.includes('problem'),
  },
  {
    key: 'calcul_ecrit',
    label: 'Calcul Ecrit',
    virtualSubjectId: 'virtual-calcul-ecrit',
    defaultCreateName: 'Calcul Écrit',
    defaultCategory: 'Mathématiques',
    mathGroup: 'end',
    matchFn: (n) => n.includes('calcul ecrit'),
  },
  {
    key: 'langage',
    label: "J'apprends à parler (Langage oral)",
    virtualSubjectId: 'virtual-langage',
    defaultCreateName: 'Je sais parler (langage)',
    defaultCategory: 'Français',
    matchFn: (n) => n.includes('parler') || n.includes('langage'),
  },
  {
    key: 'edusivip',
    label: 'Sciences et technologie (Edusivip)',
    virtualSubjectId: 'virtual-edusivip',
    defaultCreateName: 'Sciences et Technologie (Edusivip)',
    defaultCategory: 'Sciences',
    matchFn: (n) => n.includes('technologie') || n.includes('edusivip'),
  },
  {
    key: 'dictee',
    label: 'Je sais écrire les mots (Dictée-questions)',
    virtualSubjectId: 'virtual-dictee',
    defaultCreateName: 'Je sais écrire les mots (dictée, questions)',
    defaultCategory: 'Français',
    matchFn: (n) =>
      !n.includes('produi') &&
      !n.includes('redact') &&
      !n.includes('copie') &&
      (n.includes('dictee') || n.includes('ecrire les mots')),
  },
  {
    key: 'arts_plastiques',
    label: 'Edu. art. et cult. (Dessin et Travaux.manuel)',
    virtualSubjectId: 'virtual-arts-plastiques',
    defaultCreateName: 'Arts plastiques (Dessin)',
    defaultCategory: 'Divers',
    matchFn: (n) =>
      n.includes('plastique') ||
      n.includes('dessin') ||
      n.includes('artistique') ||
      n.includes('edu art') ||
      n.includes('travaux'),
  },
  {
    key: 'etude_texte',
    label: 'Lecture et Compréhension (Etude de texte)',
    virtualSubjectId: 'virtual-etude-de-texte',
    defaultCreateName: 'Étude de texte',
    defaultCategory: 'Français',
    matchFn: (n) => n.includes('etude de texte') || n.includes('etude texte') || n.includes('comprehension'),
  },
  {
    key: 'redaction',
    label: 'Je sais produire un texte (Rédaction/ Constru. phras)',
    virtualSubjectId: 'virtual-redaction',
    defaultCreateName: 'Je produis un texte (Rédaction)',
    defaultCategory: 'Français',
    matchFn: (n) => n.includes('produis') || n.includes('produire') || n.includes('redact') || n.includes('constru'),
  },
  {
    key: 'sciences_humaines',
    label: 'Sciences Humaines (Histoire et géographie)',
    virtualSubjectId: 'virtual-sciences-humaines',
    defaultCreateName: 'Sciences Humaines (Histoire-Géographie)',
    defaultCategory: 'Sciences',
    matchFn: (n) => n.includes('science humaine') || n.includes('sciences humaines') || n.includes('histoire') || n.includes('geographie'),
  },
  {
    key: 'anglais',
    label: 'Anglais',
    virtualSubjectId: 'virtual-anglais',
    defaultCreateName: 'Anglais',
    defaultCategory: 'Divers',
    matchFn: (n) => n.includes('anglais') || n.includes('english'),
  },
  {
    key: 'autre',
    label: 'Autre',
    virtualSubjectId: 'virtual-autre',
    defaultCreateName: 'Autre',
    defaultCategory: 'Divers',
    isOther: true,
    matchFn: () => false,
  },
]

export interface PrimaryBulletinExtras {
  classLabel?: string
  schoolLabel?: string
  academicYearLabel?: string
  entryDate?: string
  matricule?: string
  teacherName?: string
  effectif?: string
  otherSubjectLabel?: string
  coefs?: Record<string, string>
  dirObs?: [string, string, string]
  masterObs?: [string, string, string]
  parentSign?: [string, string, string]
  annualAvg?: string
  annualRank?: string
  admis?: 'oui' | 'non' | ''
  /** Nom affiché dans l'encadré Visa / Signature & Cachet (Directeur ou Maître) */
  signatoryName?: string
  /** Sur quelle échelle est affichée la ligne MOYENNE (/20 ou /10) */
  scale?: 10 | 20
}

/**
 * Additionne les coefficients numériques d'un relevé primaire (ex: 14 matières à coef 1 -> "14",
 * ou 13 matières coef 1 + 1 matière coef 2 -> "15"). Retourne "" si aucun coefficient n'est renseigné.
 */
export function sumPrimaryBulletinCoefs(coefs: Array<string | number | null | undefined>): string {
  let sum = 0
  let hasAny = false
  for (const raw of coefs) {
    if (raw === null || raw === undefined) continue
    const num = typeof raw === 'number' ? raw : parseFloat(String(raw).trim().replace(',', '.'))
    if (Number.isFinite(num) && num > 0) {
      sum += num
      hasAny = true
    }
  }
  if (!hasAny) return ''
  const rounded = Math.round(sum * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString().replace('.', ',')
}

const META_PREFIX = '__SCOGESTIA_PRIM_META_V1__:'

export function createEmptyPrimaryBulletinExtras(): PrimaryBulletinExtras {
  return {
    coefs: {},
    dirObs: ['', '', ''],
    masterObs: ['', '', ''],
    parentSign: ['', '', ''],
    annualAvg: '',
    annualRank: '',
    admis: '',
    otherSubjectLabel: '',
  }
}

export function parsePrimaryBulletinInfoRecord(record?: {
  appreciation?: string | null
  director_decision?: string | null
} | null): {
  appreciation: string
  decision: string
  extras: PrimaryBulletinExtras
} {
  const rawAppreciation = record?.appreciation || ''
  const rawDecision = record?.director_decision || ''

  if (rawDecision.startsWith(META_PREFIX)) {
    try {
      const parsed = JSON.parse(rawDecision.slice(META_PREFIX.length)) as {
        decision?: string
        extras?: PrimaryBulletinExtras
      }
      const rawExt = parsed.extras || {}
      const nonEmptyOrUndef = (v?: string) => (v && v.trim() !== '' ? v : undefined)
      return {
        appreciation: rawAppreciation,
        decision: parsed.decision || '',
        extras: {
          ...createEmptyPrimaryBulletinExtras(),
          ...rawExt,
          classLabel: nonEmptyOrUndef(rawExt.classLabel),
          schoolLabel: nonEmptyOrUndef(rawExt.schoolLabel),
          academicYearLabel: nonEmptyOrUndef(rawExt.academicYearLabel),
          entryDate: nonEmptyOrUndef(rawExt.entryDate),
          matricule: nonEmptyOrUndef(rawExt.matricule),
          teacherName: nonEmptyOrUndef(rawExt.teacherName),
          effectif: nonEmptyOrUndef(rawExt.effectif),
          signatoryName: nonEmptyOrUndef(rawExt.signatoryName),
          dirObs: [
            rawExt.dirObs?.[0] || '',
            rawExt.dirObs?.[1] || '',
            rawExt.dirObs?.[2] || '',
          ],
          masterObs: [
            rawExt.masterObs?.[0] || '',
            rawExt.masterObs?.[1] || '',
            rawExt.masterObs?.[2] || '',
          ],
          parentSign: [
            rawExt.parentSign?.[0] || '',
            rawExt.parentSign?.[1] || '',
            rawExt.parentSign?.[2] || '',
          ],
          coefs: rawExt.coefs || {},
        },
      }
    } catch {
      // Fallback texte brut
    }
  }

  const decLower = rawDecision.trim().toLowerCase()
  const inferredAdmis: 'oui' | 'non' | '' =
    decLower === 'oui' || decLower.includes('admis') || decLower.includes('passe')
      ? 'oui'
      : decLower === 'non' || decLower.includes('redouble') || decLower.includes('refus')
        ? 'non'
        : ''

  return {
    appreciation: rawAppreciation,
    decision: rawDecision,
    extras: {
      ...createEmptyPrimaryBulletinExtras(),
      dirObs: [rawDecision || '', '', ''],
      masterObs: [rawAppreciation || '', '', ''],
      admis: inferredAdmis,
    },
  }
}

export function serializePrimaryBulletinInfoRecord(params: {
  appreciation?: string
  decision?: string
  extras?: PrimaryBulletinExtras
}): { appreciation: string; director_decision: string } {
  const { appreciation = '', decision = '', extras } = params
  const mergedAppreciation = appreciation || extras?.masterObs?.find(Boolean) || ''
  const mergedDecision =
    decision ||
    extras?.dirObs?.find(Boolean) ||
    (extras?.admis === 'oui' ? 'Admis (Oui)' : extras?.admis === 'non' ? 'Non admis' : '')

  if (!extras) {
    return { appreciation: mergedAppreciation, director_decision: mergedDecision }
  }

  return {
    appreciation: mergedAppreciation,
    director_decision: `${META_PREFIX}${JSON.stringify({
      decision: mergedDecision,
      extras,
    })}`,
  }
}

export interface MappedPrimaryTemplateSubject<T extends { id: string; name: string }> {
  template: PrimaryTemplateRowDef
  dbSubject: T | null
  effectiveSubjectId: string
  displayName: string
}

/**
 * Associe les matières existantes de l'école (cycle primaire) aux 16 lignes fixes du modèle officiel
 * + la ligne "Autre :" (pour EPS ou toute matière supplémentaire ayant des notes).
 */
export function mapSubjectsToPrimaryBulletinTemplate<
  T extends { id: string; name: string; cycle?: string | null },
>(
  subjects: T[],
  options?: {
    hasGradesForSubjectId?: (subjectId: string) => boolean
    customOtherLabel?: string
  },
): MappedPrimaryTemplateSubject<T>[] {
  const primSubjects = subjects.filter(
    (s) => !s.cycle || s.cycle.toLowerCase() === 'primaire' || s.cycle.toLowerCase() === 'maternelle',
  )
  const usedIds = new Set<string>()
  const fixedRows = PRIMARY_BULLETIN_TEMPLATE_ROWS.filter((r) => !r.isOther)
  const otherDef = PRIMARY_BULLETIN_TEMPLATE_ROWS.find((r) => r.isOther)!

  const mappedFixed: MappedPrimaryTemplateSubject<T>[] = fixedRows.map((tpl) => {
    const match = primSubjects.find((s) => !usedIds.has(s.id) && tpl.matchFn(normName(s.name))) || null
    if (match) usedIds.add(match.id)
    return {
      template: tpl,
      dbSubject: match,
      effectiveSubjectId: match?.id || tpl.virtualSubjectId,
      displayName: tpl.label,
    }
  })

  // Chercher d'éventuelles matières primaires restantes (ex: EPS, Informatique...) ayant des notes
  const remaining = primSubjects.filter((s) => !usedIds.has(s.id))
  const gradedRemaining = options?.hasGradesForSubjectId
    ? remaining.filter((s) => options.hasGradesForSubjectId!(s.id))
    : []

  const firstOtherSubj = gradedRemaining[0] || null
  const customLabel = (options?.customOtherLabel || '').trim()
  const otherDisplay = customLabel || firstOtherSubj?.name || ''

  const otherRow: MappedPrimaryTemplateSubject<T> = {
    template: otherDef,
    dbSubject: firstOtherSubj,
    effectiveSubjectId: firstOtherSubj?.id || otherDef.virtualSubjectId,
    displayName: otherDisplay,
  }

  return [...mappedFixed, otherRow]
}

export function resolveVirtualPrimarySubjectDefaults(subjectId: string): { name: string; category: string } | null {
  const found = PRIMARY_BULLETIN_TEMPLATE_ROWS.find((r) => r.virtualSubjectId === subjectId)
  if (!found) return null
  return {
    name: found.defaultCreateName,
    category: found.defaultCategory,
  }
}

export interface PrimaryTrimesterObservationResult {
  directorObs: string
  masterObs: string
  isPassing: boolean
}

/**
 * Génère automatiquement les observations du Directeur et du Maître pour un trimestre donné
 * à partir de la moyenne de l'élève sur ce trimestre.
 * - Moyenne >= seuil (10/20 ou 5/10) => isPassing: true (affichage en vert)
 * - Moyenne < seuil => isPassing: false (affichage en rouge)
 */
export function getPrimaryTrimesterObservations(
  avgOnScale: number | null,
  scale: 10 | 20 = 20,
): PrimaryTrimesterObservationResult | null {
  if (avgOnScale === null || isNaN(avgOnScale)) return null
  const avg20 = scale === 10 ? avgOnScale * 2 : avgOnScale

  if (avg20 >= 18) {
    return {
      directorObs: 'Travail excellent',
      masterObs: 'Excellent travail, continue ainsi !',
      isPassing: true,
    }
  }
  if (avg20 >= 16) {
    return {
      directorObs: 'Très bon travail',
      masterObs: 'Très bien, il faut bien continuer comme ça',
      isPassing: true,
    }
  }
  if (avg20 >= 14) {
    return {
      directorObs: 'Bon travail',
      masterObs: 'Bon élève, il faut bien continuer comme ça',
      isPassing: true,
    }
  }
  if (avg20 >= 12) {
    return {
      directorObs: 'Assez bon travail',
      masterObs: 'Assez bien, peut encore mieux faire',
      isPassing: true,
    }
  }
  if (avg20 >= 10) {
    return {
      directorObs: 'Passable',
      masterObs: "Passable, il faut redoubler d'efforts",
      isPassing: true,
    }
  }
  if (avg20 >= 7) {
    return {
      directorObs: 'Travail médiocre',
      masterObs: "Doit se ressaisir et fournir plus d'efforts",
      isPassing: false,
    }
  }
  return {
    directorObs: 'Travail très insuffisant',
    masterObs: "Doit travailler avec plus d'indulgence et d'application",
    isPassing: false,
  }
}

/**
 * Détermine si un libellé d'observation doit s'afficher en rouge (travail insuffisant/médiocre)
 * ou en vert (satisfaisant/passable).
 */
export function isObservationPositive(text: string, fallbackPassing?: boolean | null): boolean {
  const norm = (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
  if (!norm) return fallbackPassing !== false
  if (
    norm.includes('mediocre') ||
    norm.includes('insuffisant') ||
    norm.includes('faible') ||
    norm.includes('ressaisir') ||
    norm.includes('indulgence') ||
    norm.includes('redouble la') ||
    norm.includes('non admis')
  ) {
    return false
  }
  if (
    norm.includes('excellent') ||
    norm.includes('tres bien') ||
    norm.includes('bon travail') ||
    norm.includes('assez bon') ||
    norm.includes('assez bien') ||
    norm.includes('passable') ||
    norm.includes('continuer') ||
    norm.includes('felicitation') ||
    norm.includes('encouragement') ||
    norm.includes('admis')
  ) {
    return true
  }
  return fallbackPassing !== false
}
