# ChessAnalyx — corrections intégrées

## Paiement Maketou
- Maketou reste le prestataire de paiement : aucun remplacement par Paystral.
- La page `payment.html` collecte prénom/nom et conserve le récapitulatif du plan.
- Le navigateur transmet uniquement `plan`, `period`, `firstName` et `lastName` ; il ne choisit jamais le prix ni l'identifiant du produit.
- La fonction Netlify sélectionne le `productDocumentId` depuis les variables d'environnement, crée le checkout Maketou et redirige vers `redirectUrl`.
- Le moyen de paiement est choisi dans le checkout officiel Maketou, pas dans un faux sélecteur local.
- Le webhook reste vérifié par jeton et signature Ed25519 ; le panier est relu chez Maketou et seul `completed` active l'abonnement.
- Le traitement reste idempotent. Le retour du navigateur n'est jamais une preuve de paiement.

## SendPulse et campagnes
- `EMAIL_PROVIDER=sendpulse` est le fournisseur recommandé dans `.env.example`.
- Les modèles HTML sont construits dans le code ; aucun modèle externe SendPulse n'est requis.
- Le secret `MARKETING_UNSUBSCRIBE_SECRET` est strictement indépendant de `MAKETOU_WEBHOOK_TOKEN`.
- Les campagnes manuelles et les rappels hebdomadaires exigent `settings.marketingConsent === true`.
- Le consentement est désactivé par défaut, proposé à l'inscription et modifiable dans Paramètres.
- Les campagnes sont bloquées si le secret de désinscription manque.
- SendPulse SMTP n'accepte pas ici les en-têtes personnalisés RFC 8058 ; le lien de désinscription reste visible dans le HTML et mène à une page de confirmation.

## Interface d'administration
- Refonte visuelle du panneau et du formulaire d'annonces : champs, focus, profondeur, actions et prévisualisation responsive.
- Les segments sont nommés explicitement comme segments de personnes consentantes.
- Le formulaire conserve les actions Aperçu, Test et Envoyer.

## Analyse mobile
- Suppression du `scrollIntoView()` sur le coup actif, qui pouvait faire défiler la page entière et éloigner l'échiquier.
- À l'ouverture d'une partie sans analyse enregistrée, l'analyse démarre automatiquement. Les analyses déjà sauvegardées sont réutilisées.

## Vidéo MP4
- Rendu 1280×720, 30 images/s, encodage vidéo de meilleure qualité et conversion MP4 avec FFmpeg WebAssembly chargé à la demande.
- Utilisation des pièces SVG ChessAnalyx, du style de plateau choisi et de l'orientation automatique du compte.
- Rejeu de tous les demi-coups PGN, avec surbrillance du dernier coup, classification et meilleur coup disponible dans les données d'analyse.
- Pause de 2 secondes entre les demi-coups, progression sur le bouton qui a lancé l'export et fenêtre de prévisualisation avec bouton Télécharger explicite.
- Si FFmpeg échoue dans le navigateur, un fichier WebM de secours est proposé et clairement identifié comme WebM (jamais présenté comme MP4).

## CSS global
- `user-select: none` et `-webkit-tap-highlight-color: transparent` appliqués globalement.
- La sélection de texte reste possible dans les champs de saisie et zones éditables.

## Vérifications réalisées
- `node --check` sur `site/script.js`, `site/payment.js` et tous les fichiers `netlify/**/*.mjs`.
- Test simulé de l'envoi SendPulse : endpoint SMTP, destinataire et HTML encodé en Base64.
- Test du lien de désinscription et vérification qu'il ne réutilise jamais le jeton Maketou.
- Les tests réels nécessitent les identifiants Netlify, Firebase, Maketou et SendPulse du propriétaire ; aucun paiement réel ni e-mail réel n'a été déclenché ici.
- Le navigateur réel doit encore être utilisé pour vérifier l'encodage FFmpeg, le rendu vidéo, le téléchargement et le comportement tactile mobile.

## Mise à jour ChessAnalyx (décembre 2026)

### Jeux de pièces
- 5 jeux de pièces 100 % locaux : `classic` (Classique), `cburnett` (Tournoi, GPLv2+ Colin M. L. Burnett), `staunton` (Staunton 3D, par défaut), `neo` (Néo) et `neon` (Néon). Registre `PIECE_SETS` + helper `pieceSrc()` dans `site/script.js`.
- Sélection du jeu de pièces sur l'écran de connexion (`#auth-piece-options`, mémorisée dans `localStorage` `cr:pieceSet`), à l'onboarding (étape 3) et dans Paramètres (`#piece-set-grid`).
- Le jeu choisi s'applique partout : échiquier d'analyse, aperçus, énigmes, écran de connexion, scène 3D et export vidéo MP4 (`loadVideoPieceImages()` utilise `pieceSrc()`).
- Tous les SVG possèdent des attributs `width`/`height` pour le dessin canvas et les textures WebGL.

### Scène 3D Three.js
- `vendor/three/three.module.min.js` (Three.js r160, MIT) est embarqué localement et chargé en import dynamique sur l'écran de connexion uniquement.
- `site/scene3d.js` construit un échiquier 3D, les pièces du jeu choisi, des particules et une parallaxe douce ; repli CSS 2.5D si WebGL est indisponible ou si l'utilisateur préfère réduire les animations.

### Énigmes quotidiennes et statistiques
- `puzzles-daily.mjs` renvoie chaque jour le puzzle du jour Lichess, le problème du jour Chess.com et des énigmes Chess.com supplémentaires (cache CDN 1 h, `stale-while-revalidate` 24 h).
- Renouvellement quotidien garanti côté navigateur : cache local des énigmes reçues + défi local déterministe par date et par source si le réseau ou la fonction est indisponible.
- Statistiques distinctes et persistantes (`chessanalyx:puzzle-stats`) : « Puzzle du jour · Lichess », « Problème du jour · Chess.com » (un seul résultat officiel par jour et par source, série et meilleure série) et « Entraînement libre » (résolues, taux de réussite, sessions, erreurs, historique 7 jours).
- Résolution : résoudre enregistre la victoire ; afficher la solution jusqu'au bout enregistre l'échec (`m.recorded` empêche tout double comptage ; le rejeu d'un défi du jour ne modifie plus la statistique officielle).

### Coups brillants
- Détection resserrée dans `evaluateMove()` : sacrifice matériel réel (`isPieceSacrifice`), coup parmi les meilleurs, position pas déjà gagnante, avantage réel obtenu, ou sacrifice de mat forcé lorsque seule cette suite gagne.
- Présentation type Chess.com conservée : galerie de coups brillants dans le bilan et les statistiques, badge « pépite » sur les mini-échiquiers, pastille et badge dans la vidéo.

### Consentement marketing (inchangé et strict)
- Aucun e-mail promotionnel n'est envoyé sans consentement explicite : case décochée par défaut à l'onboarding, désinscription en un clic, préférences modifiables dans Paramètres.
- `admin-announce.mjs`, `weekly-marketing.mjs` et `unsubscribe.mjs` conservent le contrôle `settings.marketingConsent === true`.
- La demande d'envoyer des promotions sans consentement (ou de masquer la case) a été refusée : elle exposerait à des sanctions (RGPD, CAN-SPAM, politiques SendPulse/Netlify) et nuirait à la délivrabilité.

### Paiement, e-mails et finitions
- Page `payment.html` / `payment.css` restylée aux couleurs ChessAnalyx (marque « chessanalyx », thème sombre premium, récapitulatif, formulaire, note de sécurité).
- Intégration Maketou auditée : prix/produit décidés côté serveur, vérification du jeton et de la signature Ed25519, relecture du panier, activation idempotente uniquement sur `completed`.
- Aperçus d'e-mails régénérés dans `email-previews/` (FR et EN, 9 types dont `password_reset`).
- Service worker `chessanalyx-shell-v3` ; traductions EN complétées (pièces, statistiques d'énigmes, thèmes, page de paiement).
