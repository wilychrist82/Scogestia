import { describe, expect, it, vi } from 'vitest'
import { fetchAllRows } from '@/lib/supabase/pagination'

describe('fetchAllRows', () => {
  it('fetches all pages beyond the 1000-row PostgREST cap', async () => {
    const allItems = Array.from({ length: 2350 }, (_, i) => ({ id: i + 1 }))
    const queryPage = vi.fn(async (from: number, to: number) => ({
      data: allItems.slice(from, to + 1),
      error: null,
    }))

    const rows = await fetchAllRows(queryPage, 1000)

    expect(rows).toHaveLength(2350)
    expect(rows[0].id).toBe(1)
    expect(rows[2349].id).toBe(2350)
    expect(queryPage).toHaveBeenCalledTimes(3)
    expect(queryPage).toHaveBeenNthCalledWith(1, 0, 999)
    expect(queryPage).toHaveBeenNthCalledWith(2, 1000, 1999)
    expect(queryPage).toHaveBeenNthCalledWith(3, 2000, 2999)
  })

  it('stops cleanly when a table is empty', async () => {
    const queryPage = vi.fn(async () => ({ data: [], error: null }))
    const rows = await fetchAllRows(queryPage, 1000)
    expect(rows).toEqual([])
    expect(queryPage).toHaveBeenCalledTimes(1)
  })

  it('throws when Supabase returns an error', async () => {
    const queryPage = vi.fn(async () => ({
      data: null,
      error: { message: 'permission denied' },
    }))
    await expect(fetchAllRows(queryPage, 1000)).rejects.toThrow('permission denied')
  })
})
