#!/usr/bin/env python3
"""Assemble ChiffMAT.

Lit les classeurs vierges de chiffmat/modeles/ (« CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx »),
en tire le modèle (feuilles, formules, mise en forme, cellules de saisie) et embarque
modèles + fichiers d'origine dans la page :
  chiffmat/index.html      page autonome, à ouvrir tel quel
  chiffmat/dist/page.html  corps seul, pour la publication
  chiffmat/dist/modeles.json, dist/test-7443.json  pour les tests

Le barème IMH (PDF déposés dans modeles/baremes/) est lu par bareme.py et embarqué aussi :
l'expert retrouve un article en tapant la désignation, le prix de la zone du dossier est proposé.

Les classeurs et barèmes IMH ne sont pas versionnés (dépôt public) : ils restent dans modeles/, ignoré par git.
"""
import base64, gzip, json, sys
from pathlib import Path
import openpyxl
from extract import extract
from schema import workbook_schema
import bareme

root = Path(__file__).parent
src, mod, dist = root / "src", root / "modeles", root / "dist"
read = lambda n: (src / n).read_text(encoding="utf-8")
files = sorted(mod.glob("CHIFFRAGE DOMMAGES VIERGE *.xlsx"))
if not files:
    sys.exit("Aucun modèle dans chiffmat/modeles/ : y déposer les classeurs « CHIFFRAGE DOMMAGES VIERGE <GAMME>.xlsx ».")

ORDER = ["NATURE", "INDISPENSABLE", "CONFIANCE", "CONFORT", "PERFORMANCE", "TRANQUILLITE"]
LABEL = {"NATURE": "Nature", "INDISPENSABLE": "Indispensable", "CONFIANCE": "Confiance", "CONFORT": "Confort", "PERFORMANCE": "Performance", "TRANQUILLITE": "Tranquillité"}
models, pack = {}, {}
for f in files:
    key = f.stem.replace("CHIFFRAGE DOMMAGES VIERGE", "").strip().upper()
    m = extract(f)
    m["schema"] = workbook_schema(m)
    models[key] = {"label": LABEL.get(key, key.title()), "file": f.name, "model": m}
    pack[key] = {**models[key], "xlsx": base64.b64encode(f.read_bytes()).decode()}
keys = sorted(models, key=lambda k: ORDER.index(k) if k in ORDER else 99)
pack = {k: pack[k] for k in keys}

dist.mkdir(exist_ok=True)
(dist / "modeles.json").write_text(json.dumps({k: models[k] for k in keys}, ensure_ascii=False), encoding="utf-8")
ex = mod / "exemples" / "CHIFFRAGE DOMMAGES 7443.xlsx"
if ex.exists():
    wb = openpyxl.load_workbook(ex, data_only=True)
    cached = {ws.title: {c.coordinate: c.value for row in ws.iter_rows() for c in row if isinstance(c.value, (int, float)) and not isinstance(c.value, bool)} for ws in wb.worksheets}
    (dist / "test-7443.json").write_text(json.dumps({"model": extract(ex), "cached": cached}, ensure_ascii=False), encoding="utf-8")

pdfs = sorted(p for p in (mod / "baremes").glob("*") if p.suffix.lower() == ".pdf") if (mod / "baremes").exists() else []
bar = bareme.load([str(p) for p in pdfs]) if pdfs else {"sources": [], "zones": {}, "articles": []}
(dist / "bareme.json").write_text(json.dumps(bar, ensure_ascii=False), encoding="utf-8")
bar_blob = base64.b64encode(gzip.compress(json.dumps(bar, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9)).decode()

blob = base64.b64encode(gzip.compress(json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9)).decode()
FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Raleway:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap">'
page = "\n".join([
    "<title>ChiffMAT</title>",
    '<meta name="claude:search" content="ChiffMAT ouvre dans le navigateur les classeurs de chiffrage des dommages par gamme de contrat, avec leurs onglets, leurs cellules et leurs formules. On décrit chaque ligne, le barème IMH propose l\'article et le prix de la zone, et l\'acompte, les différés et le total se calculent. Le classeur se réexporte au format Excel d\'origine.">',
    '<meta name="claude:viewport-fit-sides" content="cover">',
    FONTS,
    "<style>\n" + read("app.css") + "</style>",
    read("body.html"),
    f'<script type="application/octet-stream" id="modeles">{blob}</script>',
    f'<script type="application/octet-stream" id="bareme">{bar_blob}</script>',
    "<script>\n" + read("engine.js") + "</script>",
    "<script>\n" + read("xlsx.js") + "</script>",
    "<script>\n" + read("app.js") + "</script>",
])
(dist / "page.html").write_text(page, encoding="utf-8")
(root / "index.html").write_text(
    '<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n</head>\n<body>\n'
    + page + "\n</body>\n</html>\n", encoding="utf-8")
print(f"{len(keys)} modèles : {', '.join(keys)} · barème : {len(bar['articles'])} articles ({', '.join(bar['sources']) or 'aucun'}) · page {len(page) // 1024} Ko")
