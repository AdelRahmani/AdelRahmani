/* ChiffMAT · lecture et écriture du classeur .xlsx d'origine.
   L'export repart du fichier modèle fourni : seules les cellules saisies et les valeurs des formules
   sont réécrites ; formules, mise en forme, mise en page et onglets restent ceux du modèle.
   Le classeur est marqué pour être recalculé à l'ouverture dans Excel. */
const CMXlsx = (() => {
  const E = typeof CMEngine !== "undefined" ? CMEngine : require("./engine.js");
  const enc = new TextEncoder(), dec = new TextDecoder();

  /* ----- ZIP ----- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function pipe(bytes, stream) { const out = new Response(new Blob([bytes]).stream().pipeThrough(stream)); return new Uint8Array(await out.arrayBuffer()); }
  const inflate = (b) => pipe(b, new DecompressionStream("deflate-raw"));
  const deflate = (b) => pipe(b, new CompressionStream("deflate-raw"));
  async function unzip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = bytes.length - 22; while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
    if (eocd < 0) throw new Error("Ce fichier n'est pas un classeur .xlsx.");
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = new Map();
    for (let i = 0; i < count; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
      const lnlen = dv.getUint16(off + 26, true), lxlen = dv.getUint16(off + 28, true), start = off + 30 + lnlen + lxlen;
      const data = bytes.subarray(start, start + csize);
      files.set(name, method === 0 ? data.slice() : await inflate(data));
      p += 46 + nlen + xlen + clen;
    }
    return files;
  }
  async function zip(files) {
    const parts = [], central = []; let off = 0;
    const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff], u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    for (const [name, raw] of files) {
      const n = enc.encode(name), crc = crc32(raw), comp = await deflate(raw);
      const head = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(8), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(comp.length), ...u32(raw.length), ...u16(n.length), ...u16(0)];
      parts.push(new Uint8Array(head), n, comp);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(8), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(comp.length), ...u32(raw.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
      off += head.length + n.length + comp.length;
    }
    const csize = central.reduce((s, x) => s + x.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.size), ...u16(files.size), ...u32(csize), ...u32(off), ...u16(0)]);
    const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
    let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
    return out;
  }

  /* ----- Repérage des feuilles ----- */
  const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const xmlUnesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, "&");
  function sheetParts(files) {
    const wb = dec.decode(files.get("xl/workbook.xml")), rels = dec.decode(files.get("xl/_rels/workbook.xml.rels"));
    const target = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]), t = /Target="([^"]+)"/.exec(m[0]); if (id && t) target[id[1]] = t[1]; }
    const out = [];
    for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) { const name = xmlUnesc(/name="([^"]*)"/.exec(m[0])[1]), rid = /r:id="([^"]+)"/.exec(m[0])[1]; let t = target[rid]; t = t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, ""); out.push({ name, part: t }); }
    return out;
  }
  const cellRe = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const numText = (n) => (Number.isFinite(n) ? String(+n.toPrecision(15)) : "0");

  /* Réécrit une cellule. kind : "input" (valeur saisie, sans formule) ou "formula" (garde <f>, change <v>). */
  function cellXml(addr, attrs, inner, v, kind) {
    attrs = attrs.replace(/\s+t="[^"]*"/, "");
    const f = kind === "formula" ? (/<f\b[\s\S]*?(?:\/>|<\/f>)/.exec(inner || "") || [""])[0] : "";
    if (v == null || v === "") return f ? `<c r="${addr}"${attrs}>${f}</c>` : `<c r="${addr}"${attrs}/>`;
    if (E.isErr(v)) return `<c r="${addr}"${attrs} t="e">${f}<v>${xmlEsc(v.err)}</v></c>`;
    if (typeof v === "boolean") return `<c r="${addr}"${attrs} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
    if (typeof v === "number") return `<c r="${addr}"${attrs}>${f}<v>${numText(v)}</v></c>`;
    if (f) return `<c r="${addr}"${attrs} t="str">${f}<v>${xmlEsc(v)}</v></c>`;
    return `<c r="${addr}"${attrs} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  }
  function rewriteSheet(xml, writes) {
    // writes : Map adresse -> {v, kind}
    const byRow = new Map();
    for (const [addr, w] of writes) { const m = /^([A-Z]+)(\d+)$/.exec(addr); const r = +m[2]; if (!byRow.has(r)) byRow.set(r, new Map()); byRow.get(r).set(m[1], w); }
    const doneRows = new Set();
    const rowXml = (r, attrs, inner) => {
      const ws = byRow.get(r); doneRows.add(r);
      const seen = new Set();
      let body = (inner || "").replace(cellRe, (all, col, row, cattrs, cinner) => {
        const w = ws.get(col); if (!w) return all; seen.add(col);
        return cellXml(col + row, cattrs, cinner, w.v, w.kind);
      });
      const missing = [...ws.keys()].filter((c) => !seen.has(c) && ws.get(c).v != null && ws.get(c).v !== "");
      if (missing.length) {
        const cells = [...body.matchAll(cellRe)].map((m) => ({ c: E.colIdx(m[1]), x: m[0] }));
        for (const col of missing) cells.push({ c: E.colIdx(col), x: cellXml(col + r, "", "", ws.get(col).v, "input") });
        cells.sort((a, b) => a.c - b.c);
        body = cells.map((x) => x.x).join("");
        attrs = attrs.replace(/\s+spans="[^"]*"/, "");
      }
      return `<row r="${r}"${attrs}>${body}</row>`;
    };
    let out = xml.replace(/<row r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, (all, r, attrs, inner) => (byRow.has(+r) ? rowXml(+r, attrs, inner) : all));
    const extra = [...byRow.keys()].filter((r) => !doneRows.has(r) && [...byRow.get(r).values()].some((w) => w.v != null && w.v !== "")).sort((a, b) => a - b);
    if (extra.length) {
      const rows = [...out.matchAll(/<row r="(\d+)"[\s\S]*?(?:<\/row>|\/>)(?=<row|<\/sheetData>)/g)].map((m) => ({ r: +m[1], x: m[0] }));
      for (const r of extra) rows.push({ r, x: rowXml(r, "", "") });
      rows.sort((a, b) => a.r - b.r);
      out = out.replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, `<sheetData>${rows.map((x) => x.x).join("")}</sheetData>`);
    }
    return out;
  }

  /* Classeur rempli, au format du modèle. */
  async function exportWorkbook(templateBytes, model, inputs) {
    const files = await unzip(templateBytes), book = new E.Book(model, inputs);
    for (const { name, part } of sheetParts(files)) {
      const s = model.sheets.find((x) => x.name === name); if (!s || !files.has(part)) continue;
      const writes = new Map(), inp = inputs[name] || {};
      for (const [r, , , cells] of s.rows) for (const [c, , kind] of cells) {
        const addr = E.colName(c) + r;
        if (kind === 3) writes.set(addr, { v: book.get(name, addr), kind: "formula" });
        else if (Object.prototype.hasOwnProperty.call(inp, addr)) writes.set(addr, { v: inp[addr], kind: "input" });
      }
      files.set(part, enc.encode(rewriteSheet(dec.decode(files.get(part)), writes)));
    }
    let wb = dec.decode(files.get("xl/workbook.xml"));
    wb = /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (all, a, sl) => `<calcPr${a.replace(/\s+fullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"${sl}>`) : wb.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
    files.set("xl/workbook.xml", enc.encode(wb));
    return zip(files);
  }

  /* Lecture d'un classeur déjà rempli (un des modèles) : retrouve le modèle et les saisies. */
  async function importWorkbook(bytes, models) {
    const files = await unzip(bytes), parts = sheetParts(files);
    const names = parts.map((p) => p.name);
    const key = Object.keys(models).find((k) => models[k].sheets.every((s, i) => names[i] === s.name)) || Object.keys(models).find((k) => models[k].sheets[0].name === names[0]);
    if (!key) throw new Error("Ce classeur ne correspond à aucun des modèles de chiffrage (onglets différents).");
    const model = models[key], ss = [];
    if (files.has("xl/sharedStrings.xml")) for (const m of dec.decode(files.get("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnesc(t[1])).join(""));
    const inputs = {};
    for (const s of model.sheets) {
      const p = parts.find((x) => x.name === s.name); if (!p || !files.has(p.part)) continue;
      const xml = dec.decode(files.get(p.part)), vals = new Map();
      for (const m of xml.matchAll(cellRe)) {
        const inner = m[4] || "", t = (/\st="([^"]*)"/.exec(m[3]) || [])[1];
        if (/<f\b/.test(inner)) continue;
        let v = null;
        if (t === "inlineStr") v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => xmlUnesc(x[1])).join("");
        else { const vv = /<v>([\s\S]*?)<\/v>/.exec(inner); if (vv) v = t === "s" ? ss[+vv[1]] : t === "str" ? xmlUnesc(vv[1]) : t === "b" ? vv[1] === "1" : parseFloat(vv[1]); }
        if (v != null && v !== "") vals.set(m[1] + m[2], v);
      }
      for (const [r, , , cells] of s.rows) for (const [c, , kind, tv] of cells) {
        if (kind < 5) continue;
        const addr = E.colName(c) + r, v = vals.has(addr) ? vals.get(addr) : null;
        if (v !== (tv == null ? null : tv)) (inputs[s.name] = inputs[s.name] || {})[addr] = v;
      }
    }
    return { key, inputs };
  }

  return { unzip, zip, exportWorkbook, importWorkbook, sheetParts, rewriteSheet };
})();
if (typeof module !== "undefined") module.exports = CMXlsx;
