import { describe, expect, it } from 'vitest'
import { getBulletinStoragePath } from '@/lib/bulletins'

describe('getBulletinStoragePath', () => {
  it('accepts stored object paths and existing public or signed Supabase URLs', () => {
    expect(getBulletinStoragePath('school-id/student-id/term.pdf')).toBe('school-id/student-id/term.pdf')
    expect(getBulletinStoragePath(
      'https://project.supabase.co/storage/v1/object/public/bulletins/school-id/student-id/term.pdf',
    )).toBe('school-id/student-id/term.pdf')
    expect(getBulletinStoragePath(
      'https://project.supabase.co/storage/v1/object/sign/bulletins/school-id/student%20id/term.pdf?token=secret',
    )).toBe('school-id/student id/term.pdf')
  })

  it('rejects external URLs, unrelated buckets, and unsafe object paths', () => {
    expect(getBulletinStoragePath('https://example.com/private.pdf')).toBeNull()
    expect(getBulletinStoragePath(
      'https://project.supabase.co/storage/v1/object/public/avatars/student.pdf',
    )).toBeNull()
    expect(getBulletinStoragePath('school-id/../private.pdf')).toBeNull()
    expect(getBulletinStoragePath('')).toBeNull()
  })
})
