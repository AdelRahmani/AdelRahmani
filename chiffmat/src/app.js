/* ChiffMAT · interface de saisie.
   Les écrans sont générés à partir des classeurs : chaque tableau de saisie d'une feuille devient une carte
   (titre, TVA, colonnes nommées, totaux), le récapitulatif et les grilles deviennent des sections lisibles.
   Les montants sont calculés par les formules du classeur, l'export produit le classeur d'origine rempli. */
(async () => {
  const E = CMEngine, X = CMXlsx;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
  const eur = (v) => (typeof v === "number" ? EUR.format(v).replace(/\u202f/g, " ") : E.isErr(v) ? v.err : "—");
  const KEY = "chiffmat-classeurs-v1";

  /* ----- Modèles embarqués ----- */
  const gz = Uint8Array.from(atob($("#modeles").textContent.trim()), (c) => c.charCodeAt(0));
  const PACK = JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  const KEYS = Object.keys(PACK), MODELS = Object.fromEntries(KEYS.map((k) => [k, PACK[k].model]));
  const tplBytes = (k) => Uint8Array.from(atob(PACK[k].xlsx), (c) => c.charCodeAt(0));

  /* ----- Dossiers (enregistrés dans le navigateur) ----- */
  const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blankDossier = (key, ref) => { const d = { id: newId(), key, inputs: {}, sheet: 0, updated: Date.now() }; if (ref) d.inputs[MODELS[key].sheets[0].name] = { A1: E.parseInput(ref) }; return d; };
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
  let book = null;
  const ui = { open: {}, q: "", filled: false };

  /* ----- Libellés ----- */
  const ACC = { BATIMENTS: "bâtiments", SOCIETAIRE: "sociétaire", DEPENDANCES: "dépendances", CLOTURES: "clôtures", CLOTURE: "clôture", DEMOLITION: "démolition", DETERIORATIONS: "détériorations", IMMOBILIERES: "immobilières", REALISES: "réalisés", REALISEE: "réalisée", ELECTRIQUES: "électriques", DEPLACEMENT: "déplacement", "PREJ": "préjudices", PREJUDICES: "préjudices", AMENAGEMENTS: "aménagements", EXT: "extérieurs", RECAPITULATIF: "récapitulatif", DEPASSEMENT: "dépassement", GARANTIS: "garantis", REPARATION: "réparation", RECHERCHE: "recherche", DEBLAIS: "déblais", EFFET: "effet", "D'EAU": "d'eau", "D'HABITATION": "d'habitation", BACHAGE: "bâchage", PROVISOIRE: "provisoire", GARDIENNAGE: "gardiennage" };
  const KEEP = /^(TCE|TVA|TTC|HT|VAN|VVD|IRSI)$/;
  function nice(t) {
    const s = String(t || "").replace(/\s*\.?\/{3,}\s*/g, " ").replace(/\s+/g, " ").trim();
    if (!s || s !== s.toUpperCase() || !/[A-Z]{3}/.test(s)) return s;
    const out = s.split(/(\s+|-)/).map((w) => (KEEP.test(w) ? w : ACC[w] || w.toLowerCase())).join("");
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  const SHEET_NAMES = [[/^IMMOBILIER/, "Immobilier"], [/^REPARATION REMPLACEMENT/, "Réparation, remplacement"], [/^MOBILIER/, "Mobilier"], [/^AUTRES PREJ/, "Autres préjudices garantis"], [/^AMENAGEMENTS EXT/, "Aménagements extérieurs"], [/^RECAP/, "Récapitulatif"], [/^DEPASSEMENT/, "Dépassement de plafonds"], [/^DOMMAGES NON GARANTIS/, "Dommages non garantis"]];
  const sheetLabel = (name) => (SHEET_NAMES.find(([re]) => re.test(name)) || [, nice(name)])[1];
  const tvaLabel = (t) => (t == null ? "Sans TVA" : t === 0 ? "Exonéré de TVA" : `TVA ${String(Math.round(t * 1000) / 10).replace(".", ",")} %`);

  /* ----- Accès aux cellules ----- */
  const cellOf = (sheet, addr) => book.cells[sheet] && book.cells[sheet].get(addr);
  const fmtOf = (sheet, addr) => { const c = cellOf(sheet, addr); return c ? model().styles[c.sid].fmt : "General"; };
  const shown = (sheet, addr, editing) => {
    const c = cellOf(sheet, addr), v = book.get(sheet, addr);
    if (c && c.kind === 7 && v === c.v) return "";
    return editing ? E.editText(v, fmtOf(sheet, addr)) : E.format(v, fmtOf(sheet, addr));
  };
  const hasInput = (sheet, addr) => { const inp = cur().inputs[sheet]; return !!inp && Object.prototype.hasOwnProperty.call(inp, addr) && inp[addr] != null && inp[addr] !== ""; };
  const addr = (c, r) => E.colName(c) + r;
  const rowFilled = (sheet, b, r) => b.cols.some((x) => x.role === "in" && hasInput(sheet, addr(x.c, r)));
  function setInput(sheet, a, text) {
    const d = cur(), cell = cellOf(sheet, a), v = E.parseInput(text, fmtOf(sheet, a)), inp = (d.inputs[sheet] = d.inputs[sheet] || {});
    const tplV = cell && cell.v != null && cell.kind !== 7 ? cell.v : null;
    if (v === tplV || (v == null && (tplV == null || (cell && cell.kind === 7)))) delete inp[a]; else inp[a] = v;
    if (!Object.keys(inp).length) delete d.inputs[sheet];
    save();
  }

  /* ----- Synthèse ----- */
  function recapKpis() {
    const m = model(), rec = m.sheets.find((s) => /^RECAP/i.test(s.name)); if (!rec) return [];
    const txt = (row, c) => { const x = row[3].find((y) => y[0] === c); return x && typeof x[3] === "string" ? x[3].trim() : ""; };
    const solde = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /^Solde ou total/i.test(String(x[3]).trim())));
    const head = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /Acompte/i.test(String(x[3]))) && row[3].some((x) => x[2] === 2 && /^Total/i.test(String(x[3]).trim())));
    if (!solde || !head) return [];
    return head[3].filter((x) => x[2] === 2 && x[0] > 2).map((x) => ({ label: txt(head, x[0]), sheet: rec.name, a: addr(x[0], solde[0]) }));
  }
  function renderSynthese() {
    const d = cur(), m = model(), s0 = m.sheets[0].name;
    const ph = (a) => { const c = cellOf(s0, a); return c && c.kind === 7 ? c.v : ""; };
    const k = recapKpis();
    $("#synthese").innerHTML = `<div class="dossier"><div class="dossier-top"><span class="chip">${h(PACK[d.key].label)}</span><button class="lien" type="button" data-act="delete">Supprimer ce dossier</button></div>
        <div class="ref-fields"><label>Référence (en-tête, ligne 1)<input id="ref-A1" data-s="${h(s0)}" data-a="A1" value="${h(shown(s0, "A1"))}" placeholder="${h(ph("A1"))}" autocomplete="off"></label>
        <label>En-tête, ligne 2<input id="ref-A2" data-s="${h(s0)}" data-a="A2" value="${h(shown(s0, "A2"))}" placeholder="${h(ph("A2"))}" autocomplete="off"></label></div></div>
      <div class="kpis">${k.map((x, i) => `<button class="kpi${i === k.length - 1 ? " total" : ""}" type="button" data-act="recap"><span>${h(x.label)}</span><b data-s="${h(x.sheet)}" data-o="${x.a}" data-money>${eur(book.get(x.sheet, x.a))}</b></button>`).join("")}</div>`;
    $("#dossier-pick").innerHTML = db.dossiers.slice().sort((a, b) => b.updated - a.updated).map((x) => `<option value="${x.id}"${x.id === d.id ? " selected" : ""}>${h(dossierName(x))}</option>`).join("");
  }
  const dossierName = (d) => { const v = (d.inputs[MODELS[d.key].sheets[0].name] || {}).A1; return (v != null && v !== "" ? `Dossier ${v}` : "Dossier sans référence") + ` · ${PACK[d.key].label}`; };

  /* ----- Menu des rubriques ----- */
  function sheetCount(i) {
    const s = model().sheets[i], sc = model().schema[i]; let n = 0;
    for (const b of sc.blocks) for (const r of b.rows) if (rowFilled(s.name, b, r)) n++;
    for (const se of sc.sections) for (const row of se.rows) if (row.cells.some((c) => hasInput(s.name, addr(c, row.r)))) n++;
    return n;
  }
  function renderMenu() {
    const d = cur(), m = model();
    const items = m.sheets.map((s, i) => ({ i, s, recap: /^RECAP/i.test(s.name) }));
    const order = [...items.filter((x) => !x.recap && !/^(DEPASSEMENT|DOMMAGES NON)/.test(x.s.name)), ...items.filter((x) => x.recap), ...items.filter((x) => /^(DEPASSEMENT|DOMMAGES NON)/.test(x.s.name))];
    $("#menu").innerHTML = order.map((x, k) => { const n = sheetCount(x.i); return `${x.recap ? '<div class="menu-sep"></div>' : ""}<button class="menu-item${x.i === (d.sheet || 0) ? " on" : ""}" type="button" data-act="sheet" data-v="${x.i}"${x.i === (d.sheet || 0) ? ' aria-current="page"' : ""}><span>${h(sheetLabel(x.s.name))}</span>${n ? `<small>${n}</small>` : ""}</button>`; }).join("");
  }

  /* ----- Cartes de tableau ----- */
  const ARROW = '<svg class="fleche" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const blockId = (i, b) => `${i}-${b.c1}-${b.rows[0]}`;
  function fieldFor(sheet, x, r, isNew) {
    const a = addr(x.c, r), fmt = fmtOf(sheet, a), id = `f-${sheet.replace(/\W+/g, "_")}-${a}`, base = `id="${id}" data-s="${h(sheet)}" data-a="${a}" data-c="${x.c}" data-r="${r}" aria-label="${h(x.label)}" autocomplete="off"`;
    if (/Oui, Non/i.test(x.label)) { const v = shown(sheet, a); return `<select ${base}>${["", "Oui", "Non", "Vu"].map((o) => `<option${o === v ? " selected" : ""}>${o}</option>`).join("")}</select>`; }
    const num = x.c !== undefined && !/date/i.test(x.label) && x.label !== "Désignation" && fmt !== "General" ? true : /^(Q|PU)$/i.test(x.label);
    const pct = /%/.test(fmt);
    const ph = isNew && x.label === "Désignation" ? "Nouvelle ligne…" : /date/i.test(x.label) ? "jj/mm/aaaa" : pct ? "%" : "";
    return `<input ${base}${num || pct ? ' inputmode="decimal" class="n"' : ""} value="${h(shown(sheet, a))}"${ph ? ` placeholder="${ph}"` : ""}>`;
  }
  function colClass(x, sheet, r) { const fmt = fmtOf(sheet, addr(x.c, r)); return x.label === "Désignation" ? "c-des" : /%/.test(fmt) ? "c-pct" : /date|justificatif/i.test(x.label) ? "c-txt" : "c-num"; }
  function blockSummary(sheet, b) {
    const f = b.foot[b.foot.length - 1], outs = new Set(b.cols.filter((x) => x.role === "out").map((x) => x.c));
    if (f) { const c = f.cells.find((c) => outs.has(c)); if (c) return { label: f.label, a: addr(c, f.r) }; }
    return null;
  }
  function blockBody(i, sheet, b) {
    const filled = b.rows.filter((r) => rowFilled(sheet, b, r)), next = b.rows.find((r) => !rowFilled(sheet, b, r));
    const rows = next != null ? [...filled, next] : filled;
    const head = `<tr>${b.cols.map((x) => `<th class="${x.role === "out" || x.label !== "Désignation" ? "n" : ""}">${h(x.label)}</th>`).join("")}<th></th></tr>`;
    const body = rows.map((r) => { const isNew = r === next;
      return `<tr data-r="${r}"${isNew ? ' class="nouvelle"' : ""}>${b.cols.map((x) => x.role === "in" ? `<td class="${colClass(x, sheet, r)}">${fieldFor(sheet, x, r, isNew)}</td>` : `<td class="calc" data-s="${h(sheet)}" data-o="${addr(x.c, r)}">${h(isNew ? "" : shown(sheet, addr(x.c, r)))}</td>`).join("")}<td>${isNew ? "" : `<button class="x" type="button" data-act="clear-row" data-b="${blockId(i, b)}" data-r="${r}" title="Effacer la ligne" aria-label="Effacer la ligne">×</button>`}</td></tr>`; }).join("");
    const firstOut = b.cols.findIndex((x) => x.role === "out");
    const foot = b.foot.map((f) => {
      const rate = f.rate ? ` <input data-s="${h(sheet)}" data-a="${addr(f.rate, f.r)}" id="f-${sheet.replace(/\W+/g, "_")}-${addr(f.rate, f.r)}" value="${h(shown(sheet, addr(f.rate, f.r)))}" inputmode="decimal" aria-label="Taux de ${h(f.label)}">` : "";
      const span = Math.max(1, firstOut < 0 ? b.cols.length : firstOut);
      return `<tr><td class="lib" colspan="${span}">${h(nice(f.label))}${rate}</td>${b.cols.slice(span).map((x) => f.cells.includes(x.c) ? `<td data-s="${h(sheet)}" data-o="${addr(x.c, f.r)}">${h(shown(sheet, addr(x.c, f.r)))}</td>` : "<td></td>").join("")}<td></td></tr>`;
    }).join("");
    const extra = b.foot.flatMap((f) => Object.entries(f.extra || {}).map(([c, lbl]) => `<span>${h(lbl)} : <b data-s="${h(sheet)}" data-o="${addr(+c, f.r)}">${h(shown(sheet, addr(+c, f.r)))}</b></span>`)).join("");
    const full = next == null ? `<p class="extra">Tableau complet : ${b.rows.length} lignes, comme dans le classeur.</p>` : "";
    return `<div class="tw"><table class="saisie"><thead>${head}</thead><tbody>${body}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ""}</table></div>${extra ? `<div class="extra">${extra}</div>` : ""}${full}`;
  }
  function blockCard(i, sheet, b) {
    const id = blockId(i, b), n = b.rows.filter((r) => rowFilled(sheet, b, r)).length, open = ui.open[id] != null ? ui.open[id] : n > 0;
    const sum = blockSummary(sheet, b), title = nice(b.title || b.group || "Tableau");
    const sub = [b.title && b.group && b.group !== b.title ? "" : "", ...b.sub.map(nice)].filter(Boolean).join(" · ");
    const search = [b.group, b.title, ...b.sub].join(" ").toLowerCase();
    return `<section class="bloc${n ? " plein" : ""}${open ? " ouvert" : ""}" data-id="${id}" data-q="${h(search)}" data-n="${n}">
      <button class="bloc-tete" type="button" data-act="toggle" data-b="${id}" aria-expanded="${open}">${ARROW}<h3>${h(title)}${sub ? `<small>${h(sub)}</small>` : ""}</h3>
        <span class="tags">${b.tva != null || model().schema[i].blocks.some((x) => x.tva != null) ? `<span class="tag tva">${tvaLabel(b.tva)}</span>` : ""}<span class="tag n" data-count="${id}">${n ? `${n} ligne${n > 1 ? "s" : ""}` : "Vide"}</span></span>
        ${sum ? `<span class="montant" title="${h(nice(sum.label))}">${h(nice(sum.label))} <span data-s="${h(sheet)}" data-o="${sum.a}" data-money>${eur(book.get(sheet, sum.a))}</span></span>` : ""}</button>
      ${open ? `<div class="bloc-corps" id="corps-${id}">${blockBody(i, sheet, b)}</div>` : ""}</section>`;
  }

  /* ----- Sections (récapitulatif, grilles) ----- */
  function sectionCard(sheet, se) {
    const cols = [...new Set(se.rows.flatMap((x) => x.cells))].sort((a, b) => a - b);
    const head = `<tr><th></th>${cols.map((c) => `<th class="n">${h(nice(se.heads[String(c)] || ""))}</th>`).join("")}</tr>`;
    const body = se.rows.map((x) => `<tr${/^(total|solde)/i.test(x.label) ? ' class="total"' : ""}><td class="lib">${h(nice(x.label))}</td>${cols.map((c) => {
      if (!x.cells.includes(c)) return "<td></td>";
      const a = addr(c, x.r), cell = cellOf(sheet, a);
      if (cell && cell.kind === 3) return `<td class="calc" data-s="${h(sheet)}" data-o="${a}">${h(shown(sheet, a))}</td>`;
      return `<td class="c-num"><input id="f-${sheet.replace(/\W+/g, "_")}-${a}" data-s="${h(sheet)}" data-a="${a}" data-c="${c}" data-r="${x.r}" value="${h(shown(sheet, a))}" class="${typeof (cell && cell.v) === "number" || /0|%/.test(fmtOf(sheet, a)) ? "n" : ""}" autocomplete="off" aria-label="${h(nice(x.label) + " " + nice(se.heads[String(c)] || ""))}"></td>`;
    }).join("")}</tr>`).join("");
    return `<section class="section">${se.title ? `<h2>${h(nice(se.title))}</h2>` : ""}<div class="tw"><table class="saisie">${cols.some((c) => se.heads[String(c)]) ? `<thead>${head}</thead>` : ""}<tbody>${body}</tbody></table></div></section>`;
  }

  /* ----- Vue d'une feuille ----- */
  function renderSheet(keepScroll) {
    const d = cur(), m = model(), i = Math.min(d.sheet || 0, m.sheets.length - 1), s = m.sheets[i], sc = m.schema[i];
    book = new E.Book(m, d.inputs);
    const intro = /^RECAP/i.test(s.name) ? "Montants calculés par le classeur à partir de vos saisies. Les cases modifiables (franchise, différés, précisions) se remplissent ici."
      : sc.blocks.length ? "Chaque tableau du classeur est une carte : ouvrez-la et saisissez les lignes. Les montants se calculent avec les formules du classeur." : "Saisissez les montants dans les cases.";
    let html = `<div class="tete"><div><h1>${h(sheetLabel(s.name))}</h1><p class="muted">${intro}</p></div>`;
    if (sc.blocks.length > 3) html += `<div class="outils"><input type="search" id="filtre" placeholder="Rechercher un tableau…" value="${h(ui.q)}" aria-label="Rechercher un tableau"><label class="bascule"><input type="checkbox" id="remplis"${ui.filled ? " checked" : ""}>Tableaux remplis</label><button class="btn sm ghost" type="button" data-act="fold">Tout replier</button></div>`;
    html += "</div>";
    let group = null;
    for (const b of sc.blocks) {
      if (b.group && b.group !== group && b.group !== b.title) { group = b.group; html += `<p class="groupe">${h(nice(group))}</p>`; }
      html += blockCard(i, s.name, b);
    }
    for (const se of sc.sections) html += sectionCard(s.name, se);
    if (!sc.blocks.length && !sc.sections.length) html += '<p class="vide">Rien à saisir sur cette feuille.</p>';
    const y = window.scrollY;
    $("#contenu").innerHTML = html;
    if (keepScroll) window.scrollTo(0, y);
    applyFilter(); renderMenu();
  }
  function applyFilter() {
    const q = ui.q.trim().toLowerCase();
    for (const el of $$(".bloc")) el.hidden = (q && !el.dataset.q.includes(q)) || (ui.filled && el.dataset.n === "0");
    for (const g of $$(".groupe")) { let n = g.nextElementSibling, any = false; while (n && n.classList.contains("bloc")) { if (!n.hidden) any = true; n = n.nextElementSibling; } g.hidden = !any; }
  }
  function refresh() {
    book.reset();
    for (const el of $$("[data-o]")) { const v = book.get(el.dataset.s, el.dataset.o), t = el.hasAttribute("data-money") ? eur(v) : E.format(v, fmtOf(el.dataset.s, el.dataset.o)); if (el.textContent !== t) el.textContent = t; el.classList.toggle("err", E.isErr(v)); }
    renderMenu();
    $("#dossier-pick").options[$("#dossier-pick").selectedIndex].textContent = dossierName(cur());
  }
  const blockById = (id) => { const [i, c1, r0] = id.split("-").map(Number); return { i, b: model().schema[i].blocks.find((b) => b.c1 === c1 && b.rows[0] === r0) }; };
  function rerenderBlock(id, focusId) {
    const { i, b } = blockById(id), s = model().sheets[i].name, card = $(`.bloc[data-id="${id}"]`); if (!card) return;
    const n = b.rows.filter((r) => rowFilled(s, b, r)).length;
    card.outerHTML = blockCard(i, s, b);
    applyFilter(); renderMenu();
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); } }
    return n;
  }

  /* ----- Saisie ----- */
  const contenu = $("#contenu");
  document.addEventListener("focusin", (e) => { const el = e.target; if (!el.dataset || !el.dataset.a || el.tagName !== "INPUT") return; el.value = shown(el.dataset.s, el.dataset.a, true); });
  document.addEventListener("focusout", (e) => { const el = e.target; if (!el.dataset || !el.dataset.a || el.tagName !== "INPUT") return; el.value = shown(el.dataset.s, el.dataset.a, false); });
  function onEdit(el) {
    setInput(el.dataset.s, el.dataset.a, el.value);
    const tr = el.closest("tr.nouvelle"), card = el.closest(".bloc");
    if (tr && card && el.value.trim()) { rerenderBlock(card.dataset.id, el.id); }
    else if (card) { const { i, b } = blockById(card.dataset.id), s = model().sheets[i].name, n = b.rows.filter((r) => rowFilled(s, b, r)).length; const t = $(`[data-count="${card.dataset.id}"]`); if (t) t.textContent = n ? `${n} ligne${n > 1 ? "s" : ""}` : "Vide"; card.dataset.n = n; }
    refresh();
  }
  document.addEventListener("input", (e) => { const el = e.target; if (el.dataset && el.dataset.a && el.tagName === "INPUT") onEdit(el); });
  document.addEventListener("change", (e) => { const el = e.target; if (el.dataset && el.dataset.a && el.tagName === "SELECT") onEdit(el); });
  contenu.addEventListener("keydown", (e) => {
    const el = e.target; if (!el.dataset || !el.dataset.a) return;
    const down = (e.key === "Enter" && !e.shiftKey) || (e.key === "ArrowDown" && el.tagName === "INPUT"), up = (e.key === "Enter" && e.shiftKey) || (e.key === "ArrowUp" && el.tagName === "INPUT");
    if (e.key === "Escape") { el.value = shown(el.dataset.s, el.dataset.a, true); return; }
    if (!down && !up) return;
    const table = el.closest("table"); if (!table) return;
    e.preventDefault();
    const same = $$(`[data-c="${el.dataset.c}"]`, table), r = +el.dataset.r;
    const next = up ? same.filter((x) => +x.dataset.r < r).pop() : same.find((x) => +x.dataset.r > r);
    if (next) next.focus();
  });
  contenu.addEventListener("input", (e) => { if (e.target.id === "filtre") { ui.q = e.target.value; applyFilter(); } });
  contenu.addEventListener("change", (e) => { if (e.target.id === "remplis") { ui.filled = e.target.checked; applyFilter(); } });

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
    const d = cur(), ref = (d.inputs[MODELS[d.key].sheets[0].name] || {}).A1;
    try {
      const bytes = await X.exportWorkbook(tplBytes(d.key), MODELS[d.key], d.inputs);
      const name = `CHIFFRAGE DOMMAGES ${String(ref != null && ref !== "" ? ref : PACK[d.key].label.toUpperCase()).replace(/[\\/:*?"<>|]+/g, "-")}.xlsx`;
      if (await saveFile(name, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))) toast(`Classeur exporté : ${name}`);
    } catch (err) { toast("L'export a échoué : " + err.message); }
  }
  async function importXlsx(file) {
    try {
      const { key, inputs } = await X.importWorkbook(new Uint8Array(await file.arrayBuffer()), MODELS);
      const d = { id: newId(), key, inputs, sheet: 0, updated: Date.now() };
      db.dossiers.push(d); db.current = d.id; ui.open = {}; save(); renderAll();
      toast(`${file.name} ouvert : contrat ${PACK[key].label}.`);
    } catch (err) { toast(err.message); }
  }

  /* ----- Dialogues ----- */
  const dlg = $("#dlg");
  function newDossierDialog() {
    dlg.innerHTML = `<form method="dialog"><h2>Nouveau dossier</h2>
      <fieldset class="gammes"><legend class="sr">Contrat</legend>${KEYS.map((k) => `<label><input type="radio" name="gamme" value="${k}"${cur().key === k ? " checked" : ""}>${h(PACK[k].label)}</label>`).join("")}</fieldset>
      <label for="nd-ref">Référence du dossier<input id="nd-ref" autocomplete="off" placeholder="7443"></label>
      <div class="foot"><button class="btn" value="no">Annuler</button><button class="btn primary" value="ok">Créer le dossier</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const key = ($("input[name=gamme]:checked", dlg) || {}).value || KEYS[0];
      const d = blankDossier(key, $("#nd-ref").value.trim()); db.dossiers.push(d); db.current = d.id; ui.open = {}; save(); renderAll();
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
      db.current = db.dossiers[0].id; save(); renderAll();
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
    if (a === "sheet") { cur().sheet = +el.dataset.v; save(); renderSheet(); window.scrollTo(0, 0); }
    else if (a === "toggle") { const id = el.dataset.b, card = el.closest(".bloc"), open = !card.classList.contains("ouvert"); ui.open[id] = open; rerenderBlock(id); if (open) { const f = $(`.bloc[data-id="${id}"] tr.nouvelle input`) || $(`.bloc[data-id="${id}"] input`); if (f) f.focus({ preventScroll: true }); } }
    else if (a === "fold") { for (const c of $$(".bloc")) ui.open[c.dataset.id] = false; renderSheet(true); }
    else if (a === "clear-row") { const { i, b } = blockById(el.dataset.b), s = model().sheets[i].name, r = +el.dataset.r, inp = cur().inputs[s] || {}; for (const x of b.cols) delete inp[addr(x.c, r)]; save(); rerenderBlock(el.dataset.b); refresh(); }
    else if (a === "new") newDossierDialog();
    else if (a === "import") $("#file-xlsx").click();
    else if (a === "export") exportXlsx();
    else if (a === "delete") deleteDialog();
    else if (a === "theme") toggleTheme();
    else if (a === "recap") { const i = model().sheets.findIndex((s) => /^RECAP/i.test(s.name)); if (i >= 0) { cur().sheet = i; save(); renderSheet(); window.scrollTo(0, 0); } }
  });
  $("#dossier-pick").addEventListener("change", (e) => { db.current = e.target.value; ui.open = {}; save(); renderAll(); });
  $("#file-xlsx").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importXlsx(f); e.target.value = ""; });

  function renderAll() { book = new E.Book(model(), cur().inputs); renderSynthese(); renderSheet(); }
  renderAll();
  window.ChiffMAT = { db: () => db, book: () => book, exportXlsx };
})();
