/* Le moteur doit retrouver, pour chaque formule du classeur 7443, la valeur enregistrée par Excel. */
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const E = require("../src/engine.js");
const file = path.join(__dirname, "../dist/test-7443.json");
if (!fs.existsSync(file)) { console.log("dist/test-7443.json absent (lancer python3 build.py) : test ignoré"); process.exit(0); }
const { model, cached } = JSON.parse(fs.readFileSync(file, "utf8"));
const book = new E.Book(model, {});
let n = 0, bad = [];
for (const s of model.sheets) for (const [r, , , cells] of s.rows) for (const [c, , kind, src] of cells) {
  if (kind !== 3) continue;
  const addr = E.colName(c) + r, v = book.get(s.name, addr), want = (cached[s.name] || {})[addr];
  if (typeof want !== "number") continue;
  n++;
  if (typeof v !== "number" || Math.abs(v - want) > 1e-6) bad.push(`${s.name}!${addr} = ${src} → ${JSON.stringify(v)} au lieu de ${want}`);
}
assert.deepStrictEqual(bad.slice(0, 10), [], `${bad.length} écarts`);
console.log(`ok ${n} formules du classeur 7443 identiques aux valeurs calculées par Excel`);

// Cas ponctuels
const f = (src, sheet = "S") => new E.Book({ sheets: [{ name: sheet, rows: [] }] }, { S: { A1: 0.3, A2: 100, B1: "x" } }).ev(E.parse(src, sheet));
assert.strictEqual(f("IF(A1<25%,A2*A1,A2*25%)"), 25);
assert.strictEqual(f("+A2*A1"), 30);
assert.strictEqual(f("SUM(A1:A3)"), 100.3);
assert.ok(E.isErr(f("A2*B1")));
assert.strictEqual(E.parseInput("25", "0%"), 0.25);
assert.strictEqual(E.parseInput("2 726,36", "0.00"), 2726.36);
assert.strictEqual(E.format(0.1, "0.00%"), "10,00%");
assert.strictEqual(E.format(5890.92, "0.00"), "5890,92");
assert.strictEqual(E.format(4418.19, '#,##0.00\\ "€"'), "4 418,19 €");
console.log("ok formats et saisies");
