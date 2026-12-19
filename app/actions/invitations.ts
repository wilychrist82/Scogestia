'use server'

import { createClient } from '@/lib/supabase/server'
import { randomInt } from 'crypto'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { authRateLimit, checkRateLimit } from '@/lib/ratelimit'
import { createAdminClient } from '@/lib/supabase/admin'
import { ALL_STAFF_ROLES } from '@/lib/roles'
import { assertSchoolWritable } from '@/lib/subscription'

// Fonction cryptographiquement sûre pour générer un code alphanumérique aléatoire
function generateRandomCode(length: number = 6): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars.charAt(randomInt(0, chars.length))
  }
  return result
}

export async function generateParentCode(studentId: string): Promise<{ code?: string, error?: string }> {
  const supabase = await createClient()

  // Vérifier que le staff a bien accès à cette école
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  // Obtenir l'école de l'élève
  const { data: student, error: studentError } = await supabase
    .from('students')
    .select('school_id')
    .eq('id', studentId)
    .maybeSingle()

  if (studentError || !student) {
    return { error: 'Élève introuvable' }
  }

  // Vérifier que l'utilisateur est bien un membre du personnel de cette école
  const { data: staffRole } = await supabase
    .from('user_school_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('school_id', student.school_id)
    .in('role', [...ALL_STAFF_ROLES])
    .limit(1)
    .maybeSingle()

  if (!staffRole) {
    return { error: 'Action réservée au personnel autorisé de cet établissement.' }
  }

  try {
    await assertSchoolWritable(supabase, student.school_id)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }

  // Vérifier si un code actif existe déjà
  const { data: existingCode } = await supabase
    .from('parent_invitation_codes')
    .select('code')
    .eq('student_id', studentId)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (existingCode) {
    return { code: existingCode.code } // Retourne le code existant s'il est encore valide
  }

  let code = ''
  let isUnique = false

  // Générer un code unique
  while (!isUnique) {
    code = generateRandomCode(6)
    const { count } = await supabase
      .from('parent_invitation_codes')
      .select('id', { count: 'exact', head: true })
      .eq('code', code)
    
    if (count === 0) isUnique = true
  }

  // Insérer le nouveau code
  const { error: insertError } = await supabase
    .from('parent_invitation_codes')
    .insert({
      school_id: student.school_id,
      student_id: studentId,
      code: code,
      created_by: user.id
    })

  if (insertError) {
    return { error: 'Erreur lors de la génération du code.' }
  }

  return { code }
}

export async function activateParentAccount(prevState: any, formData: FormData): Promise<{ error?: string, success?: boolean }> {
  const identifier = formData.get('identifier') as string
  const code = formData.get('code') as string
  const password = formData.get('password') as string

  if (!identifier || !code || !password) {
    return { error: 'Veuillez remplir tous les champs.' }
  }

  const headerList = await headers()
  const ip = headerList.get('x-forwarded-for') || '127.0.0.1'
  const rateLimit = await checkRateLimit(authRateLimit, `activate_${ip}`)
  
  if (!rateLimit.success) {
    return { error: 'Trop de tentatives. Veuillez réessayer plus tard.' }
  }

  if (code.length !== 6) {
    return { error: 'Le code doit contenir 6 caractères.' }
  }

  const supabase = await createClient()
  const adminClient = createAdminClient()

  // 1. Vérifier la validité du code d'invitation AVANT toute création/confirmation de compte Auth
  const cleanCode = code.trim().toUpperCase()
  const { data: inv, error: invError } = await adminClient
    .from('parent_invitation_codes')
    .select('*')
    .eq('code', cleanCode)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (invError || !inv) {
    return { error: 'Le code d\'activation est invalide, expiré ou déjà utilisé.' }
  }

  // 2. Inscrire ou connecter le parent (Supabase)
  const isEmail = identifier.includes('@')
  const signUpOptions = isEmail 
    ? { email: identifier, password } 
    : { phone: identifier, password }

  let parentUserId: string | undefined = undefined

  // Tenter la connexion en premier (si le parent existe déjà)
  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword(signUpOptions)

  if (signInError) {
    const { data: newUserData, error: createUserError } = await adminClient.auth.admin.createUser({
      ...signUpOptions,
      email_confirm: true,
      phone_confirm: true
    })

    if (createUserError) {
      if (createUserError.message.includes('already registered')) {
        return { error: 'Ce numéro de téléphone est déjà enregistré avec un autre mot de passe.' }
      }
      return { error: `Erreur d'inscription: ${createUserError.message}` }
    }

    const { data: newSignInData, error: newSignInError } = await supabase.auth.signInWithPassword(signUpOptions)
    if (newSignInError) {
      return { error: `Erreur de connexion automatique: ${newSignInError.message}` }
    }
    parentUserId = newSignInData.user?.id || newUserData.user?.id
  } else {
    parentUserId = signInData.user?.id
  }

  if (!parentUserId) {
    return { error: 'Erreur inattendue lors de la récupération du compte.' }
  }

  // 3. Marquer le code comme utilisé de façon atomique (anti-race-condition)
  const { data: claimedInv, error: markUsedError } = await adminClient
    .from('parent_invitation_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('id', inv.id)
    .is('used_at', null)
    .select('id')

  if (markUsedError || !claimedInv || claimedInv.length === 0) {
    console.error("Erreur mise à jour used_at:", markUsedError)
    return { error: "Ce code d'activation a déjà été utilisé ou est invalide." }
  }

  // C. Lier le parent à l'étudiant
  const { error: linkError } = await adminClient
    .from('parent_student_links')
    .insert({
      parent_user_id: parentUserId,
      student_id: inv.student_id,
      school_id: inv.school_id,
      relationship: 'parent'
    })

  if (linkError) {
    console.error("Erreur création parent_student_links:", linkError)
    return { error: "Erreur lors de la liaison à l'élève. L'administrateur a été notifié." }
  }

  // D. S'assurer que le parent a le rôle 'parent' (upsert pour éviter conflit d'unicité)
  await adminClient
    .from('user_school_roles')
    .upsert({
      user_id: parentUserId,
      school_id: inv.school_id,
      role: 'parent',
      full_name: 'Parent'
    }, { onConflict: 'user_id,school_id,role', ignoreDuplicates: true })

  return { success: true }
}

/**
 * Permet à un parent déjà connecté de lier un autre enfant à son compte via son code d'activation.
 */
export async function linkChildWithCode(code: string): Promise<{ error?: string, success?: boolean, studentName?: string, studentId?: string }> {
  if (!code) {
    return { error: 'Le code d\'activation est requis.' }
  }

  const cleanCode = code.replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase()
  if (cleanCode.length !== 6) {
    return { error: 'Le code d\'activation doit contenir exactement 6 caractères.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'Votre session a expiré. Veuillez vous reconnecter.' }
  }

  const headerList = await headers()
  const ip = headerList.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1'
  const rateLimit = await checkRateLimit(authRateLimit, `link_child_${user.id}_${ip}`)
  if (!rateLimit.success) {
    return { error: 'Trop de tentatives. Veuillez réessayer dans quelques minutes.' }
  }

  const adminClient = createAdminClient()

  // 1. Trouver l'invitation valide (avec adminClient et repli supabase)
  const { data: firstInv, error: invError } = await adminClient
    .from('parent_invitation_codes')
    .select('id, school_id, student_id, expires_at, used_at, code')
    .eq('code', cleanCode)
    .maybeSingle()

  let inv = firstInv
  if (!inv) {
    const { data: fallbackInv } = await supabase
      .from('parent_invitation_codes')
      .select('id, school_id, student_id, expires_at, used_at, code')
      .eq('code', cleanCode)
      .maybeSingle()
    if (fallbackInv) inv = fallbackInv
  }

  if (invError) {
    console.error('Erreur recherche invitation:', invError)
  }

  if (!inv || inv.used_at || new Date(inv.expires_at) < new Date()) {
    return { error: "Code d'activation invalide, expiré ou déjà utilisé. Veuillez vérifier auprès de l'administration." }
  }

  // 2. Vérifier si l'élève est déjà lié à ce parent
  const { data: existingLink } = await adminClient
    .from('parent_student_links')
    .select('id')
    .eq('parent_user_id', user.id)
    .eq('student_id', inv.student_id)
    .maybeSingle()

  if (existingLink) {
    return { error: 'Cet enfant est déjà associé à votre compte parent.' }
  }

  // 3. Récupérer les infos de l'élève pour le message de confirmation
  const { data: student } = await adminClient
    .from('students')
    .select('first_name, last_name')
    .eq('id', inv.student_id)
    .maybeSingle()

  const studentName = student ? `${student.first_name} ${student.last_name}` : 'l\'élève'

  // 4. Lier l'élève au parent
  const { error: linkError } = await adminClient
    .from('parent_student_links')
    .insert({
      parent_user_id: user.id,
      student_id: inv.student_id,
      school_id: inv.school_id,
      relationship: 'parent'
    })

  if (linkError) {
    console.error('Erreur insertion parent_student_links, tentative RPC:', linkError)
    const { error: rpcError } = await adminClient.rpc('consume_parent_invitation', {
      invitation_code: cleanCode,
      parent_user_id: user.id
    })
    if (rpcError) {
      console.error('Erreur RPC consume_parent_invitation:', rpcError)
      return { error: 'Impossible de lier l\'élève. Veuillez réessayer.' }
    }
  } else {
    // 5. Marquer le code comme consommé de manière atomique
    const { data: claimedCode, error: markUsedError } = await adminClient
      .from('parent_invitation_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('id', inv.id)
      .is('used_at', null)
      .select('id')

    if (markUsedError || !claimedCode || claimedCode.length === 0) {
      console.error('Erreur consommation code:', markUsedError)
      return { error: 'Impossible de valider ce code d\'activation (déjà utilisé).' }
    }

    // 6. S'assurer que le rôle parent existe pour cette école
    const parentFullName = user.user_metadata?.full_name || 'Parent'
    const { error: roleUpsertErr } = await adminClient
      .from('user_school_roles')
      .upsert({
        user_id: user.id,
        school_id: inv.school_id,
        role: 'parent',
        full_name: parentFullName
      }, { onConflict: 'user_id,school_id,role', ignoreDuplicates: true })

    if (roleUpsertErr) {
      console.warn('Erreur attribution rôle parent:', roleUpsertErr)
    }
  }

  revalidatePath('/parent')
  revalidatePath('/parent/messages')
  revalidatePath('/parent/bulletins')
  revalidatePath('/parent/notes')
  revalidatePath('/parent/presences')
  revalidatePath('/parent/devoirs')

  return { success: true, studentName, studentId: inv.student_id }
}

export async function inviteStaff(prevState: any, formData: FormData): Promise<{ error?: string, success?: boolean }> {
  // Puisque nous n'utilisons pas service_role pour appeler supabase.auth.admin.inviteUserByEmail,
  // Le système d'invitation "Staff" consistera à envoyer un lien au staff, qui s'inscrira de lui-même
  // via une page d'inscription spéciale, ou créera son compte et on lui assignera le rôle via RPC.
  // La demande dit: "1. Invitation staff : lien d'activation à durée limitée envoyé par email"
  // Implémentation simplifiée : on pourrait générer un token ou utiliser magiclink s'il était configuré.
  
  // Cette partie n'est pas le focus de la maquette "activer mon compte parent", 
  // mais la fonction est préparée.
  return { error: "L'invitation du staff par email requiert un backend configuré pour l'envoi." }
}

/**
 * Envoie un lien de récupération à l'adresse email vérifiée du parent.
 */
export async function sendParentPasswordReset(parentUserId: string, studentId: string): Promise<{ error?: string, success?: boolean, email?: string }> {
  if (!parentUserId || !studentId) {
    return { error: 'Compte parent ou élève manquant.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const { data: student } = await supabase
    .from('students')
    .select('school_id')
    .eq('id', studentId)
    .maybeSingle()

  if (!student?.school_id) {
    return { error: 'Élève introuvable ou accès non autorisé.' }
  }

  const { data: role } = await supabase
    .from('user_school_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('school_id', student.school_id)
    .in('role', ['admin', 'super_admin'])
    .limit(1)
    .maybeSingle()

  if (!role) {
    return { error: 'Action réservée aux administrateurs de l\'établissement.' }
  }

  try {
    await assertSchoolWritable(supabase, student.school_id)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }

  const rateLimit = await checkRateLimit(authRateLimit, `parent_reset_${user.id}_${parentUserId}`)
  if (!rateLimit.success) {
    return { error: 'Trop de demandes. Veuillez réessayer plus tard.' }
  }

  const adminClient = createAdminClient()
  const { data: parentLink } = await adminClient
    .from('parent_student_links')
    .select('id')
    .eq('parent_user_id', parentUserId)
    .eq('student_id', studentId)
    .eq('school_id', student.school_id)
    .maybeSingle()

  if (!parentLink) {
    return { error: 'Ce compte parent n\'est pas rattaché à cet élève.' }
  }

  const { data: parentData, error: parentError } = await adminClient.auth.admin.getUserById(parentUserId)
  const parentEmail = parentData.user?.email
  if (parentError || !parentEmail || !parentData.user?.email_confirmed_at) {
    return { error: 'Aucune adresse email vérifiée pour ce compte. Demandez au parent de contacter son établissement pour vérifier son identité.' }
  }

  const headerList = await headers()
  const origin = process.env.NEXT_PUBLIC_SITE_URL || headerList.get('origin') || 'http://localhost:3000'
  const { error: resetError } = await supabase.auth.resetPasswordForEmail(parentEmail, {
    redirectTo: `${origin}/api/auth/callback?next=/nouveau-mot-de-passe`,
  })

  if (resetError) {
    console.error('Erreur envoi lien de récupération parent:', resetError)
    return { error: 'Impossible d’envoyer le lien de récupération. Réessayez plus tard.' }
  }

  const [localPart, domain] = parentEmail.split('@')
  const maskedEmail = `${localPart.slice(0, 1)}***@${domain}`
  revalidatePath(`/admin/eleves/${studentId}`)
  return { success: true, email: maskedEmail }
}

/**
 * Dissocie un compte parent d'un élève.
 */
export async function unlinkParentFromStudent(linkId: string, studentId: string): Promise<{ error?: string, success?: boolean }> {
  if (!linkId) return { error: 'Identifiant de liaison manquant.' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  const adminClient = createAdminClient()

  // 1. Récupérer la liaison pour vérifier l'appartenance à l'école
  const { data: link, error: linkError } = await adminClient
    .from('parent_student_links')
    .select('id, school_id, student_id')
    .eq('id', linkId)
    .single()

  if (linkError || !link) {
    return { error: 'Liaison introuvable.' }
  }

  // 2. Vérifier que l'utilisateur a un rôle administratif dans cette école
  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('school_id', link.school_id)
    .in('role', ['admin', 'super_admin'])
    .maybeSingle()

  if (!roleData) {
    return { error: 'Accès non autorisé pour cette école.' }
  }

  try {
    await assertSchoolWritable(adminClient, link.school_id)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }

  // 3. Supprimer avec filtrage strict sur l'ID et l'école
  const { error: delError } = await adminClient
    .from('parent_student_links')
    .delete()
    .eq('id', linkId)
    .eq('school_id', link.school_id)

  if (delError) {
    console.error('Erreur lors de la dissociation parent-élève:', delError)
    return { error: 'Erreur lors de la dissociation.' }
  }

  if (studentId || link.student_id) {
    revalidatePath(`/admin/eleves/${studentId || link.student_id}`)
  }
  revalidatePath('/admin/eleves')

  return { success: true }
}

/**
 * Permet à l'administrateur de créer directement les identifiants d'un parent (Téléphone + Mot de passe)
 * et de le relier immédiatement à l'élève sans exiger de code OTP.
 */
export async function createDirectParentAccess(studentId: string, identifier: string, password: string, fullName?: string): Promise<{ error?: string, success?: boolean, userId?: string }> {
  if (!studentId || !identifier || !password) {
    return { error: 'Veuillez remplir tous les champs obligatoires (téléphone/email et mot de passe).' }
  }

  if (password.length < 6) {
    return { error: 'Le mot de passe doit comporter au moins 6 caractères.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' }

  // Obtenir l'école de l'élève
  const { data: student, error: stdError } = await supabase
    .from('students')
    .select('id, school_id')
    .eq('id', studentId)
    .single()

  if (stdError || !student) {
    return { error: 'Élève introuvable.' }
  }

  // Vérifier que l'appelant est bien administrateur ou comptable de cette école
  const { data: callerRole } = await supabase
    .from('user_school_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('school_id', student.school_id)
    .in('role', ['admin', 'comptable', 'super_admin'])
    .limit(1)
    .maybeSingle()

  if (!callerRole) {
    return { error: 'Action non autorisée pour cet établissement.' }
  }

  try {
    await assertSchoolWritable(supabase, student.school_id)
  } catch (err: any) {
    return { error: err?.message || 'Abonnement expiré : mode lecture seule.' }
  }

  const cleanId = identifier.trim().replace(/\s+/g, '')
  const isEmail = cleanId.includes('@')
  const normalizedPhone = cleanId.startsWith('+') ? cleanId : `+${cleanId}`
  const userCredentials = isEmail
    ? { email: cleanId, password, email_confirm: true, user_metadata: { full_name: fullName || 'Parent' } }
    : { phone: normalizedPhone, password, phone_confirm: true, user_metadata: { full_name: fullName || 'Parent' } }

  const adminClient = createAdminClient()
  const { data: newUserData, error: createError } = await adminClient.auth.admin.createUser(userCredentials)
  if (createError) {
    if (createError.message.includes('already registered')) {
      return { error: 'Un compte existe déjà avec ce contact. Générez un code d’invitation : le parent devra se connecter lui-même pour rattacher cet élève.' }
    }
    console.error('Erreur création compte parent:', createError)
    return { error: 'Erreur lors de la création du compte parent.' }
  }
  const parentUserId = newUserData.user?.id

  if (!parentUserId) {
    return { error: 'Impossible de finaliser la création du compte.' }
  }

  const { error: linkErr } = await adminClient
    .from('parent_student_links')
    .insert({
      parent_user_id: parentUserId,
      student_id: studentId,
      school_id: student.school_id,
      relationship: 'parent'
    })

  if (linkErr) {
    console.error('Erreur création lien parent-élève:', linkErr)
    return { error: 'Le compte a été créé, mais la liaison a échoué. Utilisez le code d’invitation pour terminer l’association.' }
  }

  // 3. S'assurer du rôle parent
  await adminClient
    .from('user_school_roles')
    .upsert({
      user_id: parentUserId,
      school_id: student.school_id,
      role: 'parent',
      full_name: fullName || 'Parent',
      phone: !isEmail ? cleanId : null
    }, { onConflict: 'user_id,school_id,role', ignoreDuplicates: true })

  revalidatePath(`/admin/eleves/${studentId}`)
  revalidatePath('/admin/eleves')

  return { success: true, userId: parentUserId }
}

