# Faire arriver les e-mails en boîte de réception (pas en spam)

Le code envoie déjà : HTML propre + version texte, aucun mot « spam », lien de désinscription sur les annonces.
Le reste dépend de TON expéditeur. À faire une seule fois :

1. **Utilise une adresse sur TON domaine** (ex. `no-reply@tondomaine.com`) dans `SENDPULSE_FROM_EMAIL`.
   Une adresse @gmail.com, @outlook.com ou @yahoo.com comme expéditeur finit presque toujours en spam
   (ces domaines refusent que SendPulse écrive « à leur place »).
2. **SendPulse > Paramètres > Domaines (ou Expéditeurs) > Ajouter ton domaine** et ajoute chez ton hébergeur de domaine
   les enregistrements DNS qu'il affiche : **SPF**, **DKIM** et la vérification du domaine. Attends « Vérifié ».
3. Ajoute un enregistrement **DMARC** (TXT `_dmarc`) : `v=DMARC1; p=none; rua=mailto:ton@adresse.com`.
4. Envoie-toi un test (Administration > Annonces > « M'envoyer un test »), marque-le « Pas un spam » la 1re fois.
5. Démarre doucement : quelques dizaines d'annonces par jour au début, puis augmente. Évite les gros envois soudains.
6. Gmail/Yahoo exigent un lien de désinscription sur les e-mails promotionnels : il est inclus. Ne le retire pas.

Les e-mails de paiement / abonnement (transactionnels) n'ont pas de lien de désinscription et sont toujours envoyés.
Les annonces et le rappel hebdomadaire (comptes sans abonnement) partent à tout le monde, sauf à ceux qui se sont désabonnés.
