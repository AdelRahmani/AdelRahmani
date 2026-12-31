# Modèle de données Quintus (Eureka Chiffrage) — spéc de reprise vers SQL

> **But** — Documenter le modèle de données **actuel** de Quintus (solution Power Apps/Dataverse `ava_Quintus_Solution`) pour la refonte **front Angular + back .NET/SQL**. La refonte conserve **le même modèle de données** et **le même contrat Sinapps** : on reprend les tables, colonnes et option sets **tels quels** (migration Dataverse → SQL en miroir 1:1). Seuls l'interface et la technique changent, pour régler les problèmes Power Apps (lenteurs, chargements longs, pertes de chiffrage).
>
> **Source** — Définitions d'entités lues en **lecture seule** sur Azure DevOps `Eurexo-Ced-Production / Eurexo-Estimation / Quintus` (branche `recette`), dossier `ava_Quintus_Solution/Entities`, `OptionSets`, `Other/Relationships`. **Aucune donnée de dossier réel** n'est reproduite ici (uniquement la structure).

## Vue d'ensemble

Le modèle compte **20 tables** réparties en deux couches (deux éditeurs de solution) :

- **Couche `crbbf_` (socle chiffrage, 13 tables)** — le cœur historique : dossier, estimation, dommages, localisation (pièces/surfaces), barème, bénéficiaires, indemnités, tiers.
- **Couche `ava_` (extension Eurexo/ProsPecT, 7 tables)** — ce qui relie le socle à Eureka/ProsPecT/Sinapps : chiffrage par personne lésée (`ava_Calculations`), garanties et leurs positions, objets de risque, causes de sinistre, parties liées, journal d'intégration, et les **drapeaux SINAPPS**.

Clés structurantes communes à presque toutes les tables : une **clé primaire GUID** (`*Id`, type `primarykey`) et un **`UniqueId`** texte (clé fonctionnelle d'idempotence utilisée lors des échanges ProsPecT). Les colonnes système Dataverse (`createdon`, `modifiedon`, `ownerid`, `statecode`, `statuscode`…) existent sur chaque table et sont conservées dans le miroir SQL (audit/état).

## Le workflow métier (et les tables derrière chaque étape)

Le dossier suit le circuit Sinapps. Chaque étape de l'UI correspond à une (ou des) table(s) et à une commande de l'API Sinapps.

| # | Étape | Écran Sinapps | Table(s) Quintus | Commande Sinapps |
|---|---|---|---|---|
| 1 | **Réception du dossier** depuis ProsPecT | (import) | `crbbf_Cases` + `crbbf_ThirdParties` (assuré/tiers), `ava_RiskObjects`, `ava_DamageReasons`, `ava_Coverages` | `creerMission` / `FrAssignmentData` |
| 2 | **Estimation** (conteneur de travail) | — | `crbbf_Estimates` (statut d'information) | — |
| 3 | **Localisation** | — | `crbbf_Rooms`, `crbbf_Surfaces` | — |
| 4 | **Chiffrage des dommages** (par personne lésée + risque) | *Chiffrage des dommages* | `ava_Calculations` (lésé+risque+régime fiscal) → `crbbf_Dammages` (lignes) → `crbbf_DamagesLocalisations` ; prix depuis `crbbf_Prices` | `chiffrerDommages` / `modifierChiffrageDommages` |
| 5 | **Position sur les garanties** | *Position sur la/les garantie(s)* | `ava_Coverages` → `ava_CoveragesStances` (sans/avec réserve, non applicable) | `verifierGarantie` |
| 6 | **Ventilation + Indemnisation** (par destinataire/garantie) | *Modifier l'indemnité* | `crbbf_Beneficiaries` + `crbbf_Compensations` (immédiat/différé, franchise, plafond, vétusté) ; lien ligne↔indemnité via `crbbf_Dammages.ava_Compensation` | `determinerIndemnite` / `modifierIndemnite` |
| 7 | **Position sur indemnité** | *Position sur indemnité* | `crbbf_Estimates.crbbf_CompensationPosition` (+ par bénéficiaire) | `modifierPositionIndemnite` |
| 8 | **Communication à l'assureur** | (bouton) | drapeaux `ava_*SINAPPS` + `ava_InformationStatus` ; trace dans `ava_ProsPecTCallsLogs` | (écriture Dataverse → ProsPecT pousse vers Sinapps) |

**Point clé d'intégration** : la « communication » du chiffrage/indemnisation ne fait **pas** d'appel API sortant depuis Quintus. Elle lève des **drapeaux Dataverse** (`ava_CalculationSINAPPS`, `ava_BeneficiarySINAPPS`, `ava_CompensationPositionSINAPPS`, `ava_CoveragesStancesSINAPPS`) et fait avancer `ava_InformationStatus` (…→ « communiqué » → « figé »). C'est **ProsPecT** qui lit ces drapeaux et pousse vers Sinapps. La refonte SQL doit **conserver ces drapeaux** pour ne pas casser l'intégration.

## Schéma relationnel (hiérarchie)

```
crbbf_Cases (dossier)
├─ crbbf_ThirdParties (assuré + tiers)      [Case.crbbf_Insured → l'assuré]
│   └─ ava_LinkedParties
├─ ava_RiskObjects (risque)
├─ ava_DamageReasons (cause)                [référencée par Case.ava_DamageReason]
├─ ava_Coverages (garanties)
│   └─ ava_CoveragesStances (position garantie)
└─ crbbf_Estimates (estimation)             [Case.ava_ReferenceEstimate → l'estimation de référence]
    ├─ ava_Calculations (chiffrage par lésé)  ── lésé: ava_ThirdParty · risque: ava_RiskObject
    │   └─ crbbf_Dammages (lignes)
    │       └─ crbbf_DamagesLocalisations ── pièce: crbbf_Localisation(Room) · surface: crbbf_Surface
    ├─ crbbf_Beneficiaries (destinataires)
    │   └─ crbbf_Compensations (indemnités) ── ventilées sur crbbf_Dammages (via ava_Compensation)
    ├─ crbbf_Compensations
    └─ crbbf_Dammages

crbbf_Rooms (pièces) ─┬─ crbbf_Surfaces
                      └─ crbbf_DamagesLocalisations

Référentiels : crbbf_Insurances ─┬─ crbbf_Prices (barème zones 1-5) ─ crbbf_Repairers
                                  └─ crbbf_ThirdParties
               crbbf_Benefits (arborescence prestations)
```

## Reprise Dataverse → SQL (règles de miroir)

| Type Dataverse | Type SQL cible | Remarque |
|---|---|---|
| `primarykey` | `uniqueidentifier` (PK) | conserver les GUID existants à la migration |
| `lookup` | `uniqueidentifier` (FK) | FK vers le `*Id` de la table cible (voir relations) |
| `nvarchar(n)` | `nvarchar(n)` | longueurs conservées |
| `ntext` | `nvarchar(max)` | payloads/journaux/commentaires |
| `decimal` | `decimal(23,10)` (montants : `decimal(19,4)`) | montants, taux, quantités, surfaces |
| `bit` (+ optionset Oui/Non) | `bit` | y compris les drapeaux `*SINAPPS` |
| `datetime` | `datetime2` | dates d'événement, de statut, de dernière modif ProsPecT |
| `picklist` (choice) | `int` + **table de référence** ou contrainte `CHECK` | garder **les mêmes valeurs entières** que l'option set (cf. section Option sets) pour ne pas casser le mapping Sinapps |

Règles complémentaires :

- **Conserver `UniqueId`** sur chaque table (idempotence des échanges ProsPecT) avec un index unique.
- **Conserver les colonnes système** (`statecode`/`statuscode`, `createdon`, `modifiedon`, `ownerid`) : l'app et l'intégration s'en servent.
- **Ne pas renommer** colonnes ni valeurs d'option set : le contrat Sinapps en dépend (migration à iso-vocabulaire).
- Les **option sets globaux** (`crbbf_*`, `ava_*` partagés) deviennent des tables de référence réutilisées ; les **option sets locaux** (ex. `crbbf_dammages_crbbf_compensationmode`) peuvent devenir une contrainte `CHECK` ou une table de référence partagée (les deux `compensationmode` ont les mêmes valeurs).

## Mapping des enums vers Sinapps

| Quintus (option set) | Sinapps (swagger) |
|---|---|
| `ava_coverageapplicationstances` (SansReserve/AvecReserve/GarantieNonApplicable) | `PositionGarantie` (Sans réserve / Avec réserve / Garantie non applicable) |
| `crbbf_*_compensationmode` (IP/REN/AR/DP) | `ModeIndemnisation` (Immédiat-Différé / Réparation en nature / Gré à gré-Autoréparation / Délégation de paiement ; « Pas d'indemnisation » = absence de ligne) |
| `crbbf_Estimates.crbbf_CompensationPosition` (texte) | `PositionIndemnite` (9 valeurs : Acceptation indemnité, … Refus, Sans objet) |
| Natures de dommages (texte `BenefitLevel*`) | `NatureDommagesChiffrage` (Immobilier, Embellissement, Jardin, Aménagement extérieur, Cadre de vie, Piscine, Valeur, Marchandise, Autres préjudices, SPA/Jacuzzis, Diagnostic, Bonification RSE) |
| `crbbf_Zone` (1-5) | zone **de barème** (prix), à ne pas confondre avec `ApplicationTauxTVA` (zone de TVA Sinapps) |

> Note : les natures Sinapps ne sont pas stockées en option set côté Quintus mais portées par le référentiel `crbbf_Benefits` / les colonnes `BenefitLevel1/2`. À cadrer lors de la reprise si l'on veut contraindre les 12 natures Sinapps.

---

# Référence détaillée des tables

### `crbbf_Cases`

Dossier sinistre (racine). Alimenté depuis ProsPecT (FrAssignmentData).

**Enfants (1–N) :** `ava_Coverages` (via `ava_Case`), `ava_RiskObjects` (via `ava_Case`), `crbbf_Estimates` (via `crbbf_Case`), `crbbf_Rooms` (via `crbbf_Case`), `crbbf_ThirdParties` (via `crbbf_Case`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_CaseVerification` | nvarchar(1000) | reco |  | CaseVerification |
| `ava_CoveragesProsPecTLastModifiedDate` | datetime | reco |  | CoveragesProsPecTLastModifiedDate |
| `ava_DamageReason` | lookup | reco |  | DamageReason |
| `ava_IsCaseFromOldAppVersion` | bit | reco | choice → `ava_crbbf_cases_ava_iscasefromoldappversion` | IsCaseFromOldAppVersion |
| `ava_IsProsPecTInitiated` | bit | reco | choice → `ava_crbbf_cases_ava_isprospectinitiated` | IsProsPecTInitiated |
| `ava_LinkedPartiesProsPecTLastModifiedDate` | datetime | reco |  | LinkedPartiesProsPecTLastModifiedDate |
| `ava_RECEnabled` | bit | reco | choice → `ava_crbbf_cases_ava_recenabled` | IRSIEnabled |
| `ava_ReferenceEstimate` | lookup | reco |  | ReferenceEstimate |
| `ava_RiskObjectsProsPecTLastModifiedDate` | datetime | reco |  | RiskObjectsProsPecTLastModifiedDate |
| `ava_ThirdPartiesProsPecTLastModifiedDate` | datetime | reco |  | ThirdPartiesProsPecTLastModifiedDate |
| `crbbf_Address` | nvarchar(100) |  |  | Address |
| `crbbf_CaseInternalNumber` | nvarchar(100) |  |  | CaseInternalNumber |
| `crbbf_CasesId` | primarykey | oui |  | Cases |
| `crbbf_CaseType` | picklist |  | choice → `crbbf_casetype` | CaseType |
| `crbbf_Comments` | nvarchar(100) |  |  | Comments |
| `crbbf_Department` | nvarchar(100) |  |  | Department |
| `crbbf_EventDate` | datetime |  |  | EventDate |
| `crbbf_ExpertEmail` | nvarchar(100) | required |  | ExpertEmail |
| `crbbf_Insured` | lookup |  |  | Insured |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_Status` | nvarchar(100) | required |  | CaseStatus |
| `crbbf_Zone` | picklist |  | choice → `crbbf_zone` | Zone |


### `crbbf_Estimates`

Estimation/chiffrage global du dossier (statut d'information, position indemnisation).

**Enfants (1–N) :** `ava_Calculations` (via `ava_Estimate`), `ava_CoveragesStances` (via `ava_Estimate`), `crbbf_Beneficiaries` (via `crbbf_Estimate`), `crbbf_Cases` (via `ava_ReferenceEstimate`), `crbbf_Compensations` (via `crbbf_Estimate`), `crbbf_Dammages` (via `crbbf_Estimate`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_CompensationPositionSINAPPS` | bit | reco | choice → `ava_crbbf_estimates_ava_compensationpositionsinapps` | CompensationPositionSINAPPS |
| `ava_CoveragesStancesSINAPPS` | bit | reco | choice → `ava_crbbf_estimates_ava_coveragesstancessinapps` | CoveragesStancesSINAPPS |
| `ava_InformationStatus` | picklist | reco | choice → `ava_estimateinformationstatuses` | InformationStatus |
| `ava_InformationStatusDate` | datetime | reco |  | InformationStatusDate |
| `ava_IRSIBase` | decimal |  |  | IRSIBase |
| `ava_StatusChangeLogs` | ntext |  |  | StatusChangeLogs |
| `crbbf_Case` | lookup | required |  | Case |
| `crbbf_CompensationPosition` | nvarchar(100) |  |  | CompensationPosition |
| `crbbf_DamageEstimate` | decimal | reco |  | DamageEstimate |
| `crbbf_EstimatesId` | primarykey | oui |  | Estimates |
| `crbbf_ExportDate` | datetime |  |  | ExportDate |
| `crbbf_Name` | nvarchar(100) |  |  | Name |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_SICActive` | nvarchar(100) |  |  | SICActive |


### `ava_RiskObjects`

Objets de risque = le « Risque » des écrans Sinapps (bien concerné + adresse).

**Enfants (1–N) :** `ava_Calculations` (via `ava_RiskObject`), `crbbf_Dammages` (via `ava_RiskObject`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_Address` | ntext | reco |  | Address |
| `ava_Case` | lookup | required |  | Case |
| `ava_InformationStatus` | bit | reco | choice → `ava_riskobjects_ava_informationstatus` | InformationStatus |
| `ava_RiskObjectsId` | primarykey | oui |  | RiskObjects |
| `ava_RiskType` | nvarchar(100) | reco |  | RiskType |
| `ava_UniqueId` | nvarchar(100) | required |  | UniqueId |


### `ava_DamageReasons`

Causes/natures de sinistre (référentiel ProsPecT).

**Enfants (1–N) :** `crbbf_Cases` (via `ava_DamageReason`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_Code` | nvarchar(850) | required |  | Code |
| `ava_DamageReasonsId` | primarykey | oui |  | DamageReasons |
| `ava_Designation` | nvarchar(100) | required |  | Designation |


### `crbbf_ThirdParties`

Parties du dossier : assuré et tiers (lésé/responsable/mis en cause).

**Enfants (1–N) :** `ava_Calculations` (via `ava_ThirdParty`), `ava_LinkedParties` (via `ava_Insured`), `crbbf_Cases` (via `crbbf_Insured`), `crbbf_Dammages` (via `crbbf_ThirdParty`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_ProsPecTId` | nvarchar(100) | reco |  | ProsPecTId |
| `crbbf_Case` | lookup | required |  | Case |
| `crbbf_Contract` | nvarchar(100) |  |  | Contract |
| `crbbf_Insurance` | lookup |  |  | Insurance |
| `crbbf_Name` | nvarchar(100) | required |  | Name |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_Roles` | picklist |  | choice → `crbbf_thirdparties_choices` | Roles |
| `crbbf_ThirdPartiesId` | primarykey | oui |  | ThirdParties |
| `crbbf_ThirdPartyType` | picklist |  | choice → `crbbf_thirdpartytype` | ThirdPartyType |
| `crbbf_VATPercentage` | decimal |  |  | VATPercentage |
| `crbbf_WarrantyCeiling` | decimal |  |  | WarrantyCeiling |


### `ava_LinkedParties`

Parties liées à un assuré (assureur approuvé, artisan, délégation…).

**Enfants (1–N) :** `crbbf_Beneficiaries` (via `ava_LinkedParty`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_FirstName` | nvarchar(100) |  |  | FirstName |
| `ava_Insured` | lookup | required |  | Insured |
| `ava_LastName` | nvarchar(100) | required |  | LastName |
| `ava_LinkedPartiesId` | primarykey | oui |  | LinkedParties |
| `ava_LinkedPartyType` | picklist | required | choice → `ava_linkedpartytype` | LinkedPartyType |
| `ava_UniqueId` | nvarchar(850) | required |  | UniqueId |


### `crbbf_Rooms`

Pièces du bien (plan/localisation).

**Enfants (1–N) :** `crbbf_DamagesLocalisations` (via `crbbf_Localisation`), `crbbf_Dammages` (via `crbbf_Room`), `crbbf_Surfaces` (via `crbbf_Room`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `crbbf_Case` | lookup |  |  | Case |
| `crbbf_Height` | decimal |  |  | Height |
| `crbbf_Height2` | decimal |  |  | Height2 |
| `crbbf_Length` | decimal |  |  | Length |
| `crbbf_Name` | nvarchar(100) | required |  | Name |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_Perimeter` | decimal |  |  | Perimeter |
| `crbbf_Perimeter2` | decimal |  |  | Perimeter2 |
| `crbbf_RoomsId` | primarykey | oui |  | Rooms |
| `crbbf_RoomType` | nvarchar(100) |  |  | RoomType |
| `crbbf_Surface` | decimal |  |  | Surface |
| `crbbf_Width` | decimal |  |  | Width |
| `crbbf_Width2` | decimal |  |  | Width2 |


### `crbbf_Surfaces`

Surfaces d'une pièce (murs, sol, plafond…).

**Enfants (1–N) :** `crbbf_DamagesLocalisations` (via `crbbf_Surface`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `crbbf_DeductedSurface` | decimal |  |  | DeductedSurface |
| `crbbf_Height` | nvarchar(100) |  |  | Height |
| `crbbf_Name` | nvarchar(100) |  |  | Name |
| `crbbf_Room` | lookup | required |  | Room |
| `crbbf_SurfaceIndex` | nvarchar(100) |  |  | SurfaceIndex |
| `crbbf_SurfacesId` | primarykey | oui |  | Surfaces |
| `crbbf_SurfaceTypeTxt` | nvarchar(255) | required |  | SurfaceType |
| `crbbf_SurfaceValue` | decimal |  |  | SurfaceValue |
| `crbbf_UniqueId` | nvarchar(100) | required |  | UniqueId |
| `crbbf_Width` | decimal |  |  | Width |


### `ava_Calculations`

Un chiffrage PAR personne lésée + risque (= « Ajouter un chiffrage » Sinapps).

**Enfants (1–N) :** `crbbf_Dammages` (via `ava_Calculation`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_CalculationsId` | primarykey | oui |  | Calculations |
| `ava_CalculationSINAPPS` | bit | reco | choice → `ava_calculations_ava_calculationsinapps` | CalculationSINAPPS |
| `ava_ClaimedAmount` | decimal |  |  | ClaimedAmount |
| `ava_Estimate` | lookup | required |  | Estimate |
| `ava_IncludedInIRSIBase` | bit |  | choice → `ava_calculations_ava_includedinirsibase` | IncludedInIRSIBase |
| `ava_RiskObject` | lookup | reco |  | RiskObject |
| `ava_TaxRegime` | bit |  | choice → `ava_calculations_ava_taxregime` | TaxRegime |
| `ava_ThirdParty` | lookup | required |  | ThirdParty |
| `ava_UniqueId` | nvarchar(850) | reco |  | UniqueId |


### `crbbf_Dammages`

Lignes de dommages (immobilier/embellissement + mobilier/biens volés).

**Enfants (1–N) :** `crbbf_DamagesLocalisations` (via `crbbf_Damage`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_BeneficiaryName` | nvarchar(100) |  |  | BeneficiaryName |
| `ava_Brand` | nvarchar(100) | reco |  | Brand |
| `ava_Calculation` | lookup | reco |  | Calculation |
| `ava_ClaimedAmount` | decimal | reco |  | ClaimedAmount |
| `ava_Compensation` | lookup | reco |  | Compensation |
| `ava_EquivalentBrand` | nvarchar(100) | reco |  | EquivalentBrand |
| `ava_EquivalentReference` | nvarchar(100) | reco |  | EquivalentReference |
| `ava_IRSIAmount` | decimal |  |  | IRSIAmount |
| `ava_LineIdentifier` | nvarchar(100) |  |  | LineIdentifier |
| `ava_PriceNoVAT` | decimal |  |  | PriceNoVAT |
| `ava_PriceWithObsolescence` | decimal |  |  | PriceWithObsolescence |
| `ava_Reference` | nvarchar(100) | reco |  | Reference |
| `ava_RiskObject` | lookup | reco |  | RiskObject |
| `crbbf_BenefitLevel1` | nvarchar(100) |  |  | BenefitLevel1 |
| `crbbf_BenefitLevel2` | nvarchar(100) |  |  | BenefitLevel2 |
| `crbbf_BenefitName` | nvarchar(430) | required |  | BenefitName |
| `crbbf_CO2eq` | decimal |  |  | CO2eq |
| `crbbf_CompensationMode` | picklist |  | choice → `crbbf_dammages_crbbf_compensationmode` | CompensationMode |
| `crbbf_CSRCode` | nvarchar(500) |  |  | CSRCode |
| `crbbf_DammagesId` | primarykey | oui |  | Dammages |
| `crbbf_Estimate` | lookup | required |  | Estimate |
| `crbbf_GoodDocumentaryProof` | nvarchar(100) |  |  | GoodDocumentaryProof |
| `crbbf_GoodPurchaseDate` | datetime |  |  | GoodPurchaseDate |
| `crbbf_GoodStatus` | nvarchar(100) |  |  | GoodStatus |
| `crbbf_LineIndex` | nvarchar(100) |  |  | LineIndex |
| `crbbf_LocalisationDetails` | nvarchar(1000) |  |  | LocalisationDetails |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_ObsolescenceAmount` | decimal |  |  | ObsolescenceAmount |
| `crbbf_ObsolescencePercentage` | decimal |  |  | ObsolescencePercentage |
| `crbbf_PriceWithVAT` | decimal |  |  | PriceWithVAT |
| `crbbf_Quantity` | decimal |  |  | Quantity |
| `crbbf_Repairer` | nvarchar(100) |  |  | Repairer |
| `crbbf_Room` | lookup |  |  | Room |
| `crbbf_Rooms` | nvarchar(1000) |  |  | Rooms |
| `crbbf_ThirdParty` | lookup |  |  | ThirdParty |
| `crbbf_Unit` | nvarchar(100) |  |  | Unit |
| `crbbf_UnitPriceNoVAT` | decimal |  |  | UnitPriceNoVAT |
| `crbbf_VATPercentage` | decimal |  |  | VATPercentage |


### `crbbf_DamagesLocalisations`

Localisation d'une ligne de dommage sur pièce/surface.


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `crbbf_Damage` | lookup | required |  | Damage |
| `crbbf_DamagesLocalisationsId` | primarykey | oui |  | DamagesLocalisations |
| `crbbf_Localisation` | lookup |  |  | Localisation |
| `crbbf_Name` | nvarchar(100) |  |  | Name |
| `crbbf_Scope` | nvarchar(100) |  |  | Scope |
| `crbbf_Surface` | lookup |  |  | Surface |
| `crbbf_UniqueId` | nvarchar(100) | required |  | UniqueId |
| `crbbf_Value` | decimal |  |  | Value |


### `ava_Coverages`

Garanties du contrat.

**Enfants (1–N) :** `ava_CoveragesStances` (via `ava_Coverage`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_Case` | lookup | required |  | Case |
| `ava_ComplementaryCoverageType` | nvarchar(100) |  |  | ComplementaryCoverageType |
| `ava_CoveragePrecision` | nvarchar(100) |  |  | CoveragePrecision |
| `ava_CoveragesId` | primarykey | oui |  | Coverages |
| `ava_CoverageType` | nvarchar(100) | reco |  | CoverageType |
| `ava_CoveredRiskObjects` | nvarchar(1000) | reco |  | CoveredRiskObjects |
| `ava_InsurerLabel` | nvarchar(100) | reco |  | InsurerLabel |
| `ava_PolicyNumber` | nvarchar(100) | reco |  | PolicyNumber |
| `ava_UniqueId` | nvarchar(100) | required |  | UniqueId |


### `ava_CoveragesStances`

Position/application d'une garantie (sans/avec réserve, non applicable) par bénéficiaire.

**Enfants (1–N) :** `crbbf_Beneficiaries` (via `ava_CoverageStance`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_ApplicationStance` | picklist | reco | choice → `ava_coverageapplicationstances` | ApplicationStance |
| `ava_ApplicationStanceComment` | ntext | reco |  | ApplicationStanceComment |
| `ava_Coverage` | lookup | required |  | Coverage |
| `ava_CoveragesStancesId` | primarykey | oui |  | CoveragesStances |
| `ava_DamagesNotCoveredAmount` | decimal | reco |  | DamagesNotCoveredAmount |
| `ava_Estimate` | lookup | required |  | Estimate |
| `ava_UniqueId` | nvarchar(100) | required |  | UniqueId |


### `crbbf_Beneficiaries`

Bénéficiaires de l'indemnisation (destinataires).

**Enfants (1–N) :** `crbbf_Compensations` (via `crbbf_Beneficiary`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_BeneficiarySINAPPS` | bit | reco | choice → `ava_crbbf_beneficiaries_ava_beneficiarysinapps` | BeneficiarySINAPPS |
| `ava_BeneficiaryType` | picklist | reco | choice → `ava_beneficiarytypes` | BeneficiaryType |
| `ava_CoverageStance` | lookup | reco |  | CoverageStance |
| `ava_CSRBonus` | decimal |  |  | CSRBonus |
| `ava_LinkedParty` | lookup | reco |  | LinkedParty |
| `crbbf_BeneficiariesId` | primarykey | oui |  | Beneficiaries |
| `crbbf_BeneficiaryName` | nvarchar(100) | required |  | BeneficiaryName |
| `crbbf_Deductible` | decimal |  |  | Deductible |
| `crbbf_DeferredDeductible` | decimal |  |  | DeferredDeductible |
| `crbbf_DeferredPenalization` | decimal |  |  | DeferredPenalization |
| `crbbf_Discount` | decimal |  |  | Discount |
| `crbbf_Estimate` | lookup | required |  | Estimate |
| `crbbf_Guarantee` | nvarchar(100) | reco |  | Guarantee |
| `crbbf_Penalization` | decimal |  |  | Penalization |
| `crbbf_UniqueId` | nvarchar(100) | required |  | UniqueId |


### `crbbf_Compensations`

Indemnités ventilées par bénéficiaire (immédiat/différé, franchise, plafond, vétusté).

**Enfants (1–N) :** `crbbf_Dammages` (via `ava_Compensation`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_CeilingOverrunAmount` | decimal |  |  | CeilingOverrunAmount |
| `ava_RiskObjectId` | nvarchar(100) |  |  | RiskObjectId |
| `crbbf_Beneficiary` | lookup | required |  | Beneficiary |
| `crbbf_BenefitLevel1` | nvarchar(100) |  |  | BenefitLevel1 |
| `crbbf_BenefitLevel2` | nvarchar(100) |  |  | BenefitLevel2 |
| `crbbf_CeilingAmount` | decimal |  |  | CeilingAmount |
| `crbbf_CompensationMode` | picklist |  | choice → `crbbf_compensations_crbbf_compensationmode` | CompensationMode |
| `crbbf_CompensationsId` | primarykey | oui |  | Compensations |
| `crbbf_ContractObsolescenceAmount` | decimal |  |  | ContractObsolescenceAmount |
| `crbbf_ContractObsolescencePercentage` | decimal |  |  | ContractObsolescencePercentage |
| `crbbf_DeferredAmount` | decimal |  |  | DeferredAmount |
| `crbbf_Estimate` | lookup | required |  | Estimate |
| `crbbf_ImmediateAmount` | decimal |  |  | ImmediateAmount |
| `crbbf_Level1CeilingAmount` | decimal |  |  | Level1CeilingAmount |
| `crbbf_UniqueId` | nvarchar(100) | required |  | UniqueId |


### `crbbf_Benefits`

Référentiel des prestations (arborescence niveaux).


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_DamageREC` | nvarchar(100) |  |  | DamageREC |
| `ava_RECFeature` | nvarchar(100) |  |  | RECFeature |
| `crbbf_BenefitLevel1` | nvarchar(100) | required |  | BenefitLevel1 |
| `crbbf_BenefitLevel2` | nvarchar(100) |  |  | BenefitLevel2 |
| `crbbf_BenefitsId` | primarykey | oui |  | Benefits |
| `crbbf_Newcolumn` | nvarchar(800) | required |  | UniqueId |
| `crbbf_SynthesisLevel1` | nvarchar(100) |  |  | SynthesisLevel1 |
| `crbbf_SynthesisLevel2` | nvarchar(100) |  |  | SynthesisLevel2 |
| `crbbf_SynthesisLevel3` | nvarchar(100) |  |  | SynthesisLevel3 |


### `crbbf_Prices`

Barème (BPU) : prix par zone 1-5, par assureur/réparateur.


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `crbbf_BenefitLevel1` | nvarchar(100) |  |  | BenefitLevel1 |
| `crbbf_BenefitLevel2` | nvarchar(100) |  |  | BenefitLevel2 |
| `crbbf_BenefitName` | nvarchar(430) | required |  | BenefitName |
| `crbbf_CO2eq` | decimal |  |  | CO2eq |
| `crbbf_CSRCode` | nvarchar(500) |  |  | CSRCode |
| `crbbf_Insurance` | lookup | required |  | Insurance |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_PricesId` | primarykey | oui |  | Prices |
| `crbbf_PriceZ1` | decimal | required |  | PriceZ1 |
| `crbbf_PriceZ2` | decimal |  |  | PriceZ2 |
| `crbbf_PriceZ3` | decimal |  |  | PriceZ3 |
| `crbbf_PriceZ4` | decimal |  |  | PriceZ4 |
| `crbbf_PriceZ5` | decimal |  |  | PriceZ5 |
| `crbbf_Repairer` | lookup |  |  | Repairer |
| `crbbf_Unit` | nvarchar(100) |  |  | Unit |


### `crbbf_Repairers`

Réparateurs et leurs départements par zone.

**Enfants (1–N) :** `crbbf_Prices` (via `crbbf_Repairer`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `crbbf_Code` | nvarchar(100) | required |  | Code |
| `crbbf_DefaultInsurance` | lookup |  |  | DefaultInsurance |
| `crbbf_DepartmentsZ1` | nvarchar(400) |  |  | DepartmentsZ1 |
| `crbbf_DepartmentsZ2` | nvarchar(400) |  |  | DepartmentsZ2 |
| `crbbf_DepartmentsZ3` | nvarchar(400) |  |  | DepartmentsZ3 |
| `crbbf_DepartmentsZ4` | nvarchar(400) |  |  | DepartmentsZ4 |
| `crbbf_DepartmentsZ5` | nvarchar(400) |  |  | DepartmentsZ5 |
| `crbbf_Description` | nvarchar(100) |  |  | Description |
| `crbbf_Name` | nvarchar(100) | required |  | Name |
| `crbbf_Newcolumn` | nvarchar(100) | required |  | UniqueId |
| `crbbf_RepairersId` | primarykey | oui |  | Repairers |


### `crbbf_Insurances`

Assureurs / contrats.

**Enfants (1–N) :** `crbbf_Prices` (via `crbbf_Insurance`), `crbbf_Repairers` (via `crbbf_DefaultInsurance`), `crbbf_ThirdParties` (via `crbbf_Insurance`)


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_GroupName` | nvarchar(100) | reco |  | GroupName |
| `ava_ProsPecTId` | nvarchar(100) | reco |  | ProsPecTId |
| `crbbf_Description` | nvarchar(100) |  |  | Description |
| `crbbf_InsurancesId` | primarykey | oui |  | Insurances |
| `crbbf_Name` | nvarchar(100) | required |  | Name |
| `crbbf_Newcolumn` | nvarchar(100) | reco |  | UniqueId |


### `ava_ProsPecTCallsLogs`

Journal des appels d'intégration ProsPecT (payloads entrants).


| Colonne | Type | Oblig. | Option set / FK | Libellé |
|---|---|---|---|---|
| `ava_Field1` | ntext |  |  | Parameters |
| `ava_Field2` | ntext |  |  | Payload |
| `ava_Field3` | ntext |  |  | Damage |
| `ava_Field4` | ntext |  |  | Contracts |
| `ava_Field5` | ntext |  |  | Parties |
| `ava_Field6` | ntext |  |  | RiskObjects |
| `ava_Field7` | ntext |  |  | Errors |
| `ava_Field8` | nvarchar(100) |  |  | AssignmentNumber |
| `ava_ProsPecTCallsLogsId` | primarykey | oui |  | ProsPecTCallsLogs |
| `ava_UniqueId` | nvarchar(850) | required |  | UniqueId |


## Option sets (valeurs)


**`ava_beneficiarytypes`** — Type de bénéficiaire

| Val | Libellé |
|--|--|
| 1 | ASSURE |
| 2 | RENEUR |
| 3 | MAIF |
| 4 | EDP |
| 5 | ARTISAN |
| 6 | CDG |
| 7 | AUTRE |

**`ava_coverageapplicationstances`** — Application de la garantie → Sinapps PositionGarantie

| Val | Libellé |
|--|--|
| 1 | SansReserve |
| 2 | AvecReserve |
| 3 | GarantieNonApplicable |

**`ava_estimateinformationstatuses`** — Statut d'information de l'estimation (cycle brouillon→communiqué→figé)

| Val | Libellé |
|--|--|
| 1 | Brouillon |
| 2 | Chiffrages vérifiés |
| 3 | Garanties vérifiées |
| 4 | Chiffrages et garanties vérifiés |
| 5 | Indemnisations vérifiées |
| 6 | Chiffrages exportés vers Excel |
| 7 | Garanties exportées vers Excel |
| 8 | Chiffrages et garanties exportés vers Excel |
| 9 | Indemnisations exportées vers Excel |
| 10 | Chiffrages communiqués à l'assureur |
| 11 | Garanties communiquées à l'assureur |
| 12 | Chiffrages et garanties communiqués à l'assureur |
| 13 | Indemnisations communiquées à l'assureur |
| 14 | Chiffrages figés |
| 15 | Garanties figées |
| 16 | Chiffrages et garanties figés |
| 17 | Indemnisations figées |

**`ava_informationstatuses`** — Statut de communication (risk object)

| Val | Libellé |
|--|--|
| 1 | Non communiqué |
| 2 | Communiqué |

**`ava_linkedpartytype`** — Type de partie liée

| Val | Libellé |
|--|--|
| 1 | Approved Insurer Company |
| 2 | Craftsperson |
| 3 | Payment Delegation Company |
| 4 | CentreDeGestion |
| 5 | Autre |

**`crbbf_casetype`** — Type de sinistre

| Val | Libellé |
|--|--|
| 1 | DDE |
| 2 | Incendie |
| 3 | Vol |
| 4 | Dommages électriques |
| 5 | Bris de glace |
| 6 | Tempête/Neige/Grêle |
| 7 | Inondation |
| 8 | Autre sinistre |

**`crbbf_thirdparties_choices`** — Rôle du tiers

| Val | Libellé |
|--|--|
| 1 | Responsable |
| 2 | Lésé |
| 3 | Mise en cause |

**`crbbf_thirdpartytype`** — Qualité juridique du tiers

| Val | Libellé |
|--|--|
| 1 | Colocataire |
| 2 | Copropriétaire |
| 3 | Copropriétaire bailleur |
| 4 | Copropriétaire non occupant |
| 5 | Copropriétaire non occupant meublé |
| 6 | Copropriétaire occupant |
| 7 | Crédirentier |
| 8 | Débirentier |
| 9 | Inconnu |
| 10 | Locataire |
| 11 | Locataire agissant pour compte |
| 12 | Locataire attributaire total |
| 13 | Locataire en vide |
| 14 | Locataire meublé |
| 15 | Locataire non occupant |
| 16 | Locataire occupant total |
| 17 | Mandataire ou gérant |
| 18 | Nu propriétaire |
| 19 | Occupant sous garantie du bâtiment |
| 20 | Propriétaire |
| 21 | Propriétaire bailleur |
| 22 | Propriétaire indivisaire |
| 23 | Propriétaire non occupant |
| 24 | Propriétaire non occupant meublé |
| 26 | Représentant de SCI |
| 27 | Sans objet |
| 28 | Syndic de copropriété |
| 29 | Usufruitier |
| 30 | Autre |
| 31 | Propriétaire occupant |
| 32 | Occupant sans garantie du bâtiment |

**`crbbf_zone`** — Zone de barème (prix)

| Val | Libellé |
|--|--|
| 1 | 1 |
| 2 | 2 |
| 3 | 3 |
| 4 | 4 |
| 5 | 5 |

**`crbbf_*_compensationmode`** (Dammages & Compensations) — Modalité de règlement

| Val | Code | Sinapps `ModeIndemnisation` |
|--|--|--|
| 1 | IP | Immédiat / Différé |
| 2 | REN | Réparation en nature |
| 3 | AR | Gré à gré / Autoréparation |
| 4 | DP | Délégation de paiement |