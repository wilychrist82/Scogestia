import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  adaptFunctionToGender,
  computeStaffDossierCompletion,
  groupClassesByCycleForStaff,
  inferCategoryFromDiploma,
  inferStaffRoleFromFunction,
  parseStaffExcelWorkbook,
  splitStaffFullName,
  STAFF_ACADEMIC_DIPLOMAS,
  STAFF_CATEGORIES,
  STAFF_CORPS_LIST,
  STAFF_PROFESSIONAL_DIPLOMAS,
  STAFF_YEAR_OPTIONS,
} from '@/lib/staff-profiles'

function buildWorkbookBuffer(aoa: unknown[][]): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  XLSX.utils.book_append_sheet(wb, ws, 'Personnel')
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer
}

describe('staff-profiles helpers & Excel import', () => {
  it('splits full names accurately and computes dossier completion across 21 fields', () => {
    expect(splitStaffFullName('GNAMAVO Kodjo')).toEqual({
      last_name: 'GNAMAVO',
      first_name: 'Kodjo',
    })
    expect(splitStaffFullName('Afiavi KODJO')).toEqual({
      last_name: 'KODJO',
      first_name: 'Afiavi',
    })

    const comp = computeStaffDossierCompletion({
      last_name: 'GNAMAVO',
      first_name: 'Kodjo',
      gender: 'M',
      matricule: 'Privé',
      job_function: 'Directeur',
      corps: 'I',
      category: 'A2',
    })
    expect(comp.total).toBe(21)
    expect(comp.filled).toBe(7)
    expect(comp.percent).toBe(33)
  })

  it('maps diplomas to civil-service categories, orders cycles Primaire -> Maternelle -> Secondaire, and validates official lists', () => {
    expect(inferCategoryFromDiploma('CEPD')).toBe('D')
    expect(inferCategoryFromDiploma('BEPC')).toBe('C')
    expect(inferCategoryFromDiploma('BAC 2')).toBe('B')
    expect(inferCategoryFromDiploma('BAC + 2')).toBe('A3')
    expect(inferCategoryFromDiploma('Licence')).toBe('A2')
    expect(inferCategoryFromDiploma('Master')).toBe('A1')
    expect(inferCategoryFromDiploma('Doctorat')).toBe('A1')

    expect(STAFF_CORPS_LIST).toEqual(['I', 'IS', 'IA', 'IAS', 'MA', 'MP', 'DPE'])
    expect(STAFF_ACADEMIC_DIPLOMAS).toEqual([
      'CEPD',
      'BEPC',
      'BAC 1',
      'BAC 2',
      'BAC + 2',
      'Licence',
      'Master',
      'Doctorat',
    ])
    expect(STAFF_PROFESSIONAL_DIPLOMAS).toEqual(['CAP', 'DPE'])
    expect(STAFF_CATEGORIES).toEqual(['A1', 'A2', 'A3', 'A', 'B', 'C', 'D'])
    expect(STAFF_YEAR_OPTIONS[0]).toBe('1980')
    expect(STAFF_YEAR_OPTIONS[STAFF_YEAR_OPTIONS.length - 1]).toBe('2030')

    const cycleGroups = groupClassesByCycleForStaff(['6ème A', 'Section 1', 'CE1 B'])
    expect(cycleGroups.map(g => g.key)).toEqual(['primaire', 'maternelle', 'secondaire'])
    expect(cycleGroups[0].items[0]).toBe('CE1 B')
    expect(cycleGroups[1].items[0]).toBe('Section 1')
    expect(cycleGroups[2].items[0]).toBe('6ème A')

    expect(adaptFunctionToGender('Directrice', 'M')).toBe('Directeur')
    expect(adaptFunctionToGender('Adjoint', 'F')).toBe('Adjointe')
    expect(inferStaffRoleFromFunction('Directeur')).toBe('directeur')
    expect(inferStaffRoleFromFunction('Adjointe')).toBe('enseignant')
  })

  it('parses all 21 staff dossier columns (including Corps & Catégorie) from an Excel workbook', () => {
    const aoa = [
      ['ÉTAT NOMINATIF ET DOSSIERS DU PERSONNEL — EPL LE ROI'],
      [
        'N°',
        'Nom',
        'Prénom',
        'Sexe',
        'N° Matricule',
        'Classe tenue',
        'Date de naissance',
        'Diplôme académique',
        'Année diplôme acad.',
        'Catégorie',
        'Diplôme professionnel',
        'Année diplôme prof.',
        '1ère prise de service',
        '1er poste',
        'Année 1er poste',
        'Poste actuel',
        'Fonction occupée',
        'Corps',
        'Téléphone',
        'Personne à prévenir',
        'Banque',
        'Numéro bancaire',
      ],
      [
        1,
        'GNAMAVO',
        'Kodjo',
        'M',
        '120325-B',
        'CM2',
        '12/03/1975',
        'Licence',
        '1997',
        '',
        'CAP',
        '2000',
        '01/10/2000',
        'EPP Agbodankopé',
        '2000',
        'EPL LE ROI',
        'Directeur',
        'IS',
        '90 11 22 33',
        'GNAMAVO Akouavi (91 44 55 66)',
        'UTB',
        'TG001-0123456-78',
      ],
      [
        2,
        'ADANOU',
        'Kafui',
        'F',
        'Privé',
        'CE1',
        '05/08/1990',
        'BEPC',
        '2011',
        'C',
        'DPE',
        '2015',
        '13/09/2016',
        'EPP Baguida',
        '2016',
        'EPL LE ROI',
        'Adjointe',
        'IAS',
        '92 00 11 22',
        'ADANOU Koffi (90 88 77 66)',
        'Ecobank',
        'TG055-9988776-11',
      ],
    ]

    const buf = buildWorkbookBuffer(aoa)
    const { rows } = parseStaffExcelWorkbook(buf, 'personnel.xlsx')

    expect(rows).toHaveLength(2)
    // Auto-inferred category A2 from Licence when Catégorie cell is blank
    expect(rows[0].category).toBe('A2')
    expect(rows[0].corps).toBe('IS')
    expect(rows[0].matricule).toBe('120325-B')

    expect(rows[1].category).toBe('C')
    expect(rows[1].corps).toBe('IAS')
    expect(rows[1].professional_diploma).toBe('DPE')
    expect(rows[1].first_service_date).toBe('13/09/2016')
  })
})
