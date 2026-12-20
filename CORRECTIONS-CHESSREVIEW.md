# ChessReview — corrections intégrées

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
- Utilisation des pièces SVG ChessReview, du style de plateau choisi et de l'orientation automatique du compte.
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
