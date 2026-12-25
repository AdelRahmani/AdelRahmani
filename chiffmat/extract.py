#!/usr/bin/env python3
"""Lit un classeur de chiffrage (.xlsx) et en tire le modèle affiché par ChiffMAT :
feuilles, largeurs de colonnes, hauteurs de lignes, cellules fusionnées, styles,
valeurs, formules telles qu'écrites dans le fichier, et cellules de saisie.

Types de cellule (3e champ) :
  0 vide mis en forme · 1 nombre · 2 texte · 3 formule
  5 saisie vide · 6 saisie nombre (constante modifiable) · 7 saisie texte (repère « XXX », « 15 … »)
"""
import re, sys, json, colorsys
from pathlib import Path
import openpyxl
from openpyxl.styles.colors import COLOR_INDEX
from openpyxl.utils import get_column_letter, column_index_from_string, range_boundaries

REF = re.compile(r"(?:'([^']+)'|([A-Za-z0-9_]+))?!?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?")
REF_FULL = re.compile(r"(?:'([^']+)'!|([A-Za-z0-9_]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?")


def theme_colors(wb):
    """Couleurs du thème dans l'ordre d'Excel (lt1, dk1, lt2, dk2, accents…)."""
    xml = wb.loaded_theme.decode("utf-8") if isinstance(wb.loaded_theme, bytes) else (wb.loaded_theme or "")
    found = re.findall(r"<a:(dk1|lt1|dk2|lt2|accent\d|hlink|folHlink)>.*?(?:srgbClr val=\"([0-9A-F]{6})\"|lastClr=\"([0-9A-F]{6})\")", xml, re.S)
    m = {k: (a or b) for k, a, b in found}
    order = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"]
    return [m.get(k, "000000") for k in order]


def tint(hexrgb, t):
    if not t:
        return hexrgb
    r, g, b = (int(hexrgb[i:i + 2], 16) / 255 for i in (0, 2, 4))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    l = l * (1 + t) if t < 0 else l * (1 - t) + t
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return "".join(f"{round(x * 255):02X}" for x in (r, g, b))


def color(c, theme, default=None):
    if c is None:
        return default
    try:
        if c.type == "rgb" and isinstance(c.rgb, str):
            v = c.rgb[-6:]
            return None if c.rgb.startswith("00") and v == "000000" and default is None else "#" + v
        if c.type == "indexed":
            if c.indexed in (64, 65):
                return default
            return "#" + COLOR_INDEX[c.indexed][-6:]
        if c.type == "theme":
            return "#" + tint(theme[c.theme], c.tint or 0)
    except (IndexError, TypeError, ValueError):
        return default
    return default


BW = {"thin": 1, "hair": 1, "dotted": 1, "dashed": 1, "medium": 2, "mediumDashed": 2, "thick": 3, "double": 3}


def style_of(cell, theme):
    f, a, b = cell.font, cell.alignment, cell.border
    fill = color(cell.fill.fgColor, theme) if cell.fill is not None and cell.fill.fill_type == "solid" else None
    return {
        "b": 1 if f.b else 0, "i": 1 if f.i else 0, "u": 1 if f.u else 0, "sz": float(f.sz or 11),
        "c": color(f.color, theme, None), "bg": fill,
        "bl": BW.get(b.left.style, 0), "br": BW.get(b.right.style, 0), "bt": BW.get(b.top.style, 0), "bb": BW.get(b.bottom.style, 0),
        "h": a.horizontal or "", "v": a.vertical or "", "w": 1 if a.wrap_text else 0, "fmt": cell.number_format or "General",
    }


def refs_in(formula, sheet):
    """Cellules lues par une formule, sous la forme (feuille, 'A1')."""
    out = set()
    body = re.sub(r'"[^"]*"', "", formula)
    for m in REF_FULL.finditer(body):
        sh = m.group(1) or m.group(2) or sheet
        c1, r1, c2, r2 = m.group(3), int(m.group(4)), m.group(5), m.group(6)
        if c2:
            for r in range(r1, int(r2) + 1):
                for c in range(column_index_from_string(c1), column_index_from_string(c2) + 1):
                    out.add((sh, f"{get_column_letter(c)}{r}"))
        else:
            out.add((sh, f"{c1}{r1}"))
    return out


PLACEHOLDER = re.compile(r"^\s*(x{2,}|.*…\s*)$", re.I)


def extract(path):
    wb = openpyxl.load_workbook(path)
    theme = theme_colors(wb)
    styles, skey = [], {}
    sheets, referenced = [], set()
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    referenced |= refs_in(c.value[1:], ws.title)
    for ws in wb.worksheets:
        merged = [str(r) for r in ws.merged_cells.ranges]
        covered = set()
        for r in ws.merged_cells.ranges:
            c1, r1, c2, r2 = range_boundaries(str(r))
            for rr in range(r1, r2 + 1):
                for cc in range(c1, c2 + 1):
                    if (rr, cc) != (r1, c1):
                        covered.add((rr, cc))
        has_formula = any(isinstance(c.value, str) and c.value.startswith("=") for row in ws.iter_rows() for c in row)
        rows, max_col, last_row = [], 1, 1
        for row in ws.iter_rows():
            r = row[0].row
            own = re.compile(r"(?<![A-Z$])\$?[A-Z]{1,3}\$?%d(?!\d)" % r)
            data_row = any(isinstance(c.value, str) and c.value.startswith("=") and "!" not in c.value and own.search(c.value[1:]) for c in row)
            row_has_f = any(isinstance(c.value, str) and c.value.startswith("=") for c in row)
            cells = {}
            for c in row:
                if (r, c.column) in covered:
                    continue
                st = style_of(c, theme)
                v = c.value
                boxed = st["bl"] or st["br"]
                ref = (ws.title, c.coordinate) in referenced
                if v is None and not boxed and not st["bg"] and not st["bt"] and not st["bb"] and not ref:
                    continue
                key = json.dumps(st, sort_keys=True)
                if key not in skey:
                    skey[key] = len(styles)
                    styles.append(st)
                sid = skey[key]
                if isinstance(v, str) and v.startswith("="):
                    cells[c.column] = [c.column, sid, 3, v[1:]]
                elif isinstance(v, bool):
                    cells[c.column] = [c.column, sid, 1, 1 if v else 0]
                elif isinstance(v, (int, float)):
                    cells[c.column] = [c.column, sid, 6 if (ref or row_has_f) else 1, v]
                elif v is not None and not isinstance(v, str):
                    cells[c.column] = [c.column, sid, 2, str(v)]
                elif isinstance(v, str):
                    cells[c.column] = [c.column, sid, 7 if (r <= 3 and PLACEHOLDER.match(v)) else 2, v]
                else:
                    four = st["bl"] and st["br"] and st["bt"] and st["bb"]
                    is_input = ref or (data_row and boxed) or (not data_row and four and not st["bg"])
                    cells[c.column] = [c.column, sid, 5 if is_input else 0, None]
            if data_row:
                # Une saisie ne vaut que dans un bloc contigu qui porte une formule de la ligne.
                run, runs = [], []
                for col in sorted(cells):
                    if run and col != run[-1] + 1:
                        runs.append(run); run = []
                    run.append(col)
                if run:
                    runs.append(run)
                for rn in runs:
                    live = any(cells[x][2] == 3 and own.search(cells[x][3]) and "!" not in cells[x][3] for x in rn)
                    if not live:
                        for x in rn:
                            if cells[x][2] == 5 and (ws.title, f"{get_column_letter(x)}{r}") not in referenced:
                                cells[x][2] = 0
                # Désignation : la colonne juste avant chaque bloc qui commence par une saisie.
                for col in sorted(cells):
                    k = cells[col][2]
                    prev = cells.get(col - 1)
                    starts_run = k == 5 and (prev is None or prev[2] in (0,))
                    if starts_run and col > 1 and (prev is None or (prev[2] == 0 and not styles[prev[1]]["bg"])):
                        if prev is None:
                            st = style_of(ws.cell(r, col - 1), theme); key = json.dumps(st, sort_keys=True)
                            if key not in skey:
                                skey[key] = len(styles); styles.append(st)
                            cells[col - 1] = [col - 1, skey[key], 5, None]
                        else:
                            prev[2] = 5
            if cells:
                max_col = max(max_col, max(cells))
                last_row = r
                dim = ws.row_dimensions.get(r)
                rows.append([r, round(dim.height, 1) if dim is not None and dim.height else 0, 1 if dim is not None and dim.hidden else 0, [cells[k] for k in sorted(cells)]])
        # Les saisies sur une ligne sans formule ne valent que si une ligne voisine du même tableau en a :
        # on garde la règle « quatre bordures », qui couvre les grilles Dépassement et Non garantis.
        cols = []
        default_w = (ws.sheet_format.defaultColWidth or ws.sheet_format.baseColWidth or 8.43)
        dims = {}
        for key, d in ws.column_dimensions.items():
            lo, hi = d.min or column_index_from_string(key), d.max or column_index_from_string(key)
            for i in range(lo, hi + 1):
                dims[i] = d
        for i in range(1, max_col + 1):
            d = dims.get(i)
            w = d.width if d is not None and d.width else default_w
            cols.append(0 if d is not None and d.hidden else round(w * 7 + 5))
        sheets.append({"name": ws.title, "cols": cols, "rows": [x for x in rows if x[0] <= last_row], "merges": merged})
    return {"styles": styles, "sheets": sheets}


if __name__ == "__main__":
    out = {Path(p).stem: extract(p) for p in sys.argv[1:]}
    json.dump(out, sys.stdout, ensure_ascii=False)
