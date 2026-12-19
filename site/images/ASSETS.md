# ChessReview asset notes

- `chessreview-mark.svg` is the ChessReview mark.
- `chesscom-mark.svg` is a local fallback mark for the Chess.com wordmark. Chess.com is a trademark of its owner; ChessReview is an independent project and is not affiliated with Chess.com.
- `google-mark.svg` is used for the Google sign-in button.
- The board loads the Cburnett SVG chess-piece set from the public Lichess `lila` source repository (`public/piece/cburnett`). The artwork is by Colin M. L. Burnett and is distributed under GPLv2+; retain attribution and license notices when redistributing. A locally drawn fallback remains in `images/pieces/` in case the asset CDN is unavailable.
- Move sounds are synthesized by ChessReview using the Web Audio API. No Chess.com audio samples are copied or redistributed.


Chess.com audio: move-self.mp3, capture.mp3, move-check.mp3, castle.mp3, promote.mp3 and game-end.mp3 are streamed from the official Chess.com CDN URL pattern `https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/`. They are not stored in this repository.
