import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { initializeApp, cert, getApps } from 'npm:firebase-admin@12.7.0/app'
import { getMessaging } from 'npm:firebase-admin@12.7.0/messaging'

// Initialiser l'application Firebase (si elle n'est pas déjà initialisée)
const projectId = Deno.env.get('FIREBASE_PROJECT_ID')
const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL')
const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY')?.replace(/\\n/g, '\n')

if (!projectId || !clientEmail || !privateKey) {
  throw new Error('Secrets Firebase manquants pour send-push-notification.')
}

const app = getApps().length === 0
  ? initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    })
  : getApps()[0]
const messaging = getMessaging(app)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Gérer la requête preflight CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { token, title, body, data } = await req.json()

    if (!token || !title || !body) {
      throw new Error('Champs requis manquants (token, title, body)')
    }

    const message = {
      token: token,
      notification: {
        title: title,
        body: body,
      },
      data: data || {},
      android: {
        priority: 'high',
        notification: {
          channelId: 'scogestia_alerts_v3', // ← Doit correspondre exactement au channel créé dans l'app
          sound: 'notification_sound'        // Sans extension .mp3 (fichier dans res/raw)
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'notification_sound.mp3'
          }
        }
      }
    };

    // Envoyer le message via FCM
    const response = await messaging.send(message);

    return new Response(
      JSON.stringify({ success: true, messageId: response }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )
  } catch (error: any) {
    console.error('Erreur lors de l\'envoi de la notification :', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    )
  }
})
