import { describe, it, expect } from 'vitest';
import {
  normalizeSubjectName,
  detectClassSeriesKey,
  isCollegeClass,
  getCoefficientForSubject,
  detectPrimaryLevel,
  isPrimarySubjectAllowedForClass,
  resolvePrimarySubjectMaxScore,
  formatRank,
  computePrimaryMonthClassRanks,
  computeSecondaryClassRanks,
} from '../lib/academic-curriculum';

describe('Academic Curriculum Rules (Official Togo & West African Standards)', () => {
  describe('Subject normalization', () => {
    it('normalizes subject names properly', () => {
      expect(normalizeSubjectName('Maths')).toBe('Mathématiques');
      expect(normalizeSubjectName('Physique-Chimie')).toBe('Sciences physiques');
      expect(normalizeSubjectName('SVT / Biologie')).toBe('SVT');
      expect(normalizeSubjectName('Philosophie')).toBe('Philosophie');
      expect(normalizeSubjectName('Anglais Oral')).toBe('Anglais');
      expect(normalizeSubjectName('Histoire Geo')).toBe('Histoire-Géographie');
    });
  });

  describe('Class series detection (Lycée)', () => {
    it('identifies Terminale series', () => {
      expect(detectClassSeriesKey('Terminale D')).toBe('tle_D');
      expect(detectClassSeriesKey('Tle C')).toBe('tle_C');
      expect(detectClassSeriesKey('Terminale A4')).toBe('tle_A4');
    });

    it('identifies Première series', () => {
      expect(detectClassSeriesKey('1ère D')).toBe('1ere_D');
      expect(detectClassSeriesKey('1ere A4')).toBe('1ere_A4');
      expect(detectClassSeriesKey('Première C')).toBe('1ere_C');
    });

    it('identifies Seconde series', () => {
      expect(detectClassSeriesKey('2nde S')).toBe('2nde_S');
      expect(detectClassSeriesKey('Seconde A4')).toBe('2nde_A4');
    });

    it('returns null for non-lycée classes', () => {
      expect(detectClassSeriesKey('6ème A')).toBeNull();
      expect(detectClassSeriesKey('CM2')).toBeNull();
    });
  });

  describe('College rule: uniform coefficient 2', () => {
    it('detects college classes accurately', () => {
      expect(isCollegeClass('6ème B')).toBe(true);
      expect(isCollegeClass('5ème 1')).toBe(true);
      expect(isCollegeClass('4ème')).toBe(true);
      expect(isCollegeClass('3ème A')).toBe(true);
      expect(isCollegeClass('CP1')).toBe(false);
      expect(isCollegeClass('Terminale D')).toBe(false);
    });

    it('enforces coefficient 2 for all subjects in college', () => {
      expect(getCoefficientForSubject('Mathématiques', '6ème A')).toBe(2);
      expect(getCoefficientForSubject('Français', '3ème B')).toBe(2);
      expect(getCoefficientForSubject('Sciences physiques', '4ème')).toBe(2);
      expect(getCoefficientForSubject('Anglais', '5ème')).toBe(2);
      expect(getCoefficientForSubject('EPS', '3ème')).toBe(2);
    });
  });

  describe('Lycée coefficients by series', () => {
    it('applies scientific coefficients for Terminale D (SVT 4, Maths 3, Physique 3)', () => {
      expect(getCoefficientForSubject('SVT', 'Terminale D')).toBe(4);
      expect(getCoefficientForSubject('Mathématiques', 'Terminale D')).toBe(3);
      expect(getCoefficientForSubject('Sciences physiques', 'Terminale D')).toBe(3);
      expect(getCoefficientForSubject('Philosophie', 'Terminale D')).toBe(2);
    });

    it('applies scientific coefficients for Terminale C (Maths 5, Physique 4, SVT 1)', () => {
      expect(getCoefficientForSubject('Mathématiques', 'Terminale C')).toBe(5);
      expect(getCoefficientForSubject('Sciences physiques', 'Terminale C')).toBe(4);
      expect(getCoefficientForSubject('SVT', 'Terminale C')).toBe(1);
    });

    it('applies literary coefficients for Terminale A4 (Philo 4, Français 3, Hist-Géo 3)', () => {
      expect(getCoefficientForSubject('Philosophie', 'Terminale A4')).toBe(4);
      expect(getCoefficientForSubject('Français', 'Terminale A4')).toBe(3);
      expect(getCoefficientForSubject('Histoire-Géographie', 'Terminale A4')).toBe(3);
      expect(getCoefficientForSubject('Mathématiques', 'Terminale A4')).toBe(2);
    });
  });

  describe('Primary level detection & CP/CE subject filtering', () => {
    it('correctly categorizes primary sections', () => {
      expect(detectPrimaryLevel('CP1')).toBe('CP');
      expect(detectPrimaryLevel('CP2')).toBe('CP');
      expect(detectPrimaryLevel('CE1')).toBe('CE');
      expect(detectPrimaryLevel('CE2')).toBe('CE');
      expect(detectPrimaryLevel('CM1')).toBe('CM');
      expect(detectPrimaryLevel('CM2')).toBe('CM');
    });

    it('hides Sciences, Edusivip, ECM and Je produis un texte in CP, and hides Langage in CE1/CE2', () => {
      expect(isPrimarySubjectAllowedForClass('Lecture', 'CP1')).toBe(true);
      expect(isPrimarySubjectAllowedForClass('Calcul mental', 'CP2')).toBe(true);
      expect(isPrimarySubjectAllowedForClass('Sciences Humaines (Histoire-Géographie)', 'CP1')).toBe(false);
      expect(isPrimarySubjectAllowedForClass('Sciences et Technologie (Edusivip)', 'CP1')).toBe(false);
      expect(isPrimarySubjectAllowedForClass('Education Sociale (ECM)', 'CP2')).toBe(false);
      expect(isPrimarySubjectAllowedForClass('Je produis un texte (Rédaction)', 'CP1')).toBe(false);

      expect(isPrimarySubjectAllowedForClass('Je sais parler (langage)', 'CE1')).toBe(false);
      expect(isPrimarySubjectAllowedForClass("J'apprends à parler (Langage oral)", 'CE2')).toBe(false);
      expect(isPrimarySubjectAllowedForClass('Sciences Humaines (Histoire-Géographie)', 'CE1')).toBe(true);
      expect(isPrimarySubjectAllowedForClass('Je sais parler (langage)', 'CM1')).toBe(true);
    });

    it('resolves effective maxScore /10 when grades were imported /10 in CE (even with stale DB max_score=20)', () => {
      expect(
        resolvePrimarySubjectMaxScore({
          subjectName: 'Problème',
          className: 'CE1',
          subjectGrades: [
            { score: 8, max_score: 10 },
            { score: 10, max_score: 10 },
          ],
        })
      ).toBe(10);

      // Même si une ancienne importation a stocké max_score=20, 3+ notes toutes <= 10 => /10 (diviseur 7)
      expect(
        resolvePrimarySubjectMaxScore({
          subjectName: 'Problème',
          className: 'CE1',
          subjectGrades: [
            { score: 10, max_score: 20 },
            { score: 7, max_score: 20 },
            { score: 9, max_score: 20 },
          ],
        })
      ).toBe(10);

      expect(
        resolvePrimarySubjectMaxScore({
          subjectName: 'Problème',
          className: 'CE1',
          subjectGrades: [{ score: 18, max_score: 20 }],
        })
      ).toBe(20);
    });
  });

  describe('Rank formatting and alphabetical ex-aequo tie-breaker', () => {
    it('formats 1st rank with French ordinals and alphabetical tie suffixes', () => {
      expect(formatRank(1)).toBe('1er');
      expect(formatRank(1, true)).toBe('1er ex');
      expect(formatRank(1, true, 0)).toBe('1er A');
      expect(formatRank(1, true, 1)).toBe('1er B');
    });

    it('formats other ranks with e and alphabetical tie suffixes A, B, C', () => {
      expect(formatRank(2)).toBe('2e');
      expect(formatRank(2, true)).toBe('2e ex');
      expect(formatRank(4, true, 0)).toBe('4e A');
      expect(formatRank(4, true, 1)).toBe('4e B');
      expect(formatRank(4, true, 2)).toBe('4e C');
      expect(formatRank(15)).toBe('15e');
      expect(formatRank(15, true)).toBe('15e ex');
    });

    it('breaks ties alphabetically (A, B, C...) in primary monthly and secondary class ranks regardless of input order', () => {
      const subjects = [{ id: 's1', name: 'Lecture', cycle: 'primaire' }];
      const primaryRanks = computePrimaryMonthClassRanks({
        className: 'CE1',
        subjects,
        students: [
          { id: 'akakpo', first_name: 'Olivier', last_name: 'AKAKPO' },
          { id: 'agbozome', first_name: 'Kpatagnon', last_name: 'AGBOZOME' },
          { id: 'aglo', first_name: 'Jeanne', last_name: 'AGLO' },
          { id: 'amewou', first_name: 'Koffi', last_name: 'AMEWOU' },
        ],
        primaryGrades: [
          { student_id: 'akakpo', subject_id: 's1', month_number: 1, score: 7 },
          { student_id: 'agbozome', subject_id: 's1', month_number: 1, score: 7 },
          { student_id: 'aglo', subject_id: 's1', month_number: 1, score: 9 },
          { student_id: 'amewou', subject_id: 's1', month_number: 1, score: 7 },
        ],
      });

      expect(primaryRanks[1].aglo.rankText).toBe('1er');
      expect(primaryRanks[1].agbozome.rankText).toBe('2e A');
      expect(primaryRanks[1].akakpo.rankText).toBe('2e B');
      expect(primaryRanks[1].amewou.rankText).toBe('2e C');

      const secSubjects = [{ id: 'm1', name: 'Mathématiques', cycle: 'secondaire', coefficient: 2 }];
      const secRanks = computeSecondaryClassRanks({
        className: '6ème',
        term: 'Trimestre 1',
        subjects: secSubjects,
        students: [
          { id: 's_b', first_name: 'Paul', last_name: 'BOKOR' },
          { id: 's_a', first_name: 'Alice', last_name: 'ADOU' },
        ],
        secondaryGrades: [
          { student_id: 's_b', subject_id: 'm1', term: 'Trimestre 1', class_score: 14, comp_score: 16 },
          { student_id: 's_a', subject_id: 'm1', term: 'Trimestre 1', class_score: 14, comp_score: 16 },
        ],
      });

      expect(secRanks.ranks.s_a.rankText).toBe('1er A');
      expect(secRanks.ranks.s_b.rankText).toBe('1er B');
    });
  });
});
