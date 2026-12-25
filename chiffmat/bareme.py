#!/usr/bin/env python3
"""Lit un barème IMH en PDF (« BAREME_HABITATION », « Barème Menuiserie »…) et en tire les articles :
code, chapitre, rubrique, intitulé court, description, unité, prix HT par zone (1 à 5),
ainsi que la table département → zone.

La mise en page varie d'un article à l'autre (prix sur la ligne du code ou sur une ligne voisine,
titres sur plusieurs lignes) : on travaille sur la position des mots dans la page.

Usage : python3 bareme.py BAREME.pdf [AUTRE.pdf…] > bareme.json
"""
import json, re, sys
import pdfplumber

CODE = re.compile(r"^[A-Z]{2,3}-[A-Z0-9]{2,}$")
UNITS = {"FORFAIT": "forfait", "M²": "m²", "M2": "m²", "ML": "ml", "U": "u", "UNITE": "u", "UNITÉ": "u", "ENS.": "ensemble", "ENS": "ensemble", "%": "%", "M³": "m³", "M3": "m³", "H": "h", "JOUR": "jour", "KG": "kg", "LOT": "lot", "CAISSON": "caisson", "M³/JOUR": "m³/jour", "JOURS": "jour", "PIÈCE": "pièce", "PIECE": "pièce"}
PRICE = re.compile(r"^\d{1,3}(?:[ \u202f]?\d{3})*(?:,\d{1,2})?(?:€/h|€)?$")
NOISE = re.compile(r"^(RES 6305|BARÈME$|ANNEXE TARIFAIRE)")


def num(t):
    return float(t.replace("€/h", "").replace("€", "").replace(" ", "").replace("\u202f", "").replace(",", "."))


def lines_of(page):
    words = page.extract_words(keep_blank_chars=False, use_text_flow=False, x_tolerance=1.5, y_tolerance=2)
    # Numéros de page dans les marges
    words = [w for w in words if not (re.fullmatch(r"\d{1,3}", w["text"]) and (w["x1"] < page.width * 0.08 or w["x0"] > page.width * 0.93))]
    words.sort(key=lambda w: (round(w["top"]), w["x0"]))
    rows = []
    for w in words:
        if rows and abs(rows[-1]["top"] - w["top"]) <= 4.5:
            rows[-1]["w"].append(w)
        else:
            rows.append({"top": w["top"], "w": [w]})
    for r in rows:
        r["w"].sort(key=lambda w: w["x0"])
    return rows


def is_upper(t):
    letters = [c for c in t if c.isalpha()]
    return len(letters) >= 3 and all(not c.islower() for c in letters)


def nettoyage(path, source):
    """Barème nettoyage / assèchement : prix unique pour toutes les zones, colonnes variables.
    Lu sur le texte mis en page par pdftotext (-layout) : un article par paragraphe."""
    import subprocess
    txt = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True, check=True).stdout
    out = []
    RIGHT = re.compile(r"^(FORFAIT|UNITÉ|UNITE|CAISSON|SEMAINE|SUPP\.|SUR|DEVIS|m²|m2|m3|m³|ML|U|\d{1,3}(?:[ ]?\d{3})*,\d{2})$", re.I)
    for pno, page in enumerate(txt.split("\f"), 1):
        if "BARÈME NETTOYAGE" not in page:
            continue
        lines = page.split("\n")
        segs = [[(m.start(), m.group()) for m in re.finditer(r"\S+(?: \S+)*", ln) if not re.fullmatch(r"\d{1,2}", m.group())] for ln in lines]
        starts = [c for row in segs for c, t in row if len(t) > 30 and not CODE.match(t)]
        if not starts:
            continue
        from collections import Counter
        cols = Counter(c for c in starts if c > 12)
        if not cols:
            continue
        desc_col = min(c for c, n in cols.items() if n >= max(2, cols.most_common(1)[0][1] // 3)) - 2
        right_col = min([c for row in segs for c, t in row if RIGHT.match(t) and c > desc_col + 40] or [200]) - 1
        sec, blocks, cur = "NETTOYAGE", [], []
        for row in segs + [[]]:
            if not row:
                if cur:
                    blocks.append(cur); cur = []
                continue
            first = row[0]
            if first[0] < desc_col and is_upper(first[1]) and not CODE.match(first[1]) and len(row) <= 2 and not any(RIGHT.match(t) for _, t in row):
                if cur:
                    blocks.append(cur); cur = []
                if not NOISE.match(first[1]) and "BARÈME" not in first[1] and "PRIX" not in first[1]:
                    sec = re.sub(r"\s*\(suite\)\s*$", "", first[1], flags=re.I)
                continue
            cur.append((row, sec))
        def desc_words(row):
            return " ".join(t for c, t in row if desc_col <= c < right_col).split()

        def opens(row):  # une ligne qui commence un intitulé en majuscules
            w = desc_words(row)
            big = [x for x in w[:3] if sum(ch.isalpha() for ch in x) >= 2]
            return len(big) >= 2 and all(not any(ch.islower() for ch in x) for x in w[:2])

        def all_upper(row):
            return not any(ch.islower() for x in desc_words(row) for ch in x)

        parts = []
        for b in blocks:
            cut = [0] + [k for k in range(1, len(b)) if opens(b[k][0]) and not (opens(b[k - 1][0]) and all_upper(b[k - 1][0]))]
            pieces = [b[i:j] for i, j in zip(cut, cut[1:] + [len(b)])]
            merged, carry = [], []
            for pc in pieces:
                has = any(CODE.match(t) for row, _ in pc for c, t in row)
                priced = any(c >= right_col for row, _ in pc for c, t in row)
                if has:
                    merged.append(carry + pc); carry = []
                elif not priced and all(all_upper(row) for row, _ in pc):
                    carry += pc  # intitulé commun aux articles qui suivent
                elif merged:
                    merged[-1] += pc
                else:
                    carry += pc
            for m in merged:
                ks = [k for k, (row, _) in enumerate(m) if any(CODE.match(t) for c, t in row)]
                if len(ks) == 1:
                    parts.append(m)
                    continue
                # Articles serrés : on recoupe à chaque intitulé en majuscules…
                sub, cur2 = [], []
                for item in m:
                    if cur2 and opens(item[0]) and any(CODE.match(t) for r_, _ in cur2 for c, t in r_):
                        sub.append(cur2); cur2 = []
                    cur2.append(item)
                sub.append(cur2)
                if all(sum(1 for r_, _ in x for c, t in r_ if CODE.match(t)) == 1 for x in sub):
                    parts += sub
                    continue
                # … sinon chaque ligne va au code le plus proche,
                # un intitulé commun en tête reste en tête du premier.
                own = {k: [] for k in ks}
                for k, item in enumerate(m):
                    near = min(ks, key=lambda q: (abs(q - k), q < k))
                    if k < ks[0] and all_upper(item[0]) and not any(c >= right_col for c, t in item[0]):
                        near = ks[0]
                    own[near].append(item)
                parts += [own[k] for k in ks]
        if True:
            for part in parts:
                code = next(t for row, _ in part for c, t in row if CODE.match(t))
                label = " ".join(t for row, _ in part for c, t in row if c < desc_col and not CODE.match(t))
                words = " ".join(t for row, _ in part for c, t in row if desc_col <= c < right_col).split()
                right = " ".join(t for row, _ in part for c, t in row if c >= right_col)
                vals = [num(v) for v in re.findall(r"\d{1,3}(?:[ ]?\d{3})*,\d{2}", right)]
                devis = "DEVIS" in right.upper()
                if not vals and not devis:
                    print(f"! {source} p.{pno} {code} : prix introuvable", file=sys.stderr)
                    continue
                ru = right.upper()
                unit = "semaine" if "SEMAINE" in ru else "forfait" if "FORFAIT" in ru else "caisson" if "CAISSON" in ru else "m²" if re.search(r"M²|M2", ru) else "m³" if re.search(r"M3|M³", ru) else "ml" if "ML" in ru.split() else "u"
                n = 0
                while n < len(words) and not any(c.islower() for c in words[n]):
                    n += 1
                title = " ".join(words[:n]).strip(" :,-")
                lab = re.match(r"^((?:[A-ZÀ-Ý][a-zà-ÿ]+ (?:[a-zà-ÿ]{1,3} [a-zà-ÿ]+ )?)+)(?=[A-ZÀ-Ý’']{2})", " ".join(words))
                if not title and lab:  # libellé de colonne collé au texte (« Sol DÉPOSE DE SOLS… »)
                    label = (label + " " + lab.group(1)).strip()
                    words = " ".join(words)[len(lab.group(1)):].split()
                    n = 0
                    while n < len(words) and not any(c.islower() for c in words[n]):
                        n += 1
                    title = " ".join(words[:n]).strip(" :,-")
                if not title:  # intitulé en majuscules plus loin dans le texte
                    run = re.search(r"(?:[A-ZÀ-Ý’'()/,.-]{2,}\s?){2,}", " ".join(words))
                    title = run.group().strip(" :,-(") if run else ""
                out.append({"code": code, "rubrique": "NETTOYAGE · " + part[0][1], "titre": ((label + " — ") if label else "") + (title or " ".join(words)[:60]),
                            "description": " ".join(words[n:]).strip(" :,-"), "unite": unit, "prix": [vals[0]] * 5 if vals else None, "source": source, "page": pno})
    return out


def parse(path, source):
    arts, zones, chapter = [], {}, ""
    with pdfplumber.open(path) as pdf:
        for pno, page in enumerate(pdf.pages, 1):
            rows = lines_of(page)
            text = " ".join(w["text"] for r in rows for w in r["w"])
            # Table des départements : « 75 PARIS 5 »
            if "DÉPARTEMENT" in text and "ZONE" in text:
                flat = [w["text"] for r in rows for w in r["w"]]
                for i, t in enumerate(flat):
                    if re.fullmatch(r"\d{1,2}", t) and i + 2 < len(flat) and re.search(r"[A-ZÀ-Ý]{2}", flat[i + 1]):
                        j = i + 1
                        while j < len(flat) and not re.fullmatch(r"[1-5]", flat[j]):
                            j += 1
                        if j < len(flat) and j - i <= 5 and all(re.search(r"[A-ZÀ-Ý]", x) for x in flat[i + 1:j]):
                            zones[t.zfill(2)] = [" ".join(flat[i + 1:j]).title().replace("-Et-", "-et-").replace("-De-", "-de-").replace("-D'", "-d'").replace("&", "-et-").replace("Orien.", "Orientales").replace("Atlan.", "Atlantiques").replace("Prov.", "Provence").replace("-Du-", "-du-").replace("Terr.-", "Territoire-"), int(flat[j])]
                continue
            codes = [(r, w) for r in rows for w in r["w"] if CODE.match(w["text"]) and w["x0"] < page.width * 0.25 and not w["text"].endswith("TXHOR")]
            if codes and "NETTOYAGE" in text and "PRIX" in text:
                continue  # lu par nettoyage()
            if not codes:
                for r in rows:
                    t = " ".join(w["text"] for w in r["w"])
                    if is_upper(t) and not NOISE.match(t) and len(t) > 4 and r["w"][0]["x0"] < page.width * 0.2 and "TAUX" not in t:
                        pass
                continue
            code_x = min(w["x0"] for _, w in codes)
            code_right = max(w["x1"] for _, w in codes)
            # Colonnes unité puis prix : le premier prix suit l'unité sur les lignes d'articles
            unit_w = [(r, w) for r in rows for w in r["w"] if w["text"].upper() in UNITS and w["x0"] > page.width * 0.45]
            # Une vraie case unité est suivie de prix sur sa ligne (« m² » dans un texte ne compte pas)
            def nxt(r, w):
                after = [x for x in r["w"] if x["x0"] > w["x1"]]
                return after[0]["text"] if after else ""
            real = [w for r, w in unit_w if (PRICE.match(nxt(r, w)) or nxt(r, w).upper() == "DEVIS") and not (w["text"].isalpha() and len(w["text"]) > 2 and w["text"].islower())]
            unit_left = min((w["x0"] for w in real), default=min((w["x0"] for _, w in unit_w), default=page.width * 0.6)) - 12
            firsts = []
            for r, u in unit_w:
                nx = [w for w in r["w"] if w["x0"] > u["x1"] and PRICE.match(w["text"])]
                if nx:
                    firsts.append(nx[0]["x0"])
            price_x = (min(firsts) - 3) if firsts else unit_left + 40
            desc = []  # lignes de la colonne description : (top, texte, x0)
            for r in rows:
                if r["w"][0]["x0"] < code_right and not CODE.match(r["w"][0]["text"]):
                    continue  # paragraphe pleine largeur (conditions de mise en œuvre)
                ws = [w for w in r["w"] if code_right + 2 < w["x0"] < unit_left]
                if ws:
                    desc.append((r["top"], " ".join(w["text"] for w in ws), ws[0]["x0"]))
            desc_x = min((x for _, t, x in desc if not is_upper(t)), default=code_right + 10)
            # Intertitres de chapitre : en majuscules, à gauche de la colonne description
            heads = []
            for r in rows:
                if not r["w"] or r["w"][0]["x0"] >= desc_x - 6 or CODE.match(r["w"][0]["text"]):
                    continue
                ws = [w for w in r["w"] if w["x1"] < unit_left]
                t = " ".join(w["text"] for w in ws).replace(">>", "").strip()
                if t and is_upper(t) and not NOISE.match(t) and not re.fullmatch(r"\d+", t):
                    heads.append((r["top"], t))
            # Début d'article : premier titre en majuscules qui suit une ligne de description (ou le haut de page)
            starts, prev_upper = [], False
            for top, t, x in desc:
                up = is_upper(t) and x <= desc_x + 4
                if up and not prev_upper:
                    starts.append(top)
                prev_upper = up
            for k, (r, w) in enumerate(sorted(codes, key=lambda c: c[1]["top"])):
                top = w["top"]
                s = max([st for st in starts if st <= top + 2], default=None)
                if s is None:
                    continue
                nxt = min([st for st in starts if st > top + 2], default=page.height)
                block = [(t_, txt) for t_, txt, x in desc if s - 1 <= t_ < nxt]
                title = " ".join(txt for t_, txt in block if is_upper(txt) and t_ <= top + 2)
                body = " ".join(txt for t_, txt in block if not (is_upper(txt) and t_ <= top + 2))
                zone = [ww for rr in rows if s - 1 <= rr["top"] < nxt for ww in rr["w"] if ww["x0"] >= unit_left]
                right = [ww for ww in zone if ww["x0"] >= price_x]
                unit = next((UNITS[ww["text"].upper()] for ww in zone if ww["text"].upper() in UNITS), "")
                # La ligne qui porte les cinq prix alignés (le numéro de page éventuel vient après)
                by_row = {}
                for ww in right:
                    by_row.setdefault(round(ww["top"] / 3), []).append(ww)
                devis = any(re.fullmatch(r"devis", ww["text"], re.I) for ww in zone)
                pct = [ww for ww in right if re.fullmatch(r"\d+(?:,\d+)?%", ww["text"])]
                prices = None
                for k_ in sorted(by_row):
                    vals = [ww for ww in sorted(by_row[k_], key=lambda q: q["x0"]) if PRICE.match(ww["text"])]
                    if len(vals) >= 5:
                        prices = [num(ww["text"]) for ww in vals[:5]]
                        break
                if prices is None and not devis and len(pct) >= 5:
                    prices = [num(ww["text"].rstrip("%")) for ww in pct[:5]]; unit = "%"
                if prices is None:
                    flat = [num(ww["text"]) for ww in sorted(right, key=lambda q: (round(q["top"] / 3), q["x0"])) if PRICE.match(ww["text"])]
                    prices = flat[:5] if len(flat) >= 5 else None
                if "€/h" in " ".join(ww["text"] for ww in right):
                    unit = unit or "h"
                if prices is None and not devis:
                    print(f"! {source} p.{pno} {w['text']} : prix introuvables", file=sys.stderr)
                    continue
                if devis:
                    prices, unit = None, unit if unit not in ("", "u") else "devis"
                sec = max([(t_, h) for t_, h in heads if t_ <= top], default=(0, chapter))[1]
                chapter = sec or chapter
                arts.append({"code": w["text"], "rubrique": re.sub(r"\s*\(suite\)\s*$", "", sec, flags=re.I).strip(), "titre": title.strip() or w["text"],
                             "description": re.sub(r"\s+", " ", body).strip(), "unite": unit or "u", "prix": prices, "source": source, "page": pno})
    return arts + nettoyage(path, source), zones


def chapters(path):
    """Chapitres d'après le sommaire (« 47 BARÈME EMBELLISSEMENT ») ou, à défaut, le titre de la première page."""
    import subprocess
    txt = subprocess.run(["pdftotext", "-layout", "-l", "3", path, "-"], capture_output=True, text=True, check=True).stdout
    found = sorted((int(n), t.strip()) for n, t in re.findall(r"(?m)^\s*(\d{1,3})\s+BARÈME\s+(.+?)\s*$", txt))
    if found:
        return found
    first = [l.strip() for l in txt.split("\f")[0].splitlines() if l.strip()]
    title = " ".join(first[1:3]) if first and first[0].startswith("BARÈME") else "BARÈME"
    return [(1, re.sub(r"\s+", " ", title))]


def nice(t):
    t = t.strip().capitalize()
    for a, b in (("Eclairage", "Éclairage"), ("Revetement", "Revêtement"), ("Reparation", "Réparation"), ("Immediate", "Immédiate"), ("Faience", "Faïence"), ("Platerie", "Plâtrerie"), ("Plâterie", "Plâtrerie"), ("accesoires", "accessoires")):
        t = t.replace(a, b)
    return t


def load(paths):
    allarts, zones, sources = {}, {}, []
    for p in paths:
        src = re.sub(r"\.pdf$", "", p.split("/")[-1], flags=re.I)
        arts, z = parse(p, src)
        chs = chapters(p)
        zones.update(z)
        sources.append(src)
        for a in arts:
            ch = max([c for c in chs if c[0] <= a["page"]], default=chs[0])[1]
            a["chapitre"] = nice(re.sub(r"^BARÈME\s+", "", ch))
            a["rubrique"] = nice(a["rubrique"].replace("NETTOYAGE · ", ""))
            allarts[a["code"]] = a  # le dernier fichier l'emporte (barème spécialisé plus récent)
    return {"sources": sources, "zones": zones, "articles": list(allarts.values())}


if __name__ == "__main__":
    json.dump(load(sys.argv[1:]), sys.stdout, ensure_ascii=False, indent=0)
