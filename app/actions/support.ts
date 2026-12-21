'use server'

import { createClient } from '@/lib/supabase/server'
import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function sendSupportMessage(formData: FormData) {
  const subject = formData.get('subject') as string
  const message = formData.get('message') as string
  const userEmail = formData.get('userEmail') as string

  if (!subject || !message || !userEmail) {
    return { error: 'Veuillez remplir tous les champs obligatoires.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return { error: 'Vous devez être connecté.' }
  }

  // Envoi d'email via Resend (expéditeur configurable via RESEND_FROM_EMAIL)
  try {
    const fromEmail =
      process.env.RESEND_FROM_EMAIL || 'Scogestia Support <onboarding@resend.dev>'
    const toEmail = process.env.SUPPORT_INBOX_EMAIL || 'wilfried2025@gmail.com'
    const { error: resendError } = await resend.emails.send({
      from: fromEmail,
      to: toEmail,
      replyTo: userEmail,
      subject: `[Support Scogestia] ${subject}`,
      text: `Nouveau message de support reçu :\n\nUtilisateur: ${userEmail} (ID: ${user.id})\nSujet: ${subject}\n\nMessage:\n${message}`
    })

    if (resendError) {
      console.error('Erreur Resend:', resendError)
      return { error: 'Le message n\'a pas pu être envoyé. Vérifiez la configuration de l\'email.' }
    }
  } catch (err) {
    console.error('Erreur lors de l\'envoi de l\'email:', err)
    return { error: 'Une erreur interne est survenue lors de l\'envoi de l\'email.' }
  }

  return { success: true }
}
