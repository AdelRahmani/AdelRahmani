# Base de données — schéma cible

`schema.sql` — DDL **Microsoft SQL Server / Azure SQL** reproduisant **1:1** le modèle
de données Dataverse actuel de Quintus (`ava_Quintus_Solution`). Généré en lecture seule
depuis les sources ; **aucune donnée de dossier réel**.

La refonte conserve le même modèle et le même contrat Sinapps : ce schéma est le miroir
du Dataverse, pas une re-normalisation. Détail colonne par colonne et mapping Sinapps :
`../docs/modele-donnees.md`. Circuit et échanges : maquette « Circuit chiffrage Quintus ».

## Exécution

Exécuter le fichier entier, dans l'ordre où il est écrit :

1. **Tables de référence** `ref_*` (option sets) + insertion des valeurs.
2. **20 tables métier** (sans clés étrangères).
3. **Clés étrangères** (lookups + choix), ajoutées à la fin.

Les FK sont en fin de script **à dessein** : le modèle contient des cycles
(`crbbf_Cases` ⇄ `crbbf_Estimates`, `crbbf_Cases` ⇄ `crbbf_ThirdParties`). Les arêtes
retour sont **nullables**, donc l'insertion reste possible (insérer, puis mettre à jour
le lien retour).

## Conventions de reprise

| Dataverse | SQL |
|---|---|
| clé primaire | `UNIQUEIDENTIFIER` (GUID **conservés** à la migration) |
| lookup | `UNIQUEIDENTIFIER` + `FOREIGN KEY` |
| choice (picklist) | `INT` + FK vers `ref_<optionset>` (valeurs entières **inchangées**) |
| Oui/Non | `BIT` (drapeaux `*SINAPPS` compris) |
| nvarchar(n) / ntext | `NVARCHAR(n)` / `NVARCHAR(MAX)` |
| décimal | `DECIMAL(23,10)` ; montants `DECIMAL(19,4)` |
| datetime | `DATETIME2` |
| obligation `systemrequired`/`required` | `NOT NULL` ; sinon `NULL` |

`UniqueId` (clé fonctionnelle d'idempotence des échanges ProsPecT) est conservé avec un
index unique filtré. Les colonnes système Dataverse (`statecode`, `statuscode`, `createdon`,
`modifiedon`, `createdby`, `modifiedby`, `ownerid`) sont reprises.

## Points à confirmer

- **Précision des décimaux** : non fixée dans les sources (décimaux Dataverse, max ~1e11).
  `DECIMAL(23,10)` est un miroir sûr ; à resserrer par colonne si besoin (montants en 19,4).
- **Colonnes système** : jeu minimal repris. Ajouter `versionnumber`, `importsequencenumber`…
  seulement si le back en a besoin.
- **Pont de sortie SINAPPS** : aujourd'hui ProsPecT **lit directement Dataverse** d'après les
  drapeaux `*SINAPPS`. Ce pont n'est pas une structure de données : en SQL il doit être
  remplacé (API de push ou exposition en lecture) — à trancher avec l'équipe ProsPecT
  (cf. `../docs/integration-prospect.md`).
- **Génération** : regénérer depuis les sources via le modèle extrait (voir `modele-donnees.md`)
  si la solution Dataverse évolue.
