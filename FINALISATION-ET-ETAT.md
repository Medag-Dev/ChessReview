# ChessAnalyx — rapport de finalisation complémentaire

Date : 23 décembre 2026

Cette passe part du ZIP original `ChessReview(1).zip`. Tous les fichiers du projet d'origine hors métadonnées Git ont été conservés. Les fonctions existantes d'authentification, d'analyse, d'import, de paiement Maketou, d'e-mails et de Netlify n'ont pas été remplacées par un autre fournisseur.

## Nouveautés intégrées dans le code

### 1. Jouer contre l'ordinateur
- Stockfish 19 Lite est exécuté dans un Web Worker séparé pour ne pas bloquer l'interface.
- Catalogue de 1 000 profils déterministes avec paramètres distincts : Elo indicatif de 700 à 2 800, cinq styles, niveaux Skill, profondeur et diversité de variantes.
- Les coups sont vérifiés par `chess.js`; les paramètres Stockfish sont adaptés au profil.
- Choix des couleurs, cadence, incrément, annulation, abandon, rotation et export PGN.

**Limite :** les profils sont des configurations de Stockfish, pas 1 000 moteurs entraînés indépendamment. Les Elo sont indicatifs et ne constituent pas un classement certifié.

### 2. Parties locales à deux
- Mode deux joueurs sur le même appareil.
- Échiquier tactile, coups légaux, détection du mat et des nulles via `chess.js`.
- Cadences Bullet, Blitz, Rapid et Classique, incrément, horloges, abandon, annulation et export PGN.
- Les pièces SVG locales sont utilisées pour une meilleure cohérence sur mobile.
- La fin au temps et l'abandon inscrivent maintenant le résultat dans les en-têtes PGN.

### 3. Multijoueur en ligne
- Fonction Netlify `multiplayer.mjs` : création de salle privée, code d'invitation, rejoindre et reconnexion d'un joueur déjà inscrit.
- Validation serveur du jeton Firebase, de l'abonnement actif avec date d'expiration, du participant, du tour et de la légalité des coups.
- Synchronisation Firestore en temps réel, horloges contrôlées au serveur, abandon, réclamation du temps et chat privé avec horodatage.
- Ajout d'un heartbeat de présence : les joueurs sont affichés en ligne ou hors ligne selon le dernier signal reçu.
- Les salles et messages ne sont pas modifiables directement depuis le client ; les mutations passent par la fonction Netlify Admin SDK.

**À déployer et tester :** nécessite `FIREBASE_SERVICE_ACCOUNT_JSON` dans Netlify et le déploiement des règles Firestore. Je n'ai pas accès au projet Firebase/Netlify réel et je n'ai donc pas pu effectuer une partie entre deux comptes.

### 4. Apprendre et ouvertures
- 12 parcours d'ouvertures : Italienne, Sicilienne, Gambit dame, Française, Espagnole, Londres, Est-indienne, Caro-Kann, Pirc, Écossaise, Quatre Cavaliers et Anglaise.
- Relecture des coups, navigation précédent/suivant, explications par demi-coup, objectif stratégique et échiquier.
- Ajout de questions de révision à choix multiples avec correction expliquée et XP.

**Limite :** les lignes constituent un parcours d'initiation et non une encyclopédie complète des ouvertures. Les séquences doivent encore être validées sur un moteur de règles dans le navigateur avant la publication finale.

### 5. Puzzles quotidiens
- La fonction `puzzles-daily.mjs` sélectionne jusqu'à 200 puzzles réels par jour à partir du corpus Lichess CC0 déjà présent dans le projet.
- La sélection est déterministe pour une date, tourne quotidiennement, évite les doublons et vérifie chaque position et chaque coup de solution avec `chess.js` côté serveur.
- Les défis quotidiens Lichess et Chess.com disponibles sont ajoutés lorsqu'ils répondent.
- Le cache local conserve désormais une bibliothèque quotidienne plus large.
- Les statistiques quotidiennes comptent les tentatives par puzzle, avec dédoublonnage et fusion entre appareils. Les puzzles des jours précédents comptent comme entraînement libre.

**Limite :** les 200 sont une rotation quotidienne dans le corpus Lichess CC0 embarqué, pas 200 nouvelles compositions créées chaque jour. Le volume réellement renvoyé dépend du nombre d'entrées du corpus qui passent la validation serveur.

### 6. Progression, sons et navigation mobile
- XP pour parties, puzzles et leçons ; niveaux par paliers, série quotidienne et badges de base.
- Synchronisation Firestore par Firebase UID, avec cache local immédiat.
- Sons distincts pour l'activité, les leçons, les puzzles et les niveaux ; contrôle de coupure et réglage du volume.
- Barre mobile à cinq onglets : Accueil, Apprendre, Jouer, Progression et Profil.
- Échiquier mobile agrandi, zones tactiles, commandes adaptées au pouce et prise en compte de la zone de sécurité du téléphone.
- Service Worker versionné avec les nouveaux modules, la base de puzzles et les pièces nécessaires au mode hors-ligne.

### 7. Paiements et identité
- Maketou est conservé. Aucun remplacement par Paystral n'a été effectué.
- Les validations de paiement et l'activation d'abonnement restent côté serveur.
- Les limites de profils restent Basic : 10 et Premium : 20 dans le code de cette version.
- Les templates e-mail et les paramètres d'identité ChessAnalyx existants sont conservés.

## Fichiers ajoutés ou modifiés dans cette passe

- `site/learn.mjs`, `site/index.html`, `site/responsive.css`
- `site/play.mjs`, `site/sounds.js`, `site/script.js`
- `site/puzzle-progress.mjs`, `site/data/puzzles-seed.js` (données conservées)
- `site/sw.js`
- `netlify/functions/multiplayer.mjs`
- `netlify/functions/puzzles-daily.mjs`
- `netlify/lib/puzzle-selection.mjs`
- `firestore.rules`
- `tests/daily-puzzle-selection.test.mjs`, `tests/puzzle-progress.test.mjs`

## Vérifications réellement effectuées

- `node --check` sur les modules JavaScript modifiés : réussi.
- `node --test tests/*.mjs` : **16 tests réussis, 0 échec**.
- Tests des bots : 1 000 identifiants et configurations distincts, cinq styles, paramètres bornés.
- Tests de sélection quotidienne : 200 éléments distincts, rotation déterministe entre deux dates, exclusion des doublons et des entrées invalides.
- Tests de fusion de progression : dédoublonnage des tentatives quotidiennes et synchronisation multi-appareils.
- Comparaison des fichiers : tous les fichiers du ZIP original hors `.git` sont présents dans l'archive de travail.

## Ce qui n'est pas certifié / reste dépendant d'un déploiement

1. La connexion Firebase réelle, la fonction multijoueur en production et les règles Firestore doivent être testées sur le projet du propriétaire.
2. Les séquences des 12 parcours doivent être validées dans un navigateur avec `chess.js` ; l'accès au registre npm a échoué dans cet environnement réseau, donc je ne prétends pas avoir effectué ce test runtime.
3. Le catalogue 200 puzzles est validé par la fonction au moment de la requête, mais l'appel réel aux sources Lichess/Chess.com et le taux de réponse n'ont pas été testés ici.
4. Le chat possède l'envoi, la réception, les horodatages et la présence ; un indicateur de saisie « écrit… » et les notifications push restent à ajouter.
5. L'horloge en ligne est vérifiée lors des coups et par réclamation du temps ; aucun processus planifié externe ne clôture une partie au milliseconde près si les deux joueurs quittent la salle.
6. L'export vidéo existant est conservé, mais l'encodage MP4 n'a pas été vérifié sur Safari iOS, Android ou des appareils à mémoire limitée.
7. Les règles Firestore ne sont pas déployées dans le projet réel. Les variables Netlify, secrets Maketou, envoi SendPulse et paiements réels n'ont pas été testés.
8. Aucun test physique Android/iPhone ni déploiement réel Netlify n'a été effectué dans cette session.
9. Les DNS SPF/DKIM/DMARC/BIMI et l'avatar Gmail dépendent du fournisseur d'e-mail et de la configuration DNS du domaine.

## Déploiement

1. Déployer les règles : `firebase deploy --only firestore:rules`.
2. Vérifier les variables Netlify existantes, notamment `FIREBASE_SERVICE_ACCOUNT_JSON`, `SITE_URL`, `ALLOWED_ORIGINS` et les secrets Maketou/SendPulse.
3. Déployer le dossier du projet avec `site` comme dossier publié et `netlify/functions` comme fonctions.
4. Tester deux comptes payants distincts : création de salle, code, coups alternés, chat, présence, abandon, temps et reconnexion.
5. Tester les puzzles du jour et les statistiques sur deux appareils.
6. Tester Stockfish, le son, l'installation PWA et l'export MP4 sur Android et iPhone.

**Conclusion :** cette version ajoute les fonctions restantes les plus importantes dans le code du projet, mais ne peut pas être présentée comme intégralement certifiée tant que les services externes et les appareils réels n'ont pas été testés.
