import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

// Mocker NextResponse.next et NextResponse.redirect
const { mockNext, mockRedirect } = vi.hoisted(() => {
  return {
    mockNext: vi.fn(() => ({
      cookies: {
        set: vi.fn(),
      }
    })),
    mockRedirect: vi.fn((url) => {
      return {
        status: 307,
        headers: new Map([['location', url.toString()]])
      }
    })
  }
})

vi.mock('next/server', () => {
  return {
    NextResponse: {
      next: mockNext,
      redirect: mockRedirect
    },
    NextRequest: class MockNextRequest {
      nextUrl: any;
      cookies: { getAll: () => any[]; set: () => void };
      constructor(url: string) {
        this.nextUrl = new URL(url)
        this.nextUrl.clone = () => new URL(url)
        this.cookies = {
          getAll: () => [],
          set: () => {}
        }
      }
    }
  }
})

// Mock Supabase client
const { supabaseMockState } = vi.hoisted(() => {
  return {
    supabaseMockState: {
      mockUser: null as any,
      mockRole: null as string | null,
      mockSchoolId: null as string | null,
      mockSchoolStatus: 'active' as string,
    }
  }
})

vi.mock('@supabase/ssr', () => {
  return {
    createServerClient: () => ({
      auth: {
        getUser: vi.fn().mockImplementation(async () => {
          return { data: { user: supabaseMockState.mockUser } }
        })
      },
      rpc: vi.fn().mockImplementation(async () => ({ data: false, error: null })),
      from: vi.fn().mockImplementation((table: string) => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockImplementation(async () => {
          if (table === 'schools') {
            return { data: { subscription_status: supabaseMockState.mockSchoolStatus } }
          }
          return { data: null }
        }),
        limit: vi.fn().mockImplementation(async () => {
          if (supabaseMockState.mockRole) {
            return {
              data: [
                {
                  role: supabaseMockState.mockRole,
                  school_id: supabaseMockState.mockSchoolId,
                },
              ],
            }
          }
          return { data: [] }
        })
      }))
    })
  }
})

import { proxy } from '../proxy'

describe('Middleware Route Protection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    supabaseMockState.mockUser = null
    supabaseMockState.mockRole = null
    supabaseMockState.mockSchoolId = null
    supabaseMockState.mockSchoolStatus = 'active'
  })

  it('devrait laisser passer un utilisateur non authentifié vers /connexion', async () => {
    const req = new NextRequest('http://localhost:3000/connexion') as any
    const res = await proxy(req)
    expect(mockNext).toHaveBeenCalled()
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it('devrait rediriger un utilisateur non authentifié depuis /admin vers /connexion', async () => {
    const req = new NextRequest('http://localhost:3000/admin') as any
    const res = await proxy(req)
    expect(mockRedirect).toHaveBeenCalled()
    const redirectUrl = mockRedirect.mock.calls[0][0]
    expect(redirectUrl.pathname).toBe('/connexion')
  })

  it('devrait bloquer un enseignant accédant à /admin et le renvoyer vers /enseignant', async () => {
    supabaseMockState.mockUser = { id: 'user-123' }
    supabaseMockState.mockRole = 'enseignant'

    const req = new NextRequest('http://localhost:3000/admin/dashboard') as any
    const res = await proxy(req)
    
    expect(mockRedirect).toHaveBeenCalled()
    const redirectUrl = mockRedirect.mock.calls[0][0]
    expect(redirectUrl.pathname).toBe('/enseignant')
  })

  it('devrait laisser passer un comptable accédant à /admin', async () => {
    supabaseMockState.mockUser = { id: 'user-123' }
    supabaseMockState.mockRole = 'comptable'

    const req = new NextRequest('http://localhost:3000/admin/dashboard') as any
    const res = await proxy(req)
    
    // Le NextResponse.next() a dû être retourné car le comptable a accès à l'espace admin
    expect(res).toBeDefined()
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it('devrait laisser passer /api/plans sans redirection (visiteurs et utilisateurs connectés)', async () => {
    const anonReq = new NextRequest('http://localhost:3000/api/plans') as any
    await proxy(anonReq)
    expect(mockRedirect).not.toHaveBeenCalled()

    supabaseMockState.mockUser = { id: 'user-123' }
    supabaseMockState.mockRole = 'admin'
    const authReq = new NextRequest('http://localhost:3000/api/plans') as any
    await proxy(authReq)
    expect(mockRedirect).not.toHaveBeenCalled()
  })

  it('devrait autoriser un admin d’école suspendue sur /admin/abonnement pour régulariser, tout en bloquant /admin/dashboard', async () => {
    supabaseMockState.mockUser = { id: 'admin-susp' }
    supabaseMockState.mockRole = 'admin'
    supabaseMockState.mockSchoolId = 'school-susp'
    supabaseMockState.mockSchoolStatus = 'suspended'

    const billingReq = new NextRequest('http://localhost:3000/admin/abonnement') as any
    await proxy(billingReq)
    expect(mockRedirect).not.toHaveBeenCalled()

    const dashboardReq = new NextRequest('http://localhost:3000/admin/dashboard') as any
    await proxy(dashboardReq)
    expect(mockRedirect).toHaveBeenCalled()
    const redirectUrl = mockRedirect.mock.calls[0][0]
    expect(redirectUrl.pathname).toBe('/suspended')
  })
})
