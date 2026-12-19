import { AlertTriangle, LogOut, ShieldX } from 'lucide-react'
import Link from 'next/link'
import { logout } from '@/app/actions/auth'

export default function SuspendedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-8 text-center space-y-6 border border-gray-100">
        <div className="mx-auto w-20 h-20 bg-red-100 rounded-full flex items-center justify-center">
          <ShieldX className="w-10 h-10 text-red-600" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-gray-900">Accès Suspendu</h1>
          <p className="text-gray-600 text-sm leading-relaxed">
            L&apos;abonnement de votre établissement à la plateforme Scogestia a été suspendu ou est arrivé à expiration.
          </p>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-900 text-left flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-600" />
          <p>
            Veuillez contacter la direction de votre établissement scolaire pour régulariser la situation avec Scogestia.
          </p>
        </div>

        <div className="pt-2 flex flex-col gap-3">
          <form action={logout}>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Se déconnecter
            </button>
          </form>
          <Link
            href="/"
            className="text-sm font-medium text-[var(--color-primary)] hover:underline"
          >
            Retourner à l&apos;accueil
          </Link>
        </div>
      </div>
    </div>
  )
}
