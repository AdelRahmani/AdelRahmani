/* Structure déduite des classeurs : tableaux de saisie, colonnes nommées, totaux, récapitulatif. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "../dist/modeles.json");
if (!fs.existsSync(file)) { console.log("Modèles absents : test ignoré"); process.exit(0); }
const packs = JSON.parse(fs.readFileSync(file, "utf8"));
for (const [key, p] of Object.entries(packs)) {
  const { sheets, schema } = p.model, by = (re) => schema[sheets.findIndex((s) => re.test(s.name))];
  const immo = by(/^(IMMOBILIER|REPARATION)/), mob = by(/^MOBILIER/), autres = by(/^AUTRES PREJ/), amen = by(/^AMENAGEMENTS/), rec = by(/^RECAP/);
  for (const [nom, sc, min] of [["immobilier", immo, 10], ["mobilier", mob, 3], ["autres préjudices", autres, 30], ["aménagements", amen, 3]]) {
    assert.ok(sc.blocks.length >= min, `${key} ${nom} : ${sc.blocks.length} tableaux`);
    for (const b of sc.blocks) {
      assert.ok(b.cols.some((x) => x.role === "in") && b.cols.some((x) => x.role === "out"), `${key} ${nom} ${b.title} : saisies et calculs`);
      assert.ok(b.title || b.group, `${key} ${nom} : tableau sans titre à la ligne ${b.rows[0]}`);
    }
  }
  const tce = immo.blocks.filter((b) => b.foot.some((f) => /TVA/.test(f.label)));
  assert.ok(tce.length >= 6 && tce.every((b) => b.tva > 0), `${key} : taux de TVA lus dans les tableaux`);
  assert.ok(immo.blocks[0].cols.map((x) => x.label).join("|").startsWith("Désignation|Q|PU"), `${key} : colonnes ${immo.blocks[0].cols.map((x) => x.label)}`);
  assert.ok(rec.sections.some((s) => s.rows.some((r) => /^Solde ou total/i.test(r.label))), `${key} : ligne Solde ou total`);
  console.log(`ok ${p.label.padEnd(13)} ${schema.reduce((n, s) => n + s.blocks.length, 0)} tableaux de saisie, ${schema.reduce((n, s) => n + s.sections.length, 0)} sections`);
}

// Les catégories du mobilier restent des tableaux distincts (pas de fusion abusive).
for (const [key, p] of Object.entries(packs)) {
  const i = p.model.sheets.findIndex((s) => /^MOBILIER/.test(s.name)), titles = p.model.schema[i].blocks.map((b) => b.title);
  for (const t of ["Vêtements", "Autres objets mobiliers", "Meubles meublants dont éléments de cuisine", "Appareils vidéo"]) {
    if (key === "NATURE") break;
    assert.ok(titles.some((x) => x.startsWith(t)), `${key} : catégorie « ${t} » absente`);
  }
}
console.log("ok catégories du mobilier distinctes");
