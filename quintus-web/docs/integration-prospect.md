# Intégration ProsPecT ↔ Quintus (reconstituée depuis le code)

Ce document décrit **comment l'app Power Apps actuelle (Quintus / Eureka Chiffrage) est
connectée à ProsPecT**, tel que lu dans les sources de la solution
`ava_Quintus_Solution` (dépôt Azure DevOps `Eurexo-Estimation/Quintus`, branche `recette`).
Il sert de contrat d'entrée pour le back .NET + SQL de la V2.

> Aucune valeur de secret n'est reproduite ici : seuls les **noms** des variables
> d'environnement et les **points d'accès** (déjà présents dans les sources de la solution)
> sont documentés.

## Vue d'ensemble : une intégration asymétrique

| Sens | Mécanisme actuel |
|------|------------------|
| **Entrée** (mission) | Appel API temps réel via un connecteur personnalisé : `FrAssignmentData` (GET HTTPS vers l'API ProsPecT) |
| **Sortie** (chiffrage) | **Pas d'API.** L'app marque les enregistrements `Communiquée` / `*SINAPPS = true` dans Dataverse ; ProsPecT les récupère depuis Dataverse |

Conséquence pour la V2 : le flux d'entrée a un contrat clair à reproduire ; le flux de
sortie **n'a aucun contrat d'API** à reprendre, car il repose aujourd'hui sur la lecture
directe de Dataverse par ProsPecT. En quittant Dataverse pour SQL, ce pont disparaît et
devra être remplacé (API de push, ou exposition pour lecture par ProsPecT) — **à décider
avec l'équipe ProsPecT**.

## Le connecteur personnalisé

`ava_Quintus_Solution/Connectors/ava_5Fprospect-20connection` — seul pont entre l'app et
ProsPecT. Il expose **3 opérations** (et aucune opération d'écriture) :

| Opération | Verbe | Vers | Rôle |
|-----------|-------|------|------|
| `QuintusToken` | POST `/quintus-token` | API d'authentification | obtenir un jeton actif |
| `FrAssignmentData` | GET `/FrAssignmentData` | API de données | récupérer les infos de mission |
| `Ping` | GET `/generate_204` | google.com | test de connectivité internet |

Appelé **à un seul endroit** dans l'app : l'écran `ProsPecT Connection Screen`
(`QuintusToken` une fois, `FrAssignmentData` pour charger la mission). Nulle part ailleurs.

### Back-ends (variables d'environnement)

| Variable | Valeur |
|----------|--------|
| `ava_ProsPecTAPIURL` | `https://wa-prospectfrquintusapi-env.azurewebsites.net` |
| `ava_ProsPecTAuthenticationURL` | `https://wa-prospectfrauthapi-env.azurewebsites.net` |
| `ava_ProsPecTAuthenticationEmail` | compte de service (`prospectquintus@cedcloud.com`) |
| `ava_ProsPecTAuthenticationSecret` | secret (valeur non reproduite) |
| `ava_ProsPecTAuthorizationToken` | jeton (valeur non reproduite) |
| `ava_ProsPecTAuthorizationTokenRefreshRate` | `180` |

Le marqueur `env` dans les URLs est remplacé à l'exécution par le paramètre `targetEnv`
(recette, prod…) : un seul connecteur sert tous les environnements.

### Flux d'authentification

1. `QuintusToken(targetEnv, email, secret)` → renvoie un jeton (préfixé `Bearer `).
2. Le jeton est passé dans l'en-tête `Authorization-Token` de `FrAssignmentData` ; le code
   du connecteur le recopie dans l'en-tête `Authorization` standard avant de transmettre.
3. Jeton rafraîchi selon `ava_ProsPecTAuthorizationTokenRefreshRate`.

## `FrAssignmentData` — contrat d'entrée

### Paramètres

| Nom | Emplacement | Requis | Type |
|-----|-------------|--------|------|
| `targetEnv` | query | oui | string |
| `assignmentNumber` | query | oui | string (ex. `27FP260071606A01`) |
| `Authorization-Token` | header | oui | string (Bearer) |

Réponses : `200` (schéma ci-dessous). L'app gère aussi `404` (« Assignment not found »)
et les autres erreurs (« Unable to connect to ProsPecT »).

### Structure de réponse (200)

```
response
  assignmentStatus: string
  sicActive: string
  intakeMethod: string
  damage
    claimReference: string
    claimDate: string
    claimAddress { id, city, postalCode, countryCode, address1..address4 }
    openingDamageAmount: number
    primaryReason   { id, shortName, longName, code }
    secondaryReason { id, shortName, longName, code }
    tertiaryReason  { id, shortName, longName, code }
  contracts[ ]
    policyNumber: string
    contractType: string
    riskIds[ ]: string
    coverages[ ]
      { id, type, complementaryCoverageType, isActive, precision, insurerLabel, riskId }
  parties[ ]
    id, lastName, firstName, type, riskRelation
    injuredActor: bool, liableParty: bool, implicatedActor: bool, taxRegime: bool
    insurerId, insurerName
    linkedParties[ ] { id, lastName, firstName, type }
  riskObjects[ ]
    id, name, type, concernedRiskObject: bool
    address { id, city, postalCode, countryCode, address1..address4 }
  partiesLastModificationDate: string
  riskObjectsLastModificationDate: string
  coveragesLastModificationDate: string
  linkedPartieLastModificationDate: string
```

### Lecture

- `FrAssignmentData` apporte **le contexte, pas le chiffrage** : sinistre, cause (3 niveaux),
  contrats + garanties, personnes et leurs rôles, biens assurés. Les estimations, lignes de
  dommages et indemnisations sont **créées dans l'app**.
- Les 4 `*LastModificationDate` permettent une **resynchronisation incrémentale** par bloc
  (parties, objets de risque, garanties, personnes liées) : à reproduire dans le back.
- Correspondances avec les écrans Eureka Chiffrage :
  - `riskObjects` → localisations / biens assurés
  - `coverages` → écran Garanties
  - `parties` + indicateurs de rôle → bénéficiaires et tiers

## Le renvoi du chiffrage (sortie)

Les boutons de l'écran `Data View` **ne font aucun appel HTTP** :

- **« Communiquer Estimation »** (`btnSendEstimateToProspect_DVS`) → passe le statut de
  l'estimation à `Communiquée`, puis rafraîchit.
- **« Communiquer Chiffrage »** (`btnSendCalculation_DVS`) → met `CalculationSINAPPS = true`,
  puis rafraîchit.

Le chiffrage lui-même est stocké dans les tables Dataverse (`Estimates`, `Calculations`,
`Dammages`, `Compensations`, `Beneficiaries`, `CoveragesStances`, `RiskObjects`…). Le bouton
ne pose qu'un **drapeau** ; c'est ProsPecT qui **lit** ensuite ces enregistrements marqués
dans Dataverse. Les drapeaux `*SINAPPS` indiquent que la communication en aval vise la
plateforme **SINAPPS** (EDI assureurs).

## Points ouverts pour la V2

1. **Renvoi du chiffrage** : définir avec ProsPecT le remplacement du pont Dataverse
   (API de push depuis le back, ou exposition en lecture).
2. **tslib / zone.js** : versions en attente de confirmation (voir revue de sécurité Angular 21).
3. **Compte de service et secrets ProsPecT** : à provisionner côté back .NET (coffre de secrets),
   jamais en variables d'environnement en clair ni dans le code.
