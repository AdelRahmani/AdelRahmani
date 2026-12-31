/* ============================================================================
   Quintus (Eureka Chiffrage) - schema SQL cible (miroir 1:1 du modele Dataverse)
   Dialecte : Microsoft SQL Server / Azure SQL (T-SQL)
   Genere a partir de ava_Quintus_Solution (lecture seule). Aucune donnee reelle.
   Conventions :
     - Cles primaires = GUID Dataverse conserves (UNIQUEIDENTIFIER).
     - Lookups  -> UNIQUEIDENTIFIER + FOREIGN KEY (ajoutees en fin de script).
     - Choice (picklist) -> INT + FK vers une table de reference ref_*.
     - Oui/Non Dataverse -> BIT (drapeaux *SINAPPS inclus).
     - Decimaux -> DECIMAL(precision, Accuracy) exacts, lus dans les sources.
     - NOT NULL = niveaux Dataverse systemrequired / required ; sinon NULL.
     - UniqueId conserve (idempotence ProsPecT) + index unique.
     - Cles alternatives Dataverse reproduites en index unique filtre.
     - Colonnes systeme Dataverse conservees (statecode/statuscode, audit, owner).
   FK et index uniques ajoutes a la fin (cycles Cases<->Estimates/ThirdParties ;
   aretes retour nullables, insertion puis mise a jour).
   ============================================================================ */
SET XACT_ABORT ON;
GO

/* ---------- Tables de reference (option sets) ---------- */

-- Type de beneficiaire
CREATE TABLE [ref_ava_beneficiarytypes] ([Value] INT NOT NULL CONSTRAINT [PK_ref_ava_beneficiarytypes] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_ava_beneficiarytypes] ([Value],[Name],[Label]) VALUES
  (1,N'ASSURE',N'ASSURE'),
  (2,N'RENEUR',N'RENEUR'),
  (3,N'MAIF',N'MAIF'),
  (4,N'EDP',N'EDP'),
  (5,N'ARTISAN',N'ARTISAN'),
  (6,N'CDG',N'CDG'),
  (7,N'AUTRE',N'AUTRE');
GO

-- Application garantie -> Sinapps PositionGarantie
CREATE TABLE [ref_ava_coverageapplicationstances] ([Value] INT NOT NULL CONSTRAINT [PK_ref_ava_coverageapplicationstances] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_ava_coverageapplicationstances] ([Value],[Name],[Label]) VALUES
  (1,N'SansReserve',N'SansReserve'),
  (2,N'AvecReserve',N'AvecReserve'),
  (3,N'GarantieNonApplicable',N'GarantieNonApplicable');
GO

-- Statut d'information de l'estimation
CREATE TABLE [ref_ava_estimateinformationstatuses] ([Value] INT NOT NULL CONSTRAINT [PK_ref_ava_estimateinformationstatuses] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_ava_estimateinformationstatuses] ([Value],[Name],[Label]) VALUES
  (1,N'Brouillon',N'Brouillon'),
  (2,N'Chiffrages vérifiés',N'Chiffrages vérifiés'),
  (3,N'Garanties vérifiées',N'Garanties vérifiées'),
  (4,N'Chiffrages et garanties vérifiés',N'Chiffrages et garanties vérifiés'),
  (5,N'Indemnisations vérifiées',N'Indemnisations vérifiées'),
  (6,N'Chiffrages exportés vers Excel',N'Chiffrages exportés vers Excel'),
  (7,N'Garanties exportées vers Excel',N'Garanties exportées vers Excel'),
  (8,N'Chiffrages et garanties exportés vers Excel',N'Chiffrages et garanties exportés vers Excel'),
  (9,N'Indemnisations exportées vers Excel',N'Indemnisations exportées vers Excel'),
  (10,N'Chiffrages communiqués à l''assureur',N'Chiffrages communiqués à l''assureur'),
  (11,N'Garanties communiquées à l''assureur',N'Garanties communiquées à l''assureur'),
  (12,N'Chiffrages et garanties communiqués à l''assureur',N'Chiffrages et garanties communiqués à l''assureur'),
  (13,N'Indemnisations communiquées à l''assureur',N'Indemnisations communiquées à l''assureur'),
  (14,N'Chiffrages figés',N'Chiffrages figés'),
  (15,N'Garanties figées',N'Garanties figées'),
  (16,N'Chiffrages et garanties figés',N'Chiffrages et garanties figés'),
  (17,N'Indemnisations figées',N'Indemnisations figées');
GO

-- Statut de communication
CREATE TABLE [ref_ava_informationstatuses] ([Value] INT NOT NULL CONSTRAINT [PK_ref_ava_informationstatuses] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_ava_informationstatuses] ([Value],[Name],[Label]) VALUES
  (1,N'Non communiqué',N'Non communiqué'),
  (2,N'Communiqué',N'Communiqué');
GO

-- Type de partie liee
CREATE TABLE [ref_ava_linkedpartytype] ([Value] INT NOT NULL CONSTRAINT [PK_ref_ava_linkedpartytype] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_ava_linkedpartytype] ([Value],[Name],[Label]) VALUES
  (1,N'Approved Insurer Company',N'Approved Insurer Company'),
  (2,N'Craftsperson',N'Craftsperson'),
  (3,N'Payment Delegation Company',N'Payment Delegation Company'),
  (4,N'CentreDeGestion',N'CentreDeGestion'),
  (5,N'Autre',N'Autre');
GO

-- Type de sinistre
CREATE TABLE [ref_crbbf_casetype] ([Value] INT NOT NULL CONSTRAINT [PK_ref_crbbf_casetype] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_crbbf_casetype] ([Value],[Name],[Label]) VALUES
  (1,N'DDE',N'DDE'),
  (2,N'Incendie',N'Incendie'),
  (3,N'Vol',N'Vol'),
  (4,N'Dommages électriques',N'Dommages électriques'),
  (5,N'Bris de glace',N'Bris de glace'),
  (6,N'Tempête/Neige/Grêle',N'Tempête/Neige/Grêle'),
  (7,N'Inondation',N'Inondation'),
  (8,N'Autre sinistre',N'Autre sinistre');
GO

-- Role du tiers
CREATE TABLE [ref_crbbf_thirdparties_choices] ([Value] INT NOT NULL CONSTRAINT [PK_ref_crbbf_thirdparties_choices] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_crbbf_thirdparties_choices] ([Value],[Name],[Label]) VALUES
  (1,N'Responsable',N'Responsable'),
  (2,N'Lésé',N'Lésé'),
  (3,N'Mise en cause',N'Mise en cause');
GO

-- Qualite juridique du tiers
CREATE TABLE [ref_crbbf_thirdpartytype] ([Value] INT NOT NULL CONSTRAINT [PK_ref_crbbf_thirdpartytype] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_crbbf_thirdpartytype] ([Value],[Name],[Label]) VALUES
  (1,N'Colocataire',N'Colocataire'),
  (2,N'Copropriétaire',N'Copropriétaire'),
  (3,N'Copropriétaire bailleur',N'Copropriétaire bailleur'),
  (4,N'Copropriétaire non occupant',N'Copropriétaire non occupant'),
  (5,N'Copropriétaire non occupant meublé',N'Copropriétaire non occupant meublé'),
  (6,N'Copropriétaire occupant',N'Copropriétaire occupant'),
  (7,N'Crédirentier',N'Crédirentier'),
  (8,N'Débirentier',N'Débirentier'),
  (9,N'Inconnu',N'Inconnu'),
  (10,N'Locataire',N'Locataire'),
  (11,N'Locataire agissant pour compte',N'Locataire agissant pour compte'),
  (12,N'Locataire attributaire total',N'Locataire attributaire total'),
  (13,N'Locataire en vide',N'Locataire en vide'),
  (14,N'Locataire meublé',N'Locataire meublé'),
  (15,N'Locataire non occupant',N'Locataire non occupant'),
  (16,N'Locataire occupant total',N'Locataire occupant total'),
  (17,N'Mandataire ou gérant',N'Mandataire ou gérant'),
  (18,N'Nu propriétaire',N'Nu propriétaire'),
  (19,N'Occupant sous garantie du bâtiment',N'Occupant sous garantie du bâtiment'),
  (20,N'Propriétaire',N'Propriétaire'),
  (21,N'Propriétaire bailleur',N'Propriétaire bailleur'),
  (22,N'Propriétaire indivisaire',N'Propriétaire indivisaire'),
  (23,N'Propriétaire non occupant',N'Propriétaire non occupant'),
  (24,N'Propriétaire non occupant meublé',N'Propriétaire non occupant meublé'),
  (26,N'Représentant de SCI',N'Représentant de SCI'),
  (27,N'Sans objet',N'Sans objet'),
  (28,N'Syndic de copropriété',N'Syndic de copropriété'),
  (29,N'Usufruitier',N'Usufruitier'),
  (30,N'Autre',N'Autre'),
  (31,N'Propriétaire occupant',N'Propriétaire occupant'),
  (32,N'Occupant sans garantie du bâtiment',N'Occupant sans garantie du bâtiment');
GO

-- Zone de bareme (prix)
CREATE TABLE [ref_crbbf_zone] ([Value] INT NOT NULL CONSTRAINT [PK_ref_crbbf_zone] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_crbbf_zone] ([Value],[Name],[Label]) VALUES
  (1,N'1',N'1'),
  (2,N'2',N'2'),
  (3,N'3',N'3'),
  (4,N'4',N'4'),
  (5,N'5',N'5');
GO

-- Modalite de reglement (partage Dammages/Compensations) -> Sinapps ModeIndemnisation
CREATE TABLE [ref_compensationmode] ([Value] INT NOT NULL CONSTRAINT [PK_ref_compensationmode] PRIMARY KEY, [Name] NVARCHAR(100) NULL, [Label] NVARCHAR(200) NULL);
INSERT INTO [ref_compensationmode] ([Value],[Name],[Label]) VALUES
  (1,N'IP',N'IP'),
  (2,N'REN',N'REN'),
  (3,N'AR',N'AR'),
  (4,N'DP',N'DP');
GO

/* ---------- Tables metier (20) ---------- */

CREATE TABLE [crbbf_Cases] (
  [crbbf_CasesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Cases] PRIMARY KEY,
  [ava_CaseVerification] NVARCHAR(1000) NULL,
  [ava_CoveragesProsPecTLastModifiedDate] DATETIME2 NULL,
  [ava_DamageReason] UNIQUEIDENTIFIER NULL,
  [ava_IsCaseFromOldAppVersion] BIT NULL,
  [ava_IsProsPecTInitiated] BIT NULL,
  [ava_LinkedPartiesProsPecTLastModifiedDate] DATETIME2 NULL,
  [ava_RECEnabled] BIT NULL,
  [ava_ReferenceEstimate] UNIQUEIDENTIFIER NULL,
  [ava_RiskObjectsProsPecTLastModifiedDate] DATETIME2 NULL,
  [ava_ThirdPartiesProsPecTLastModifiedDate] DATETIME2 NULL,
  [crbbf_Address] NVARCHAR(100) NULL,
  [crbbf_CaseInternalNumber] NVARCHAR(100) NULL,
  [crbbf_CaseType] INT NULL,
  [crbbf_Comments] NVARCHAR(100) NULL,
  [crbbf_Department] NVARCHAR(100) NULL,
  [crbbf_EventDate] DATETIME2 NULL,
  [crbbf_ExpertEmail] NVARCHAR(100) NOT NULL,
  [crbbf_Insured] UNIQUEIDENTIFIER NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_Status] NVARCHAR(100) NOT NULL,
  [crbbf_Zone] INT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Cases_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Estimates] (
  [crbbf_EstimatesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Estimates] PRIMARY KEY,
  [ava_CompensationPositionSINAPPS] BIT NULL,
  [ava_CoveragesStancesSINAPPS] BIT NULL,
  [ava_InformationStatus] INT NULL,
  [ava_InformationStatusDate] DATETIME2 NULL,
  [ava_IRSIBase] DECIMAL(14,2) NULL,
  [ava_StatusChangeLogs] NVARCHAR(MAX) NULL,
  [crbbf_Case] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_CompensationPosition] NVARCHAR(100) NULL,
  [crbbf_DamageEstimate] DECIMAL(16,4) NULL,
  [crbbf_ExportDate] DATETIME2 NULL,
  [crbbf_Name] NVARCHAR(100) NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_SICActive] NVARCHAR(100) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Estimates_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_RiskObjects] (
  [ava_RiskObjectsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_RiskObjects] PRIMARY KEY,
  [ava_Address] NVARCHAR(MAX) NULL,
  [ava_Case] UNIQUEIDENTIFIER NOT NULL,
  [ava_InformationStatus] BIT NULL,
  [ava_RiskType] NVARCHAR(100) NULL,
  [ava_UniqueId] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_RiskObjects_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_DamageReasons] (
  [ava_DamageReasonsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_DamageReasons] PRIMARY KEY,
  [ava_Code] NVARCHAR(850) NOT NULL,
  [ava_Designation] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_DamageReasons_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_ThirdParties] (
  [crbbf_ThirdPartiesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_ThirdParties] PRIMARY KEY,
  [ava_ProsPecTId] NVARCHAR(100) NULL,
  [crbbf_Case] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_Contract] NVARCHAR(100) NULL,
  [crbbf_Insurance] UNIQUEIDENTIFIER NULL,
  [crbbf_Name] NVARCHAR(100) NOT NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_Roles] INT NULL,
  [crbbf_ThirdPartyType] INT NULL,
  [crbbf_VATPercentage] DECIMAL(14,2) NULL,
  [crbbf_WarrantyCeiling] DECIMAL(14,2) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_ThirdParties_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_LinkedParties] (
  [ava_LinkedPartiesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_LinkedParties] PRIMARY KEY,
  [ava_FirstName] NVARCHAR(100) NULL,
  [ava_Insured] UNIQUEIDENTIFIER NOT NULL,
  [ava_LastName] NVARCHAR(100) NOT NULL,
  [ava_LinkedPartyType] INT NOT NULL,
  [ava_UniqueId] NVARCHAR(850) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_LinkedParties_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Rooms] (
  [crbbf_RoomsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Rooms] PRIMARY KEY,
  [crbbf_Case] UNIQUEIDENTIFIER NULL,
  [crbbf_Height] DECIMAL(14,2) NULL,
  [crbbf_Height2] DECIMAL(14,2) NULL,
  [crbbf_Length] DECIMAL(14,2) NULL,
  [crbbf_Name] NVARCHAR(100) NOT NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_Perimeter] DECIMAL(14,2) NULL,
  [crbbf_Perimeter2] DECIMAL(14,2) NULL,
  [crbbf_RoomType] NVARCHAR(100) NULL,
  [crbbf_Surface] DECIMAL(14,2) NULL,
  [crbbf_Width] DECIMAL(14,2) NULL,
  [crbbf_Width2] DECIMAL(14,2) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Rooms_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Surfaces] (
  [crbbf_SurfacesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Surfaces] PRIMARY KEY,
  [crbbf_DeductedSurface] DECIMAL(14,2) NULL,
  [crbbf_Height] NVARCHAR(100) NULL,
  [crbbf_Name] NVARCHAR(100) NULL,
  [crbbf_Room] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_SurfaceIndex] NVARCHAR(100) NULL,
  [crbbf_SurfaceTypeTxt] NVARCHAR(255) NOT NULL,
  [crbbf_SurfaceValue] DECIMAL(14,2) NULL,
  [crbbf_UniqueId] NVARCHAR(100) NOT NULL,
  [crbbf_Width] DECIMAL(14,2) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Surfaces_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_Calculations] (
  [ava_CalculationsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_Calculations] PRIMARY KEY,
  [ava_CalculationSINAPPS] BIT NULL,
  [ava_ClaimedAmount] DECIMAL(14,2) NULL,
  [ava_Estimate] UNIQUEIDENTIFIER NOT NULL,
  [ava_IncludedInIRSIBase] BIT NULL,
  [ava_RiskObject] UNIQUEIDENTIFIER NULL,
  [ava_TaxRegime] BIT NULL,
  [ava_ThirdParty] UNIQUEIDENTIFIER NOT NULL,
  [ava_UniqueId] NVARCHAR(850) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_Calculations_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Dammages] (
  [crbbf_DammagesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Dammages] PRIMARY KEY,
  [ava_BeneficiaryName] NVARCHAR(100) NULL,
  [ava_Brand] NVARCHAR(100) NULL,
  [ava_Calculation] UNIQUEIDENTIFIER NULL,
  [ava_ClaimedAmount] DECIMAL(14,2) NULL,
  [ava_Compensation] UNIQUEIDENTIFIER NULL,
  [ava_EquivalentBrand] NVARCHAR(100) NULL,
  [ava_EquivalentReference] NVARCHAR(100) NULL,
  [ava_IRSIAmount] DECIMAL(14,2) NULL,
  [ava_LineIdentifier] NVARCHAR(100) NULL,
  [ava_PriceNoVAT] DECIMAL(14,2) NULL,
  [ava_PriceWithObsolescence] DECIMAL(14,2) NULL,
  [ava_Reference] NVARCHAR(100) NULL,
  [ava_RiskObject] UNIQUEIDENTIFIER NULL,
  [crbbf_BenefitLevel1] NVARCHAR(100) NULL,
  [crbbf_BenefitLevel2] NVARCHAR(100) NULL,
  [crbbf_BenefitName] NVARCHAR(430) NOT NULL,
  [crbbf_CO2eq] DECIMAL(14,2) NULL,
  [crbbf_CompensationMode] INT NULL,
  [crbbf_CSRCode] NVARCHAR(500) NULL,
  [crbbf_Estimate] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_GoodDocumentaryProof] NVARCHAR(100) NULL,
  [crbbf_GoodPurchaseDate] DATETIME2 NULL,
  [crbbf_GoodStatus] NVARCHAR(100) NULL,
  [crbbf_LineIndex] NVARCHAR(100) NULL,
  [crbbf_LocalisationDetails] NVARCHAR(1000) NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_ObsolescenceAmount] DECIMAL(14,2) NULL,
  [crbbf_ObsolescencePercentage] DECIMAL(14,2) NULL,
  [crbbf_PriceWithVAT] DECIMAL(14,2) NULL,
  [crbbf_Quantity] DECIMAL(14,2) NULL,
  [crbbf_Repairer] NVARCHAR(100) NULL,
  [crbbf_Room] UNIQUEIDENTIFIER NULL,
  [crbbf_Rooms] NVARCHAR(1000) NULL,
  [crbbf_ThirdParty] UNIQUEIDENTIFIER NULL,
  [crbbf_Unit] NVARCHAR(100) NULL,
  [crbbf_UnitPriceNoVAT] DECIMAL(14,2) NULL,
  [crbbf_VATPercentage] DECIMAL(14,2) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Dammages_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_DamagesLocalisations] (
  [crbbf_DamagesLocalisationsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_DamagesLocalisations] PRIMARY KEY,
  [crbbf_Damage] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_Localisation] UNIQUEIDENTIFIER NULL,
  [crbbf_Name] NVARCHAR(100) NULL,
  [crbbf_Scope] NVARCHAR(100) NULL,
  [crbbf_Surface] UNIQUEIDENTIFIER NULL,
  [crbbf_UniqueId] NVARCHAR(100) NOT NULL,
  [crbbf_Value] DECIMAL(14,2) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_DamagesLocalisations_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_Coverages] (
  [ava_CoveragesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_Coverages] PRIMARY KEY,
  [ava_Case] UNIQUEIDENTIFIER NOT NULL,
  [ava_ComplementaryCoverageType] NVARCHAR(100) NULL,
  [ava_CoveragePrecision] NVARCHAR(100) NULL,
  [ava_CoverageType] NVARCHAR(100) NULL,
  [ava_CoveredRiskObjects] NVARCHAR(1000) NULL,
  [ava_InsurerLabel] NVARCHAR(100) NULL,
  [ava_PolicyNumber] NVARCHAR(100) NULL,
  [ava_UniqueId] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_Coverages_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_CoveragesStances] (
  [ava_CoveragesStancesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_CoveragesStances] PRIMARY KEY,
  [ava_ApplicationStance] INT NULL,
  [ava_ApplicationStanceComment] NVARCHAR(MAX) NULL,
  [ava_Coverage] UNIQUEIDENTIFIER NOT NULL,
  [ava_DamagesNotCoveredAmount] DECIMAL(14,2) NULL,
  [ava_Estimate] UNIQUEIDENTIFIER NOT NULL,
  [ava_UniqueId] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_CoveragesStances_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Beneficiaries] (
  [crbbf_BeneficiariesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Beneficiaries] PRIMARY KEY,
  [ava_BeneficiarySINAPPS] BIT NULL,
  [ava_BeneficiaryType] INT NULL,
  [ava_CoverageStance] UNIQUEIDENTIFIER NULL,
  [ava_CSRBonus] DECIMAL(14,2) NULL,
  [ava_LinkedParty] UNIQUEIDENTIFIER NULL,
  [crbbf_BeneficiaryName] NVARCHAR(100) NOT NULL,
  [crbbf_Deductible] DECIMAL(14,2) NULL,
  [crbbf_DeferredDeductible] DECIMAL(14,2) NULL,
  [crbbf_DeferredPenalization] DECIMAL(14,2) NULL,
  [crbbf_Discount] DECIMAL(14,2) NULL,
  [crbbf_Estimate] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_Guarantee] NVARCHAR(100) NULL,
  [crbbf_Penalization] DECIMAL(14,2) NULL,
  [crbbf_UniqueId] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Beneficiaries_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Compensations] (
  [crbbf_CompensationsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Compensations] PRIMARY KEY,
  [ava_CeilingOverrunAmount] DECIMAL(14,2) NULL,
  [ava_RiskObjectId] NVARCHAR(100) NULL,
  [crbbf_Beneficiary] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_BenefitLevel1] NVARCHAR(100) NULL,
  [crbbf_BenefitLevel2] NVARCHAR(100) NULL,
  [crbbf_CeilingAmount] DECIMAL(14,2) NULL,
  [crbbf_CompensationMode] INT NULL,
  [crbbf_ContractObsolescenceAmount] DECIMAL(14,2) NULL,
  [crbbf_ContractObsolescencePercentage] DECIMAL(14,2) NULL,
  [crbbf_DeferredAmount] DECIMAL(14,2) NULL,
  [crbbf_Estimate] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_ImmediateAmount] DECIMAL(14,2) NULL,
  [crbbf_Level1CeilingAmount] DECIMAL(14,2) NULL,
  [crbbf_UniqueId] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Compensations_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Benefits] (
  [crbbf_BenefitsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Benefits] PRIMARY KEY,
  [ava_DamageREC] NVARCHAR(100) NULL,
  [ava_RECFeature] NVARCHAR(100) NULL,
  [crbbf_BenefitLevel1] NVARCHAR(100) NOT NULL,
  [crbbf_BenefitLevel2] NVARCHAR(100) NULL,
  [crbbf_Newcolumn] NVARCHAR(800) NOT NULL,
  [crbbf_SynthesisLevel1] NVARCHAR(100) NULL,
  [crbbf_SynthesisLevel2] NVARCHAR(100) NULL,
  [crbbf_SynthesisLevel3] NVARCHAR(100) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Benefits_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Prices] (
  [crbbf_PricesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Prices] PRIMARY KEY,
  [crbbf_BenefitLevel1] NVARCHAR(100) NULL,
  [crbbf_BenefitLevel2] NVARCHAR(100) NULL,
  [crbbf_BenefitName] NVARCHAR(430) NOT NULL,
  [crbbf_CO2eq] DECIMAL(14,2) NULL,
  [crbbf_CSRCode] NVARCHAR(500) NULL,
  [crbbf_Insurance] UNIQUEIDENTIFIER NOT NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [crbbf_PriceZ1] DECIMAL(14,2) NOT NULL,
  [crbbf_PriceZ2] DECIMAL(14,2) NULL,
  [crbbf_PriceZ3] DECIMAL(14,2) NULL,
  [crbbf_PriceZ4] DECIMAL(14,2) NULL,
  [crbbf_PriceZ5] DECIMAL(14,2) NULL,
  [crbbf_Repairer] UNIQUEIDENTIFIER NULL,
  [crbbf_Unit] NVARCHAR(100) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Prices_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Repairers] (
  [crbbf_RepairersId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Repairers] PRIMARY KEY,
  [crbbf_Code] NVARCHAR(100) NOT NULL,
  [crbbf_DefaultInsurance] UNIQUEIDENTIFIER NULL,
  [crbbf_DepartmentsZ1] NVARCHAR(400) NULL,
  [crbbf_DepartmentsZ2] NVARCHAR(400) NULL,
  [crbbf_DepartmentsZ3] NVARCHAR(400) NULL,
  [crbbf_DepartmentsZ4] NVARCHAR(400) NULL,
  [crbbf_DepartmentsZ5] NVARCHAR(400) NULL,
  [crbbf_Description] NVARCHAR(100) NULL,
  [crbbf_Name] NVARCHAR(100) NOT NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Repairers_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [crbbf_Insurances] (
  [crbbf_InsurancesId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_crbbf_Insurances] PRIMARY KEY,
  [ava_GroupName] NVARCHAR(100) NULL,
  [ava_ProsPecTId] NVARCHAR(100) NULL,
  [crbbf_Description] NVARCHAR(100) NULL,
  [crbbf_Name] NVARCHAR(100) NOT NULL,
  [crbbf_Newcolumn] NVARCHAR(100) NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_crbbf_Insurances_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

CREATE TABLE [ava_ProsPecTCallsLogs] (
  [ava_ProsPecTCallsLogsId] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PK_ava_ProsPecTCallsLogs] PRIMARY KEY,
  [ava_Field1] NVARCHAR(MAX) NULL,
  [ava_Field2] NVARCHAR(MAX) NULL,
  [ava_Field3] NVARCHAR(MAX) NULL,
  [ava_Field4] NVARCHAR(MAX) NULL,
  [ava_Field5] NVARCHAR(MAX) NULL,
  [ava_Field6] NVARCHAR(MAX) NULL,
  [ava_Field7] NVARCHAR(MAX) NULL,
  [ava_Field8] NVARCHAR(100) NULL,
  [ava_UniqueId] NVARCHAR(850) NOT NULL,
  [statecode] INT NOT NULL CONSTRAINT [DF_ava_ProsPecTCallsLogs_statecode] DEFAULT(0),
  [statuscode] INT NULL,
  [createdon] DATETIME2 NULL,
  [modifiedon] DATETIME2 NULL,
  [createdby] UNIQUEIDENTIFIER NULL,
  [modifiedby] UNIQUEIDENTIFIER NULL,
  [ownerid] UNIQUEIDENTIFIER NULL
);
GO

/* ---------- Index unique : UniqueId (idempotence ProsPecT) ---------- */

CREATE UNIQUE INDEX [UX_crbbf_Cases_UniqueId] ON [crbbf_Cases] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Estimates_UniqueId] ON [crbbf_Estimates] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_RiskObjects_UniqueId] ON [ava_RiskObjects] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_ThirdParties_UniqueId] ON [crbbf_ThirdParties] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_LinkedParties_UniqueId] ON [ava_LinkedParties] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Rooms_UniqueId] ON [crbbf_Rooms] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Surfaces_UniqueId] ON [crbbf_Surfaces] ([crbbf_UniqueId]) WHERE [crbbf_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_Calculations_UniqueId] ON [ava_Calculations] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Dammages_UniqueId] ON [crbbf_Dammages] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_DamagesLocalisations_UniqueId] ON [crbbf_DamagesLocalisations] ([crbbf_UniqueId]) WHERE [crbbf_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_Coverages_UniqueId] ON [ava_Coverages] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_CoveragesStances_UniqueId] ON [ava_CoveragesStances] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Beneficiaries_UniqueId] ON [crbbf_Beneficiaries] ([crbbf_UniqueId]) WHERE [crbbf_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Compensations_UniqueId] ON [crbbf_Compensations] ([crbbf_UniqueId]) WHERE [crbbf_UniqueId] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Benefits_UniqueId] ON [crbbf_Benefits] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Prices_UniqueId] ON [crbbf_Prices] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Repairers_UniqueId] ON [crbbf_Repairers] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_crbbf_Insurances_UniqueId] ON [crbbf_Insurances] ([crbbf_Newcolumn]) WHERE [crbbf_Newcolumn] IS NOT NULL;
CREATE UNIQUE INDEX [UX_ava_ProsPecTCallsLogs_UniqueId] ON [ava_ProsPecTCallsLogs] ([ava_UniqueId]) WHERE [ava_UniqueId] IS NOT NULL;
GO

/* ---------- Index unique : cles alternatives Dataverse ---------- */

CREATE UNIQUE INDEX [AK_crbbf_Benefits_crbbf_Key_Lv1_Lv2] ON [crbbf_Benefits] ([crbbf_BenefitLevel1],[crbbf_BenefitLevel2]) WHERE [crbbf_BenefitLevel1] IS NOT NULL AND [crbbf_BenefitLevel2] IS NOT NULL;
CREATE UNIQUE INDEX [AK_crbbf_Prices_crbbf_PK_InsuranceRepairerBenefit] ON [crbbf_Prices] ([crbbf_BenefitName],[crbbf_Insurance],[crbbf_Repairer]) WHERE [crbbf_BenefitName] IS NOT NULL AND [crbbf_Insurance] IS NOT NULL AND [crbbf_Repairer] IS NOT NULL;
CREATE UNIQUE INDEX [AK_crbbf_Repairers_crbbf_Key_RepairerName] ON [crbbf_Repairers] ([crbbf_Name]) WHERE [crbbf_Name] IS NOT NULL;
CREATE UNIQUE INDEX [AK_crbbf_Insurances_crbbf_key_name] ON [crbbf_Insurances] ([crbbf_Name]) WHERE [crbbf_Name] IS NOT NULL;
GO

/* ---------- Cles etrangeres : lookups (relations Dataverse) ---------- */

ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_ava_Calculation] FOREIGN KEY ([ava_Calculation]) REFERENCES [ava_Calculations] ([ava_CalculationsId]);
ALTER TABLE [ava_CoveragesStances] ADD CONSTRAINT [FK_ava_CoveragesStances_ava_Coverage] FOREIGN KEY ([ava_Coverage]) REFERENCES [ava_Coverages] ([ava_CoveragesId]);
ALTER TABLE [crbbf_Beneficiaries] ADD CONSTRAINT [FK_crbbf_Beneficiaries_ava_CoverageStance] FOREIGN KEY ([ava_CoverageStance]) REFERENCES [ava_CoveragesStances] ([ava_CoveragesStancesId]);
ALTER TABLE [crbbf_Cases] ADD CONSTRAINT [FK_crbbf_Cases_ava_DamageReason] FOREIGN KEY ([ava_DamageReason]) REFERENCES [ava_DamageReasons] ([ava_DamageReasonsId]);
ALTER TABLE [crbbf_Beneficiaries] ADD CONSTRAINT [FK_crbbf_Beneficiaries_ava_LinkedParty] FOREIGN KEY ([ava_LinkedParty]) REFERENCES [ava_LinkedParties] ([ava_LinkedPartiesId]);
ALTER TABLE [ava_Calculations] ADD CONSTRAINT [FK_ava_Calculations_ava_RiskObject] FOREIGN KEY ([ava_RiskObject]) REFERENCES [ava_RiskObjects] ([ava_RiskObjectsId]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_ava_RiskObject] FOREIGN KEY ([ava_RiskObject]) REFERENCES [ava_RiskObjects] ([ava_RiskObjectsId]);
ALTER TABLE [crbbf_Compensations] ADD CONSTRAINT [FK_crbbf_Compensations_crbbf_Beneficiary] FOREIGN KEY ([crbbf_Beneficiary]) REFERENCES [crbbf_Beneficiaries] ([crbbf_BeneficiariesId]);
ALTER TABLE [ava_Coverages] ADD CONSTRAINT [FK_ava_Coverages_ava_Case] FOREIGN KEY ([ava_Case]) REFERENCES [crbbf_Cases] ([crbbf_CasesId]);
ALTER TABLE [ava_RiskObjects] ADD CONSTRAINT [FK_ava_RiskObjects_ava_Case] FOREIGN KEY ([ava_Case]) REFERENCES [crbbf_Cases] ([crbbf_CasesId]);
ALTER TABLE [crbbf_Estimates] ADD CONSTRAINT [FK_crbbf_Estimates_crbbf_Case] FOREIGN KEY ([crbbf_Case]) REFERENCES [crbbf_Cases] ([crbbf_CasesId]);
ALTER TABLE [crbbf_Rooms] ADD CONSTRAINT [FK_crbbf_Rooms_crbbf_Case] FOREIGN KEY ([crbbf_Case]) REFERENCES [crbbf_Cases] ([crbbf_CasesId]);
ALTER TABLE [crbbf_ThirdParties] ADD CONSTRAINT [FK_crbbf_ThirdParties_crbbf_Case] FOREIGN KEY ([crbbf_Case]) REFERENCES [crbbf_Cases] ([crbbf_CasesId]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_ava_Compensation] FOREIGN KEY ([ava_Compensation]) REFERENCES [crbbf_Compensations] ([crbbf_CompensationsId]);
ALTER TABLE [crbbf_DamagesLocalisations] ADD CONSTRAINT [FK_crbbf_DamagesLocalisations_crbbf_Damage] FOREIGN KEY ([crbbf_Damage]) REFERENCES [crbbf_Dammages] ([crbbf_DammagesId]);
ALTER TABLE [ava_Calculations] ADD CONSTRAINT [FK_ava_Calculations_ava_Estimate] FOREIGN KEY ([ava_Estimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [ava_CoveragesStances] ADD CONSTRAINT [FK_ava_CoveragesStances_ava_Estimate] FOREIGN KEY ([ava_Estimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [crbbf_Beneficiaries] ADD CONSTRAINT [FK_crbbf_Beneficiaries_crbbf_Estimate] FOREIGN KEY ([crbbf_Estimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [crbbf_Cases] ADD CONSTRAINT [FK_crbbf_Cases_ava_ReferenceEstimate] FOREIGN KEY ([ava_ReferenceEstimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [crbbf_Compensations] ADD CONSTRAINT [FK_crbbf_Compensations_crbbf_Estimate] FOREIGN KEY ([crbbf_Estimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_crbbf_Estimate] FOREIGN KEY ([crbbf_Estimate]) REFERENCES [crbbf_Estimates] ([crbbf_EstimatesId]);
ALTER TABLE [crbbf_Prices] ADD CONSTRAINT [FK_crbbf_Prices_crbbf_Insurance] FOREIGN KEY ([crbbf_Insurance]) REFERENCES [crbbf_Insurances] ([crbbf_InsurancesId]);
ALTER TABLE [crbbf_Repairers] ADD CONSTRAINT [FK_crbbf_Repairers_crbbf_DefaultInsurance] FOREIGN KEY ([crbbf_DefaultInsurance]) REFERENCES [crbbf_Insurances] ([crbbf_InsurancesId]);
ALTER TABLE [crbbf_ThirdParties] ADD CONSTRAINT [FK_crbbf_ThirdParties_crbbf_Insurance] FOREIGN KEY ([crbbf_Insurance]) REFERENCES [crbbf_Insurances] ([crbbf_InsurancesId]);
ALTER TABLE [crbbf_Prices] ADD CONSTRAINT [FK_crbbf_Prices_crbbf_Repairer] FOREIGN KEY ([crbbf_Repairer]) REFERENCES [crbbf_Repairers] ([crbbf_RepairersId]);
ALTER TABLE [crbbf_DamagesLocalisations] ADD CONSTRAINT [FK_crbbf_DamagesLocalisations_crbbf_Localisation] FOREIGN KEY ([crbbf_Localisation]) REFERENCES [crbbf_Rooms] ([crbbf_RoomsId]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_crbbf_Room] FOREIGN KEY ([crbbf_Room]) REFERENCES [crbbf_Rooms] ([crbbf_RoomsId]);
ALTER TABLE [crbbf_Surfaces] ADD CONSTRAINT [FK_crbbf_Surfaces_crbbf_Room] FOREIGN KEY ([crbbf_Room]) REFERENCES [crbbf_Rooms] ([crbbf_RoomsId]);
ALTER TABLE [crbbf_DamagesLocalisations] ADD CONSTRAINT [FK_crbbf_DamagesLocalisations_crbbf_Surface] FOREIGN KEY ([crbbf_Surface]) REFERENCES [crbbf_Surfaces] ([crbbf_SurfacesId]);
ALTER TABLE [ava_Calculations] ADD CONSTRAINT [FK_ava_Calculations_ava_ThirdParty] FOREIGN KEY ([ava_ThirdParty]) REFERENCES [crbbf_ThirdParties] ([crbbf_ThirdPartiesId]);
ALTER TABLE [ava_LinkedParties] ADD CONSTRAINT [FK_ava_LinkedParties_ava_Insured] FOREIGN KEY ([ava_Insured]) REFERENCES [crbbf_ThirdParties] ([crbbf_ThirdPartiesId]);
ALTER TABLE [crbbf_Cases] ADD CONSTRAINT [FK_crbbf_Cases_crbbf_Insured] FOREIGN KEY ([crbbf_Insured]) REFERENCES [crbbf_ThirdParties] ([crbbf_ThirdPartiesId]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_crbbf_ThirdParty] FOREIGN KEY ([crbbf_ThirdParty]) REFERENCES [crbbf_ThirdParties] ([crbbf_ThirdPartiesId]);
GO

/* ---------- Cles etrangeres : choix (picklist -> ref_*) ---------- */

ALTER TABLE [crbbf_Cases] ADD CONSTRAINT [FK_crbbf_Cases_crbbf_CaseType] FOREIGN KEY ([crbbf_CaseType]) REFERENCES [ref_crbbf_casetype] ([Value]);
ALTER TABLE [crbbf_Cases] ADD CONSTRAINT [FK_crbbf_Cases_crbbf_Zone] FOREIGN KEY ([crbbf_Zone]) REFERENCES [ref_crbbf_zone] ([Value]);
ALTER TABLE [crbbf_Estimates] ADD CONSTRAINT [FK_crbbf_Estimates_ava_InformationStatus] FOREIGN KEY ([ava_InformationStatus]) REFERENCES [ref_ava_estimateinformationstatuses] ([Value]);
ALTER TABLE [crbbf_ThirdParties] ADD CONSTRAINT [FK_crbbf_ThirdParties_crbbf_Roles] FOREIGN KEY ([crbbf_Roles]) REFERENCES [ref_crbbf_thirdparties_choices] ([Value]);
ALTER TABLE [crbbf_ThirdParties] ADD CONSTRAINT [FK_crbbf_ThirdParties_crbbf_ThirdPartyType] FOREIGN KEY ([crbbf_ThirdPartyType]) REFERENCES [ref_crbbf_thirdpartytype] ([Value]);
ALTER TABLE [ava_LinkedParties] ADD CONSTRAINT [FK_ava_LinkedParties_ava_LinkedPartyType] FOREIGN KEY ([ava_LinkedPartyType]) REFERENCES [ref_ava_linkedpartytype] ([Value]);
ALTER TABLE [crbbf_Dammages] ADD CONSTRAINT [FK_crbbf_Dammages_crbbf_CompensationMode] FOREIGN KEY ([crbbf_CompensationMode]) REFERENCES [ref_compensationmode] ([Value]);
ALTER TABLE [ava_CoveragesStances] ADD CONSTRAINT [FK_ava_CoveragesStances_ava_ApplicationStance] FOREIGN KEY ([ava_ApplicationStance]) REFERENCES [ref_ava_coverageapplicationstances] ([Value]);
ALTER TABLE [crbbf_Beneficiaries] ADD CONSTRAINT [FK_crbbf_Beneficiaries_ava_BeneficiaryType] FOREIGN KEY ([ava_BeneficiaryType]) REFERENCES [ref_ava_beneficiarytypes] ([Value]);
ALTER TABLE [crbbf_Compensations] ADD CONSTRAINT [FK_crbbf_Compensations_crbbf_CompensationMode] FOREIGN KEY ([crbbf_CompensationMode]) REFERENCES [ref_compensationmode] ([Value]);
GO
