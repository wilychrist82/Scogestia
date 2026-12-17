import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  computeStaffDossierCompletion,
  inferStaffRoleFromFunction,
  parseStaffExcelWorkbook,
  splitStaffFullName,
} from '@/lib/staff-profiles'

function buildWorkbookBuffer(aoa: unknown[][]): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  XLSX.utils.book_append_sheet(wb, ws, 'Personnel')
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer
}

describe('staff-profiles helpers & Excel import', () => {
  it('splits full names accurately and computes dossier completion across 19 fields', () => {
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
      matricule: 'MAT-001',
      job_function: 'Directeur',
      phone: '+228 90 00 00 00',
    })
    expect(comp.total).toBe(19)
    expect(comp.filled).toBe(6)
    expect(comp.percent).toBe(32)
  })

  it('infers system role from job function', () => {
    expect(inferStaffRoleFromFunction('Directeur')).toBe('directeur')
    expect(inferStaffRoleFromFunction('Agente')).toBe('enseignant')
    expect(inferStaffRoleFromFunction('Secrétaire')).toBe('secretaire')
    expect(inferStaffRoleFromFunction('Comptable')).toBe('comptable')
  })

  it('parses all 19 staff dossier columns from an Excel workbook', () => {
    const aoa = [
      ['RÉPERTOIRE DU PERSONNEL - EPL LE ROI'],
      [
        'N°',
        'Nom',
        'Prénom',
        'Sexe',
        'N° Matricule',
        'Classe',
        'Date de naissance',
        'Diplôme académique',
        'Année diplôme académique',
        'Diplôme professionnel',
        'Année diplôme professionnel',
        '1ère prise de service',
        '1er poste',
        'Année 1er poste',
        'Poste actuel',
        'Fonction occupée',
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
        'MAT-1998-014',
        'CM2',
        '12/03/1975',
        'Licence',
        '1997',
        'CAP',
        '2000',
        '01/10/2000',
        'EPP Agbodankopé',
        '2000',
        'EPL LE ROI',
        'Directeur',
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
        'MAT-2016-088',
        'CE1',
        '05/08/1990',
        'BAC',
        '2011',
        'CEAP',
        '2015',
        '01/10/2016',
        'EPP Baguida',
        '2016',
        'EPL LE ROI',
        'Agente',
        '92 00 11 22',
        'ADANOU Koffi (90 88 77 66)',
        'Ecobank',
        'TG055-9988776-11',
      ],
    ]

    const buf = buildWorkbookBuffer(aoa)
    const { rows } = parseStaffExcelWorkbook(buf, 'personnel.xlsx')

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      last_name: 'GNAMAVO',
      first_name: 'Kodjo',
      gender: 'M',
      matricule: 'MAT-1998-014',
      assigned_class: 'CM2',
      date_of_birth: '12/03/1975',
      academic_diploma: 'Licence',
      academic_diploma_year: '1997',
      professional_diploma: 'CAP',
      professional_diploma_year: '2000',
      first_service_date: '01/10/2000',
      first_post: 'EPP Agbodankopé',
      first_post_year: '2000',
      current_post: 'EPL LE ROI',
      job_function: 'Directeur',
      role: 'directeur',
      phone: '90 11 22 33',
      emergency_contact: 'GNAMAVO Akouavi (91 44 55 66)',
      bank_name: 'UTB',
      bank_account_number: 'TG001-0123456-78',
    })
    expect(rows[1].gender).toBe('F')
    expect(rows[1].job_function).toBe('Agente')
    expect(rows[1].bank_name).toBe('Ecobank')
  })
})
