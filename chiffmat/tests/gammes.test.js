/* Pour chacune des six gammes : saisies dans chaque feuille, export, recalcul par LibreOffice,
   puis comparaison de chaque formule avec la valeur calculée par ChiffMAT. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const E = require("../src/engine.js");
const X = require("../src/xlsx.js");
const root = path.join(__dirname, "..");
if (!fs.existsSync(path.join(root, "dist/modeles.json"))) { console.log("Modèles absents : test ignoré"); process.exit(0); }
const packs = JSON.parse(fs.readFileSync(path.join(root, "dist/modeles.json"), "utf8"));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "chiffmat-gammes-"));

(async () => {
  for (const [key, p] of Object.entries(packs)) {
    const m = p.model, inputs = {};
    // Une saisie chiffrée sur chaque ligne de saisie sur deux, dans toutes les feuilles.
    let seed = 1;
    for (const s of m.sheets) for (const [r, , , cells] of s.rows) {
      if (r % 2) continue;
      for (const [c, sid, kind] of cells) {
        if (kind !== 5) continue;
        const fmt = m.styles[sid].fmt, v = /%/.test(fmt) ? (seed % 9) / 10 : c === 1 ? `Ligne ${r}` : 10 + (seed % 37) * 3.25;
        (inputs[s.name] = inputs[s.name] || {})[E.colName(c) + r] = v; seed++;
      }
    }
    const book = new E.Book(m, inputs);
    const bytes = await X.exportWorkbook(new Uint8Array(fs.readFileSync(path.join(root, "modeles", p.file))), m, inputs);
    const file = path.join(out, `${key}.xlsx`); fs.writeFileSync(file, bytes);
    execFileSync("soffice", ["--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", path.join(out, "lo"), file], { stdio: "ignore", timeout: 120000 });
    const lo = JSON.parse(execFileSync("python3", ["-I", "-c", `
import openpyxl, json, sys
wb = openpyxl.load_workbook(sys.argv[1], data_only=True)
print(json.dumps({ws.title: {c.coordinate: c.value for row in ws.iter_rows() for c in row if isinstance(c.value, (int, float))} for ws in wb.worksheets}))
`, path.join(out, "lo", `${key}.xlsx`)], { maxBuffer: 1 << 26 }).toString());
    let n = 0; const bad = [];
    for (const s of m.sheets) for (const [r, , , cells] of s.rows) for (const [c, , kind] of cells) {
      if (kind !== 3) continue;
      const a = E.colName(c) + r, mine = book.get(s.name, a), ref = (lo[s.name] || {})[a];
      if (typeof mine !== "number") continue;
      n++;
      if (typeof ref !== "number" || Math.abs(mine - ref) > 1e-6 * Math.max(1, Math.abs(ref))) bad.push(`${s.name}!${a}: ${mine} / LibreOffice ${ref}`);
    }
    assert.deepStrictEqual(bad.slice(0, 5), [], `${key} : ${bad.length} écarts`);
    console.log(`ok ${p.label.padEnd(13)} ${String(n).padStart(5)} formules identiques à LibreOffice, ${Object.values(inputs).reduce((k, o) => k + Object.keys(o).length, 0)} saisies`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
