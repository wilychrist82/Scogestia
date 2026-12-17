/**
 * Récupère toutes les lignes d'une requête Supabase en paginant par tranches de 1 000 lignes.
 * Contourne la limite par défaut de PostgREST (1 000 lignes max par requête),
 * qui tronquait silencieusement les notes des derniers élèves alphabétiques.
 */
export async function fetchAllRows<T>(
  queryPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>,
  pageSize = 1000,
  maxPages = 100
): Promise<T[]> {
  const allRows: T[] = []

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize
    const to = from + pageSize - 1
    const { data, error } = await queryPage(from, to)

    if (error) {
      throw new Error(error.message || 'Erreur lors du chargement paginé des données.')
    }

    const batch = data ?? []
    if (batch.length === 0) break

    allRows.push(...batch)
    if (batch.length < pageSize) break
  }

  return allRows
}
