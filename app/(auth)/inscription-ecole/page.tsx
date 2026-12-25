'use client'

import { useActionState, useEffect, useState } from 'react'
import { registerSchool } from '@/app/actions/auth'
import Link from 'next/link'
import { Mail, Lock, Eye, EyeOff, ShieldCheck, Building, User, MapPin, ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { hasNativeBrowserOAuth, isCapacitorNative } from '@/lib/mobile-file-share'

export default function RegisterPage() {
  const [state, formAction, isPending] = useActionState(registerSchool, null);
  const [showPassword, setShowPassword] = useState(false);
  const [canUseGoogleAuth, setCanUseGoogleAuth] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    const native = isCapacitorNative();
    setCanUseGoogleAuth(!native || hasNativeBrowserOAuth());
  }, []);

  const handleGoogleSignIn = async () => {
    if (isCapacitorNative() && hasNativeBrowserOAuth()) {
      try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: `${window.location.origin}/api/auth/mobile-google` });
      } catch {
        // Ignorer si fermé par l'utilisateur
      }
      return;
    }

    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/api/auth/callback`,
      }
    });
  };

  return (
    <main className="flex min-h-screen bg-white overflow-hidden font-sans">
      {/* Colonne de gauche - Vert Émeraude (caché sur mobile) */}
      <div className="hidden lg:flex lg:w-5/12 bg-[#002116] text-white p-12 flex-col justify-center items-center relative overflow-hidden">
        {/* Motif de fond subtil */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,_var(--tw-gradient-stops))] from-emerald-900/30 via-transparent to-transparent"></div>
        
        <div className="relative z-10 w-full max-w-md flex flex-col items-center">
          <Link href="/" className="inline-flex flex-col items-center mb-8 group">
            <div className="relative mb-4 flex items-center justify-center">
              <div className="absolute inset-0 bg-emerald-400/20 blur-xl rounded-full"></div>
              <img 
                src="/logo-scogestia-transparent.png" 
                alt="Scogestia Logo" 
                className="relative h-20 sm:h-24 w-auto object-contain drop-shadow-[0_0_12px_rgba(255,255,255,0.45)] transition-transform duration-300 group-hover:scale-105" 
              />
            </div>
            <p className="text-emerald-300 font-medium tracking-widest text-xs uppercase text-center border-b border-emerald-500/30 pb-3">
              La gestion scolaire simplifiée
            </p>
          </Link>

          <p className="text-lg text-emerald-50 mb-8 leading-relaxed text-center">
            Rejoignez des centaines d'écoles qui gèrent déjà leur établissement plus efficacement.
          </p>

          <div className="w-full relative flex justify-center items-center">
            <img 
              src="/image_landing_page1.png" 
              alt="Scogestia - Gestion scolaire" 
              className="w-full max-w-sm h-auto object-contain drop-shadow-[0_20px_35px_rgba(0,0,0,0.6)] transform hover:scale-[1.02] transition-transform duration-500" 
            />
          </div>
        </div>
      </div>

      {/* Colonne de droite - Formulaire */}
      <div
        className="w-full lg:w-7/12 flex flex-col justify-between p-6 sm:p-12 relative bg-slate-50 overflow-y-auto"
        style={{ paddingTop: 'max(1.5rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }}
      >
        {/* Barre supérieure : Bouton Retour vers Landing Page + Logo sur mobile */}
        <div className="flex items-center justify-between mb-6 shrink-0">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs transition-all hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-700 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour</span>
          </Link>
          <Link href="/" className="lg:hidden">
            <div className="flex items-center gap-2">
              <img alt="Scogestia Logo" src="/logo.png" className="h-8 object-contain" />
              <span className="text-lg font-bold text-slate-800">Scogestia</span>
            </div>
          </Link>
        </div>

        <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-center mb-12">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Créer votre école</h2>
            <p className="mt-4 text-slate-500">
              Démarrez votre essai gratuit de 14 jours.<br/>Aucune carte bancaire requise.
            </p>
          </div>

          <form action={formAction} className="space-y-5">
            {state?.error && (
              <div className="bg-red-50 border border-red-200 p-4 rounded-md">
                <p className="text-sm text-red-600 font-medium text-center">
                  {state.error}
                </p>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="schoolName">
                Nom de l'établissement
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Building className="h-5 w-5 text-slate-400" />
                </div>
                <input 
                  className="block w-full pl-10 pr-3 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none" 
                  id="schoolName" 
                  name="schoolName" 
                  placeholder="Ex: Complexe Scolaire La Réussite" 
                  required 
                  type="text"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="adminName">
                  Votre nom (Directeur)
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <User className="h-5 w-5 text-slate-400" />
                  </div>
                  <input 
                    className="block w-full pl-10 pr-3 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none" 
                    id="adminName" 
                    name="adminName" 
                    placeholder="Jean Dupont" 
                    required 
                    type="text"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="city">
                  Ville / Quartier
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <MapPin className="h-5 w-5 text-slate-400" />
                  </div>
                  <input 
                    className="block w-full pl-10 pr-3 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none" 
                    id="city" 
                    name="city" 
                    placeholder="Lomé, Agoè" 
                    required 
                    type="text"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Cycles d&apos;enseignement de votre école
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs font-medium text-slate-700 transition-colors">
                  <input 
                    type="checkbox" 
                    name="cycle_maternelle" 
                    defaultChecked 
                    className="w-4 h-4 rounded text-[#006039] focus:ring-[#006039] border-slate-300"
                  />
                  <span>Maternelle (S1, S2)</span>
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs font-medium text-slate-700 transition-colors">
                  <input 
                    type="checkbox" 
                    name="cycle_primaire" 
                    defaultChecked 
                    className="w-4 h-4 rounded text-[#006039] focus:ring-[#006039] border-slate-300"
                  />
                  <span>Primaire (CP1 - CM2)</span>
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs font-medium text-slate-700 transition-colors">
                  <input 
                    type="checkbox" 
                    name="cycle_college" 
                    defaultChecked 
                    className="w-4 h-4 rounded text-[#006039] focus:ring-[#006039] border-slate-300"
                  />
                  <span>Collège (6ème - 3ème)</span>
                </label>
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer text-xs font-medium text-slate-700 transition-colors">
                  <input 
                    type="checkbox" 
                    name="cycle_lycee" 
                    defaultChecked 
                    className="w-4 h-4 rounded text-[#006039] focus:ring-[#006039] border-slate-300"
                  />
                  <span>Lycée (2nde - Tle)</span>
                </label>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Cochez uniquement ce que votre établissement propose. Vous pourrez ajouter des classes ou des groupes (A, B...) à tout moment.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="academicYear">
                Année scolaire de démarrage
              </label>
              <select 
                id="academicYear"
                name="academicYear"
                defaultValue="2026-2027"
                className="block w-full px-3 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none bg-white font-medium text-slate-800"
              >
                <option value="2025-2026">2025 - 2026</option>
                <option value="2026-2027">2026 - 2027 (Année en cours)</option>
                <option value="2027-2028">2027 - 2028</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                L&apos;année académique active peut également être modifiée à tout moment dans les Paramètres de l&apos;établissement.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="email">
                Adresse email
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-5 w-5 text-slate-400" />
                </div>
                <input 
                  className="block w-full pl-10 pr-3 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none" 
                  id="email" 
                  name="email" 
                  placeholder="direction@ecole.com" 
                  required 
                  type="email"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="password">
                Mot de passe sécurisé
              </label>
              <div className="relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-5 w-5 text-slate-400" />
                </div>
                <input 
                  className="block w-full pl-10 pr-10 py-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#006039] focus:border-[#006039] sm:text-sm transition-colors outline-none" 
                  id="password" 
                  name="password" 
                  placeholder="Min. 8 caractères" 
                  required 
                  type={showPassword ? "text" : "password"}
                  minLength={8}
                />
                <button 
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <button 
              disabled={isPending}
              className="w-full flex justify-center py-3.5 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-[#006039] hover:bg-[#004d2e] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#006039] transition-colors disabled:opacity-70 disabled:cursor-not-allowed mt-8" 
              type="submit"
            >
              {isPending ? 'Création de votre école...' : (
                 <span className="flex items-center gap-2">
                   Lancer mon essai gratuit
                 </span>
              )}
            </button>
            {canUseGoogleAuth && (
              <>
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-300"></div>
                  </div>
                  <div className="relative flex justify-center text-sm">
                    <span className="px-2 bg-slate-50 text-slate-500">ou</span>
                  </div>
                </div>

                <button 
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full flex justify-center items-center gap-3 py-3.5 px-4 border border-slate-300 rounded-md shadow-sm bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors mt-4"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  S&apos;inscrire avec Google
                </button>
              </>
            )}
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-slate-600">
              Vous avez déjà un compte ?{' '}
              <Link className="font-semibold text-[#006039] hover:text-[#004d2e] transition-colors" href="/connexion">
                Se connecter
              </Link>
            </p>
          </div>
        </div>

        {/* Pied de page et Réassurance */}
        <div className="w-full max-w-lg mx-auto shrink-0 mt-8">
           <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-4 flex items-center justify-center gap-4 text-xs text-emerald-800">
              <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
              <p>En vous inscrivant, vous acceptez nos <Link href="/conditions-utilisation" className="underline">Conditions d'utilisation</Link> et notre <Link href="/confidentialite" className="underline">Politique de confidentialité</Link>.</p>
           </div>
        </div>

      </div>
    </main>
  );
}
