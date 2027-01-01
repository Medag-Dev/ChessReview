# Mettre ChessAnalyx en ligne (Netlify)

## 1. Déployer
1. Crée un dépôt GitHub et envoie-y le contenu du dossier `ChessAnalyx` (pas le zip).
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

La page `/payment` de ChessAnalyx affiche déjà tous les prix en dollars US avec les prix
barrés (ancien prix) et le pourcentage de réduction.

## 3. Firebase
- Authentication > Settings > Authorized domains : ajoute ton domaine Netlify.
- Firestore : publie `firestore.rules` et `firestore.indexes.json` (Firebase CLI : `firebase deploy --only firestore`).

## 4. Vérifier
Ouvre le site, crée un compte, ajoute un profil, clique sur un abonnement : tu arrives sur
la page de paiement ChessAnalyx en USD, puis tu es redirigé vers la page Maketou. Si un
message dit « paiement non configuré », une variable manque (la liste est dans la réponse
de la fonction, onglet Réseau).
Vérifie aussi que la synchronisation continue jusqu'à l'import complet de **toutes** les
parties, sur **Chess.com et Lichess** (les archives en échec sont retentées et l'import
reprend automatiquement là où il s'était arrêté).

## Sécurité des paiements (résumé)
Prix et produit viennent du serveur. L'abonnement n'est activé que si Maketou confirme `completed`, une seule fois par paiement. Aucune clé secrète n'est dans les fichiers du site.


## 4. SendPulse (e-mails automatiques)
1. Active SendPulse SMTP et vérifie l'adresse d'expédition / ton domaine dans SendPulse.
2. Dans Settings > API > API keys, génère une clé API. Dans Netlify, ajoute `SENDPULSE_API_KEY`, `SENDPULSE_FROM_EMAIL` et `SENDPULSE_FROM_NAME=ChessAnalyx`, `MARKETING_UNSUBSCRIBE_SECRET` (secret aléatoire indépendant de Maketou). Le secret aléatoire long est `MARKETING_UNSUBSCRIBE_SECRET`. Alternative : `SENDPULSE_CLIENT_ID` + `SENDPULSE_CLIENT_SECRET`.
3. Les secrets restent uniquement dans les variables Netlify, jamais dans `site/script.js`.
4. Le webhook Maketou envoie une confirmation après le statut `completed` et une notification si le paiement échoue. Une fonction Netlify planifiée tourne chaque jour à 10:00 UTC et n'envoie un rappel marketing qu'aux comptes ayant coché le consentement, sans abonnement actif, et pas plus d'une fois tous les 7 jours. Netlify Scheduled Functions sont disponibles sur tous les plans, exécutées en UTC et uniquement sur le déploiement publié.
5. Dans SendPulse, l'expéditeur SMTP doit être activé. Le HTML ChessAnalyx est généré automatiquement par le code et envoyé directement : aucun modèle externe à créer ou importer. Les campagnes sont bloquées si le secret de désinscription manque.

## 5. Administration et accès offerts
Ajoute `ADMIN_EMAILS` dans Netlify avec l'adresse exacte du compte Firebase administrateur (plusieurs adresses séparées par des virgules). Le panneau Administration est visible uniquement si le serveur confirme cette adresse. Les abonnements Basic/Premium offerts sont appliqués par Firebase Admin côté serveur, jamais par une règle Firestore ou par le navigateur. Les clés de service restent dans Netlify.

## 6. Export vidéo Premium
Le convertisseur rend l'échiquier localement, puis charge FFmpeg WebAssembly à la demande pour convertir la vidéo en MP4. La première conversion peut télécharger plusieurs dizaines de Mo. Si le navigateur ou l'encodeur MP4 échoue, un fichier WebM de secours est téléchargé. L'export groupé de la bibliothèque produit un fichier PGN unique après lecture paginée des parties cloud en suivant les pages Firestore de 500 documents jusqu'à la dernière page disponible.


## 6 bis. Nouveautés ChessAnalyx (décembre 2026)
- **Jeux de pièces** : 5 styles locaux (Classique, Tournoi, Staunton 3D par défaut, Néo, Néon) choisis à la connexion, à l'onboarding ou dans Paramètres ; le même style est utilisé dans la vidéo MP4. Aucune ressource CDN pour les pièces.
- **Scène 3D** : Three.js est embarqué dans `site/vendor/three/` (aucune configuration) ; repli automatique en CSS 2.5D sans WebGL.
- **Énigmes** : la fonction `puzzles-daily` alimente chaque jour jusqu'à 200 puzzles de la base Lichess CC0 en rotation, plus les défis quotidiens disponibles de Chess.com ; le site bascule sur un défi local quotidien si la fonction est indisponible. Les statistiques « Puzzle du jour · Lichess », « Problème du jour · Chess.com » et « Entraînement libre » sont suivies séparément sur l'appareil.
- **E-mails** : aperçus statiques FR/EN dans `email-previews/` (générés depuis `netlify/lib/mailer.mjs`). Aucune commande de consentement n’est affichée dans les paramètres de cette version. Le statut interne d’autorisation et les désinscriptions restent toutefois appliqués côté serveur pour les campagnes promotionnelles ; les e-mails transactionnels essentiels ne dépendent pas de ce statut.
- **Paiement** : page `/payment` restylée ; aucune variable supplémentaire n'est nécessaire par rapport à la section 2.

## Moteur d'analyse
Le moteur prioritaire est Stockfish.js 18 Lite (chargé depuis le CDN officiel de la distribution npm), puis Stockfish 19 Lite local et Stockfish 16 NNUE en secours. Chess.com indique utiliser Stockfish 18 côté serveur avec NNUE complet pour Game Review/Cloud Analysis, tandis que l'analyse locale navigateur utilise une variante Lite. ChessAnalyx n'utilise pas les serveurs privés de Chess.com et ne prétend donc pas reproduire exactement leur configuration serveur. Le temps de recherche local a été réduit et les évaluations de positions sont mises en cache dans IndexedDB.

## 7. Jouer, apprendre et multijoueur (nouvelle version)
- La section **Jouer** contient Stockfish, les parties locales à deux et le mode en ligne.
- La section **Apprendre** contient douze parcours d'ouverture avec relecture des coups, explications et questions de révision.
- La navigation mobile affiche Accueil, Apprendre, Jouer, Progression et Profil.
- Les XP, niveaux, série quotidienne, compteurs et badges de base sont conservés localement puis synchronisés dans `users/{uid}/learningProgress/state`. Les sons de progression peuvent être coupés et leur volume réglé depuis le contrôle sonore.
- Le multijoueur en ligne utilise `netlify/functions/multiplayer.mjs` et les documents Firestore `publicGames/{code}`. Les écritures client sur ces salles sont volontairement interdites : le serveur valide les coups.

### Mise en service du multijoueur
1. Vérifie que `FIREBASE_SERVICE_ACCOUNT_JSON` est correctement configurée dans Netlify (compte de service du même projet Firebase que l'authentification du site).
2. Déploie les règles : `firebase deploy --only firestore:rules`.
3. Redéploie le site et les Netlify Functions.
4. Connecte deux comptes Firebase ayant chacun un abonnement Basic ou Premium actif.
5. Sur le premier compte, ouvre **Jouer > Multijoueur en ligne > Créer une partie privée** puis partage le code.
6. Sur le second compte, saisis le code et choisis **Rejoindre la partie**.
7. Vérifie les coups alternés, les horloges, l'abandon et la reconnexion avec le même code.

Les parties en ligne et le chat privé de partie sont réservés aux abonnements actifs avec expiration valide. La fonction vérifie le jeton Firebase, l'abonnement et les coups côté serveur ; les messages sont accessibles uniquement aux deux participants. Un heartbeat actualise la présence en ligne/hors ligne. Ne rends jamais les règles `publicGames` accessibles en écriture au navigateur.

### Limites à ne pas masquer
- Les profils bots ont des paramètres distincts, mais ce ne sont pas 1 000 moteurs indépendants ; leur Elo est indicatif.
- Les douze leçons sont des introductions d'ouvertures, pas une encyclopédie complète ni un cours avancé certifié.
- Les XP/niveaux, série quotidienne, badges de base et questions de révision sont intégrés ; les objectifs quotidiens configurables et le système de maîtrise avancé restent à développer.
- Le flux quotidien sélectionne jusqu'à 200 puzzles existants du corpus Lichess CC0, avec validation serveur ; ce ne sont pas 200 nouvelles compositions créées chaque jour. Le volume dépend des positions qui passent la validation.
- Le chat privé joueur-joueur et la présence sont intégrés ; l'indicateur de saisie « écrit… » et les notifications push restent à développer.
- Les horloges serveur et les coups en ligne doivent être testés avec deux vrais comptes après déploiement.
