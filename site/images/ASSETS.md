# ChessAnalyx — notes sur les ressources graphiques

## Marques et logos
- `chessanalyx-mark.svg`, `chessanalyx-mark-192.png`, `chessanalyx-mark-512.png` : logo ChessAnalyx (icônes PWA et favicon).
- `chesscom-mark.svg` : repère local de secours pour le mot « Chess.com ». Chess.com est une marque de son propriétaire ; ChessAnalyx est un projet indépendant, non affilié à Chess.com.
- `google-mark.svg` : utilisé pour le bouton de connexion Google.

## Jeux de pièces (100 % locaux, aucun CDN)
Tous les échiquiers, aperçus, énigmes, vignettes de coups brillants et la vidéo MP4 utilisent les SVG locaux de `images/pieces/` via `pieceSrc()` (registre `PIECE_SETS` dans `site/script.js`). Chaque fichier possède des attributs `width`/`height` explicites pour le dessin canvas et les textures WebGL.

| Clé | Nom affiché | Dossier | Licence / origine |
|---|---|---|---|
| `staunton` (défaut) | Staunton 3D | `images/pieces/staunton/` | Dérivé de cburnett (GPLv2+) : dégradés ivoire/ébène, relief et ombres ajoutés |
| `neo` | Néo | `images/pieces/neo/` | Création originale ChessAnalyx (géométrique, moderne) |
| `neon` | Néon | `images/pieces/neon/` | Création originale ChessAnalyx (verre lumineux cyan & magenta) |
| `cburnett` | Tournoi | `images/pieces/cburnett/` | **cburnett** par Colin M. L. Burnett, licence **GPLv2+**, récupéré depuis le dépôt public Lichess `lila` (`public/piece/cburnett`). Attribution et licence à conserver lors de toute redistribution. |
| `classic` | Classique | `images/pieces/` | Création originale ChessAnalyx (plat, très lisible) |

## Scène 3D de l'écran de connexion
- `vendor/three/three.module.min.js` : **Three.js r160** (MIT), voir `vendor/three/LICENSE`. Copie locale pour éviter toute dépendance CDN ; chargée en import dynamique uniquement sur l'écran de connexion.
- `scene3d.js` : scène WebGL (échiquier 3D, pièces du jeu choisi, particules, parallaxe). En cas d'absence de WebGL ou de mouvement réduit, un échiquier CSS 2.5D prend le relais.

## Sons et badges
- Les sons de coups sont synthétisés par ChessAnalyx via la Web Audio API. Aucun échantillon audio Chess.com n'est copié ni redistribué. Les fichiers `move-self.mp3`, `capture.mp3`, `move-check.mp3`, `castle.mp3`, `promote.mp3` et `game-end.mp3` sont diffusés depuis le modèle d'URL officiel du CDN Chess.com `https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/` et ne sont pas stockés dans ce dépôt.
- `images/move-badges/*.svg` : pastilles de classement des coups (brillant, excellent, gaffe…), création originale ChessAnalyx.
- Les polices (Manrope, DM Sans, Font Awesome) sont chargées depuis leurs CDN respectifs ; le site reste fonctionnel avec les polices système en cas de blocage.
