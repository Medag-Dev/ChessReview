# ChessReview — corrections préparées

## Choix appliqués
- Prestataire e-mail actif : SendPulse (`EMAIL_PROVIDER=sendpulse`).
- Paiement : Maketou conservé, endpoints et attribution d’abonnement conservés.
- Marketing : segments `consented_all`, `consented_free` et `consented_paid`.

## Corrections de code
1. Le secret de désinscription (`MARKETING_UNSUBSCRIBE_SECRET`) est désormais indépendant du secret du webhook Maketou (`MAKETOU_WEBHOOK_TOKEN`). Aucun fallback entre les deux.
2. Ajout d'une préférence utilisateur explicite « Recevoir les actualités et offres ChessReview », désactivée par défaut.
3. Les campagnes manuelles et automatiques ciblent uniquement les comptes ayant `settings.marketingConsent === true`.
4. Les campagnes manuelles proposent trois segments : tous les consentants, consentants gratuits, consentants abonnés.
5. La campagne planifiée utilise un curseur stable par identifiant de document et ne reprend pas indéfiniment au début.
6. Les événements d'e-mail de campagne et de paiement ont une reprise après échec ou verrou de traitement expiré. Les événements déjà envoyés restent idempotents.
7. Un webhook Maketou peut retenter la notification après un échec d'e-mail sans réactiver un abonnement déjà traité.
8. Le diagnostic décrit correctement la limitation d'en-têtes de l'intégration SMTP SendPulse.
9. `.env.example` sélectionne désormais SendPulse par défaut.

## Variables Netlify à contrôler
- `EMAIL_PROVIDER=sendpulse`
- `SENDPULSE_API_KEY` **ou** `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`
- `EMAIL_FROM` (ou `SENDPULSE_FROM_EMAIL`) : expéditeur vérifié dans SendPulse
- `EMAIL_FROM_NAME=ChessReview`
- `SITE_URL=https://chessrevieww.netlify.app` (si c'est bien le domaine publié)
- `MARKETING_UNSUBSCRIBE_SECRET` : secret aléatoire indépendant, par exemple 64 caractères hexadécimaux
- `MAKETOU_WEBHOOK_TOKEN` : conserver sa valeur actuelle, ne pas la réutiliser pour la désinscription
- `MAKETOU_API_KEY`, `MAKETOU_WEBHOOK_PUBLIC_KEY`, IDs des quatre produits, `FIREBASE_SERVICE_ACCOUNT_JSON` : conserver les valeurs déjà configurées
- `SENDPULSE_USE_TEMPLATE` : laisser absent ou `false`; `SENDPULSE_TEMPLATE_ID` n'est pas requis

Ne remplace pas les clés Maketou existantes pendant le déploiement. Si `MARKETING_UNSUBSCRIBE_SECRET` n'était pas défini auparavant, crée-le une seule fois et conserve-le : les anciens liens signés avec l'ancien secret ne fonctionneront plus.

## Segmentation et consentement
- Les nouveaux comptes ont le consentement marketing désactivé par défaut.
- L'utilisateur peut activer ou désactiver ce consentement dans Paramètres, puis enregistrer ses préférences.
- La désinscription via e-mail désactive ce consentement.
- Les e-mails transactionnels (paiement, abonnement, compte) ne sont pas bloqués par le consentement marketing.

Les utilisateurs existants ne sont pas automatiquement inscrits aux campagnes : ils doivent activer eux-mêmes la préférence marketing.

## Tests réalisés ici
- Vérification syntaxique `node --check` sur tous les fichiers `.mjs` et `site/script.js`.
- Test local de séparation des secrets de désinscription.
- Test simulé de l'appel SendPulse : endpoint, destinataire et encodage Base64 du HTML.

## Tests restant à faire après déploiement
- Définir/vérifier les variables Netlify et le domaine expéditeur dans SendPulse.
- Lancer le diagnostic `/.netlify/functions/diagnostic` avec le jeton Maketou.
- Faire un vrai e-mail test transactionnel et un e-mail test promotionnel.
- Tester un paiement Maketou en environnement réel ou avec un produit de test et vérifier l'abonnement dans Firestore.
- Activer le consentement marketing sur un compte de test, vérifier chaque segment, puis tester la désinscription.

Les tests locaux ne peuvent pas prouver l'acceptation des clés réelles, la délivrabilité, ni le comportement réel du compte SendPulse/Maketou.
