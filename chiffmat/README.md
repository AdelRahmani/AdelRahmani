# ChiffMAT

ChiffMAT est une application web de chiffrage des dommages construite sur les classeurs Excel par gamme de contrat (« CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx »). L'expert saisit dans des écrans clairs ; les montants sont calculés par les formules des classeurs ; l'export produit le classeur Excel d'origine rempli.

## Utilisation

L'expert décrit chaque ligne ; ChiffMAT la range dans le bon tableau du classeur Excel et applique ses formules.

1. **Nouveau dossier** : choisir le contrat (Nature, Indispensable, Confiance, Confort, Performance, Tranquillité) et le lieu du sinistre (département, qui donne la zone du barème IMH). La référence se saisit en haut à gauche.
2. **Barème IMH** : en tapant la désignation (« peinture endommagée », « parquet flottant », « échafaudage »…), ChiffMAT propose les articles du barème avec leur prix HT pour la zone du dossier. ↓ puis Entrée (ou un clic) choisit l'article : l'intitulé et le PU sont remplis, la quantité vient ensuite (1 pour un forfait), et la nature du tableau suit le chapitre (embellissement ou bâtiment). La ligne garde la marque « IMH » et un contrôle signale un PU saisi au-dessus du barème de la zone. Ctrl K cherche aussi dans le barème.
3. **Ajouter une ligne** (touche `/`) : choisir avec des boutons ce que l'on chiffre (selon la rubrique : local, nature, réalisé par, TVA), taper désignation, quantité, prix, vétusté, puis Entrée. La phrase « Ira dans … » indique le tableau exact du classeur et les lignes libres. Les critères affichés viennent des titres des tableaux de chaque classeur : seuls ceux qui varient sont proposés (le mobilier n'a que la catégorie).
4. **Lignes saisies** : seuls les tableaux remplis s'affichent, avec leurs lignes modifiables sur place (dupliquer, effacer), une ligne libre et leurs totaux (sous-total HT, TVA modifiable, TTC). « Voir les autres tableaux du classeur » donne accès aux tableaux vides.
5. **Bandeau de règlement** (toujours visible) : total à régler, acompte, différé facture, différé recours, lus dans le récapitulatif du classeur. Le bouton **Contrôles** ouvre la liste des points à vérifier (ligne sans désignation, montant manquant, vétusté non saisie ou hors limites, calcul impossible, tableau complet, référence absente, franchise à 0 €) ; un clic mène à la case.
6. **Ctrl K** : aller à n'importe quel tableau, rubrique, dossier ou action. **Ctrl Z / Ctrl Y** : annuler, rétablir. **Ctrl E** : exporter. **?** : raccourcis.
7. **Exporter en Excel** télécharge `CHIFFRAGE DOMMAGES <référence>.xlsx` au format du modèle ; **Ouvrir un Excel** reprend un classeur déjà rempli. Le dossier s'enregistre tout seul dans le navigateur.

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
python3 chiffmat/tests/bareme_test.py  # barème : chaque code lu, prix recoupés avec un second moteur de lecture PDF, 95 départements
node chiffmat/tests/e2e.js           # parcours dans Chromium : critères uniques par tableau (6 classeurs), ajout guidé, contrôles, export, ouverture
```

Les tests d'export et de gammes utilisent LibreOffice (`soffice`) comme calcul de référence indépendant.

## Modèles

Les classeurs et barèmes IMH ne sont **pas versionnés** : le dépôt est public. Les classeurs se déposent dans `chiffmat/modeles/` (ignoré par git), le dossier d'exemple dans `chiffmat/modeles/exemples/`, les barèmes PDF dans `chiffmat/modeles/baremes/` (lus par `bareme.py` ; pour une nouvelle version du barème, remplacer le PDF et relancer le build). La page construite (`chiffmat/index.html`, `chiffmat/dist/`) embarque modèles et barème et n'est pas versionnée non plus.
