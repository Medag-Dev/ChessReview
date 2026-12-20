# Mettre ChessReview en ligne (Netlify)

## 1. Déployer
1. Crée un dépôt GitHub et envoie-y le contenu du dossier `ChessReview` (pas le zip).
2. Netlify > Add new site > Import an existing project > choisis le dépôt. Rien à régler : `netlify.toml` fait tout (aucune commande de build).

## 2. Variables Netlify (Site configuration > Environment variables)
Copie les noms de `.env.example` et remplis :
- `SITE_URL` et `ALLOWED_ORIGINS` : ton adresse https Netlify exacte.
- `MAKETOU_API_KEY` : ta clé API Maketou.
- `MAKETOU_BASIC_PRODUCT_ID` / `MAKETOU_PREMIUM_PRODUCT_ID` : l'identifiant public de chaque produit mensuel (doc Maketou « Identifiant public du produit »). Produits publiés.
  - Basic mensuel : **1,70 USD** (tarif de lancement, au lieu de 4,25 USD)
  - Premium mensuel : **3,40 USD** (au lieu de 8,50 USD)
- `MAKETOU_BASIC_ANNUAL_PRODUCT_ID` / `MAKETOU_PREMIUM_ANNUAL_PRODUCT_ID` : produits annuels, publiés.
  - Basic annuel : **10,20 USD** (au lieu de 20,40 USD)
  - Premium annuel : **20,40 USD** (au lieu de 40,80 USD)
- `MAKETOU_CURRENCY=USD` (optionnel, métadonnée de commande).
- `MAKETOU_WEBHOOK_TOKEN` : une longue chaîne aléatoire que tu inventes.
- `FIREBASE_SERVICE_ACCOUNT_JSON` : Firebase Console > Paramètres du projet > Comptes de service > Générer une clé privée, puis colle tout le contenu du fichier JSON.
Puis Deploys > Trigger deploy.

### Important : afficher les dollars aussi sur la page Maketou
L'API Maketou ne transmet pas de devise : la page de paiement hébergée affiche la devise
des produits / de la boutique. Pour qu'elle affiche des **dollars US** (et jamais de FCFA) :
1. Dans Maketou, crée (ou modifie) les 4 produits avec les montants ci-dessus **en USD**
   (1,70 / 3,40 / 10,20 / 20,40) et publie-les.
2. Si Maketou te le propose, règle la devise de la boutique sur **USD** (ou active la
   multi-devises avec USD par défaut).
3. Colle les `productDocumentId` de ces produits en USD dans les variables Netlify.

La page `/payment` de ChessReview affiche déjà tous les prix en dollars US avec les prix
barrés (ancien prix) et le pourcentage de réduction.

## 3. Firebase
- Authentication > Settings > Authorized domains : ajoute ton domaine Netlify.
- Firestore : publie `firestore.rules` et `firestore.indexes.json` (Firebase CLI : `firebase deploy --only firestore`).

## 4. Vérifier
Ouvre le site, crée un compte, ajoute un profil, clique sur un abonnement : tu arrives sur
la page de paiement ChessReview en USD, puis tu es redirigé vers la page Maketou. Si un
message dit « paiement non configuré », une variable manque (la liste est dans la réponse
de la fonction, onglet Réseau).
Vérifie aussi que la synchronisation continue jusqu'à l'import complet de **toutes** les
parties, sur **Chess.com et Lichess** (les archives en échec sont retentées et l'import
reprend automatiquement là où il s'était arrêté).

## Sécurité des paiements (résumé)
Prix et produit viennent du serveur. L'abonnement n'est activé que si Maketou confirme `completed`, une seule fois par paiement. Aucune clé secrète n'est dans les fichiers du site.


## 4. SendPulse (e-mails automatiques)
1. Active SendPulse SMTP et vérifie l'adresse d'expédition / ton domaine dans SendPulse.
2. Dans Settings > API > API keys, génère une clé API. Dans Netlify, ajoute `SENDPULSE_API_KEY`, `SENDPULSE_FROM_EMAIL` et `SENDPULSE_FROM_NAME=ChessReview`, `MARKETING_UNSUBSCRIBE_SECRET` et, si tu importes le HTML comme modèle SendPulse, `SENDPULSE_TEMPLATE_ID` (ID numérique du modèle, non secret). Le secret aléatoire long est `MARKETING_UNSUBSCRIBE_SECRET`. Alternative : `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`.
3. Les secrets restent uniquement dans les variables Netlify, jamais dans `site/script.js`. Définis `EMAIL_PROVIDER=sendpulse` et utilise `EMAIL_FROM` (ou `SENDPULSE_FROM_EMAIL`) avec une adresse vérifiée. Laisse `SENDPULSE_USE_TEMPLATE` absent ou à `false` : les modèles HTML ChessReview sont générés par le code, aucun modèle SendPulse n’est nécessaire.
4. Le webhook Maketou envoie une confirmation après le statut `completed` et une notification si le paiement échoue. Les campagnes manuelles et automatiques ne ciblent que les comptes dont le réglage « Recevoir les actualités et offres ChessReview » est activé ; les e-mails transactionnels restent envoyés même après désinscription marketing. Une fonction Netlify planifiée tourne chaque jour à 10:00 UTC et n'envoie un rappel marketing qu'aux comptes ayant coché le consentement, sans abonnement actif, et pas plus d'une fois tous les 7 jours. Netlify Scheduled Functions sont disponibles sur tous les plans, exécutées en UTC et uniquement sur le déploiement publié.
5. Dans SendPulse, l'expéditeur SMTP doit être activé. Le HTML à importer/personnaliser est dans `SENDPULSE-TEMPLATE.html`. Sans `SENDPULSE_TEMPLATE_ID`, le backend envoie directement le HTML qu'il génère. Avec cet ID, il utilise ton modèle SendPulse et lui transmet les variables de langue, thème, plateau, contenu et désinscription.

## 5. Administration et accès offerts
Ajoute `ADMIN_EMAILS` dans Netlify avec l'adresse exacte du compte Firebase administrateur (plusieurs adresses séparées par des virgules). Le panneau Administration est visible uniquement si le serveur confirme cette adresse. Les abonnements Basic/Premium offerts sont appliqués par Firebase Admin côté serveur, jamais par une règle Firestore ou par le navigateur. Les clés de service restent dans Netlify.

## 6. Export vidéo Premium
Le convertisseur rend l'échiquier localement, puis charge FFmpeg WebAssembly à la demande pour convertir la vidéo en MP4. La première conversion peut télécharger plusieurs dizaines de Mo. Si le navigateur ou l'encodeur MP4 échoue, un fichier WebM de secours est téléchargé. L'export groupé de la bibliothèque produit un fichier PGN unique après lecture paginée des parties cloud en suivant les pages Firestore de 500 documents jusqu'à la dernière page disponible.


## Moteur d'analyse
Le moteur prioritaire est Stockfish.js 18 Lite (chargé depuis le CDN officiel de la distribution npm), puis Stockfish 19 Lite local et Stockfish 16 NNUE en secours. Chess.com indique utiliser Stockfish 18 côté serveur avec NNUE complet pour Game Review/Cloud Analysis, tandis que l'analyse locale navigateur utilise une variante Lite. ChessReview n'utilise pas les serveurs privés de Chess.com et ne prétend donc pas reproduire exactement leur configuration serveur. Le temps de recherche local a été réduit et les évaluations de positions sont mises en cache dans IndexedDB.
