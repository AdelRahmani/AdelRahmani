/* Parcours dans Chromium : node chiffmat/tests/e2e.js (après python3 chiffmat/build.py). */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const os = require("os");
const assert = require("assert");
const { execFileSync } = require("child_process");
const root = path.join(__dirname, "..");
const ex = path.join(root, "modeles/exemples/CHIFFRAGE DOMMAGES 7443.xlsx");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
  await page.goto("file://" + path.join(root, "index.html"));
  await page.waitForSelector(".grille");
  const fr = (s) => s.replace(/\s/g, " ");
  const kpi = async (label) => fr(await page.locator(".kpi", { hasText: label }).locator("b").innerText());

  // Saisie du dossier 7443 dans le modèle Confiance, cellule par cellule comme dans Excel
  await page.fill("#c-A1", "7443");
  const lines = [[8, "Remise en état conduit pouzzolane et conduit inox", "2726,36"], [10, "Remplacement chapeau de cheminée", "603"], [12, "Mise en peinture plafond séjour cuisine", "2561,56"]];
  for (const [r, des, pu] of lines) {
    await page.fill(`#c-A${r}`, des); await page.fill(`#c-B${r}`, "1"); await page.fill(`#c-C${r}`, pu); await page.fill(`#c-E${r}`, "25");
  }
  await page.locator("#c-E12").blur();
  assert.strictEqual(fr(await page.locator('td[data-a="D27"]').innerText()), "5890,92");
  assert.strictEqual(fr(await page.locator('td[data-a="H27"]').innerText()), "1472,73");
  assert.strictEqual(await kpi("Acompte"), "4 418,19 €");
  assert.strictEqual(await kpi("facture"), "2 061,82 €");
  assert.strictEqual(await kpi("Total"), "6 480,01 €");
  console.log("ok saisie du 7443 : mêmes montants que le classeur Excel");

  await page.click('td[data-a="H8"]');
  assert.strictEqual(await page.locator("#formule").innerText(), "=IF(E8<25%,D8*E8,D8*25%)");
  console.log("ok barre de formule");

  // Export : classeur d'origine rempli
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chiffmat-e2e-"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
  assert.strictEqual(dl.suggestedFilename(), "CHIFFRAGE DOMMAGES 7443.xlsx");
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  const tpl = path.join(root, "modeles/CHIFFRAGE DOMMAGES VIERGE CONFIANCE.xlsx");
  const res = JSON.parse(execFileSync("python3", ["-I", "-c", `
import openpyxl, json, sys
f = openpyxl.load_workbook(sys.argv[1]); v = openpyxl.load_workbook(sys.argv[1], data_only=True); t = openpyxl.load_workbook(sys.argv[2])
same = all(isinstance(c.value, str) and c.value.startswith("=") and f[ws.title][c.coordinate].value == c.value or not (isinstance(c.value, str) and c.value.startswith("=")) for ws in t.worksheets for row in ws.iter_rows() for c in row)
r = v["RECAPITULATIF CONFIANCE"]
print(json.dumps({"sheets": f.sheetnames == t.sheetnames, "formulas": same, "A1": f.worksheets[0]["A1"].value, "C8": f.worksheets[0]["C8"].value, "acompte": r["C53"].value, "differe": r["D53"].value, "fill": f.worksheets[0]["A5"].fill.fgColor.rgb == t.worksheets[0]["A5"].fill.fgColor.rgb}))
`, file, tpl]).toString());
  assert.deepStrictEqual(res, { sheets: true, formulas: true, A1: 7443, C8: 2726.36, acompte: 4418.19, differe: 2061.822, fill: true });
  console.log("ok export : mêmes onglets, formules et mise en forme que le modèle, valeurs remplies");

  // Ouverture du vrai classeur 7443
  if (fs.existsSync(ex)) {
    await page.setInputFiles("#file-xlsx", ex);
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("ouvert"));
    assert.strictEqual(await kpi("Acompte"), "4 418,19 €");
    assert.strictEqual(fr(await page.locator("#c-C8").inputValue()), "2726,36");
    console.log("ok ouverture d'un classeur Excel rempli");
  }

  // Persistance
  await page.reload(); await page.waitForSelector(".grille");
  assert.strictEqual(await page.locator("#dossier-pick option").count(), fs.existsSync(ex) ? 2 : 1);
  console.log("ok dossiers conservés après rechargement");

  // Autres gammes : chaque modèle s'ouvre et se calcule
  for (const g of ["Nature", "Tranquillité"]) {
    await page.click('[data-act="new"]');
    await page.locator("#dlg label", { hasText: g }).click();
    await page.click('#dlg button[value="ok"]');
    await page.waitForSelector(".grille");
    assert.ok((await page.locator(".onglet").count()) >= 7, g);
  }
  console.log("ok modèles Nature et Tranquillité");

  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, "débordement horizontal de " + overflow + " px");
  console.log("ok largeur téléphone");

  assert.deepStrictEqual(errors, [], "erreurs dans la page");
  await browser.close();
  console.log("parcours terminé");
})().catch((e) => { console.error(e); process.exit(1); });
