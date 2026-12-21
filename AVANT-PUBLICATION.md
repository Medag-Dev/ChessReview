# ChessAnalyx — contrôle avant publication

## Modifications réalisées dans cette livraison
- Rebranding du site, des fonctions Netlify, des textes d’e-mails et des métadonnées vers ChessAnalyx.
- Adresse de contact utilisée dans l’interface et les e-mails : `contact@chessanalyx.com`.
- Essai gratuit porté à 7 jours dans le calcul d’accès et dans les règles Firestore.
- Suppression de la case marketing du parcours de première configuration. Les campagnes restent limitées aux personnes ayant activé volontairement les préférences marketing dans Paramètres ; le consentement n’est jamais activé par défaut.
- Export vidéo amélioré en 1920×1080 (16:9), avec un débit vidéo supérieur et les mêmes pièces Cburnett que l’échiquier d’analyse. Aucun caractère Unicode n’est utilisé comme pièce de secours ; un SVG local de la même série est essayé si le CDN est indisponible.
- Métadonnées SEO enrichies et chemins des icônes renommés.

## Ce qui n’est pas encore livré / ne peut pas être garanti par une simple refonte
- Le chat client avec boîte de réception et réponses dans l’administration n’est pas encore implémenté.
- La bibliothèque de puzzles connectée quotidiennement à Chess.com et Lichess n’est pas encore implémentée. Il faut vérifier les API autorisées, les conditions d’utilisation et les droits de redistribution avant de republier leurs puzzles.
- La réinitialisation du mot de passe utilise encore le flux Firebase Auth ; son e-mail n’est pas encore un modèle SendPulse personnalisé.
- Le bilan actuel est une analyse locale Stockfish et ne peut pas être présenté comme une copie exacte à 100 % de Chess.com Game Review, qui utilise son propre environnement serveur.
- Les nouvelles statistiques/miniatures de coups brillants demandées ne sont pas toutes ajoutées dans cette livraison.
- Aucune intégration de paiement, d’e-mail, de domaine ou de synchronisation ne peut être certifiée sans les identifiants réels et des essais sur le site publié.

## Actions obligatoires avant d’accepter des paiements
1. Configurer `SITE_URL`, les domaines autorisés Firebase, les produits Maketou et leurs identifiants, `MAKETOU_API_KEY`, le webhook et le compte de service Firebase dans Netlify.
2. Publier les règles et index Firestore.
3. Dans SendPulse, vérifier le domaine expéditeur et les enregistrements SPF, DKIM et DMARC ; configurer `EMAIL_FROM=no-reply@chessanalyx.com`, `EMAIL_FROM_NAME=ChessAnalyx`, `SUPPORT_EMAIL=contact@chessanalyx.com` et les secrets nécessaires.
4. Tester sur un environnement de préproduction : inscription, connexion Google, mot de passe oublié, e-mails FR/EN, paiement accepté/refusé, webhook rejoué, renouvellement, expiration, annulation et désinscription marketing.
5. Vérifier l’affichage mobile/tablette/desktop, l’export vidéo sur plusieurs navigateurs et les imports Chess.com/Lichess avec de vrais comptes de test.
6. Remplacer les liens et URLs de démonstration `ton-site.netlify.app` dans les aperçus e-mail par le domaine de production avant de les partager.

**Cette livraison est une base améliorée à tester, pas une garantie “zéro bug” ni une déclaration de conformité/production prête sans configuration.**


## Fusion de livraison — 21 décembre 2026
- Base retenue : l'archive la plus récente `ChessAnalyx(1).zip` (172 fichiers extraits), qui contient les fonctions Netlify de messagerie d'assistance (`support-chat.mjs`), de puzzles quotidiens (`puzzles-daily.mjs`), de réinitialisation de mot de passe et les assets enrichis.
- Fusion avec la livraison précédente : récupération de cette checklist de publication et conservation des fonctions backend déjà présentes dans la nouvelle archive.
- Parcours d'inscription : la case de consentement marketing a été retirée de l'onboarding. Les préférences marketing restent désactivées par défaut ; l'utilisateur peut les activer volontairement dans ses paramètres. Les campagnes promotionnelles continuent de vérifier `settings.marketingConsent === true`. Les e-mails transactionnels ne sont pas concernés.
- Le sélecteur de jeux de pièces existe dans l'onboarding et dans les paramètres après connexion ; les mini-échiquiers et vidéos utilisent les assets SVG locaux du jeu choisi.
- Bibliothèque embarquée : environ 1 500 puzzles de départ dans `site/data/puzzles-seed.js`. Le flux quotidien interroge Lichess et Chess.com lorsqu'ils répondent ; ce flux n'est pas une garantie de disponibilité de ces services et ne constitue pas une bibliothèque littéralement infinie.
- La messagerie d'assistance comporte une fonction Netlify admin et une interface utilisateur/administrateur dans l'application ; elle doit être testée avec les règles Firestore et `ADMIN_EMAILS` configurés.
- Aucun test en production n'est implicite dans cette archive : les secrets, règles Firestore, produits de paiement, domaine d'envoi, DNS, webhooks et comptes de test doivent être configurés puis vérifiés.
