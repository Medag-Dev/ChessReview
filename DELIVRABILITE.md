# E-mails ChessAnalyx : configuration et délivrabilité

## 1. Choisir le prestataire (Netlify > Site configuration > Environment variables)

ChessAnalyx est configuré pour utiliser **SendPulse**. Dans Netlify, définis explicitement `EMAIL_PROVIDER=sendpulse`.

| Prestataire | Variables Netlify | Remarques |
|---|---|---|
| **Resend** (le plus simple) | `RESEND_API_KEY` | Ajoute ton domaine dans Resend > Domains, puis copie les enregistrements DNS. |
| **Postmark** (très réputé pour les e-mails de paiement) | `POSTMARK_SERVER_TOKEN` | Crée un flux « Broadcast » nommé `broadcast` pour les promotions (le flux `outbound` sert aux paiements). Compte à faire valider par Postmark avant d'écrire à tout le monde. |
| **Brevo** | `BREVO_API_KEY` | Authentifie ton domaine dans Brevo > Expéditeurs, domaines. |
| **SendPulse** | `SENDPULSE_API_KEY` (ou `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`) | Prestataire retenu pour ChessAnalyx. Le lien de désinscription est intégré dans le corps du message ; l’API SMTP utilisée ici ne permet pas d’ajouter les en-têtes personnalisés RFC 8058. |

Variables communes :
- `EMAIL_FROM` : adresse expéditeur **sur ton domaine** (ex. `no-reply@tondomaine.com`). Obligatoire.
- `EMAIL_FROM_NAME` : nom affiché (défaut « ChessAnalyx »). `EMAIL_REPLY_TO` : adresse de réponse (facultatif).
- `SUPPORT_EMAIL` : adresse affichée en bas des e-mails (défaut contact@chessanalyx.com).
- `MARKETING_UNSUBSCRIBE_SECRET` : secret long et indépendant de `MAKETOU_WEBHOOK_TOKEN`, obligatoire pour les campagnes.
- (anciennes variables `SENDPULSE_FROM_EMAIL` / `SENDPULSE_FROM_NAME` toujours acceptées.)

Le HTML est généré directement dans le code ChessAnalyx : aucun modèle SendPulse n’est à créer/importer. Les campagnes manuelles et hebdomadaires exigent le consentement marketing enregistré dans les préférences.

Puis : Deploys > Trigger deploy. Teste avec la page de diagnostic :
`https://TON-SITE.netlify.app/.netlify/functions/diagnostic?token=MAKETOU_WEBHOOK_TOKEN&sendTo=ton@mail.com`
(ajoute `&kind=promo` pour tester un e-mail promotionnel).

## 2. Pourquoi un domaine à toi est indispensable

Gmail, Yahoo et Outlook exigent que le domaine de l'expéditeur soit authentifié (SPF + DKIM, et DMARC).
Avec une adresse @gmail.com / @outlook.com comme expéditeur, l'authentification échoue : spam quasi certain.
Chez ton hébergeur de domaine, ajoute les enregistrements donnés par le prestataire (SPF, DKIM) et un DMARC :
`_dmarc` TXT → `v=DMARC1; p=none; rua=mailto:ton@adresse.com`.
Idéal : un sous-domaine dédié aux e-mails (ex. `mail.tondomaine.com`).

## 3. Boîte principale ou onglet Promotions ?

Aucun service ne peut FORCER l’onglet de Gmail : c’est Gmail qui décide pour chaque message.
- **Paiements, abonnements, bienvenue** : messages transactionnels sobres, envoyés sans lien marketing de désinscription.
- **Promotions, annonces, rappels** : design marketing avec un lien visible « Se désabonner ». Avec SendPulse, l’API SMTP utilisée ici n’ajoute pas les en-têtes RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post` ; le lien ouvre une page de confirmation.
- Gmail peut classer une promotion dans l’onglet Promotions ou dans le spam selon la réputation, les plaintes et l’authentification. Aucun placement n’est garanti.

## 4. Bonnes pratiques déjà appliquées / à respecter

- HTML propre (tableaux, styles en ligne) + version texte, logo hébergé sur ton site en PNG (`/images/email/logo-mark.png`),
  texte alternatif, aucun script, objets sans emoji ni MAJUSCULES.
- Désinscription : le lien visible ouvre une page de confirmation afin d’éviter les désinscriptions accidentelles par les scanners de liens. Le secret de désinscription est indépendant du jeton Maketou.
- Commence doucement (quelques dizaines d'annonces par jour), n'écris qu'à des comptes qui existent, envoie-toi toujours
  un test avant (Administration > Annonces > « M'envoyer un test »).
