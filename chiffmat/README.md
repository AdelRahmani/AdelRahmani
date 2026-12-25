# ChiffMAT

ChiffMAT est une application web de chiffrage des dommages construite sur les classeurs Excel par gamme de contrat (« CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx »). L'expert saisit dans des écrans clairs ; les montants sont calculés par les formules des classeurs ; l'export produit le classeur Excel d'origine rempli.

## Utilisation

1. **Nouveau dossier** : choisir le contrat (Nature, Indispensable, Confiance, Confort, Performance, Tranquillité) et la référence.
2. Le menu de gauche reprend les rubriques du classeur : Immobilier, Mobilier, Autres préjudices garantis, Aménagements extérieurs, puis Récapitulatif, Dépassement de plafonds, Dommages non garantis.
3. Chaque tableau du classeur est une **carte** : « Bâtiments TCE · TVA 10 % », « Embellissement · TVA 20 % », « Vêtements », « Bijoux… · Plafond 20 % du capital »… On l'ouvre, on saisit la désignation, la quantité, le prix, le taux de vétusté ; une nouvelle ligne apparaît dès qu'on commence à remplir la précédente. Les colonnes calculées (valeur à neuf, vétusté, VVD, vétusté récupérable…) et les totaux en pied (sous-total HT, TVA, TTC) se mettent à jour en direct. Le taux de TVA du tableau se modifie dans son pied.
4. « Rechercher un tableau » et « Tableaux remplis » retrouvent vite un tableau ; × efface une ligne. Entrée passe à la ligne suivante.
5. En haut : acompte à régler, différés et total, lus dans la ligne « Solde ou total » du récapitulatif. Le récapitulatif reprend ses tableaux (travaux, mobilier, autres préjudices, aménagements, règlement) avec ses cases modifiables (franchise, différés).
6. **Exporter en Excel** télécharge `CHIFFRAGE DOMMAGES <référence>.xlsx` au format du modèle ; **Ouvrir un fichier Excel** reprend un classeur déjà rempli.

## Comment les écrans sont construits

Rien n'est écrit à la main pour une gamme : `schema.py` lit la structure de chaque feuille et en déduit les tableaux de saisie (lignes dont une formule ne lit que sa propre ligne), leur titre et leur rubrique (textes au-dessus), les intitulés de colonnes (en-têtes, cellules fusionnées comprises), les lignes de total et le taux de TVA. Le reste (récapitulatif, grilles, capital mobilier) est présenté en sections avec leurs en-têtes. Un nouveau modèle ou une nouvelle version d'un classeur se prend en compte en relançant le build.

## Ce qui garantit la fidélité aux classeurs

- **Le classeur est la seule source.** Le build lit chaque modèle (`extract.py`) : cellules, formules telles qu'écrites, styles, largeurs, fusions. Aucune règle de calcul n'est réécrite à la main : la vétusté récupérable plafonnée à 25 %, les plafonds, la TVA, le récapitulatif viennent des formules du fichier.
- **Le moteur évalue les formules du fichier** (`src/engine.js`) : `SUM`, `IF`, opérateurs, comparaisons, pourcentages, références entre feuilles. Ce sont les seules fonctions utilisées dans les 14 707 formules des modèles.
- **L'export repart du fichier modèle** (`src/xlsx.js`) : seules les cellules saisies et les valeurs des formules sont réécrites ; formules, mise en forme, mise en page et onglets restent ceux du modèle. Le classeur est marqué pour être recalculé à l'ouverture dans Excel.
- **Cellules de saisie** : sur les lignes de tableau (celles dont une formule lit la ligne), les cellules vides encadrées et la colonne de désignation ; les cellules vides lues par une formule (capital mobilier…) ; les constantes chiffrées (taux de TVA, franchise) ; les grilles sans formule (Dépassement de plafonds, Dommages non garantis) ; les repères « XXX » et « 15 … » en tête de la première feuille.

## Vérifications

```
python3 chiffmat/build.py            # extrait les modèles et assemble chiffmat/index.html
node chiffmat/tests/engine.test.js   # les 1 905 formules du dossier 7443 = valeurs calculées par Excel
node chiffmat/tests/schema.test.js   # tableaux de saisie, colonnes, totaux et récapitulatif déduits des 6 classeurs
node chiffmat/tests/export.test.js   # 7443 relu, réexporté, recalculé par LibreOffice = valeurs Excel
node chiffmat/tests/gammes.test.js   # 6 gammes : saisies, export, recalcul LibreOffice = calcul ChiffMAT
node chiffmat/tests/e2e.js           # parcours dans Chromium : saisie en cartes, recherche, export, ouverture, persistance
```

Les tests d'export et de gammes utilisent LibreOffice (`soffice`) comme calcul de référence indépendant.

## Modèles

Les classeurs IMH ne sont **pas versionnés** : le dépôt est public. Ils se déposent dans `chiffmat/modeles/` (ignoré par git), le dossier d'exemple dans `chiffmat/modeles/exemples/`. La page construite (`chiffmat/index.html`, `chiffmat/dist/`) embarque les modèles et n'est pas versionnée non plus. Pour ajouter ou mettre à jour une gamme, remplacer le fichier dans `modeles/` et relancer le build.
