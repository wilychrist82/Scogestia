import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  buildReportFromImportedData,
  isIntentionalDicteeQuestionsPair,
  matchStudentsToClass,
  parseExcelWorkbookGrades,
  suggestSubjectMappings,
} from '@/lib/grades-import'
import { buildClassResultsWorkbook } from '@/lib/excel-grades-export'
import { ExportClassItem, ExportStudentItem, ExportSubjectItem } from '@/lib/grades-export'

function toArrayBuffer(data: Uint8Array | Buffer): ArrayBuffer {
  const ab = new ArrayBuffer(data.byteLength)
  new Uint8Array(ab).set(data)
  return ab
}

function buildXlsxArrayBuffer(sheets: Record<string, any[][]>): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  for (const [name, aoa] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array
  return out instanceof ArrayBuffer ? out : toArrayBuffer(out)
}

describe('grades-import Excel parsing, auto-computation & merit export', () => {
  const cm2Class: ExportClassItem = { id: 'cm2', name: 'CM2', level: 'CM2' }

  it('parses multi-row official screenshot layout, recomputes totals/averages/ranks/appreciations and extracts passing merit list', () => {
    const aoa: any[][] = [
      // Row 1: Title banner
      ['COMPOSITION MENSUELLE – OCTOBRE 2026'],
      // Row 2: Metadata line with formula
      ['Classe : CM2    |    Effectif : 6 élèves    |    Moyenne = Total ÷ 7'],
      // Row 3: Group row
      ['ÉLÈVES', '', '', 'NOTES PAR DISCIPLINE', '', '', '', '', '', '', '', '', '', '', '', '', '', 'RÉSULTATS'],
      // Row 4: Column headers
      [
        'N°',
        'Nom et Prénom',
        'Sexe',
        'Je sais écrire les mots',
        'Questions',
        'Je produis un texte',
        'Etude de texte',
        'Calcul mental',
        'Calcul écrit',
        'Problème',
        'Science Humaine',
        'Sciences et Technologie',
        'Education Sociale',
        'Education Artistique',
        "J'apprends à Lire",
        'Je sais dire',
        'Education Musicale',
        'Total',
        'Moyenne',
        'Rang',
        'Appréciation',
      ],
      // Row 5: ABOGNON Sandra (F) -> Sum = 47.0 -> 47/7 = 6.71 (Travail médiocre, 5e)
      [1, 'ABOGNON Sandra', 'F', 0, 1, 3, 4, 0, 5, 12, 8, 5, 3, 6, null, null, null, '', '', '', ''],
      // Row 6: AGBEKO Esther (F) -> Sum = 107.0 -> 107/7 = 15.29 (Assez bon travail, 3e)
      [2, 'AGBEKO Esther', 'F', 2, '8,5', 7, 15, 6, 20, 16, '9,5', 8, 8, 7, null, null, null, null, null, null, null],
      // Row 7: ALOGNON Gloria (F) -> Absente
      [3, 'ALOGNON Gloria', 'F', null, null, null, null, null, null, null, null, null, null, null],
      // Row 8: ALOMASSO Akossiwa (F) -> Sum = 70.0 -> 70/7 = 10.00 (Passable, 4e)
      [4, 'ALOMASSO Akossiwa', 'F', 0, 3, 6, 6, 5, 17, 12, 6, 6, 6, 3],
      // Row 9: HUNLEDE Rachelle (F) -> Sum = 117.0 -> 117/7 = 16.71 (Bon travail, 1er ex)
      [5, 'HUNLEDE Rachelle', 'F', 3, 7, 8, 16, 7, 20, 20, 10, 10, 10, 6],
      // Row 10: TCHOKOU Frederic (M) -> Sum = 117.0 -> 117/7 = 16.71 (Bon travail, 1er ex)
      [6, 'TCHOKOU Frederic', 'M', 4, '8,5', 8, 16, 10, 20, 16, 9, 9, 10, '6,5'],
      // Footer legend row (must be skipped cleanly)
      ['Appréciations : ≥ 18 Très bon travail | 16 à 17,99 Bon travail | Moyenne < 10 en rouge.'],
    ]

    const buf = buildXlsxArrayBuffer({ Résultats: aoa, Récapitulation: [['Statistiques']] })
    const parsed = parseExcelWorkbookGrades(buf, {
      fileName: 'composition_mensuelle_octobre_2026_CM2.xlsx',
      className: 'CM2',
      classLevel: 'CM2',
    })

    expect(parsed.sheetName).toBe('Résultats')
    expect(parsed.detectedTitle).toBe('COMPOSITION MENSUELLE – OCTOBRE 2026')
    expect(parsed.detectedDivisor).toBe(7)
    expect(parsed.detectedPrimaryPeriod).toBe('month_1')
    expect(parsed.columns).toHaveLength(14)
    expect(parsed.rows).toHaveLength(6) // Legend skipped

    const report = buildReportFromImportedData({
      parsed,
      classItem: cm2Class,
      cycle: 'primaire',
      scale: 20,
      sortMode: 'alphabetical',
      filterMode: 'all',
    })

    expect(report.divisor).toBe(7)
    expect(report.formulaLabel).toBe('Moyenne = Total ÷ 7')

    const byName = Object.fromEntries(report.allRows.map(r => [r.fullName, r]))
    expect(byName['ABOGNON Sandra'].totalPoints).toBe(47)
    expect(byName['ABOGNON Sandra'].average).toBe(6.71)
    expect(byName['ABOGNON Sandra'].rankNum).toBe(5)
    expect(byName['ABOGNON Sandra'].isPassing).toBe(false)
    expect(byName['ABOGNON Sandra'].appreciation).toBe('Travail médiocre')

    expect(byName['AGBEKO Esther'].totalPoints).toBe(107)
    expect(byName['AGBEKO Esther'].average).toBe(15.29)
    expect(byName['AGBEKO Esther'].rankNum).toBe(3)
    expect(byName['AGBEKO Esther'].rankText).toBe('3e')
    expect(byName['AGBEKO Esther'].appreciation).toBe('Assez bon travail')

    expect(byName['ALOGNON Gloria'].isAbsent).toBe(true)
    expect(byName['ALOGNON Gloria'].appreciation).toBe('Absent(e)')

    expect(byName['ALOMASSO Akossiwa'].totalPoints).toBe(70)
    expect(byName['ALOMASSO Akossiwa'].average).toBe(10)
    expect(byName['ALOMASSO Akossiwa'].rankText).toBe('4e')
    expect(byName['ALOMASSO Akossiwa'].isPassing).toBe(true)
    expect(byName['ALOMASSO Akossiwa'].appreciation).toBe('Passable')

    expect(byName['HUNLEDE Rachelle'].average).toBe(16.71)
    expect(byName['HUNLEDE Rachelle'].rankText).toBe('1er A')
    expect(byName['TCHOKOU Frederic'].average).toBe(16.71)
    expect(byName['TCHOKOU Frederic'].rankText).toBe('1er B')

    // Ordre de mérite — UNIQUEMENT LES ADMIS (du 1er au dernier)
    expect(report.meritPassingRows.map(r => r.fullName)).toEqual([
      'HUNLEDE Rachelle',
      'TCHOKOU Frederic',
      'AGBEKO Esther',
      'ALOMASSO Akossiwa',
    ])
    expect(report.stats.present.total).toBe(5)
    expect(report.stats.absent.total).toBe(1)
    expect(report.stats.passing.total).toBe(4)
    expect(report.stats.passRatePct).toBe(80)
  })

  it('auto-computes from a minimal Row-1 Excel sheet without Total/Moyenne/Rang/Appréciation or divisor banner', () => {
    const aoa: any[][] = [
      [
        'Nom et Prénom',
        'Sexe',
        'Je sais écrire les mots',
        'Questions',
        'Je produis un texte',
        'Etude de texte',
        'Calcul mental',
        'Calcul écrit',
        'Problème',
        'Science Humaine',
        'Sciences et Technologie',
        'Education Sociale',
        'Education Artistique',
      ],
      ['DOSSOU Paul', 'M', 5, 5, 5, 10, 5, 10, 10, 5, 5, 5, 5], // 70 pts / 7 = 10.00
      ['KODJO Marie', 'F', 8, 9, 9, 18, 9, 19, 19, 9, 9, 9, 8], // 126 pts / 7 = 18.00
      ['MENSAH Luc', 'M', 2, 2, 3, 6, 3, 8, 6, 4, 4, 3, 4], // 45 pts / 7 = 6.43
    ]

    const buf = buildXlsxArrayBuffer({ Notes: aoa })
    const parsed = parseExcelWorkbookGrades(buf, { className: 'CM2', classLevel: 'CM2' })

    expect(parsed.detectedDivisor).toBeNull()
    const report = buildReportFromImportedData({
      parsed,
      classItem: cm2Class,
      cycle: 'primaire',
      scale: 20,
      sortMode: 'merit',
      filterMode: 'passing_only',
    })

    // 140 max barème across the 11 active disciplines -> auto divisor = 7!
    expect(report.barèmeTotal).toBe(140)
    expect(report.divisor).toBe(7)
    expect(report.displayRows.map(r => r.fullName)).toEqual(['KODJO Marie', 'DOSSOU Paul'])
    expect(report.displayRows[0].average).toBe(18)
    expect(report.displayRows[0].appreciation).toBe('Très bon travail')
    expect(report.displayRows[1].average).toBe(10)
    expect(report.displayRows[1].rankText).toBe('2e')
  })

  it('computes weighted averages and merit passing order for secondary (Collège/Lycée) Excel sheets', () => {
    const aoa: any[][] = [
      ['Nom', 'Prénom', 'Sexe', 'Français (c.3)', 'Mathématiques (c.4)', 'Anglais (c.2)'],
      ['AMAH', 'Afi', 'F', 14, 15, 12], // (42 + 60 + 24) / 9 = 126 / 9 = 14.00
      ['KOFFI', 'Jean', 'M', 8, 7, 9], // (24 + 28 + 18) / 9 = 70 / 9 = 7.78
      ['LAWSON', 'Latevi', 'M', 16, 17, 14], // (48 + 68 + 28) / 9 = 144 / 9 = 16.00
    ]

    const buf = buildXlsxArrayBuffer({ Trimestre1: aoa })
    const clsTle: ExportClassItem = { id: 'tle1', name: 'Terminale A4', level: 'Terminale' }
    const parsed = parseExcelWorkbookGrades(buf, {
      fileName: '1er_trimestre_tle.xlsx',
      className: clsTle.name,
      classLevel: clsTle.level || undefined,
    })

    expect(parsed.detectedSecondaryTerm).toBe('1er_trimestre')
    expect(parsed.columns.map(c => c.explicitCoef)).toEqual([3, 4, 2])

    const report = buildReportFromImportedData({
      parsed,
      classItem: clsTle,
      cycle: 'lycee',
      sortMode: 'merit',
      filterMode: 'passing_only',
    })

    expect(report.meritPassingRows.map(r => r.fullName)).toEqual(['LAWSON Latevi', 'AMAH Afi'])
    expect(report.meritPassingRows[0].totalPoints).toBe(144)
    expect(report.meritPassingRows[0].average).toBe(16)
    expect(report.meritPassingRows[0].rankText).toBe('1er')
    expect(report.meritPassingRows[1].average).toBe(14)
    expect(report.meritPassingRows[1].rankText).toBe('2e')
  })

  it('parses French semicolon CSV files with comma decimal scores cleanly', () => {
    const csv = [
      'N°;Nom et Prénom;Sexe;Calcul mental;Problème',
      '1;AKPO Goodluck;M;7,5;14,5',
      '2;ABOGNON Sandra;F;2;4',
    ].join('\n')
    const bytes = new TextEncoder().encode(csv)
    const ab = toArrayBuffer(bytes)

    const parsed = parseExcelWorkbookGrades(ab, {
      fileName: 'notes_cm2_novembre.csv',
      className: 'CM2',
      classLevel: 'CM2',
    })

    expect(parsed.detectedPrimaryPeriod).toBe('month_2')
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0].scores['col_3']).toBe(7.5)
    expect(parsed.rows[0].scores['col_4']).toBe(14.5)
  })

  it('matches students accurately and assigns 1-to-1 subject synonyms', () => {
    const dbStudents: ExportStudentItem[] = [
      { id: 's1', last_name: 'ABOGNON', first_name: 'Sandra', matricule: 'MAT01', class_id: 'cm2', gender: 'F' },
      { id: 's2', last_name: 'TCHOKOU', first_name: 'Éric Frédéric', matricule: 'MAT02', class_id: 'cm2', gender: 'M' },
      { id: 's3', last_name: 'LAWSON-AVUNSU', first_name: 'Latevi', matricule: 'MAT03', class_id: 'cm2', gender: 'M' },
    ]

    const excelAoa: any[][] = [
      [
        'Matricule',
        'Nom et Prénom',
        'Je sais écrire les mots',
        'Education Artistique',
        'Science Humaine',
        "J'apprends à Lire",
      ],
      ['', 'ABOGNON Sandra', 5, 6, 7, 8], // Exact LAST FIRST
      ['', 'Eric Frederic TCHOKOU', 6, 7, 8, 9], // Reversed + accent-insensitive
      ['MAT03', 'Eleve Inconnu', 7, 7, 7, 7], // Matricule priority
      ['', 'NOUVEAU Eleve', 5, 5, 5, 5], // Unmatched
    ]

    const buf = buildXlsxArrayBuffer({ Sheet1: excelAoa })
    const parsed = parseExcelWorkbookGrades(buf, { className: 'CM2', classLevel: 'CM2' })

    const stuMatches = matchStudentsToClass(parsed.rows, dbStudents)
    expect(stuMatches[0].matchedStudentId).toBe('s1')
    expect(stuMatches[0].matchMethod).toBe('exact_name')
    expect(stuMatches[1].matchedStudentId).toBe('s2')
    expect(stuMatches[1].matchMethod).toBe('reversed_name')
    expect(stuMatches[2].matchedStudentId).toBe('s3')
    expect(stuMatches[2].matchMethod).toBe('matricule')
    expect(stuMatches[3].matchedStudentId).toBeNull()
    expect(stuMatches[3].matchMethod).toBe('unmatched')

    const dbSubjects: ExportSubjectItem[] = [
      { id: 'sub1', name: 'Je sais écrire les mots (dictée, questions)', cycle: 'primaire' },
      { id: 'sub2', name: 'Arts plastiques (Dessin)', cycle: 'primaire' },
      { id: 'sub3', name: 'Sciences Humaines (Histoire-Géographie)', cycle: 'primaire' },
      { id: 'sub4', name: 'Lecture', cycle: 'primaire' },
    ]

    const subMaps = suggestSubjectMappings(parsed.columns, dbSubjects, cm2Class, true)
    expect(subMaps.map(m => m.matchedSubjectId)).toEqual(['sub1', 'sub2', 'sub3', 'sub4'])
  })

  it('builds a dedicated merit-only ExcelJS workbook containing strictly passing students from 1st to last', async () => {
    const aoa: any[][] = [
      ['Classe : CM2 | Moyenne = Total ÷ 2'],
      ['Nom et Prénom', 'Sexe', 'Calcul écrit', 'Problème'], // max 40 => div 2
      ['ELEVE ECHEC', 'M', 8, 10], // 18 / 2 = 9.00 (Fail)
      ['ELEVE SECOND', 'F', 12, 12], // 24 / 2 = 12.00 (Pass, 2e)
      ['ELEVE PREMIER', 'F', 18, 16], // 34 / 2 = 17.00 (Pass, 1er)
    ]

    const buf = buildXlsxArrayBuffer({ Notes: aoa })
    const parsed = parseExcelWorkbookGrades(buf, { className: 'CM2', classLevel: 'CM2' })
    const report = buildReportFromImportedData({
      parsed,
      classItem: cm2Class,
      cycle: 'primaire',
      scale: 20,
      sortMode: 'merit',
      filterMode: 'passing_only',
    })

    const wb = await buildClassResultsWorkbook(report, { mode: 'merit_only' })
    expect(wb.worksheets.map(w => w.name)).toEqual([
      'Ordre de mérite (Admis)',
      'Récapitulation',
    ])

    const wsMerit = wb.getWorksheet('Ordre de mérite (Admis)')!
    expect(wsMerit.getRow(4).getCell(6).value).toBe('Points obtenus')
    expect(wsMerit.getRow(4).getCell(7).value).toBe('Moyenne')
    expect(wsMerit.getRow(4).getCell(8).value).toBe('Rang')
    expect(wsMerit.getRow(4).getCell(9).value).toBe('Appréciation')
    expect(wsMerit.getRow(5).getCell(2).value).toBe('ELEVE PREMIER')
    expect(wsMerit.getRow(6).getCell(2).value).toBe('ELEVE SECOND')
    expect(wsMerit.getRow(7).getCell(2).value).toBeNull() // Failing student excluded!

    const outBuf = await wb.xlsx.writeBuffer()
    expect(outBuf.byteLength).toBeGreaterThan(4000)

    // Re-importing the exported merit workbook ignores "Points obtenus" as computed metadata
    const reParsed = parseExcelWorkbookGrades(
      outBuf instanceof ArrayBuffer ? outBuf : toArrayBuffer(outBuf as Uint8Array),
      { className: 'CM2', classLevel: 'CM2' }
    )
    expect(reParsed.columns.map(c => c.cleanName)).toEqual(['Calcul écrit', 'Problème'])
  }, 60000)

  it('ignores "Clé tri", hidden Excel columns, and trailing macro columns without altering totals, averages, or absent status', () => {
    const aoa: any[][] = [
      ['COMPOSITION MENSUELLE – OCTOBRE 2026'],
      ['Classe : CM2 | Moyenne = Total ÷ 2'],
      [
        'N°',
        'Nom et Prénom',
        'Sexe',
        'Calcul écrit',
        'Problème',
        'Clé interne cachée',
        'Total',
        'Moyenne',
        'Rang',
        'Appréciation',
        'Clé tri',
        'Code tri',
      ],
      [1, 'HUNLEDE Rachelle', 'F', 20, 20, 999, 40, 20, '1er', 'Très bon travail', 1001, 'A-1'],
      [2, 'ALOGNON Gloria', 'F', null, null, 888, null, null, null, 'Absent(e)', 9999, 'Z-9'],
      [3, 'ABOGNON Sandra', 'F', 10, 12, 777, 22, 11, '2e', 'Passable', 2002, 'B-2'],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    // Mark column index 5 ('Clé interne cachée') and index 10 ('Clé tri') as hidden in Excel metadata
    ws['!cols'] = []
    ws['!cols'][5] = { hidden: true }
    ws['!cols'][10] = { hidden: true }
    XLSX.utils.book_append_sheet(wb, ws, 'Résultats')
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array
    const buf = out instanceof ArrayBuffer ? out : toArrayBuffer(out)

    const parsed = parseExcelWorkbookGrades(buf, { className: 'CM2', classLevel: 'CM2' })
    expect(parsed.columns.map(c => c.cleanName)).toEqual(['Calcul écrit', 'Problème'])

    const report = buildReportFromImportedData({
      parsed,
      classItem: cm2Class,
      cycle: 'primaire',
      scale: 20,
      sortMode: 'alphabetical',
      filterMode: 'all',
    })

    const byName = Object.fromEntries(report.allRows.map(r => [r.fullName, r]))
    expect(byName['HUNLEDE Rachelle'].totalPoints).toBe(40)
    expect(byName['HUNLEDE Rachelle'].average).toBe(20)
    expect(byName['HUNLEDE Rachelle'].appreciation).toBe('Très bon travail')

    expect(byName['ALOGNON Gloria'].isAbsent).toBe(true)
    expect(byName['ALOGNON Gloria'].totalPoints).toBeNull()
    expect(byName['ALOGNON Gloria'].average).toBeNull()
    expect(byName['ALOGNON Gloria'].appreciation).toBe('Absent(e)')

    expect(byName['ABOGNON Sandra'].totalPoints).toBe(22)
    expect(byName['ABOGNON Sandra'].average).toBe(11)
  })

  it('handles 2-row merged Excel headers (N°/Nom et Prénom vertically merged + NOTES PAR DISCIPLINE merged horizontally) alongside trailing Clé tri', () => {
    const aoa: any[][] = [
      ['COMPOSITION MENSUELLE – OCTOBRE 2026'],
      ['Classe : CM2 | Moyenne = Total ÷ 7'],
      // Row 3 (index 2): N°, Nom et Prénom, Sexe vertically merged with Row 4; NOTES PAR DISCIPLINE across D..N
      ['N°', 'Nom et Prénom', 'Sexe', 'NOTES PAR DISCIPLINE', '', '', '', '', '', '', '', '', '', '', 'RÉSULTATS', '', '', '', 'Clé tri'],
      // Row 4 (index 3): A..C empty because vertically merged; D..N disciplines; O..R results; S trailing Clé tri
      [
        null,
        null,
        null,
        'Je sais écrire les mots',
        'Questions',
        'Je produis un texte',
        'Etude de texte',
        'Calcul mental',
        'Calcul écrit',
        'Problème',
        'Science Humaine',
        'Sciences et Technologie',
        'Education Sociale',
        'Education Artistique',
        'Total',
        'Moyenne',
        'Rang',
        'Appréciation',
        'Clé tri',
      ],
      [1, 'AGBEKO Esther', 'F', 2, 8.5, 7, 15, 6, 20, 16, 9.5, 8, 8, 7, 107, 15.29, '1er', 'Assez bon travail', 1529],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!merges'] = [
      { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
      { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } },
      { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } },
      { s: { r: 2, c: 3 }, e: { r: 2, c: 13 } },
      { s: { r: 2, c: 14 }, e: { r: 2, c: 17 } },
    ]
    XLSX.utils.book_append_sheet(wb, ws, 'Résultats')
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array
    const buf = out instanceof ArrayBuffer ? out : toArrayBuffer(out)

    const parsed = parseExcelWorkbookGrades(buf, { className: 'CM2', classLevel: 'CM2' })
    expect(parsed.columns).toHaveLength(11)
    expect(parsed.columns.some(c => c.cleanName.toLowerCase().includes('cle'))).toBe(false)
    expect(parsed.rows).toHaveLength(1)

    const report = buildReportFromImportedData({
      parsed,
      classItem: cm2Class,
      cycle: 'primaire',
      scale: 20,
    })
    expect(report.meritPassingRows).toHaveLength(1)
    expect(report.meritPassingRows[0].totalPoints).toBe(107)
    expect(report.meritPassingRows[0].average).toBe(15.29)
    expect(report.meritPassingRows[0].appreciation).toBe('Assez bon travail')
  })

  it('ignores "N° d\'ordre", matches abbreviated/compound/accented student names without false duplicates, maps Questions into Dictée-questions, and hydrates DB gender and canonical names', () => {
    const ce1Class: ExportClassItem = { id: 'ce1', name: 'CE1', level: 'CE1' }
    const dbStudents: ExportStudentItem[] = [
      { id: 's1', last_name: 'ADOGLI', first_name: 'Amélé Odette', matricule: '1019', class_id: 'ce1', gender: 'F' },
      { id: 's2', last_name: 'AGBOZOME', first_name: 'Kpatagnon Dieudonné', matricule: '1020', class_id: 'ce1', gender: 'M' },
      { id: 's3', last_name: 'ATSOU', first_name: 'Abla Victoire', matricule: '1021', class_id: 'ce1', gender: 'F' },
      { id: 's4', last_name: 'DA SILVEIRA', first_name: 'Lakoélé Grace', matricule: '1022', class_id: 'ce1', gender: 'F' },
      { id: 's5', last_name: 'AMEY', first_name: 'Marie', matricule: '1023', class_id: 'ce1', gender: 'F' },
      { id: 's6', last_name: 'AMEY', first_name: 'Jacqueline', matricule: '1024', class_id: 'ce1', gender: 'F' },
    ]

    const aoa: any[][] = [
      [
        "N° d'ordre",
        'Nom et Prénom',
        'Je sais écrire les mots',
        'Questions',
        'Je produis un texte',
        'Calcul mental',
        'Calcul écrit',
        'Problème',
        'Science Humaine',
        'Sciences et Technologie',
        'Éducation Sociale',
        'Éducation Artistique',
        "J'apprends à Lire",
        'Je sais dire',
        'Anglais',
        'Éducation Musicale',
      ],
      [70, 'ADOGLI Amélé Odette', 10, 10, 10, 10, 10, 10, 8, 10, 10, 8, 10, 9, 5, 9],
      [4, 'AGBOZOME Kpatagnon D.', 3, 8, 6, 8, 8, 9, 7, 9, 8, 8, 7, 7, 5, 7],
      [15, 'ATSOU-ABOSSE Abla V.', 5, 7, 6, 7, 7, 8, 6, 7, 8, 7, 6, 6, 5, 6],
      [23, 'da SILVEIRA Lakoel G.', 8, 10, 8, 9, 9, 10, 9, 10, 9, 8, 9, 8, 5, 8],
      [99, 'AMEY Solange', 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
    ]

    const buf = buildXlsxArrayBuffer({ Feuill: aoa })
    const parsed = parseExcelWorkbookGrades(buf, { className: 'CE1', classLevel: 'CE1' })

    // "N° d'ordre" must NEVER appear in discipline columns
    expect(parsed.columns).toHaveLength(14)
    expect(parsed.columns.some(c => c.cleanName.toLowerCase().includes('ordre'))).toBe(false)

    // Matching handles initials, dropped compound surname particles & slight accent typos, without confusing siblings
    const matches = matchStudentsToClass(parsed.rows, dbStudents)
    expect(matches.map(m => m.matchedStudentId)).toEqual(['s1', 's2', 's3', 's4', null])

    // Both "Je sais écrire les mots" and "Questions" associate to the combined Scogestia CE1 subject
    const dbSubjects: ExportSubjectItem[] = [
      { id: 'sub_dictee', name: 'Je sais écrire les mots (dictée, questions)', cycle: 'primaire' },
      { id: 'sub_redac', name: 'Je produis un texte (Rédaction)', cycle: 'primaire' },
      { id: 'sub_cm', name: 'Calcul mental', cycle: 'primaire' },
      { id: 'sub_ce', name: 'Calcul Écrit', cycle: 'primaire' },
      { id: 'sub_pb', name: 'Problème', cycle: 'primaire' },
      { id: 'sub_sh', name: 'Sciences Humaines (Histoire-Géographie)', cycle: 'primaire' },
      { id: 'sub_st', name: 'Sciences et Technologie (Edusivip)', cycle: 'primaire' },
      { id: 'sub_es', name: 'Education Sociale (ECM)', cycle: 'primaire' },
      { id: 'sub_ea', name: 'Arts plastiques (Dessin)', cycle: 'primaire' },
      { id: 'sub_lec', name: 'Lecture', cycle: 'primaire' },
      { id: 'sub_recit', name: 'Récitation', cycle: 'primaire' },
      { id: 'sub_ang', name: 'Anglais', cycle: 'primaire' },
      { id: 'sub_chant', name: 'Chant', cycle: 'primaire' },
    ]
    const subMaps = suggestSubjectMappings(parsed.columns, dbSubjects, ce1Class, true)
    expect(subMaps[0].matchedSubjectId).toBe('sub_dictee')
    expect(subMaps[1].matchedSubjectId).toBe('sub_dictee')
    expect(subMaps[11].matchedSubjectId).toBe('sub_recit')
    expect(subMaps.every(m => m.matchedSubjectId !== null)).toBe(true)

    const byRowIdx = Object.fromEntries(
      matches.map(m => [
        m.excelRowIndex,
        m.matchedStudentId ? dbStudents.find(s => s.id === m.matchedStudentId) || null : null,
      ])
    )
    const report = buildReportFromImportedData({
      parsed,
      classItem: ce1Class,
      cycle: 'primaire',
      scale: 20,
      sortMode: 'alphabetical',
      matchedStudentsByRowIndex: byRowIdx,
    })

    const adogli = report.allRows.find(r => r.lastName === 'ADOGLI')!
    expect(report.divisor).toBe(7) // 14 disciplines toutes notées sur /10 => 140 / 20 = 7 (jamais 7,5)
    expect(adogli.totalPoints).toBe(129) // NOT 199!
    expect(adogli.average).toBe(18.43) // 129 / 7 = 18.43 (NOT 199 / 8.5 = 23.41!)
    expect(adogli.gender).toBe('F')

    const agbozome = report.allRows.find(r => r.lastName === 'AGBOZOME')!
    expect(agbozome.fullName).toBe('AGBOZOME Kpatagnon Dieudonné')
    expect(agbozome.gender).toBe('M')

    const daSilveira = report.allRows.find(r => r.lastName === 'DA SILVEIRA')!
    expect(daSilveira.fullName).toBe('DA SILVEIRA Lakoélé Grace')
    expect(daSilveira.gender).toBe('F')
  })

  it('matches unique class surnames safely (e.g. KLUGA David -> KLUGA Coffi Fortune) without confusing siblings', () => {
    const dbStudents: ExportStudentItem[] = [
      { id: 's_kluga', last_name: 'KLUGA', first_name: 'Coffi Fortune', matricule: 'M01', class_id: 'ce1', gender: 'M' },
      { id: 's_sib1', last_name: 'KOUNYABOR', first_name: 'Cédric', matricule: 'M02', class_id: 'ce1', gender: 'M' },
      { id: 's_sib2', last_name: 'KOUNYABOR', first_name: 'David', matricule: 'M03', class_id: 'ce1', gender: 'M' },
    ]
    const aoa: any[][] = [
      ['Nom et Prénom', 'Lecture'],
      ['KLUGA David', 8],
      ['KOUNYABOR Cédric', 7],
      ['KOUNYABOR Jean', 6],
    ]
    const buf = buildXlsxArrayBuffer({ Notes: aoa })
    const parsed = parseExcelWorkbookGrades(buf, { className: 'CE1', classLevel: 'CE1' })
    const matches = matchStudentsToClass(parsed.rows, dbStudents)

    // Unique surname in class -> matched automatically
    expect(matches[0].matchedStudentId).toBe('s_kluga')
    expect(matches[0].matchMethod).toBe('unique_surname')
    // Exact sibling -> matched
    expect(matches[1].matchedStudentId).toBe('s_sib1')
    // Unknown sibling sharing KOUNYABOR -> stays unmatched so siblings are never mixed up
    expect(matches[2].matchedStudentId).toBeNull()
    expect(matches[2].matchMethod).toBe('unmatched')
  })

  it('prevents column stealing via 3-pass global mapping, blocks 2-letter alias collisions (Espagnol/Sport != Sciences physiques), and never maps Copie onto Dictée-Questions', () => {
    // 1. Primaire : une colonne générique "Sciences" en premier ne doit JAMAIS voler "Sciences Humaines",
    //    et "Je sais écrire les mots (Copie)" ne doit JAMAIS écraser "Je sais écrire les mots (dictée, questions)".
    const primaryAoa: any[][] = [
      [
        'Nom et Prénom',
        'Sciences',
        'Je sais écrire les mots (Copie)',
        'Je sais écrire les mots (dictée, questions)',
        'Sciences Humaines',
        'Sciences et Technologie',
        'Je sais produire un texte',
        'Travaux manuels',
      ],
      ['KOFFI Ama', 8, 9, 14, 7, 8, 6, 7],
    ]
    const parsedPrimary = parseExcelWorkbookGrades(
      buildXlsxArrayBuffer({ Notes: primaryAoa }),
      { className: 'CM2', classLevel: 'CM2' }
    )
    const primaryDbSubjects: ExportSubjectItem[] = [
      { id: 'sub_dictee', name: 'Je sais écrire les mots (dictée, questions)', cycle: 'primaire' },
      { id: 'sub_sh', name: 'Sciences Humaines (Histoire-Géographie)', cycle: 'primaire' },
      { id: 'sub_st', name: 'Sciences et Technologie (Edusivip)', cycle: 'primaire' },
      { id: 'sub_prod', name: 'Je produis un texte (Rédaction)', cycle: 'primaire' },
      { id: 'sub_art', name: 'Arts plastiques (Dessin)', cycle: 'primaire' },
    ]
    const primaryMaps = suggestSubjectMappings(parsedPrimary.columns, primaryDbSubjects, cm2Class, true)

    // Col 0 "Sciences" est ambigu -> doit rester unmatched (ne vole ni SH ni ST)
    expect(primaryMaps[0].matchedSubjectId).toBeNull()
    // Col 1 "Copie" sans matière Copie en base -> doit rester unmatched (ne vole JAMAIS Dictée-Questions)
    expect(primaryMaps[1].matchedSubjectId).toBeNull()
    // Col 2 "Dictée-Questions" -> exactement sub_dictee
    expect(primaryMaps[2].matchedSubjectId).toBe('sub_dictee')
    // Col 3 "Sciences Humaines" -> exactement sub_sh
    expect(primaryMaps[3].matchedSubjectId).toBe('sub_sh')
    // Col 4 "Sciences et Technologie" -> exactement sub_st
    expect(primaryMaps[4].matchedSubjectId).toBe('sub_st')
    // Col 5 libellé officiel bulletin "Je sais produire un texte" -> sub_prod
    expect(primaryMaps[5].matchedSubjectId).toBe('sub_prod')
    // Col 6 "Travaux manuels" -> sub_art
    expect(primaryMaps[6].matchedSubjectId).toBe('sub_art')

    // 2. Secondaire : "Espagnol" et "Sport" contiennent "sp" -> ne doivent JAMAIS matcher "Sciences physiques"
    const secClass: ExportClassItem = { id: '3e', name: '3ème A', level: '3ème' }
    const secAoa: any[][] = [
      ['Nom et Prénom', 'Espagnol', 'Sport', 'Sciences physiques'],
      ['MENSAH Paul', 14, 16, 12],
    ]
    const parsedSec = parseExcelWorkbookGrades(
      buildXlsxArrayBuffer({ Notes: secAoa }),
      { className: '3ème A', classLevel: '3ème' }
    )
    const secDbSubjects: ExportSubjectItem[] = [
      { id: 'sec_sp', name: 'Sciences physiques', cycle: 'secondaire' },
      { id: 'sec_esp', name: 'Espagnol', cycle: 'secondaire' },
    ]
    const secMaps = suggestSubjectMappings(parsedSec.columns, secDbSubjects, secClass, false)
    expect(secMaps[0].matchedSubjectId).toBe('sec_esp')
    expect(secMaps[1].matchedSubjectId).toBeNull() // Sport sans EPS en base != Sciences physiques !
    expect(secMaps[2].matchedSubjectId).toBe('sec_sp')
  })

  it('skips Barème/Note max sub-rows instead of importing them as students, filters disallowed CP/CE disciplines, and validates Dictée+Questions pair strictly', () => {
    const ce1Class: ExportClassItem = { id: 'ce1', name: 'CE1', level: 'CE1' }
    const aoa: any[][] = [
      ['Nom et Prénom', 'Sexe', 'Lecture', 'Calcul écrit', 'Langage'],
      ['Barème', '', 10, 20, 10],
      ['KODJO Afi', 'F', 8, 16, 7],
      ['AMAH Luc', 'M', 7, 14, 6],
    ]
    const parsed = parseExcelWorkbookGrades(
      buildXlsxArrayBuffer({ Notes: aoa }),
      { className: 'CE1', classLevel: 'CE1' }
    )

    // La ligne "Barème" ne doit jamais apparaître comme un élève et renseigne les barèmes /10 et /20
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows.map(r => r.fullName)).toEqual(['KODJO Afi', 'AMAH Luc'])
    expect(parsed.columns[0].suggestedMaxScore).toBe(10)
    expect(parsed.columns[1].suggestedMaxScore).toBe(20)

    // "Langage" interdit au CE1 -> reste unmatched (ne vole aucune autre discipline)
    const dbSubjects: ExportSubjectItem[] = [
      { id: 'sub_lec', name: 'Lecture', cycle: 'primaire' },
      { id: 'sub_ce', name: 'Calcul Écrit', cycle: 'primaire' },
      { id: 'sub_lang', name: 'Langage', cycle: 'primaire' },
    ]
    const maps = suggestSubjectMappings(parsed.columns, dbSubjects, ce1Class, true)
    expect(maps[0].matchedSubjectId).toBe('sub_lec')
    expect(maps[1].matchedSubjectId).toBe('sub_ce')
    expect(maps[2].matchedSubjectId).toBeNull()

    // Seule la paire Dictée + Questions est autorisée en double association sur la même matière
    expect(isIntentionalDicteeQuestionsPair(['Je sais écrire les mots', 'Questions'])).toBe(true)
    expect(isIntentionalDicteeQuestionsPair(['Dictée', 'Questions'])).toBe(true)
    expect(isIntentionalDicteeQuestionsPair(['Je sais écrire les mots (Copie)', 'Questions'])).toBe(false)
    expect(isIntentionalDicteeQuestionsPair(['Calcul mental', 'Calcul écrit'])).toBe(false)
  })
})

