# ChiffMAT

ChiffMAT est une application web de chiffrage des dommages construite sur les classeurs Excel par gamme de contrat (« CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx »). L'expert saisit dans des écrans clairs ; les montants sont calculés par les formules des classeurs ; l'export produit le classeur Excel d'origine rempli.

## Utilisation

Un poste de travail en trois colonnes : les rubriques à gauche, la saisie au centre, la synthèse à droite.

1. **Nouveau dossier** : choisir le contrat (Nature, Indispensable, Confiance, Confort, Performance, Tranquillité) et la référence.
2. **Saisie rapide** (en haut de chaque rubrique, touche `/`) : choisir le tableau de destination une fois (« Bâtiments TCE · TVA 10 % », « Embellissement · TVA 20 % », « Vêtements »…), taper désignation, quantité, prix, taux de vétusté, puis Entrée. La ligne va dans le premier emplacement libre de ce tableau du classeur, le curseur revient sur la désignation pour la suivante. Les désignations déjà saisies sont proposées.
3. **Cartes de tableau** : chaque tableau du classeur, avec sa TVA, son nombre de lignes et son total TTC. Ouvert, il montre ses lignes (modifiables sur place, dupliquer, effacer), une ligne libre et ses totaux (sous-total HT, TVA modifiable, TTC).
4. **Synthèse** (à droite, toujours visible) : référence du dossier, règlement (acompte, différés, total, lus dans le récapitulatif du classeur), total par rubrique, et **contrôles** : ligne sans désignation, quantité ou prix manquant, vétusté non saisie ou hors limites, calcul impossible, tableau complet, référence absente, franchise à 0 €. Un clic sur un contrôle ouvre la ligne concernée.
5. **Ctrl K** : aller à n'importe quel tableau, rubrique, dossier ou action. **Ctrl Z / Ctrl Y** : annuler, rétablir (aussi depuis le message après un ajout ou un effacement). **Ctrl E** : exporter. **?** : tous les raccourcis.
6. **Exporter en Excel** télécharge `CHIFFRAGE DOMMAGES <référence>.xlsx` au format du modèle ; **Ouvrir un Excel** reprend un classeur déjà rempli. Le dossier s'enregistre tout seul dans le navigateur.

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
