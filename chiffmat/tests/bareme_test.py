#!/usr/bin/env python3
"""Contrôle de la lecture du barème IMH : python3 chiffmat/tests/bareme_test.py

La lecture (bareme.py, position des mots via pdfplumber) est recoupée avec un second moteur,
le texte mis en page par Poppler (pdftotext -layout) :
  - chaque code d'article présent dans le PDF est lu ;
  - les cinq prix de zone de chaque article figurent, dans l'ordre, près de son code ;
  - prix croissants ou égaux de la zone 1 à la zone 5 ;
  - la table des départements correspond ligne à ligne au tableau du PDF.
Aucun prix n'est écrit dans ce fichier : le barème reste hors du dépôt.
"""
import re, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))
import bareme  # noqa: E402

pdfs = sorted(p for p in (root / "modeles" / "baremes").glob("*") if p.suffix.lower() == ".pdf")
if not pdfs:
    print("pas de barème dans chiffmat/modeles/baremes/ : test ignoré")
    sys.exit(0)

data = bareme.load([str(p) for p in pdfs])
arts = {a["code"]: a for a in data["articles"]}
fail = []

layout = {p: subprocess.run(["pdftotext", "-layout", str(p), "-"], capture_output=True, text=True, check=True).stdout for p in pdfs}
text = "\n".join(layout.values())

# 1. Tous les codes du PDF sont lus
codes = {c for c in re.findall(r"(?<![\w-])([A-Z]{2,3}-[A-Z0-9]{3,})\b", text) if not c.endswith("TXHOR") and re.search(r"\d|[A-Z]{4}", c.split("-")[1])}
codes -= {c for c in codes if c.split("-")[0] in {"ES", "NE", "LOT", "PAS", "PUY", "VAL", "BAS"}}  # noms de départements
missing = sorted(codes - set(arts))
if missing:
    fail.append(f"codes non lus : {missing}")
print(f"ok {len(arts)} articles lus, {len(codes)} codes dans les PDF")

# 2. Les cinq prix figurent près du code, dans l'ordre
NUM = re.compile(r"(?<![\w,])\d+(?:,\d{1,2})?(?![\w,])")
val = lambda t: float(t.replace(" ", "").replace("\u202f", "").replace(",", "."))
lines = text.split("\n")
pos = {}
for k, ln in enumerate(lines):
    for c in re.findall(r"(?<![\w-])([A-Z]{2,3}-[A-Z0-9]{3,})\b", ln):
        pos.setdefault(c, []).append(k)
checked = 0
for code, a in arts.items():
    if not a["prix"]:
        continue
    want, ok = a["prix"], False
    for k in pos.get(code, []):
        for j in range(max(0, k - 8), min(len(lines), k + 9)):
            nums = [val(x) for x in NUM.findall(lines[j].replace("%", " "))]
            if any(nums[i:i + 5] == want for i in range(len(nums) - 4)) or (len(set(want)) == 1 and want[0] in nums):
                ok = True
        if ok:
            break
    checked += 1
    if not ok:
        fail.append(f"{code} : prix {a['prix']} introuvables près du code")
    if a["unite"] != "%" and any(a["prix"][i] > a["prix"][i + 1] + 1e-9 for i in range(4)):
        fail.append(f"{code} : prix non croissants {a['prix']}")
print(f"ok {checked} articles : prix retrouvés près du code par un second moteur de lecture")

# 3. Départements
dep = {}
for p, t in layout.items():
    for n, name, z in re.findall(r"(?:^|\s)(\d{1,2}) ([A-ZÀ-Ý][A-ZÀ-Ý'’.&\- ]+?)\s+([1-5])(?=\s|$)", t):
        dep.setdefault(n.zfill(2), int(z))
if len(data["zones"]) != 95:
    fail.append(f"{len(data['zones'])} départements au lieu de 95")
bad = {k: (v[1], dep.get(k)) for k, v in data["zones"].items() if dep.get(k) != v[1]}
if bad:
    fail.append(f"zones différentes : {bad}")
print(f"ok {len(data['zones'])} départements, zones identiques au tableau du PDF")

if fail:
    print("\n".join("ÉCHEC " + f for f in fail))
    sys.exit(1)
