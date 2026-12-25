/* ChiffMAT · moteur de calcul : évalue les formules telles qu'elles sont écrites dans le classeur
   (SUM, IF, opérateurs, comparaisons, pourcentages, références entre feuilles), à la manière d'Excel.
   Aucune règle métier n'est codée ici : tout vient du fichier. */
const CMEngine = (() => {
  const colIdx = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const colName = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
  const ERR = (e) => ({ err: e });
  const isErr = (v) => v != null && typeof v === "object" && "err" in v;

  /* ----- Lecture d'une formule ----- */
  function tokenize(src) {
    const t = [], re = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|("(?:[^"]|"")*")|('(?:[^']|'')+'!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)|([A-Za-z_][A-Za-z0-9_.]*!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)|(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)(?![A-Za-z0-9_(])|([A-Za-z_][A-Za-z0-9_.]*)(?=\s*\()|(<=|>=|<>|[-+*/^&=<>%(),:;])|(TRUE|FALSE)\b)/gy;
    let m, last = 0;
    while (last < src.length && (m = re.exec(src))) {
      last = re.lastIndex;
      if (m[1]) t.push({ k: "num", v: parseFloat(m[1]) });
      else if (m[2]) t.push({ k: "str", v: m[2].slice(1, -1).replace(/""/g, '"') });
      else if (m[3] || m[4] || m[5]) t.push({ k: "ref", v: m[3] || m[4] || m[5] });
      else if (m[6]) t.push({ k: "fn", v: m[6].toUpperCase() });
      else if (m[7]) t.push({ k: "op", v: m[7] === ";" ? "," : m[7] });
      else if (m[8]) t.push({ k: "bool", v: m[8] === "TRUE" });
    }
    if (src.slice(last).trim()) throw new Error("Formule non lue : " + src);
    return t;
  }
  function parseRef(txt, sheet) {
    let sh = sheet, a = txt;
    const bang = txt.lastIndexOf("!");
    if (bang >= 0) { sh = txt.slice(0, bang).replace(/^'|'$/g, "").replace(/''/g, "'"); a = txt.slice(bang + 1); }
    a = a.replace(/\$/g, "");
    const [p, q] = a.split(":"), cell = (x) => { const m = /^([A-Z]+)(\d+)$/.exec(x); return { c: colIdx(m[1]), r: +m[2] }; };
    const s = cell(p), e = q ? cell(q) : s;
    return { sh, c1: Math.min(s.c, e.c), r1: Math.min(s.r, e.r), c2: Math.max(s.c, e.c), r2: Math.max(s.r, e.r), range: !!q };
  }
  function parse(src, sheet) {
    const t = tokenize(src); let i = 0;
    const peek = () => t[i], next = () => t[i++];
    const isOp = (v) => peek() && peek().k === "op" && peek().v === v;
    const expect = (v) => { if (!isOp(v)) throw new Error(`« ${v} » attendu dans ${src}`); i++; };
    function cmp() { let l = cat(); while (peek() && peek().k === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(peek().v)) { const o = next().v; l = { k: "bin", o, l, r: cat() }; } return l; }
    function cat() { let l = add(); while (isOp("&")) { next(); l = { k: "bin", o: "&", l, r: add() }; } return l; }
    function add() { let l = mul(); while (isOp("+") || isOp("-")) { const o = next().v; l = { k: "bin", o, l, r: mul() }; } return l; }
    function mul() { let l = pow(); while (isOp("*") || isOp("/")) { const o = next().v; l = { k: "bin", o, l, r: pow() }; } return l; }
    function pow() { let l = un(); while (isOp("^")) { next(); l = { k: "bin", o: "^", l, r: un() }; } return l; }
    function un() { if (isOp("-")) { next(); return { k: "neg", e: un() }; } if (isOp("+")) { next(); return { k: "pos", e: un() }; } return post(); }
    function post() { let e = prim(); while (isOp("%")) { next(); e = { k: "pct", e }; } return e; }
    function prim() {
      const x = next();
      if (!x) throw new Error("Formule incomplète : " + src);
      if (x.k === "num") return { k: "num", v: x.v };
      if (x.k === "str") return { k: "str", v: x.v };
      if (x.k === "bool") return { k: "num", v: x.v ? 1 : 0, bool: true };
      if (x.k === "ref") return { k: "ref", ref: parseRef(x.v, sheet) };
      if (x.k === "fn") { expect("("); const args = []; if (!isOp(")")) { do { if (isOp(",")) { args.push({ k: "missing" }); } else args.push(cmp()); } while (isOp(",") && next()); } expect(")"); return { k: "fn", f: x.v, args }; }
      if (x.k === "op" && x.v === "(") { const e = cmp(); expect(")"); return e; }
      throw new Error("Élément inattendu dans " + src);
    }
    const ast = cmp();
    if (i < t.length) throw new Error("Fin de formule inattendue : " + src);
    return ast;
  }

  /* ----- Classeur : modèle + saisies ----- */
  class Book {
    constructor(model, inputs) {
      this.model = model; this.inputs = inputs || {}; this.cells = {};
      for (const s of model.sheets) {
        const m = (this.cells[s.name] = new Map());
        for (const [r, , , cells] of s.rows) for (const [c, sid, kind, v] of cells) m.set(colName(c) + r, { kind, v, sid, ast: null });
      }
      this.cache = new Map();
    }
    reset() { this.cache.clear(); }
    raw(sheet, addr) {
      const inp = this.inputs[sheet];
      if (inp && Object.prototype.hasOwnProperty.call(inp, addr)) return inp[addr];
      const cell = this.cells[sheet] && this.cells[sheet].get(addr);
      if (!cell) return null;
      if (cell.kind === 3) return this.formula(sheet, addr, cell);
      return cell.v == null ? null : cell.v;
    }
    get(sheet, addr) { return this.raw(sheet, addr); }
    formula(sheet, addr, cell) {
      const key = sheet + "!" + addr;
      if (this.cache.has(key)) { const v = this.cache.get(key); return v === CIRC ? ERR("#REF!") : v; }
      this.cache.set(key, CIRC);
      let v;
      try { if (!cell.ast) cell.ast = parse(cell.v, sheet); v = this.ev(cell.ast); if (v == null) v = 0; }
      catch (e) { v = ERR("#NAME?"); }
      this.cache.set(key, v);
      return v;
    }
    ev(n) {
      switch (n.k) {
        case "num": return n.v;
        case "str": return n.v;
        case "missing": return null;
        case "ref": { const r = n.ref; if (r.range) return ERR("#VALUE!"); if (!this.cells[r.sh] && !this.inputs[r.sh]) return ERR("#REF!"); return this.raw(r.sh, colName(r.c1) + r.r1); }
        case "neg": { const v = num(this.ev(n.e)); return isErr(v) ? v : -v; }
        case "pos": return this.ev(n.e);
        case "pct": { const v = num(this.ev(n.e)); return isErr(v) ? v : v / 100; }
        case "bin": return bin(n.o, this.ev(n.l), this.ev(n.r));
        case "fn": return this.fn(n);
      }
      return ERR("#NAME?");
    }
    *range(node) {
      if (node.k === "ref") { const r = node.ref; for (let rr = r.r1; rr <= r.r2; rr++) for (let cc = r.c1; cc <= r.c2; cc++) yield { v: this.raw(r.sh, colName(cc) + rr), ref: true }; }
      else yield { v: this.ev(node), ref: false };
    }
    fn(n) {
      const f = n.f, a = n.args;
      if (f === "SUM" || f === "MIN" || f === "MAX" || f === "AVERAGE" || f === "COUNT") {
        const vals = [];
        for (const x of a) for (const { v, ref } of this.range(x)) {
          if (isErr(v)) return v;
          if (typeof v === "number") vals.push(v);
          else if (!ref && v != null) { const k = num(v); if (isErr(k)) return k; vals.push(k); }
        }
        if (f === "SUM") return vals.reduce((s, x) => s + x, 0);
        if (f === "COUNT") return vals.length;
        if (!vals.length) return 0;
        if (f === "MIN") return Math.min(...vals);
        if (f === "MAX") return Math.max(...vals);
        return vals.reduce((s, x) => s + x, 0) / vals.length;
      }
      if (f === "IF") { const c = this.ev(a[0]); if (isErr(c)) return c; const t = truthy(c); if (isErr(t)) return t; const br = t ? a[1] : a[2]; if (!br) return t ? 0 : false; const v = this.ev(br); return v == null ? 0 : v; }
      if (f === "ROUND" || f === "ROUNDUP" || f === "ROUNDDOWN") { const v = num(this.ev(a[0])), d = a[1] ? num(this.ev(a[1])) : 0; if (isErr(v)) return v; const p = 10 ** d, x = v * p; return (f === "ROUND" ? Math.sign(x) * Math.round(Math.abs(x) + 1e-9) : f === "ROUNDUP" ? Math.sign(x) * Math.ceil(Math.abs(x) - 1e-9) : Math.trunc(x)) / p; }
      if (f === "ABS") { const v = num(this.ev(a[0])); return isErr(v) ? v : Math.abs(v); }
      if (f === "AND" || f === "OR") { const bs = a.map((x) => truthy(this.ev(x))); const e = bs.find(isErr); if (e) return e; return f === "AND" ? bs.every(Boolean) : bs.some(Boolean); }
      return ERR("#NAME?");
    }
  }
  const CIRC = { circ: true };
  function num(v) {
    if (isErr(v)) return v;
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    const n = parseInput(String(v));
    return typeof n === "number" ? n : ERR("#VALUE!");
  }
  function truthy(v) { if (isErr(v)) return v; if (v == null) return false; if (typeof v === "string") { if (/^(vrai|true)$/i.test(v)) return true; if (/^(faux|false)$/i.test(v)) return false; return ERR("#VALUE!"); } return !!num(v); }
  function bin(o, l, r) {
    if (isErr(l)) return l; if (isErr(r)) return r;
    if (o === "&") return (l == null ? "" : fmtGeneral(l)) + (r == null ? "" : fmtGeneral(r));
    if (["=", "<>", "<", ">", "<=", ">="].includes(o)) {
      const rank = (v) => (typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : 0);
      let a = l, b = r;
      if (a == null) a = typeof b === "string" ? "" : 0;
      if (b == null) b = typeof a === "string" ? "" : 0;
      let c;
      if (rank(a) !== rank(b)) c = rank(a) - rank(b);
      else if (typeof a === "string") { const x = a.toLowerCase(), y = b.toLowerCase(); c = x < y ? -1 : x > y ? 1 : 0; }
      else c = (+a) - (+b);
      return { "=": c === 0, "<>": c !== 0, "<": c < 0, ">": c > 0, "<=": c <= 0, ">=": c >= 0 }[o];
    }
    const a = num(l), b = num(r);
    if (isErr(a)) return a; if (isErr(b)) return b;
    switch (o) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return b === 0 ? ERR("#DIV/0!") : a / b; case "^": return a ** b; }
    return ERR("#VALUE!");
  }

  /* ----- Saisie et affichage ----- */
  function parseInput(text, fmt) {
    const s = String(text == null ? "" : text).trim();
    if (!s) return null;
    const m = /^([-+]?)(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d*)(?:[.,](\d+))?\s*(%?)\s*(€?)$/.exec(s);
    if (m && (m[2] || m[3])) {
      let n = parseFloat(`${m[1]}${(m[2] || "0").replace(/[ \u00a0\u202f]/g, "")}.${m[3] || "0"}`);
      if (m[4]) n /= 100;
      else if (fmt && /%/.test(fmt) && Math.abs(n) >= 1) n /= 100; // saisie « 25 » dans une cellule en % : 25 %
      return n;
    }
    return s;
  }
  const nf = (d, group) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: group });
  const NF = {};
  const getNF = (d, g) => (NF[d + "" + g] = NF[d + "" + g] || nf(d, g));
  function fmtGeneral(v) {
    if (typeof v === "boolean") return v ? "VRAI" : "FAUX";
    if (typeof v !== "number") return String(v);
    if (Number.isInteger(v)) return String(v);
    const s = Math.abs(v) >= 1e11 || (Math.abs(v) < 1e-9 && v !== 0) ? v.toExponential(5) : String(+v.toPrecision(10));
    return s.replace(".", ",");
  }
  function format(v, fmt) {
    if (v == null || v === "") return "";
    if (isErr(v)) return v.err;
    if (typeof v !== "number") return typeof v === "boolean" ? (v ? "VRAI" : "FAUX") : String(v);
    if (!fmt || fmt === "General" || fmt === "@") return fmtGeneral(v);
    const main = fmt.split(";")[0];
    const dec = (/0\.(0+)/.exec(main) || [, ""])[1].length;
    const group = /#,##0/.test(main);
    if (/%/.test(main)) return getNF(dec, false).format(v * 100) + "%";
    const out = getNF(dec, group).format(v).replace(/\u202f/g, " ");
    return /€/.test(main) ? out + " €" : out;
  }
  /* Texte proposé dans la case pendant la saisie. */
  function editText(v, fmt) {
    if (v == null) return "";
    if (typeof v !== "number") return String(v);
    if (fmt && /%/.test(fmt)) return fmtGeneral(+(v * 100).toPrecision(12)) + "%";
    return fmtGeneral(v);
  }

  return { parse, tokenize, Book, colIdx, colName, parseInput, format, editText, isErr, fmtGeneral };
})();
if (typeof module !== "undefined") module.exports = CMEngine;
