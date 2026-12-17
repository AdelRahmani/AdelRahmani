# Quintus web (Eureka Chiffrage en Angular)

Réécriture d'Eureka Chiffrage (app Power Apps canvas `ava_Quintus_Solution`, v2.7.4.0) en application Angular.
Le point de départ est le prototype web à la racine du dépôt : mêmes règles de calcul, même format de données, même design.

## Lancer

```bash
npm install
npm start          # http://localhost:4200
npm test           # règles de calcul (Vitest)
npm run e2e        # build + parcours complet dans Chromium (Playwright requis)
```

## Sinapps

Le chiffrage part vers Sinapps (commande `chiffrerDommages`). `domain/sinapps.ts` anticipe ses refus, et la vérification de l'estimation reste bloquée tant qu'un point n'est pas réglé :
nature et détail obligatoires sur chaque ligne, correspondance avec les natures et détails Sinapps (si le référentiel la porte : champs `sinappsNature` et `sinappsDetail` des natures), TVA parmi les taux acceptés, vétusté au plus égale au montant, justificatif d'un bien volé, objet de risque de l'assuré, même régime fiscal pour tous les chiffrages d'un même bénéficiaire.

La correspondance entre les natures Quintus et celles de Sinapps n'est pas dans la spécification Sinapps (règle RG_CHIFFRAGE_EXP_0030 seulement) : elle doit venir du référentiel réel.

## Déploiement

- Servir les fichiers `.mjs` avec le type `text/javascript` : le lecteur PDF (`pdfjs/pdf.worker.min.mjs`) est refusé par le navigateur sinon.
- Renvoyer `index.html` pour toute adresse inconnue (routes Angular, dont `/ouvrir`).

## Architecture

```
src/app/
  domain/      règles de calcul, sans Angular ni accès réseau : testées seules
  data/        contrats d'accès aux données + implémentation navigateur, référentiels d'exemple
  state/       CaseStore (signaux, annulation) et opérations sur un dossier
  features/    écrans, chargés à la demande
  shared/      formats, pipes, dialogues
```

- **Domaine** : `damages.ts` (prestations, mobilier, index de ligne, IRSI), `compensation.ts` (ventilation, plafonds, totaux, contrôles), `verification.ts` (statuts, assiette IRSI), `rooms.ts`, `obsolescence.ts`. Chaque fonction cite le contrôle Power Fx d'origine quand il y en a un.
- **Données** : les écrans ne voient que `CaseRepository` et `ReferentialRepository`. L'implémentation se choisit dans `app.config.ts` ; aujourd'hui c'est le stockage du navigateur.
- **État** : toute modification passe par `CaseStore.update()`, qui travaille sur une copie du dossier, garde l'état précédent (30 niveaux, Ctrl+Z) puis enregistre. Une erreur métier renvoyée par l'opération annule la modification et s'affiche.
- **Format** : un dossier exporté depuis le prototype s'importe tel quel.

## Avancement

| Écran | État |
|---|---|
| Ouverture depuis le bouton Eureka (`/ouvrir?assignmentNumber=…`), voir [docs/integration-eureka.md](docs/integration-eureka.md) | porté, en attente de l'API Eureka |
| Dossiers (liste, création, import / export JSON, dossier d'exemple) | porté |
| Infos générales | porté |
| Estimations (création, duplication, référence, évaluation, suppression) | porté |
| Dommages : prestations (tableau groupé, saisie directe, ajout / modification avec bordereau, mesures de pièce, barème de vétusté, HT/TTC, vétusté par nature, ordre des lignes) | porté |
| Import d'un devis ou d'une facture, sans IA (PDF texte, fichier texte ou CSV, texte collé ; contrôle du total, nature proposée) | porté |
| Dessin des pièces au stylet (tablettes Windows) : plusieurs pièces accolées, cotes écrites à la main, ouvertures, zones abîmées hachurées, quantités recalculées | à développer, retenu pour la nouvelle version |
| Modèles de chiffrage par pièce (ensemble de prestations appliqué à une pièce, quantités tirées du plan, modèles gérés par les référents métier) | à développer, retenu pour la nouvelle version |
| Empreinte carbone des chiffrages (facteur kg CO2e par prestation du bordereau, total par ligne, pièce, nature et chiffrage, comparaison des solutions, synthèse et rapport) | à développer, retenu pour la nouvelle version : source des facteurs à choisir et valider |
| Travail hors connexion (application installée sur la tablette, chiffrage gardé sur l'appareil puis synchronisé avec l'API .NET au retour du réseau) | second temps : jugé trop lourd pour la première version |
| Historique des modifications (qui, quoi, quand) et copie figée du chiffrage à la vérification | second temps : place à prévoir dès maintenant dans le schéma SQL |
| Relevé automatique des mesures (télémètre Bluetooth, scan LiDAR) | second temps, sur le même format de plan |
| Assistant photo : prestations suggérées d'après les photos, choisies dans le bordereau, validées par l'expert, appel par le back .NET dans un cadre validé par EUREXO (RGPD) | second temps, après un test sur photos de sinistres anonymisées |
| Dommages : mobilier | affichage et saisie directe ; fenêtre d'ajout à porter |
| Synthèse (indicateurs, synthèse par tiers, détail, vérification, verrouillage) | porté |
| Parties prenantes, Localisations, Garanties, Bénéficiaires, Indemnisations | à porter : le domaine est prêt et testé |
| Bonification RSE, chiffrage depuis le bordereau, export Excel, comparaison d'estimations, référentiels | à porter depuis le prototype |

## Décisions à prendre avant la mise en production

1. **Pile technique.** Décidé : front Angular 21 (21.2.26, versions et paquets imposés par la revue de sécurité Angular 21 du 17/12/2026 ; le prototype actuel est encore en 22 et doit être aligné), back .NET, base SQL. Côté front, il reste à écrire une implémentation HTTP de `CaseRepository` et `ReferentialRepository` qui appelle l'API .NET. Conséquences : reprise des données Dataverse vers SQL, inventaire des flux Power Automate qui lisent Dataverse, et règles de calcul refaites en C# pour que le serveur fasse foi (vérification, envoi Sinapps, gel). Pour que le C# et le TypeScript calculent pareil, il faut des jeux de tests communs.
2. **Authentification.** Entra ID via MSAL Angular, avec les groupes `QuintusBusinessAdmins` / `QuintusSolutionAdmins` existants.
3. **Lien avec Eureka / ProsPecT.** L'app canvas passe par le connecteur personnalisé vers `wa-prospectfrquintusapi-env`. L'app Angular devra appeler cette API directement (CORS et jeton à ouvrir côté API) ou via le futur backend. C'est aussi là que se fera la création du dossier en une transaction côté serveur.
4. **Ouverture depuis Eureka.** Décidé : bouton « Ouvrir Eureka Chiffrage » dans Eureka, nouvel onglet. Voir [docs/integration-eureka.md](docs/integration-eureka.md).
5. **Hébergement et dépôt.** Azure Static Web Apps ou App Service ; dépôt `Quintus` sur ADO avec ses pipelines, plutôt que ce dépôt GitHub.
6. **Passage de Power Apps à Angular.** Pas encore décidé : coupure franche à une date donnée, ou période où les deux applications coexistent. Si les données passent dans la base Eureka, une coexistence impose de synchroniser Dataverse et la base Eureka dans les deux sens pendant toute la période.
