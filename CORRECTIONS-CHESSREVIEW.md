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


## Audit et corrections de la version ChessAnalyx (21 décembre 2026)

### Démarrage et identité
- Suppression de l’appel orphelin `renderAuthPieceOptions()` qui ne correspondait à aucune fonction déclarée et pouvait interrompre l’exécution du module principal.
- Retrait des pièces flottantes, du mini-échiquier et de la scène 3D de l’écran de connexion. Les jeux de pièces choisis restent configurables dans l’application, l’onboarding, l’analyse et les puzzles.
- Remplacement du visuel de connexion par une scène cinématique CSS abstraite, sans pièces. Ce visuel animé n’est pas un fichier vidéo GTA/Rockstar : une véritable vidéo d’introduction devra être fournie ou produite séparément.
- Ajout d’un monogramme C/A dans la barre latérale ; le nom de l’application et le nom court PWA restent `ChessAnalyx`.
- Invalidation du cache du shell PWA (`chessanalyx-shell-v5`).

### Défi quotidien et entraînement
- Un seul défi quotidien est présenté, sélectionné parmi les sources Chess.com et Lichess selon une difficulté proche de 1500 Elo (Lichess départage les égalités).
- Si les sources en direct sont indisponibles, un seul défi local de secours est dérivé de la date du jour.
- Les statistiques du défi quotidien sont désormais unifiées, avec migration des anciennes statistiques séparées par source.
- Le bouton « Énigme suivante » parcourt d’abord les énigmes non résolues puis continue en répétant la bibliothèque lorsque tout a été résolu : il ne ferme plus la session parce que la sélection est terminée.
- La bibliothèque locale initiale contient 1 502 énigmes ; les sources en direct peuvent l’enrichir au fil des jours. « Illimité » signifie que l’entraînement peut continuer par rotation/répétition, pas qu’un nombre infini de positions uniques est déjà stocké.

### Vidéo PGN
- Débit d’enregistrement WebM intermédiaire porté à 8 Mbit/s.
- Encodage MP4 amélioré (`libx264`, preset `medium`, CRF 18, profil High, `yuv420p`, `faststart`).
- Libération du moteur FFmpeg dans le bloc `finally`, y compris en cas d’échec de conversion. Le WebM de secours reste clairement annoncé comme WebM.

### E-mails et consentement
- Ajout d’un choix marketing facultatif, décoché par défaut, dans l’onboarding et les paramètres.
- Les campagnes promotionnelles restent envoyées uniquement aux personnes ayant explicitement accepté (`settings.marketingConsent === true`). Le retrait du consentement reste possible.
- Les e-mails transactionnels existants (notamment récupération de compte et facturation) restent séparés du consentement marketing. Le consentement promotionnel ne doit pas être forcé ou masqué.

### Paiement Maketou — flux conservé après audit statique
- Le navigateur transmet seulement l’offre, la période et les informations nécessaires au checkout ; le serveur choisit l’identifiant du produit depuis les variables Netlify et renvoie l’URL HTTPS de checkout Maketou.
- Le webhook vérifie le jeton, la signature Ed25519, relit le panier chez Maketou et active l’abonnement uniquement lorsque le statut distant est `completed`. Le traitement est idempotent.
- Le retour navigateur n’est pas considéré comme une preuve de paiement. Aucun accès Premium n’est activé depuis un simple paramètre d’URL ou un e-mail.

### Vérifications effectuées pour cette révision
- `node --check` réussi pour `site/script.js`, `site/payment.js`, `site/sw.js`, toutes les fonctions Netlify et les modules de `netlify/lib/`.
- Vérification HTML statique : aucun identifiant dupliqué, aucune ressource locale référencée manquante.
- Vérification du manifeste PWA : toutes les icônes déclarées existent.
- Vérification de code : appel orphelin `renderAuthPieceOptions()` et initialisation 3D de l’écran de connexion supprimés.
- Limites : l’environnement de test a bloqué le lancement de Chromium sur les fichiers locaux ; les parcours visuels interactifs, le solveur en navigateur, l’encodage vidéo réel et les parcours mobiles n’ont donc pas pu être validés ici. Les appels réels aux API, Firebase, SendPulse et Maketou ainsi que les paiements réels nécessitent les secrets et comptes du propriétaire et n’ont pas été exécutés.
