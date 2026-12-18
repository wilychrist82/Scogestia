/**
 * Retourne l'année scolaire courante selon la bascule d'août (month >= 7 en index 0-11).
 * - `separator = '/'` : clés DB académiques (`primary_grades`, `secondary_grades`, `published_bulletins`).
 * - `separator = '-'` (défaut) : finance (`payment_schedules`) et identifiants standards.
 */
export function getDynamicAcademicYear(
  separator: '/' | '-' = '-',
  refDate: Date = new Date()
): string {
  const year = refDate.getFullYear()
  const month = refDate.getMonth()

  if (month < 7) {
    return `${year - 1}${separator}${year}`
  }

  return `${year}${separator}${year + 1}`
}

/**
 * Formate une chaîne d'année scolaire (`2026-2027` ou `2026/2027`) pour l'affichage (`2026 - 2027`).
 */
export function formatAcademicYearDisplay(academicYear?: string | null): string {
  const raw = academicYear?.trim() || getDynamicAcademicYear('-')
  return raw.replace(/\s*[/-]\s*/g, ' - ')
}

/**
 * Retourne la date officielle par défaut de la rentrée scolaire au Togo pour l'année académique active.
 * Ex: pour `2026-2027` -> `14/09/2026`.
 */
export function getDefaultSchoolReentryDate(academicYear?: string | null): string {
  const raw = academicYear?.trim() || getDynamicAcademicYear('-')
  const match = raw.match(/^(\d{4})/)
  const startYear = match ? parseInt(match[1], 10) : new Date().getFullYear()
  if (startYear === 2026) return '14/09/2026'

  // Par défaut : le lundi de la mi-septembre (autour du 14–16 septembre)
  for (let day = 14; day <= 20; day++) {
    const d = new Date(startYear, 8, day)
    if (d.getDay() === 1) {
      return `${String(day).padStart(2, '0')}/09/${startYear}`
    }
  }
  return `14/09/${startYear}`
}
