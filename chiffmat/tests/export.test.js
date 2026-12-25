/* Export : le dossier 7443 relu puis réexporté dans le modèle Confiance vierge doit redonner,
   après recalcul par LibreOffice, les mêmes valeurs que le classeur d'origine calculé par Excel. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const X = require("../src/xlsx.js");
const root = path.join(__dirname, "..");
const ex = path.join(root, "modeles/exemples/CHIFFRAGE DOMMAGES 7443.xlsx");
if (!fs.existsSync(ex) || !fs.existsSync(path.join(root, "dist/modeles.json"))) { console.log("Modèles absents (chiffmat/modeles/) : test ignoré"); process.exit(0); }
const packs = JSON.parse(fs.readFileSync(path.join(root, "dist/modeles.json"), "utf8"));
const models = Object.fromEntries(Object.entries(packs).map(([k, v]) => [k, v.model]));
const out = process.argv[2] || fs.mkdtempSync(path.join(require("os").tmpdir(), "chiffmat-"));

(async () => {
  const { key, inputs } = await X.importWorkbook(new Uint8Array(fs.readFileSync(ex)), models);
  assert.strictEqual(key, "CONFIANCE");
  const imm = inputs["IMMOBILIER CONFIANCE"];
  assert.strictEqual(imm.C8, 2726.36); assert.strictEqual(imm.E8, 0.25); assert.match(imm.A8, /conduit/);
  console.log(`ok import du 7443 : modèle ${key}, ${Object.values(inputs).reduce((n, o) => n + Object.keys(o).length, 0)} cellules saisies`);

  const tpl = new Uint8Array(fs.readFileSync(path.join(root, "modeles", packs[key].file)));
  const bytes = await X.exportWorkbook(tpl, models[key], inputs);
  const file = path.join(out, "export-7443.xlsx");
  fs.writeFileSync(file, bytes);
  // Recalcul indépendant par LibreOffice, puis comparaison avec les valeurs Excel du fichier d'origine.
  execFileSync("soffice", ["--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", path.join(out, "lo"), file], { stdio: "ignore", timeout: 120000 });
  const py = `
import openpyxl, json, sys
a = openpyxl.load_workbook(sys.argv[1], data_only=True)
b = openpyxl.load_workbook(sys.argv[2], data_only=True)
f = openpyxl.load_workbook(sys.argv[3])
t = openpyxl.load_workbook(sys.argv[4])
bad, n = [], 0
for ws in t.worksheets:
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("="):
                if f[ws.title][c.coordinate].value != c.value: bad.append("formule modifiée " + ws.title + "!" + c.coordinate)
                va, vb = a[ws.title][c.coordinate].value, b[ws.title][c.coordinate].value
                if isinstance(va, (int, float)):
                    n += 1
                    if not isinstance(vb, (int, float)) or abs(va - vb) > 1e-6: bad.append(f"{ws.title}!{c.coordinate}: {vb} au lieu de {va}")
print(json.dumps({"n": n, "bad": bad[:10], "nbad": len(bad), "sheets": f.sheetnames}))
`;
  const res = JSON.parse(execFileSync("python3", ["-I", "-c", py, ex, path.join(out, "lo", "export-7443.xlsx"), file, path.join(root, "modeles", packs[key].file)]).toString());
  assert.deepStrictEqual(res.bad, [], `${res.nbad} écarts`);
  console.log(`ok export : ${res.n} formules intactes et recalculées par LibreOffice comme dans le classeur Excel 7443, onglets ${res.sheets.length}`);
})().catch((e) => { console.error(e); process.exit(1); });
