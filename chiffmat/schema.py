#!/usr/bin/env python3
"""Déduit, de la structure d'une feuille, les tableaux de saisie qu'elle contient.

Un tableau = une suite de lignes de saisie (lignes dont une formule ne lit que la ligne elle-même)
sur les mêmes colonnes. Pour chaque tableau : la rubrique et le titre (textes au-dessus, dans la
première colonne), les intitulés de colonnes (en-têtes au-dessus, cellules fusionnées comprises),
les lignes de total qui suivent (SOUS TOTAL, TVA, TTC) et le taux de TVA.
Le reste de la feuille (récapitulatif, grilles) est rendu en « sections » : lignes avec intitulé,
saisies et valeurs calculées, sous les en-têtes de colonnes qui les précèdent.
"""
import re
from openpyxl.utils import get_column_letter, range_boundaries

DESIGNATION = re.compile(r"^(DESIGNATION|DÉSIGNATION)$", re.I)
TOTAL = re.compile(r"^(SOUS[ -]?TOTAL|TOTAL\b)", re.I)
REFS = re.compile(r"(?:'[^']+'!|[A-Za-z0-9_]+!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?")


def norm(t):
    return re.sub(r"\s+", " ", str(t)).strip()


def col_idx(s):
    n = 0
    for ch in s:
        n = n * 26 + ord(ch) - 64
    return n


def referenced_cells(model):
    """{(feuille, ligne, colonne)} lues par au moins une formule du classeur."""
    out = set()
    for s in model["sheets"]:
        for r, ht, hid, cells in s["rows"]:
            for c, sid, kind, v in cells:
                if kind != 3:
                    continue
                for m in re.finditer(r"(?:'([^']+)'!|([A-Za-z0-9_]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?", re.sub(r'"[^"]*"', "", v)):
                    sh = m.group(1) or m.group(2) or s["name"]
                    c1, r1 = col_idx(m.group(3)), int(m.group(4))
                    c2, r2 = (col_idx(m.group(5)), int(m.group(6))) if m.group(5) else (c1, r1)
                    for rr in range(r1, r2 + 1):
                        for cc in range(c1, c2 + 1):
                            out.add((sh, rr, cc))
    return out


def sheet_schema(sheet, refs=frozenset()):
    grid, rowset = {}, {}
    for r, ht, hid, cells in sheet["rows"]:
        rowset[r] = cells
        for c, sid, kind, v in cells:
            grid[(r, c)] = (kind, v)
    merged = {}
    for rg in sheet["merges"]:
        c1, r1, c2, r2 = range_boundaries(rg)
        for r in range(r1, r2 + 1):
            for c in range(c1, c2 + 1):
                merged[(r, c)] = (r1, c1, r2, c2)
    kind = lambda r, c: grid.get((r, c), (0, None))[0]

    def text_at(r, c):
        tl = merged.get((r, c))
        rr, cc = (tl[0], tl[1]) if tl else (r, c)
        k = grid.get((rr, cc))
        if k and k[0] == 2 and isinstance(k[1], str) and norm(k[1]):
            return norm(k[1])
        return ""

    def own(r, v):
        """Formule qui ne lit que sa propre ligne (ligne de saisie), pas un total ni une autre feuille."""
        if "!" in v:
            return False
        rows = [int(x) for x in re.findall(r"(?<![A-Z$])\$?[A-Z]{1,3}\$?(\d+)(?!\d)", v)]
        return bool(rows) and all(x == r for x in rows)

    # Colonnes où commence un tableau posé à côté d'un autre (titre répété en tête : « MONTANT DES DOMMAGES MOBILIERS »)
    starts = set()
    for r in range(1, 4):
        seen = {}
        for c in sorted(c for (rr, c) in grid if rr == r):
            k, v = grid[(r, c)]
            key = norm(v) if k == 2 and isinstance(v, str) else (f"={v}" if k == 3 else None)
            if key:
                seen.setdefault(key, []).append(c)
        for key, cs in seen.items():
            if len(cs) > 1:
                starts.update(cs[1:])
        for c in sorted(c for (rr, c) in grid if rr == r):
            k, v = grid[(r, c)]
            if k == 3 and re.fullmatch(r"\$?[A-Z]{1,3}\$?\d+", str(v)) and col_idx(re.match(r"\$?([A-Z]+)", v).group(1)) < c:
                starts.add(c)

    # 1. Lignes de saisie et leurs blocs de colonnes
    runs_by_row = {}
    for r, cells in rowset.items():
        cols = sorted(c for c, *_ in cells)
        runs, run = [], []
        for c in cols:
            if run and (c != run[-1] + 1 or c in starts):
                runs.append(run); run = []
            run.append(c)
        if run:
            runs.append(run)
        keep = []
        for rn in runs:
            if TOTAL.match(text_at(r, rn[0])):
                continue
            ks = [grid[(r, c)] for c in rn]
            if any(k == 3 and own(r, v) for k, v in ks) and any(k in (5, 6) for k, v in ks):
                keep.append((rn[0], rn[-1]))
        if keep:
            runs_by_row[r] = keep

    # 2. Regroupement en tableaux : lignes consécutives sur les mêmes colonnes ; un titre dans la colonne
    #    de désignation (catégorie, mention) ouvre un nouveau tableau.
    blocks, open_ = [], {}
    for r in sorted(runs_by_row):
        for span in runs_by_row[r]:
            b = open_.get(span[0])
            t = text_at(r, span[0])
            if b and r - b["rows"][-1] <= 1 and not (t and b["lines"]):
                b["rows"].append(r)
                b["span"] = (b["span"][0], max(b["span"][1], span[1]))
            else:
                b = {"span": span, "rows": [r], "lines": []}
                blocks.append(b); open_[span[0]] = b
            if not t:
                b["lines"].append(r)
    blocks = [b for b in blocks if len(b["lines"]) >= 2]
    blocks.sort(key=lambda b: (b["rows"][0], b["span"][0]))
    used = set()

    out = []
    for b in blocks:
        c1, c2 = b["span"]
        r0, rl = b["rows"][0], b["rows"][-1]
        lines = b["lines"]
        sub = [text_at(r, c1) for r in b["rows"] if text_at(r, c1)]
        foot_rows = []
        r = rl + 1
        while r <= rl + 5 and r in rowset and r not in runs_by_row:
            if any(kind(r, c) == 3 for c in range(c1, c2 + 1)):
                foot_rows.append(r)
            elif not any(kind(r, c) for c in range(c1, c2 + 1)):
                break
            r += 1
        foot_cols = {c for fr in foot_rows for c in range(c1, c2 + 1) if kind(fr, c) == 3}
        # Colonnes : saisies et formules des lignes
        cols = []
        for c in range(c1, c2 + 1):
            ks = [kind(r, c) for r in lines]
            n_in, n_f = sum(k in (5, 6) for k in ks), sum(k == 3 for k in ks)
            if n_in + n_f < max(2, len(lines) / 2):
                continue  # case isolée (capital mobilier, plafond…) : rendue à part
            role = "in" if n_in >= n_f else "out"
            if role == "in" and c != c1 and c in foot_cols and not any((sheet["name"], r, c) in refs for r in lines):
                continue  # colonne de résultat (ex. montants soumis à plafond), calculée sur la ligne de total
            cols.append({"c": c, "role": role})
        # En-têtes au-dessus : titre, rubrique, intitulés de colonnes
        title, group, labels, head_rows = "", "", {x["c"]: [] for x in cols}, []
        r, steps, seen, blank = r0 - 1, 0, False, 0
        while r >= 1 and steps < 10:
            steps += 1
            if any((r, c) in used for c in range(c1, c2 + 1)) or (r in runs_by_row and any(s[0] == c1 for s in runs_by_row[r])):
                break
            if any(kind(r, c) == 3 for c in range(c1, c2 + 1)) and not any(text_at(r, c) for c in range(c1, c2 + 1)):
                break
            texts = {c: text_at(r, c) for c in range(c1, c2 + 1)}
            if not any(texts.values()):
                blank += 1
                if seen:
                    break
                r -= 1
                continue
            blank = 0
            if any(kind(r, c) == 3 for c in range(c1, c2 + 1)) and TOTAL.match(" ".join(t for t in texts.values() if t)):
                break
            seen = True
            head_rows.append(r)
            used.update((r, c) for c in range(c1, c2 + 1))
            first = texts[c1]
            colset = {x["c"] for x in cols}
            others = [c for c in texts if c != c1 and texts[c] and c in colset]
            if first and not others and not title and not DESIGNATION.match(first) and kind(r, c1) == 2:
                title = first
            else:
                for x in cols:
                    t = texts.get(x["c"], "")
                    if t and t not in labels[x["c"]] and not (merged.get((r, x["c"])) and merged[(r, x["c"])][1] < c1):
                        labels[x["c"]].insert(0, t)
                if first and not DESIGNATION.match(first) and kind(r, c1) == 2:
                    group = first
            r -= 1
        if not title and sub:
            title, sub = sub[0], sub[1:]
        for x in cols:
            ls = [l for l in labels[x["c"]] if not DESIGNATION.match(l) and l not in (group, title)]
            x["label"] = " · ".join(ls[-2:]) if ls else ("Désignation" if x["c"] == c1 else "")
            if x["c"] == c1:
                x["label"] = "Désignation"
            if not x["label"]:
                x["label"] = get_column_letter(x["c"])
        # Lignes de total
        foot, tva = [], None
        for fr in foot_rows:
            hi = c2
            while (fr, hi + 1) in grid and hi < c2 + 4:
                hi += 1
            fcells = [c for c in range(c1, hi + 1) if kind(fr, c) == 3]
            label = " ".join(t for t in (text_at(fr, c) for c in range(c1, c2 + 1)) if t) or "Total"
            rate = [c for c in range(c1, c2 + 1) if kind(fr, c) == 6 and isinstance(grid[(fr, c)][1], (int, float)) and 0 < grid[(fr, c)][1] < 1]
            if rate:
                tva = grid[(fr, rate[0])][1]
            extra = {}
            for c in fcells:
                if c > c2:
                    extra[str(c)] = " · ".join(t for t in (text_at(hr, c) for hr in sorted(head_rows)) if t) or "Montant soumis à plafond"
            foot.append({"r": fr, "label": label, "rate": rate[0] if rate else None, "cells": fcells, "extra": extra})
            used.update((fr, c) for c in range(c1, c2 + 1))
        context = " ".join([title, group] + sub + [f["label"] for f in foot])
        if tva is None and re.search(r"exo|NON ASSUJETTI", context, re.I):
            tva = 0
        keep = {x["c"] for x in cols} | {c1}
        used.update((rr, c) for rr in b["rows"] for c in range(c1, c2 + 1) if c in keep or kind(rr, c) not in (3, 5, 6, 7))
        out.append({"group": group, "title": title, "sub": sub, "tva": tva, "c1": c1, "c2": c2,
                    "rows": lines, "cols": cols, "foot": foot})

    merged_out, prev = [], {}
    for b in out:
        p_ = prev.get(b["c1"])
        same_cols = p_ and [x["c"] for x in p_["cols"]][:3] == [x["c"] for x in b["cols"]][:3]
        if same_cols and not b["title"] and not b["sub"] and b["rows"][0] - (p_["foot"][-1]["r"] if p_["foot"] else p_["rows"][-1]) <= 3:
            p_["rows"] += b["rows"]; p_["foot"] += b["foot"]
            continue
        if same_cols and not p_["foot"] and b["rows"][0] - p_["rows"][-1] <= 2 and re.match(r"^[a-zà-ÿ]", b["title"] or ""):
            # Titre sur deux lignes (« Recherche de fuites… » puis « et surconsommation d'eau… ») : un seul tableau.
            p_["rows"] += b["rows"]; p_["foot"] = b["foot"]; p_["tva"] = b["tva"]
            if b["title"]:
                p_["sub"].append(b["title"])
            p_["sub"] += b["sub"]
            continue
        prev[b["c1"]] = b
        merged_out.append(b)
    out = merged_out
    # Rubrique et intitulés hérités du tableau précédent posé dans les mêmes colonnes
    last_group, last_labels = {}, {}
    for b in out:
        if re.match(r"^Plafond", b["title"], re.I) and b["group"]:
            b["sub"].insert(0, b["title"]); b["title"], b["group"] = b["group"], ""
        b["group"] = b["group"] or last_group.get(b["c1"], "")
        last_group[b["c1"]] = b["group"]
        labels = last_labels.setdefault(b["c1"], {})
        for x in b["cols"]:
            if x["label"] == get_column_letter(x["c"]) and x["c"] in labels:
                x["label"] = labels[x["c"]]
            elif x["label"] != get_column_letter(x["c"]):
                labels[x["c"]] = x["label"]

    # 3. Le reste : sections (titre, en-têtes de colonnes, lignes avec intitulé, saisies et valeurs)
    sections, cur, pend_title, pend_heads = [], None, "", {}
    header_ref = re.compile(r"^'?[^!]*'?!\$?A\$?[12]$")
    for r in sorted(rowset):
        cells = [x for x in rowset[r] if (r, x[0]) not in used]
        if len(cells) < len(rowset[r]) and not any(k in (3, 5, 6, 7) for c, s, k, v in cells):
            cur = None
            continue
        ins = [c for c, s, k, v in cells if k in (5, 6, 7)]
        outs = [c for c, s, k, v in cells if k == 3 and not header_ref.match(str(v))]
        texts = [(c, text_at(r, c)) for c, s, k, v in cells if k == 2 and text_at(r, c)]
        if ins or outs:
            if cur is None:
                cur = {"title": pend_title, "heads": dict(pend_heads), "rows": []}
                sections.append(cur)
                pend_title, pend_heads = "", {}
            first_val = min(ins + outs)
            label = " ".join(t for c, t in texts if c < first_val)
            cur["rows"].append({"r": r, "label": label, "cells": sorted(set(ins + outs))})
            continue
        if cur is not None:
            cur = None
        if not texts:
            continue
        if len(texts) == 1 and not pend_heads:
            pend_title = texts[0][1]
        else:
            for c, t in texts:
                pend_heads[c] = (pend_heads.get(c, "") + " " + t).strip()
    for sec in sections:
        sec["rows"] = [x for x in sec["rows"] if x["label"] or len(x["cells"]) > 1]
        if sec["rows"]:
            first = min(min(x["cells"]) for x in sec["rows"])
            for c in [c for c in sec["heads"] if c < first]:
                if not sec["title"]:
                    sec["title"] = sec["heads"][c]
                del sec["heads"][c]
    sections = [s for s in sections if s["rows"]]
    for s in sections:
        s["heads"] = {str(k): v for k, v in s["heads"].items()}
    return {"blocks": out, "sections": sections}


def workbook_schema(model):
    refs = referenced_cells(model)
    return [sheet_schema(s, refs) for s in model["sheets"]]
