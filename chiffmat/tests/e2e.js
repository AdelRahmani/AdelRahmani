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
  await page.waitForSelector(".bloc");
  const fr = (s) => s.replace(/\s/g, " ").trim();
  const kpi = async (label) => fr(await (/^Total/.test(label) ? page.locator(".total-net b") : page.locator(".reglement button", { hasText: label }).locator("b")).innerText());
  const F = (a) => `#f-IMMOBILIER_CONFIANCE-${a}`;

  // Le premier tableau est « Bâtiments TCE », TVA 10 % ; on l'ouvre et on saisit les lignes du dossier 7443.
  const first = page.locator(".bloc").first();
  assert.match(await first.locator("h3").innerText(), /Bâtiments TCE/);
  assert.match(await first.locator(".tag.tva").innerText(), /TVA 10 %/);
  await first.locator(".bloc-tete").click();
  await page.fill("#ref-A1", "7443");
  const lines = [["Remise en état conduit pouzzolane et conduit inox", "2726,36"], ["Remplacement chapeau de cheminée", "603"], ["Mise en peinture plafond séjour cuisine", "2561,56"]];
  for (const [k, [des, pu]] of lines.entries()) {
    const r = 8 + k;
    await page.locator(F(`A${r}`)).fill(des); await page.locator(F(`B${r}`)).fill("1"); await page.locator(F(`C${r}`)).fill(pu); await page.locator(F(`E${r}`)).fill("25");
  }
  await page.locator(F("E10")).blur();
  assert.strictEqual(await page.locator(".bloc").first().locator(".tag.n").innerText(), "3 lignes");
  assert.strictEqual(fr(await page.locator('td[data-o="D27"]').innerText()), "5890,92");
  assert.strictEqual(fr(await page.locator('td[data-o="H27"]').innerText()), "1472,73");
  assert.strictEqual(fr(await page.locator('td[data-o="D29"]').innerText()), "6480,01");
  assert.ok(await page.locator(F("A11")).count(), "une ligne vide est proposée après la dernière saisie");
  assert.strictEqual(await kpi("Acompte"), "4 418,19 €");
  assert.strictEqual(await kpi("facture"), "2 061,82 €");
  assert.strictEqual(await kpi("Total"), "6 480,01 €");
  console.log("ok saisie du 7443 dans le tableau « Bâtiments TCE » : mêmes montants que le classeur Excel");

  // Effacer une ligne puis la ressaisir
  await page.locator('.bloc >> nth=0 >> [data-act="clear-row"][data-r="10"]').click();
  assert.strictEqual(await kpi("Total"), "3 662,30 €");
  await page.locator(F("A10")).fill(lines[2][0]); await page.locator(F("B10")).fill("1"); await page.locator(F("C10")).fill("2561,56"); await page.locator(F("E10")).fill("25");
  assert.strictEqual(await kpi("Total"), "6 480,01 €");
  console.log("ok effacement et ressaisie d'une ligne");

  // Recherche d'un tableau
  await page.fill("#filtre", "embellissement");
  const visibles = await page.locator(".bloc:not([hidden]) h3").allInnerTexts();
  assert.ok(visibles.length >= 3 && visibles.every((t) => /Embellissement/i.test(t)), visibles.join(" | "));
  await page.fill("#filtre", "");
  console.log("ok recherche de tableau");

  // Mobilier : catégorie « Vêtements », valeur et taux de vétusté
  await page.click('.menu-item[data-v="1"]');
  const vet = page.locator(".bloc", { hasText: "Vêtements" }).first();
  await vet.locator(".bloc-tete").click();
  await page.fill("#f-MOBILIER_CONFIANCE-J7", "Manteaux"); await page.fill("#f-MOBILIER_CONFIANCE-K7", "420"); await page.fill("#f-MOBILIER_CONFIANCE-L7", "40");
  assert.strictEqual(fr(await page.locator('td[data-o="N7"]').innerText()), "252,00");
  console.log("ok saisie mobilier");

  // Saisie rapide vers un autre tableau, annuler / rétablir, recherche globale, contrôles
  await page.click('.menu-item[data-v="0"]');
  const dest = await page.locator("#qa-dest option", { hasText: "Embellissement · TVA 20 %" }).first().getAttribute("value");
  await page.selectOption("#qa-dest", dest);
  const total0 = await kpi("Total");
  await page.fill('[data-qa="1"]', "Peinture murs chambre"); await page.fill('[data-qa="2"]', "20"); await page.fill('[data-qa="3"]', "25"); await page.fill('[data-qa="5"]', "30");
  await page.press('[data-qa="5"]', "Enter");
  const emb = page.locator(`.bloc[data-id="${dest}"]`);
  assert.strictEqual(await emb.locator(".tag.n").innerText(), "1 ligne");
  assert.strictEqual(await page.locator('[data-qa="1"]').evaluate((el) => document.activeElement === el && el.value === ""), true, "le curseur revient sur la désignation");
  const total1 = await kpi("Total");
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("Control+z");
  assert.strictEqual(await emb.locator(".tag").last().innerText(), "Vide");
  assert.strictEqual(await kpi("Total"), total0);
  await page.keyboard.press("Control+y");
  assert.strictEqual(await kpi("Total"), total1);
  console.log("ok saisie rapide vers « Embellissement · TVA 20 % », annuler et rétablir");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("vins");
  await page.keyboard.press("Enter");
  await page.waitForSelector('.menu-item.on >> text=Mobilier');
  assert.ok(await page.locator(".bloc.ouvert h3", { hasText: "Vins" }).count(), "la palette ouvre le tableau des vins");
  console.log("ok recherche globale (Ctrl K)");
  const ctl = await page.locator(".controle").allInnerTexts();
  assert.ok(!ctl.some((t) => /Référence du dossier/.test(t)), "référence saisie : plus d'alerte");
  await page.click('.menu-item[data-v="0"]');
  await page.locator(F("E9")).fill("150");
  await page.locator(F("E9")).blur();
  assert.ok((await page.locator(".controle.err").allInnerTexts()).some((t) => /hors limites/.test(t)), "taux de vétusté > 100 % signalé");
  await page.keyboard.press("Control+z");
  assert.strictEqual(await page.locator(".controle.err").count(), 0);
  console.log("ok contrôles");

  // Export : le classeur d'origine rempli
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chiffmat-e2e-"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
  assert.strictEqual(dl.suggestedFilename(), "CHIFFRAGE DOMMAGES 7443.xlsx");
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  const tpl = path.join(root, "modeles/CHIFFRAGE DOMMAGES VIERGE CONFIANCE.xlsx");
  const res = JSON.parse(execFileSync("python3", ["-I", "-c", `
import openpyxl, json, sys
f = openpyxl.load_workbook(sys.argv[1]); v = openpyxl.load_workbook(sys.argv[1], data_only=True); t = openpyxl.load_workbook(sys.argv[2])
same = all(f[ws.title][c.coordinate].value == c.value for ws in t.worksheets for row in ws.iter_rows() for c in row if isinstance(c.value, str) and c.value.startswith("="))
r = v["RECAPITULATIF CONFIANCE"]; i = f.worksheets[0]
print(json.dumps({"sheets": f.sheetnames == t.sheetnames, "formulas": same, "A1": i["A1"].value, "A8": i["A8"].value, "C9": i["C9"].value, "E10": i["E10"].value, "J7": f.worksheets[1]["J7"].value, "acompte": round(r["C58"].value, 2), "fill": i["A5"].fill.fgColor.rgb == t.worksheets[0]["A5"].fill.fgColor.rgb}))
`, file, tpl]).toString());
  assert.deepStrictEqual(res, { sheets: true, formulas: true, A1: 7443, A8: lines[0][0], C9: 603, E10: 0.25, J7: "Manteaux", acompte: 4418.19 + 252 + 350, fill: true });
  console.log("ok export : mêmes onglets, formules et mise en forme que le modèle, saisies aux bonnes cellules");

  // Ouverture du vrai classeur 7443
  if (fs.existsSync(ex)) {
    await page.setInputFiles("#file-xlsx", ex);
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("ouvert"));
    assert.strictEqual(await kpi("Acompte"), "4 418,19 €");
    assert.strictEqual(await page.locator(".bloc").first().locator(".tag.n").innerText(), "3 lignes");
    console.log("ok ouverture d'un classeur Excel rempli");
  }

  await page.reload(); await page.waitForSelector(".bloc");
  assert.strictEqual(await page.locator("#dossier-pick option").count(), fs.existsSync(ex) ? 2 : 1);
  console.log("ok dossiers conservés après rechargement");

  for (const g of ["Nature", "Tranquillité"]) {
    await page.click('[data-act="new"]');
    await page.locator("#dlg label", { hasText: g }).click();
    await page.click('#dlg button[value="ok"]');
    await page.waitForSelector(".bloc");
    assert.ok((await page.locator(".menu-item").count()) >= 7, g);
  }
  console.log("ok contrats Nature et Tranquillité");

  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, "débordement horizontal de " + overflow + " px");
  console.log("ok largeur téléphone");

  assert.deepStrictEqual(errors, [], "erreurs dans la page");
  await browser.close();
  console.log("parcours terminé");
})().catch((e) => { console.error(e); process.exit(1); });
