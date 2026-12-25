# ChiffMAT

ChiffMAT ouvre les classeurs de chiffrage des dommages (« CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx ») dans le navigateur, tels qu'ils sont : mêmes onglets, mêmes tableaux, mêmes cellules, mêmes formules, même mise en forme. L'expert saisit dans les cellules prévues, les totaux se calculent avec les formules du classeur, et l'export produit le classeur Excel d'origine rempli.

## Utilisation

1. **Nouveau dossier** : choisir la gamme (Nature, Indispensable, Confiance, Confort, Performance, Tranquillité) et, si on veut, la référence (cellule A1).
2. Saisir dans les cellules en couleur, comme dans Excel : désignation, quantité, prix unitaire, taux de vétusté… Entrée passe à la ligne suivante, Tab à la cellule suivante. Un taux se saisit « 25 » ou « 25 % ».
3. Cliquer une cellule calculée affiche sa formule dans la barre `fx`. « Aller à un tableau » saute aux blocs de la feuille (BATIMENTS TCE, EMBELLISSEMENT, DEPENDANCES…, avec leur taux de TVA).
4. **Exporter en Excel** : télécharge `CHIFFRAGE DOMMAGES <référence>.xlsx`, au format du modèle.
5. **Ouvrir un fichier Excel** : reprend un classeur déjà rempli (par exemple un dossier commencé dans Excel) pour continuer la saisie.

En haut, l'acompte, les différés et le total sont lus dans la ligne « Solde ou total » de la feuille récapitulatif. Les dossiers restent enregistrés dans le navigateur.

## Ce qui garantit la fidélité aux classeurs

- **Le classeur est la seule source.** Le build lit chaque modèle (`extract.py`) : cellules, formules telles qu'écrites, styles, largeurs, fusions. Aucune règle de calcul n'est réécrite à la main : la vétusté récupérable plafonnée à 25 %, les plafonds, la TVA, le récapitulatif viennent des formules du fichier.
- **Le moteur évalue les formules du fichier** (`src/engine.js`) : `SUM`, `IF`, opérateurs, comparaisons, pourcentages, références entre feuilles. Ce sont les seules fonctions utilisées dans les 14 707 formules des modèles.
- **L'export repart du fichier modèle** (`src/xlsx.js`) : seules les cellules saisies et les valeurs des formules sont réécrites ; formules, mise en forme, mise en page et onglets restent ceux du modèle. Le classeur est marqué pour être recalculé à l'ouverture dans Excel.
- **Cellules de saisie** : sur les lignes de tableau (celles dont une formule lit la ligne), les cellules vides encadrées et la colonne de désignation ; les cellules vides lues par une formule (capital mobilier…) ; les constantes chiffrées (taux de TVA, franchise) ; les grilles sans formule (Dépassement de plafonds, Dommages non garantis) ; les repères « XXX » et « 15 … » en tête de la première feuille.

## Vérifications

```
python3 chiffmat/build.py            # extrait les modèles et assemble chiffmat/index.html
node chiffmat/tests/engine.test.js   # les 1 905 formules du dossier 7443 = valeurs calculées par Excel
node chiffmat/tests/export.test.js   # 7443 relu, réexporté, recalculé par LibreOffice = valeurs Excel
node chiffmat/tests/gammes.test.js   # 6 gammes : saisies, export, recalcul LibreOffice = calcul ChiffMAT
node chiffmat/tests/e2e.js           # parcours dans Chromium : saisie, export, ouverture, persistance
```

Les tests d'export et de gammes utilisent LibreOffice (`soffice`) comme calcul de référence indépendant.

## Modèles

Les classeurs IMH ne sont **pas versionnés** : le dépôt est public. Ils se déposent dans `chiffmat/modeles/` (ignoré par git), le dossier d'exemple dans `chiffmat/modeles/exemples/`. La page construite (`chiffmat/index.html`, `chiffmat/dist/`) embarque les modèles et n'est pas versionnée non plus. Pour ajouter ou mettre à jour une gamme, remplacer le fichier dans `modeles/` et relancer le build.
