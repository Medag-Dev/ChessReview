# E-mails ChessReview : configuration et délivrabilité

## 1. Choisir le prestataire (Netlify > Site configuration > Environment variables)

ChessReview est configuré pour utiliser **SendPulse** : définis `EMAIL_PROVIDER=sendpulse`. Les autres adaptateurs restent présents dans le code mais ne sont pas sélectionnés.

| Prestataire | Variables Netlify | Remarques |
|---|---|---|
| **Resend** (le plus simple) | `RESEND_API_KEY` | Ajoute ton domaine dans Resend > Domains, puis copie les enregistrements DNS. |
| **Postmark** (très réputé pour les e-mails de paiement) | `POSTMARK_SERVER_TOKEN` | Crée un flux « Broadcast » nommé `broadcast` pour les promotions (le flux `outbound` sert aux paiements). Compte à faire valider par Postmark avant d'écrire à tout le monde. |
| **Brevo** | `BREVO_API_KEY` | Authentifie ton domaine dans Brevo > Expéditeurs, domaines. |
| **SendPulse** | `SENDPULSE_API_KEY` (ou `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`) | Prestataire retenu. Le lien de désinscription est inclus dans le HTML et le texte ; l’API SMTP utilisée ne transmet pas ici les en-têtes List-Unsubscribe. |

Variables communes :
- `EMAIL_FROM` : adresse expéditeur **sur ton domaine** (ex. `no-reply@tondomaine.com`). Obligatoire.
- `EMAIL_FROM_NAME` : nom affiché (défaut « ChessReview »). `EMAIL_REPLY_TO` : adresse de réponse (facultatif).
- `SUPPORT_EMAIL` : adresse affichée en bas des e-mails (défaut MedagDev@outlook.com).
- (anciennes variables `SENDPULSE_FROM_EMAIL` / `SENDPULSE_FROM_NAME` toujours acceptées.)

Puis : Deploys > Trigger deploy. Teste avec la page de diagnostic :
`https://TON-SITE.netlify.app/.netlify/functions/diagnostic?token=MAKETOU_WEBHOOK_TOKEN&sendTo=ton@mail.com`
(ajoute `&kind=promo` pour tester un e-mail promotionnel).

## 2. Pourquoi un domaine à toi est indispensable

Pour une bonne délivrabilité, authentifie le domaine expéditeur avec SPF, DKIM et DMARC selon les valeurs fournies par SendPulse.
Avec une adresse @gmail.com / @outlook.com comme expéditeur, l'authentification échoue : spam quasi certain.
Chez ton hébergeur de domaine, ajoute les enregistrements donnés par le prestataire (SPF, DKIM) et un DMARC :
`_dmarc` TXT → `v=DMARC1; p=none; rua=mailto:ton@adresse.com`.
Idéal : un sous-domaine dédié aux e-mails (ex. `mail.tondomaine.com`).

## 3. Boîte principale ou onglet Promotions ?

Aucun service ne peut FORCER l'onglet de Gmail : c'est Gmail qui décide, pour chaque message.
Ce que fait ChessReview pour t'aider :
- **Paiements, abonnements, bienvenue** : message sobre, personnel (« Bonjour Prénom »), sans lien de désinscription,
  envoyés comme e-mails transactionnels (flux `outbound` chez Postmark) → ils vont en général en **Principale**.
- **Promotions, annonces, rappel** : design marketing, bouton, lien « Se désabonner » + en-têtes
  `List-Unsubscribe` / `List-Unsubscribe-Post` (un clic) → ils vont en général dans **Promotions**, ce qui est normal et
  recommandé : forcer une promotion en Principale ferait monter les signalements « spam ».
Si un destinataire déplace un message en Principale ou clique « Pas un spam », Gmail s'en souvient pour lui.

## 4. Bonnes pratiques déjà appliquées / à respecter

- HTML propre (tableaux, styles en ligne) + version texte, logo hébergé sur ton site en PNG (`/images/email/logo-mark.png`),
  texte alternatif, aucun script, objets sans emoji ni MAJUSCULES.
- Désinscription : la page de confirmation évite les désinscriptions accidentelles (scanners de liens) ; le clic
  « un clic » de Gmail/Yahoo fonctionne par POST.
- Commence doucement (quelques dizaines d'annonces par jour), n'écris qu'à des comptes qui existent, envoie-toi toujours
  un test avant (Administration > Annonces > « M'envoyer un test »).
