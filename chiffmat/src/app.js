/* ChiffMAT · interface : le classeur de chiffrage tel qu'il est, avec ses onglets, ses formules et sa mise en forme.
   On saisit dans les cellules prévues ; tout le reste est calculé par les formules du fichier.
   L'export produit le classeur d'origine rempli. */
(async () => {
  const E = CMEngine, X = CMXlsx;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
  const eur = (v) => (typeof v === "number" ? EUR.format(v) : E.isErr(v) ? v.err : "—");
  const KEY = "chiffmat-classeurs-v1";

  /* ----- Modèles embarqués ----- */
  $("#feuille").innerHTML = '<p class="chargement">Ouverture des modèles…</p>';
  const b64 = $("#modeles").textContent.trim();
  const gz = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const PACK = JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  const KEYS = Object.keys(PACK), MODELS = Object.fromEntries(KEYS.map((k) => [k, PACK[k].model]));
  const tplBytes = (k) => Uint8Array.from(atob(PACK[k].xlsx), (c) => c.charCodeAt(0));

  /* ----- Dossiers (enregistrés dans le navigateur) ----- */
  const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blankDossier = (key, ref) => { const m = MODELS[key], d = { id: newId(), key, inputs: {}, sheet: 0, updated: Date.now() }; if (ref) d.inputs[m.sheets[0].name] = { A1: ref }; return d; };
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { db = null; }
  if (!db || !Array.isArray(db.dossiers)) db = { dossiers: [] };
  db.dossiers = db.dossiers.filter((d) => MODELS[d.key]);
  if (!db.dossiers.length) { const d = blankDossier(KEYS.includes("CONFIANCE") ? "CONFIANCE" : KEYS[0]); db.dossiers.push(d); db.current = d.id; }
  let saveT = null;
  const flush = () => { clearTimeout(saveT); saveT = null; try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* stockage indisponible : le dossier reste ouvert en mémoire */ } };
  const save = () => { cur().updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(flush, 300); };
  addEventListener("pagehide", () => { if (saveT) flush(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && saveT) flush(); });
  const cur = () => db.dossiers.find((d) => d.id === db.current) || db.dossiers[0];
  const model = () => MODELS[cur().key];
  const sheetOf = () => model().sheets[Math.min(cur().sheet || 0, model().sheets.length - 1)];
  let book = null;
  const openBook = () => { book = new E.Book(model(), cur().inputs); };

  /* Référence du dossier : cellules A1 / A2 de la première feuille (« XXX », « 15 … » dans le modèle). */
  const firstCellText = (addr) => { const s = model().sheets[0], v = book.get(s.name, addr), tpl = book.cells[s.name].get(addr); return v != null && !(tpl && tpl.kind === 7 && v === tpl.v) ? String(v) : ""; };
  const dossierName = (d) => { const m = MODELS[d.key], v = (d.inputs[m.sheets[0].name] || {}).A1; return (v != null && v !== "" ? `Dossier ${v}` : "Dossier sans référence") + ` · ${PACK[d.key].label}`; };

  /* ----- Styles du classeur → CSS ----- */
  const styled = new Set();
  function ensureStyles(key) {
    if (styled.has(key)) return; styled.add(key);
    const bw = (n) => (n === 3 ? "3px double #000" : n === 2 ? "2px solid #000" : "1px solid #000");
    const css = MODELS[key].styles.map((s, i) => {
      const r = [];
      if (s.b) r.push("font-weight:700"); if (s.i) r.push("font-style:italic"); if (s.u) r.push("text-decoration:underline");
      if (s.sz && s.sz !== 11) r.push(`font-size:${(s.sz * 4 / 3).toFixed(1)}px`);
      if (s.c) r.push(`color:${s.c}`); if (s.bg) r.push(`background-color:${s.bg}`);
      if (s.bl) r.push(`border-left:${bw(s.bl)}`); if (s.br) r.push(`border-right:${bw(s.br)}`); if (s.bt) r.push(`border-top:${bw(s.bt)}`); if (s.bb) r.push(`border-bottom:${bw(s.bb)}`);
      if (s.h === "center" || s.h === "centerContinuous") r.push("text-align:center"); else if (s.h === "right") r.push("text-align:right"); else if (s.h === "left") r.push("text-align:left");
      if (s.v === "center") r.push("vertical-align:middle"); else if (s.v === "top") r.push("vertical-align:top");
      return r.length ? `.t-${key} .s${i}{${r.join(";")}}` : "";
    }).join("\n");
    const el = document.createElement("style"); el.textContent = css; document.head.appendChild(el);
  }

  /* ----- Grille ----- */
  let tdByAddr = new Map(), formulaTds = [];
  function renderSheet() {
    const d = cur(), m = model(), s = sheetOf();
    ensureStyles(d.key); openBook();
    const ncol = s.cols.length, merges = new Map(), covered = new Set();
    const rowsBy = new Map(s.rows.map((x) => [x[0], x]));
    const last = s.rows.length ? s.rows[s.rows.length - 1][0] : 1;
    for (const rg of s.merges) {
      const mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(rg); if (!mm) continue;
      const c1 = E.colIdx(mm[1]), r1 = +mm[2], c2 = E.colIdx(mm[3]), r2 = +mm[4];
      merges.set(`${c1},${r1}`, { cs: c2 - c1 + 1, rs: r2 - r1 + 1 });
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(`${c},${r}`);
    }
    const tableW = 44 + s.cols.reduce((n, w) => n + w, 0);
    const htPx = (r) => { const x = rowsBy.get(r); return x && x[1] ? x[1] * 4 / 3 : 20; };
    const out = [`<table class="grille t-${d.key}" style="width:${tableW}px"><colgroup><col style="width:44px">${s.cols.map((w) => `<col style="width:${w}px">`).join("")}</colgroup>`,
      `<thead><tr><th class="coin"></th>${s.cols.map((w, i) => `<th>${w ? E.colName(i + 1) : ""}</th>`).join("")}</tr></thead><tbody>`];
    for (let r = 1; r <= last; r++) {
      const row = rowsBy.get(r), cells = new Map(row ? row[3].map((x) => [x[0], x]) : []);
      if (row && row[2]) continue;
      out.push(`<tr data-r="${r}"${row && row[1] ? ` style="height:${(row[1] * 4 / 3).toFixed(1)}px"` : ""}><th>${r}</th>`);
      for (let c = 1; c <= ncol; c++) {
        if (covered.has(`${c},${r}`)) continue;
        const mg = merges.get(`${c},${r}`), span = mg ? `${mg.cs > 1 ? ` colspan="${mg.cs}"` : ""}${mg.rs > 1 ? ` rowspan="${mg.rs}"` : ""}` : "";
        const x = cells.get(c);
        if (!x) { out.push(`<td${span}></td>`); continue; }
        const [, sid, kind, v] = x, addr = E.colName(c) + r, st = m.styles[sid];
        const cls = [`s${sid}`];
        if (st.w) cls.push("wr");
        if (kind >= 5) {
          const val = book.get(s.name, addr), ph = kind === 7 ? v : "";
          const shown = kind === 7 && val === v ? "" : E.format(val, st.fmt);
          const align = st.h || kind === 7 || c === 1 ? "" : ' style="text-align:right"';
          out.push(`<td class="${cls.join(" ")} in"${span} data-a="${addr}"><input id="c-${addr}" data-a="${addr}" data-c="${c}" data-r="${r}" value="${h(shown)}"${ph ? ` placeholder="${h(ph)}"` : ""}${align} aria-label="Cellule ${addr}" autocomplete="off" spellcheck="false"></td>`);
          continue;
        }
        let text = "";
        if (kind === 3) { cls.push("f"); const val = book.get(s.name, addr); text = E.format(val, st.fmt); if (E.isErr(val)) cls.push("err"); }
        else if (v != null) text = E.format(v, st.fmt);
        const right = !st.h && (kind === 3 || kind === 1 || kind === 6) ? ' style="text-align:right"' : "";
        let inner = h(text);
        if (kind === 2 && text && !st.w && (!st.h || st.h === "left") && !mg) { const nx = cells.get(c + 1); if (!nx || (nx[2] === 0 && !m.styles[nx[1]].bg)) cls.push("sp"); }
        if (st.w && text) { let hh = 0; for (let k = 0; k < (mg ? mg.rs : 1); k++) hh += htPx(r + k); inner = `<div class="clip" style="max-height:${hh.toFixed(0)}px">${inner}</div>`; }
        out.push(`<td class="${cls.join(" ")}"${span} data-a="${addr}"${right}>${cls.includes("sp") ? `<span class="spill">${inner}</span>` : inner}</td>`);
      }
      out.push("</tr>");
    }
    out.push("</tbody></table>");
    const host = $("#feuille"); host.innerHTML = out.join("");
    tdByAddr = new Map($$("td[data-a]", host).map((td) => [td.dataset.a, td]));
    formulaTds = $$("td.f", host);
    host.scrollTop = 0; host.scrollLeft = 0;
    renderTabs(); renderGoto(); showCell("A1");
  }
  function refresh() {
    book.reset();
    const s = sheetOf(), m = model();
    for (const td of formulaTds) {
      const cell = book.cells[s.name].get(td.dataset.a), v = book.get(s.name, td.dataset.a), t = E.format(v, m.styles[cell.sid].fmt);
      if (td.textContent !== t) td.textContent = t;
      td.classList.toggle("err", E.isErr(v));
    }
    renderSynthese(); renderTabs();
  }

  /* ----- Onglets, aller à, barre de formule ----- */
  function renderTabs() {
    const d = cur(), m = model();
    $("#onglets").innerHTML = m.sheets.map((s, i) => {
      const n = Object.values(d.inputs[s.name] || {}).filter((v) => v != null && v !== "").length;
      return `<button class="onglet${i === (d.sheet || 0) ? " on" : ""}" type="button" data-act="sheet" data-v="${i}"${i === (d.sheet || 0) ? ' aria-current="page"' : ""}>${h(s.name)}${n ? `<small>${n}</small>` : ""}</button>`;
    }).join("");
  }
  const SKIP = /^(DESIGNATION|SOUS TOTAL|TOTAL|TVA|TTC|MONTANT DES DOMMAGES|CONTRAT )/i;
  function renderGoto() {
    const s = sheetOf(), list = [];
    for (const [r, , , cells] of s.rows) for (const [, , kind, v] of cells) {
      if (kind !== 2 || typeof v !== "string") continue;
      const t = v.trim();
      if (t.length < 4 || SKIP.test(t) || t !== t.toUpperCase() || !/[A-Z]{3}/.test(t)) continue;
      list.push({ r, t });
    }
    // Précise le taux de TVA du bloc (10 %, 20 %, exonéré) pour distinguer les tableaux homonymes.
    const rate = (r0) => {
      for (const [r, , , cells] of s.rows) {
        if (r <= r0) continue; if (r > r0 + 40) break;
        const lbl = cells.find((x) => x[2] === 2 && /^(TVA|SOUS TOTAL)/i.test(String(x[3]).trim()));
        if (lbl && /exo/i.test(String(lbl[3]))) return "exo TVA";
        const n = cells.find((x) => x[2] === 6 && typeof x[3] === "number" && x[3] > 0 && x[3] < 1);
        if (n && lbl) return `TVA ${String(Math.round(n[3] * 1000) / 10).replace(".", ",")} %`;
      }
      return "";
    };
    $("#aller").innerHTML = `<option value="">Aller à un tableau…</option>` + list.map((x) => { const t = rate(x.r); return `<option value="${x.r}">Ligne ${x.r} · ${h(x.t.length > 60 ? x.t.slice(0, 58) + "…" : x.t)}${t && !/exo/i.test(x.t) ? ` · ${t}` : ""}</option>`; }).join("");
  }
  function goRow(r) {
    const tr = $(`#feuille tr[data-r="${r}"]`); if (!tr) return;
    const host = $("#feuille");
    host.scrollTop = Math.max(0, tr.offsetTop - 48);
    tr.classList.remove("vu"); void tr.offsetWidth; tr.classList.add("vu");
    const inp = $$("input", tr)[0] || $(`#feuille tr[data-r="${r + 1}"] input`); if (inp) inp.focus({ preventScroll: true });
  }
  let selTd = null;
  function showCell(addr) {
    const s = sheetOf(), cell = book.cells[s.name].get(addr);
    $("#adresse").textContent = addr;
    let t = "";
    if (cell && cell.kind === 3) t = "=" + cell.v;
    else if (cell) t = E.editText(book.get(s.name, addr), model().styles[cell.sid].fmt);
    $("#formule").textContent = t;
    if (selTd) selTd.classList.remove("sel");
    selTd = tdByAddr.get(addr) || null; if (selTd && !selTd.classList.contains("in")) selTd.classList.add("sel");
  }

  /* ----- Synthèse : lue dans la feuille récapitulatif du classeur ----- */
  function renderSynthese() {
    const d = cur(), m = model(), rec = m.sheets.find((s) => /^RECAP/i.test(s.name));
    let kpis = [];
    if (rec) {
      const textAt = (row, c) => { const x = row[3].find((y) => y[0] === c); return x && typeof x[3] === "string" ? x[3].trim() : ""; };
      const solde = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /^Solde ou total/i.test(String(x[3]).trim())));
      const head = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /Acompte/i.test(String(x[3]))) && row[3].some((x) => x[2] === 2 && /^Total/i.test(String(x[3]).trim())));
      if (solde && head) kpis = head[3].filter((x) => x[2] === 2 && x[0] > 2).map((x) => ({ label: textAt(head, x[0]), v: book.get(rec.name, E.colName(x[0]) + solde[0]), r: solde[0] }));
    }
    const ref = firstCellText("A1"), sub = firstCellText("A2");
    $("#synthese").innerHTML = `<div class="dossier"><span class="nom">${h(ref ? "Dossier " + ref : "Dossier sans référence")}</span>
        <div class="meta"><span class="chip">${h(PACK[d.key].label)}</span>${sub ? `<span>${h(sub)}</span>` : ""}<button class="lien" type="button" data-act="delete">Supprimer ce dossier</button></div></div>
      <div class="kpis">${kpis.map((k, i) => `<button class="kpi${i === kpis.length - 1 ? " total" : ""}" type="button" data-act="recap" data-v="${k.r}" title="Voir la ligne dans ${h(rec.name)}"><span>${h(k.label)}</span><b>${eur(k.v)}</b></button>`).join("")}</div>`;
    $("#dossier-pick").innerHTML = db.dossiers.slice().sort((a, b) => b.updated - a.updated).map((x) => `<option value="${x.id}"${x.id === d.id ? " selected" : ""}>${h(dossierName(x))}</option>`).join("");
  }

  /* ----- Saisie ----- */
  function setInput(addr, text) {
    const d = cur(), s = sheetOf(), cell = book.cells[s.name].get(addr), fmt = model().styles[cell.sid].fmt;
    const v = E.parseInput(text, fmt), inp = (d.inputs[s.name] = d.inputs[s.name] || {});
    const tplV = cell.v == null ? null : cell.v;
    if (v === tplV) delete inp[addr]; else inp[addr] = v;
    if (!Object.keys(inp).length) delete d.inputs[s.name];
    save();
  }
  const feuille = $("#feuille");
  const shownValue = (el, editing) => {
    const s = sheetOf(), cell = book.cells[s.name].get(el.dataset.a), v = book.get(s.name, el.dataset.a), fmt = model().styles[cell.sid].fmt;
    if (cell.kind === 7 && v === cell.v) return "";
    return editing ? E.editText(v, fmt) : E.format(v, fmt);
  };
  feuille.addEventListener("focusin", (e) => { const el = e.target; if (el.tagName !== "INPUT") return; el.value = shownValue(el, true); el.select(); showCell(el.dataset.a); });
  feuille.addEventListener("focusout", (e) => { const el = e.target; if (el.tagName !== "INPUT") return; el.value = shownValue(el, false); });
  feuille.addEventListener("input", (e) => { const el = e.target; if (el.tagName !== "INPUT") return; setInput(el.dataset.a, el.value); refresh(); $("#formule").textContent = el.value; });
  feuille.addEventListener("click", (e) => { const td = e.target.closest("td[data-a]"); if (td && !td.classList.contains("in")) showCell(td.dataset.a); });
  feuille.addEventListener("keydown", (e) => {
    const el = e.target; if (el.tagName !== "INPUT") return;
    if (e.key === "Escape") { el.value = shownValue(el, true); el.select(); return; }
    const down = (e.key === "Enter" && !e.shiftKey) || e.key === "ArrowDown", up = (e.key === "Enter" && e.shiftKey) || e.key === "ArrowUp";
    if (!down && !up) return;
    e.preventDefault();
    const col = el.dataset.c, r = +el.dataset.r, same = $$(`input[data-c="${col}"]`, feuille);
    const next = up ? same.filter((x) => +x.dataset.r < r).pop() : same.find((x) => +x.dataset.r > r);
    if (next) { next.focus(); next.scrollIntoView({ block: "nearest" }); }
  });

  /* ----- Fichiers ----- */
  let toastT;
  const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); };
  async function saveFile(filename, blob) {
    try { const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; if (dl) { await dl.save({ filename, data: blob }); return true; } }
    catch (err) { if (err && err.code === "declined") return false; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true; }
    catch { toast("Le téléchargement n'est pas disponible dans cette vue."); return false; }
  }
  async function exportXlsx() {
    const d = cur(), ref = firstCellText("A1");
    try {
      const bytes = await X.exportWorkbook(tplBytes(d.key), MODELS[d.key], d.inputs);
      const name = `CHIFFRAGE DOMMAGES ${(ref || PACK[d.key].label.toUpperCase()).replace(/[\\/:*?"<>|]+/g, "-")}.xlsx`;
      if (await saveFile(name, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))) toast(`Classeur exporté : ${name}`);
      return bytes;
    } catch (err) { toast("L'export a échoué : " + err.message); throw err; }
  }
  async function importXlsx(file) {
    try {
      const { key, inputs } = await X.importWorkbook(new Uint8Array(await file.arrayBuffer()), MODELS);
      const d = { id: newId(), key, inputs, sheet: 0, updated: Date.now() };
      db.dossiers.push(d); db.current = d.id; save(); renderSheet(); renderSynthese();
      toast(`${file.name} ouvert : modèle ${PACK[key].label}.`);
    } catch (err) { toast(err.message); }
  }

  /* ----- Dialogues ----- */
  const dlg = $("#dlg");
  function newDossierDialog() {
    dlg.innerHTML = `<form method="dialog"><h2>Nouveau dossier</h2>
      <fieldset class="gammes" style="border:0;padding:0;margin:0"><legend class="sr">Contrat</legend>${KEYS.map((k) => `<label><input type="radio" name="gamme" value="${k}"${cur().key === k ? " checked" : ""}>${h(PACK[k].label)}</label>`).join("")}</fieldset>
      <label for="nd-ref">Référence du dossier (cellule A1)<input id="nd-ref" autocomplete="off" placeholder="7443"></label>
      <div class="foot"><button class="btn" value="no">Annuler</button><button class="btn primary" value="ok">Créer le classeur</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const key = ($("input[name=gamme]:checked", dlg) || {}).value || KEYS[0];
      const d = blankDossier(key, $("#nd-ref").value.trim()); db.dossiers.push(d); db.current = d.id; save(); renderSheet(); renderSynthese();
    };
    dlg.returnValue = ""; dlg.showModal(); $("#nd-ref").focus();
  }
  function deleteDialog() {
    const d = cur();
    dlg.innerHTML = `<form method="dialog"><h2>Supprimer ${h(dossierName(d))} ?</h2><p>Le dossier est retiré de ce navigateur. Exportez-le d'abord en Excel pour le garder.</p>
      <div class="foot"><button class="btn" value="no">Annuler</button><button class="btn danger" value="ok">Supprimer</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      db.dossiers = db.dossiers.filter((x) => x !== d);
      if (!db.dossiers.length) db.dossiers.push(blankDossier(d.key));
      db.current = db.dossiers[0].id; save(); renderSheet(); renderSynthese();
    };
    dlg.returnValue = ""; dlg.showModal();
  }

  /* ----- Thème (même mémoire que Usura) ----- */
  const THEME_KEY = "catnat-theme";
  try { const t = localStorage.getItem(THEME_KEY); if (t === "clair") document.documentElement.setAttribute("data-theme", "light"); else if (t === "sombre") document.documentElement.setAttribute("data-theme", "dark"); } catch { /* sans stockage */ }
  function toggleTheme() {
    const root = document.documentElement, set = root.getAttribute("data-theme");
    const dark = set ? set === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.setAttribute("data-theme", dark ? "light" : "dark");
    try { localStorage.setItem(THEME_KEY, dark ? "clair" : "sombre"); } catch { /* sans stockage */ }
  }

  /* ----- Actions ----- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const a = el.dataset.act;
    if (a === "sheet") { cur().sheet = +el.dataset.v; save(); renderSheet(); }
    else if (a === "new") newDossierDialog();
    else if (a === "import") $("#file-xlsx").click();
    else if (a === "export") exportXlsx().catch(() => {});
    else if (a === "delete") deleteDialog();
    else if (a === "theme") toggleTheme();
    else if (a === "recap") { const i = model().sheets.findIndex((s) => /^RECAP/i.test(s.name)); if (i >= 0) { cur().sheet = i; save(); renderSheet(); goRow(+el.dataset.v); } }
  });
  $("#dossier-pick").addEventListener("change", (e) => { db.current = e.target.value; save(); renderSheet(); renderSynthese(); });
  $("#aller").addEventListener("change", (e) => { if (e.target.value) goRow(+e.target.value); e.target.value = ""; });
  $("#file-xlsx").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importXlsx(f); e.target.value = ""; });

  renderSheet(); renderSynthese();
  window.ChiffMAT = { db: () => db, book: () => book, exportXlsx, importBytes: (bytes, name) => importXlsx(new File([bytes], name || "classeur.xlsx")), goRow };
})();
