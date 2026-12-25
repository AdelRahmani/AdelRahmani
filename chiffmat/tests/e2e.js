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
  await page.waitForSelector(".composer");
  const fr = (s) => s.replace(/\s/g, " ").trim();
  const total = async () => fr(await page.locator(".b-total b").innerText());
  const part = async (label) => fr(await page.locator(".b-part", { hasText: label }).locator("b").innerText());
  const F = (a) => `#f-IMMOBILIER_CONFIANCE-${a}`;
  const add = async (vals) => { for (const [c, v] of Object.entries(vals)) await page.fill(`#qa-${c}`, v); await page.press(`#qa-${Object.keys(vals).pop()}`, "Enter"); };

  assert.deepStrictEqual(await page.evaluate(() => window.ChiffMAT.facetCheck()), [], "deux tableaux d'une même feuille ont les mêmes critères");
  console.log("ok chaque tableau des 6 classeurs est atteignable par une combinaison de critères unique");

  // Rien n'est affiché tant que rien n'est saisi ; la destination par défaut est Locaux d'habitation · Bâtiments TCE · Entreprise · TVA 10 %.
  assert.ok(await page.locator(".vide-etat").count());
  assert.match(fr(await page.locator(".destination").innerText()), /Bâtiments TCE · TVA 10 % · 19 lignes libres sur 19/);
  await page.fill("#ref-A1", "7443");
  const lines = [["Remise en état conduit pouzzolane et conduit inox", "2726,36"], ["Remplacement chapeau de cheminée", "603"], ["Mise en peinture plafond séjour cuisine", "2561,56"]];
  for (const [des, pu] of lines) await add({ 1: des, 2: "1", 3: pu, 5: "25" });
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), "qa-1", "le curseur revient sur la désignation");
  assert.strictEqual(await page.locator(".bloc .tag.n").first().innerText(), "3 lignes");
  assert.strictEqual(fr(await page.locator('td[data-o="D27"]').innerText()), "5890,92");
  assert.strictEqual(fr(await page.locator('td[data-o="H27"]').innerText()), "1472,73");
  assert.strictEqual(fr(await page.locator('td[data-o="D29"]').innerText()), "6480,01");
  assert.strictEqual(await part("Acompte"), "4 418,19 €");
  assert.strictEqual(await part("facture"), "2 061,82 €");
  assert.strictEqual(await total(), "6 480,01 €");
  console.log("ok trois lignes décrites puis ajoutées : rangées dans « Bâtiments TCE · TVA 10 % », montants du classeur 7443");

  // Effacer une ligne, la ressaisir sur place dans le tableau
  await page.locator('.bloc >> nth=0 >> [data-act="clear-row"][data-r="10"]').click();
  assert.strictEqual(await total(), "3 662,30 €");
  await page.locator(F("A10")).fill(lines[2][0]); await page.locator(F("B10")).fill("1"); await page.locator(F("C10")).fill("2561,56"); await page.locator(F("E10")).fill("25");
  assert.strictEqual(await total(), "6 480,01 €");
  console.log("ok effacement et ressaisie sur place");

  // Changer de critères : Embellissement · TVA 20 %, puis annuler / rétablir
  const t0 = await total();
  await page.click('.seg[data-k="ouvrage"] >> text=Embellissement');
  await page.click('.seg[data-k="tva"] >> text=TVA 20 %');
  assert.match(fr(await page.locator(".destination").innerText()), /Embellissement · TVA 20 %/);
  await add({ 1: "Peinture murs chambre", 2: "20", 3: "25", 5: "30" });
  const emb = page.locator(".bloc", { hasText: "Embellissement" }).first();
  assert.strictEqual(await emb.locator(".tag.n").innerText(), "1 ligne");
  const t1 = await total();
  await page.locator("body").click({ position: { x: 5, y: 600 } });
  await page.keyboard.press("Control+z");
  assert.strictEqual(await total(), t0);
  await page.keyboard.press("Control+y");
  assert.strictEqual(await total(), t1);
  console.log("ok critères Embellissement · TVA 20 %, annuler et rétablir");

  // Mobilier : un seul critère (la catégorie), puis Ctrl K
  await page.click('.menu-item[data-v="1"]');
  assert.strictEqual(await page.locator(".seg").count(), 0);
  assert.strictEqual(await page.locator("[data-facet=ouvrage]").inputValue(), "Vêtements");
  await add({ 10: "Manteaux", 11: "420", 12: "40" });
  assert.strictEqual(fr(await page.locator('td[data-o="N7"]').innerText()), "252,00");
  await page.keyboard.press("Control+k"); await page.keyboard.type("vins"); await page.keyboard.press("Enter");
  assert.ok(await page.locator(".bloc h3", { hasText: "Vins" }).count(), "Ctrl K ouvre le tableau des vins");
  assert.match(fr(await page.locator(".destination").innerText()), /Vins/);
  console.log("ok mobilier et recherche globale");

  // Contrôles
  await page.click('.menu-item[data-v="0"]');
  await page.locator(F("E9")).fill("150"); await page.locator(F("E9")).blur();
  assert.match(await page.locator(".b-ctl").getAttribute("class"), /err/);
  await page.click('[data-act="controles"]');
  assert.ok((await page.locator("#tiroir .controle.err").allInnerTexts()).some((t) => /hors limites/.test(t)));
  await page.locator("#tiroir .controle.err").first().click();
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), "f-IMMOBILIER_CONFIANCE-E9", "le contrôle mène à la case");
  await page.locator(F("E9")).fill("25"); await page.locator(F("E9")).blur();
  assert.doesNotMatch(await page.locator(".b-ctl").getAttribute("class"), /err/);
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
print(json.dumps({"sheets": f.sheetnames == t.sheetnames, "formulas": same, "A1": i["A1"].value, "A8": i["A8"].value, "C9": i["C9"].value, "E10": i["E10"].value, "A198": i["A198"].value, "J7": f.worksheets[1]["J7"].value, "solde": round(r["C58"].value, 2), "fill": i["A5"].fill.fgColor.rgb == t.worksheets[0]["A5"].fill.fgColor.rgb}))
`, file, tpl]).toString());
  assert.deepStrictEqual(res, { sheets: true, formulas: true, A1: 7443, A8: lines[0][0], C9: 603, E10: 0.25, A198: "Peinture murs chambre", J7: "Manteaux", solde: 4418.19 + 252 + 350, fill: true });
  console.log("ok export : modèle d'origine, formules intactes, chaque ligne dans le bon tableau (A198 = Embellissement TVA 20 %)");

  if (fs.existsSync(ex)) {
    await page.setInputFiles("#file-xlsx", ex);
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("ouvert"));
    assert.strictEqual(await part("Acompte"), "4 418,19 €");
    assert.strictEqual(await page.locator(".bloc .tag.n").first().innerText(), "3 lignes");
    console.log("ok ouverture d'un classeur Excel rempli");
  }

  await page.reload(); await page.waitForSelector(".composer");
  assert.strictEqual(await page.locator("#dossier-pick option").count(), fs.existsSync(ex) ? 2 : 1);
  console.log("ok dossiers conservés après rechargement");

  for (const g of ["Nature", "Tranquillité"]) {
    const before = await page.locator("#dossier-pick option").count();
    await page.click('[data-act="new"]');
    await page.locator("#dlg label", { hasText: g }).click();
    await page.click('#dlg button[value="ok"]');
    await page.waitForFunction((n) => document.querySelectorAll("#dossier-pick option").length === n + 1, before);
    await page.waitForSelector(".composer");
    assert.ok((await page.locator(".menu-item").count()) >= 7, g);
  }
  console.log("ok contrats Nature et Tranquillité");

  // Barème IMH : le lieu du sinistre donne la zone, la désignation propose l'article et son prix
  if (await page.evaluate(() => window.ChiffMAT.bareme.articles.length)) {
    await page.click('.menu-item[data-v="0"]');
    await page.selectOption("#dep", "75");
    assert.match(await page.locator(".dossier-carte .zone").innerText(), /zone 5/);
    await page.click("#qa-1"); await page.keyboard.type("peinture surface endommag");
    await page.waitForSelector("#suggest .sug");
    const art = await page.evaluate(() => window.ChiffMAT.searchArticles("peinture surface endommag")[0]);
    assert.ok(art && art.prix, "article trouvé");
    await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
    const pu = art.prix[4].toFixed(2).replace(".", ",");
    assert.strictEqual(await page.inputValue("#qa-3"), pu, "prix de la zone 5");
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), "qa-2", "le curseur passe à la quantité");
    assert.match(await page.locator(".composer .choisi").innerText(), new RegExp(art.code));
    await page.keyboard.type("12"); await page.keyboard.press("Enter");
    const tr = page.locator(".bloc tr.ligne", { has: page.locator(".imh") }).first();
    assert.ok(await tr.count(), "la ligne porte la marque du barème");
    const puCell = tr.locator("td.c-num input").nth(1);
    await puCell.fill(String(art.prix[4] + 10).replace(".", ",")); await puCell.blur();
    assert.ok((await page.evaluate(() => window.ChiffMAT.controls())).some((c) => /au-dessus du barème/.test(c.t)), "contrôle du prix plafond IMH");
    await page.keyboard.press("Control+k"); await page.keyboard.type("echafaudage"); await page.waitForTimeout(50);
    assert.match(await page.locator("#pal-list .palette-item").first().innerText(), /^Échafaudage[\s\S]*barème/i);
    await page.keyboard.press("Enter");
    assert.match(await page.inputValue("#qa-1"), /^Échafaudage/);
    console.log(`ok barème IMH : ${art.code} proposé à ${pu} € en zone 5, ligne marquée, prix au-dessus du barème signalé, recherche Ctrl K`);
  }

  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, "débordement horizontal de " + overflow + " px");
  console.log("ok largeur téléphone");

  assert.deepStrictEqual(errors, [], "erreurs dans la page");
  await browser.close();
  console.log("parcours terminé");
})().catch((e) => { console.error(e); process.exit(1); });
