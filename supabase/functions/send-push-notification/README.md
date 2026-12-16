# Secrets Firebase

La fonction utilise les secrets de l'environnement Supabase, jamais un fichier de clé dans Git.

Après avoir révoqué toute ancienne clé et créé un nouveau compte de service Firebase, configurer les secrets depuis un terminal de confiance :

```powershell
supabase secrets set FIREBASE_PROJECT_ID="votre-project-id"
supabase secrets set FIREBASE_CLIENT_EMAIL="firebase-adminsdk@votre-project.iam.gserviceaccount.com"
supabase secrets set FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----`n...`n-----END PRIVATE KEY-----`n"
```

Déployer ensuite la fonction :

```powershell
supabase functions deploy send-push-notification
```

Ne pas ajouter la clé privée dans les variables `NEXT_PUBLIC_*`, dans le dépôt, ni dans les journaux. Le fichier local `service-account.json` est ignoré par Git ; le supprimer après avoir confirmé que les secrets Supabase sont configurés et que la fonction déployée fonctionne.
