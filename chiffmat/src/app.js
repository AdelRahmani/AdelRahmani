/* ChiffMAT · poste de chiffrage.
   Les écrans sont générés à partir des classeurs : chaque tableau de saisie d'une feuille devient une carte,
   le récapitulatif et les grilles deviennent des sections. Saisie rapide vers le bon tableau, contrôles en continu,
   synthèse vivante, annuler / rétablir, recherche globale (Ctrl K). Les montants sont calculés par les formules
   du classeur ; l'export produit le classeur d'origine rempli. */
(async () => {
  const E = CMEngine, X = CMXlsx;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
  const eur = (v) => (typeof v === "number" ? EUR.format(v).replace(/\u202f/g, " ") : E.isErr(v) ? v.err : "—");
  const KEY = "chiffmat-classeurs-v1";
  const I = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    eclair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
    copie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    corbeille: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    fleche: '<svg class="fleche" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    err: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>',
    loupe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  };

  /* ----- Modèles embarqués ----- */
  const gz = Uint8Array.from(atob($("#modeles").textContent.trim()), (c) => c.charCodeAt(0));
  const PACK = JSON.parse(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  const KEYS = Object.keys(PACK), MODELS = Object.fromEntries(KEYS.map((k) => [k, PACK[k].model]));
  const tplBytes = (k) => Uint8Array.from(atob(PACK[k].xlsx), (c) => c.charCodeAt(0));

  /* ----- Barème IMH embarqué : articles, prix HT par zone (1 à 5), départements ----- */
  const BAR = $("#bareme") ? JSON.parse(await new Response(new Blob([Uint8Array.from(atob($("#bareme").textContent.trim()), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text()) : { sources: [], zones: {}, articles: [] };
  const nrm = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ART = new Map(BAR.articles.map((a) => [a.code, a]));
  const DEPS = Object.entries(BAR.zones).sort(([a], [b]) => a.localeCompare(b));
  const zoneOf = (d) => (d.dep && BAR.zones[d.dep] ? BAR.zones[d.dep][1] : null);
  const sentence = (t) => { const x = String(t).toLowerCase().replace(/\b(pvc|alu|vmc|wc|tv|hifi|uc|ri|mcs|rdc|imh|gem|pem)\b/g, (m) => m.toUpperCase()).replace(/\bm2\b/g, "m²").replace(/\bm3\b/g, "m³"); return x.charAt(0).toUpperCase() + x.slice(1); };
  const UNIT = { forfait: "le forfait", u: "l'unité", "m²": "le m²", ml: "le ml", "m³": "le m³", ensemble: "l'ensemble", caisson: "le caisson", semaine: "la semaine", h: "l'heure", "%": "plus-value", devis: "sur devis" };
  const num2 = (v) => String(Math.round(v * 100) / 100).replace(".", ",");
  function artPrice(a, z) {
    if (!a.prix) return "Sur devis";
    if (a.unite === "%") return `+${num2(a.prix[z ? z - 1 : 0])} %`;
    if (z) return eur(a.prix[z - 1]);
    return a.prix[0] === a.prix[4] ? eur(a.prix[0]) : `${eur(a.prix[0])} à ${eur(a.prix[4])}`;
  }
  const INDEX = BAR.articles.map((a) => ({ a, t: nrm(a.titre), all: nrm([a.titre, a.rubrique, a.chapitre, a.code, a.description].join(" ")) }));
  function searchArticles(q, n = 6) {
    const w = nrm(q).split(/[^a-z0-9²³]+/).filter((x) => x.length >= 2);
    if (!w.length) return [];
    return INDEX.filter((x) => w.every((y) => x.all.includes(y)))
      .map((x) => ({ a: x.a, sc: w.reduce((n2, y) => n2 + (x.t.includes(y) ? 3 : 0) + (new RegExp("(^|[^a-z])" + y.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(x.t) ? 2 : 0), 0) - x.t.length / 200 }))
      .sort((p, q2) => q2.sc - p.sc).slice(0, n).map((x) => x.a);
  }

  /* ----- Dossiers (enregistrés dans le navigateur) ----- */
  const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blankDossier = (key, ref) => { const d = { id: newId(), key, inputs: {}, sheet: 0, updated: Date.now() }; if (ref) d.inputs[MODELS[key].sheets[0].name] = { A1: E.parseInput(ref) }; return d; };
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { db = null; }
  if (!db || !Array.isArray(db.dossiers)) db = { dossiers: [] };
  db.dossiers = db.dossiers.filter((d) => MODELS[d.key]);
  if (!db.dossiers.length) { const d = blankDossier(KEYS.includes("CONFIANCE") ? "CONFIANCE" : KEYS[0]); db.dossiers.push(d); db.current = d.id; }
  let saveT = null, savedAt = Date.now();
  const flush = () => { clearTimeout(saveT); saveT = null; try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* stockage indisponible : le dossier reste ouvert en mémoire */ } savedAt = Date.now(); renderEtat(); };
  const save = () => { cur().updated = Date.now(); clearTimeout(saveT); saveT = setTimeout(flush, 350); renderEtat(true); };
  addEventListener("pagehide", () => { if (saveT) flush(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && saveT) flush(); });
  const cur = () => db.dossiers.find((d) => d.id === db.current) || db.dossiers[0];
  const model = () => MODELS[cur().key];
  let book = null;
  const ui = { open: {}, sel: {}, showEmpty: false };
  try { Object.assign(ui.sel, JSON.parse(sessionStorage.getItem(KEY + "-sel") || "{}")); } catch { /* sans stockage */ }
  function renderEtat(pending) {
    const el = $("#etat"); if (!el) return;
    el.classList.toggle("en-cours", !!pending);
    el.textContent = pending ? "Enregistrement…" : `Enregistré à ${new Date(savedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
  }

  /* ----- Annuler / rétablir ----- */
  const hist = { undo: [], redo: [], editing: null };
  const snap = () => JSON.stringify(cur().inputs);
  function checkpoint(tag) {
    if (tag && hist.editing === tag) return;
    hist.editing = tag || null;
    hist.undo.push({ id: cur().id, s: snap() }); if (hist.undo.length > 200) hist.undo.shift();
    hist.redo = []; renderUndo();
  }
  function travel(from, to) {
    const st = from.pop(); if (!st) return false;
    const d = db.dossiers.find((x) => x.id === st.id); if (!d) return false;
    db.current = d.id; to.push({ id: d.id, s: JSON.stringify(d.inputs) }); d.inputs = JSON.parse(st.s);
    hist.editing = null; save(); renderAll(true); return true;
  }
  const undo = () => { if (travel(hist.undo, hist.redo)) toast("Modification annulée."); renderUndo(); };
  const redo = () => { if (travel(hist.redo, hist.undo)) toast("Modification rétablie."); renderUndo(); };
  function renderUndo() { $("#undo").disabled = !hist.undo.length; $("#redo").disabled = !hist.redo.length; }

  /* ----- Libellés ----- */
  const ACC = { BATIMENTS: "bâtiments", SOCIETAIRE: "sociétaire", DEPENDANCES: "dépendances", CLOTURES: "clôtures", CLOTURE: "clôture", DEMOLITION: "démolition", DETERIORATIONS: "détériorations", IMMOBILIERES: "immobilières", REALISES: "réalisés", REALISEE: "réalisée", ELECTRIQUES: "électriques", DEPLACEMENT: "déplacement", PREJ: "préjudices", PREJUDICES: "préjudices", AMENAGEMENTS: "aménagements", EXT: "extérieurs", RECAPITULATIF: "récapitulatif", DEPASSEMENT: "dépassement", REPARATION: "réparation", DEBLAIS: "déblais", "D'HABITATION": "d'habitation", BACHAGE: "bâchage", "D'EAU": "d'eau", GARANTIE: "garantie" };
  const KEEP = /^(TCE|TVA|TTC|HT|VAN|VVD|IRSI)$/;
  function nice(t) {
    const s = String(t || "").replace(/\s*\.?\/{3,}\s*/g, " ").replace(/\s+/g, " ").trim();
    if (!s || s !== s.toUpperCase() || !/[A-Z]{3}/.test(s)) return s;
    const out = s.split(/(\s+|-)/).map((w) => (KEEP.test(w) ? w : ACC[w] || w.toLowerCase())).join("");
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  const SHEET_NAMES = [[/^IMMOBILIER/, "Immobilier"], [/^REPARATION REMPLACEMENT/, "Réparation, remplacement"], [/^MOBILIER/, "Mobilier"], [/^AUTRES PREJ/, "Autres préjudices"], [/^AMENAGEMENTS EXT/, "Aménagements extérieurs"], [/^RECAP/, "Récapitulatif"], [/^DEPASSEMENT/, "Dépassement de plafonds"], [/^DOMMAGES NON GARANTIS/, "Dommages non garantis"]];
  const sheetLabel = (name) => (SHEET_NAMES.find(([re]) => re.test(name)) || [, nice(name)])[1];
  const tvaLabel = (t) => (t == null ? "Sans TVA" : t === 0 ? "Exonéré de TVA" : `TVA ${String(Math.round(t * 1000) / 10).replace(".", ",")} %`);
  const blockTitle = (b) => nice(b.title || b.group || "Tableau");
  const blockFull = (i, b) => { const sc = model().schema[i]; const showTva = b.tva != null || sc.blocks.some((x) => x.tva != null); return [b.group && b.group !== b.title ? nice(b.group) : "", blockTitle(b) + (b.sub.length ? " · " + b.sub.map(nice).join(" · ") : "")].filter(Boolean).join(" › ") + (showTva ? " · " + tvaLabel(b.tva) : ""); };

  /* ----- Cellules ----- */
  const cellOf = (sheet, a) => book.cells[sheet] && book.cells[sheet].get(a);
  const fmtOf = (sheet, a) => { const c = cellOf(sheet, a); return c ? model().styles[c.sid].fmt : "General"; };
  const shown = (sheet, a, editing) => { const c = cellOf(sheet, a), v = book.get(sheet, a); if (c && c.kind === 7 && v === c.v) return ""; return editing ? E.editText(v, fmtOf(sheet, a)) : E.format(v, fmtOf(sheet, a)); };
  const raw = (sheet, a) => { const inp = cur().inputs[sheet]; return inp && Object.prototype.hasOwnProperty.call(inp, a) ? inp[a] : undefined; };
  const hasInput = (sheet, a) => { const v = raw(sheet, a); return v != null && v !== ""; };
  const addr = (c, r) => E.colName(c) + r;
  const sid = (sheet) => sheet.replace(/\W+/g, "_");
  const rowFilled = (sheet, b, r) => b.cols.some((x) => x.role === "in" && hasInput(sheet, addr(x.c, r)));
  function setInput(sheet, a, text, parsed) {
    const d = cur(), cell = cellOf(sheet, a), v = parsed !== undefined ? parsed : E.parseInput(text, fmtOf(sheet, a)), inp = (d.inputs[sheet] = d.inputs[sheet] || {});
    const tplV = cell && cell.v != null && cell.kind !== 7 ? cell.v : null;
    if (v === tplV || (v == null && (tplV == null || (cell && cell.kind === 7)))) delete inp[a]; else inp[a] = v;
    if (!Object.keys(inp).length) delete d.inputs[sheet];
    save();
  }
  const blockId = (i, b) => `${i}-${b.c1}-${b.rows[0]}`;
  const blockById = (id) => { const [i, c1, r0] = id.split("-").map(Number); return { i, b: model().schema[i].blocks.find((b) => b.c1 === c1 && b.rows[0] === r0) }; };
  const filledRows = (sheet, b) => b.rows.filter((r) => rowFilled(sheet, b, r));
  function blockSummary(sheet, b) {
    const f = b.foot[b.foot.length - 1], outs = new Set(b.cols.filter((x) => x.role === "out").map((x) => x.c));
    if (f) { const c = f.cells.find((c) => outs.has(c)); if (c) return { label: f.label, a: addr(c, f.r) }; }
    return null;
  }
  function sheetTotal(i) {
    const s = model().sheets[i], sc = model().schema[i]; let t = 0, any = false;
    for (const b of sc.blocks) { const sm = blockSummary(s.name, b); if (!sm) continue; const v = book.get(s.name, sm.a); if (typeof v === "number") { t += v; any = true; } }
    return any ? t : null;
  }
  function sheetCount(i) {
    const s = model().sheets[i], sc = model().schema[i]; let n = 0;
    for (const b of sc.blocks) n += filledRows(s.name, b).length;
    for (const se of sc.sections) for (const row of se.rows) if (row.cells.some((c) => hasInput(s.name, addr(c, row.r)))) n++;
    return n;
  }
  const kindOfCol = (x) => (x.label === "Désignation" ? "des" : /Oui, Non/i.test(x.label) ? "just" : /date/i.test(x.label) ? "date" : "num");

  /* ----- Contrôles ----- */
  function controls() {
    const out = [], m = model(), s0 = m.sheets[0].name;
    if (!hasInput(s0, "A1")) out.push({ lvl: "warn", t: "Référence du dossier non renseignée", s: "Elle nomme le fichier exporté.", go: { ref: true } });
    m.sheets.forEach((s, i) => {
      for (const b of m.schema[i].blocks) {
        const id = blockId(i, b), name = `${sheetLabel(s.name)} › ${blockTitle(b)}`;
        const fr = filledRows(s.name, b);
        for (const r of fr) {
          const ins = b.cols.filter((x) => x.role === "in"), des = ins.find((x) => kindOfCol(x) === "des");
          const nums = ins.filter((x) => kindOfCol(x) === "num" && !/%/.test(fmtOf(s.name, addr(x.c, r)))), pcts = ins.filter((x) => /%/.test(fmtOf(s.name, addr(x.c, r))));
          const line = des && hasInput(s.name, addr(des.c, r)) ? `« ${String(raw(s.name, addr(des.c, r))).slice(0, 40)} »` : `ligne ${b.rows.indexOf(r) + 1}`;
          if (des && !hasInput(s.name, addr(des.c, r))) out.push({ lvl: "warn", t: "Ligne sans désignation", s: name, go: { id, r, c: des.c } });
          const miss = nums.filter((x) => !hasInput(s.name, addr(x.c, r)));
          if (nums.length && miss.length === nums.length) out.push({ lvl: "warn", t: `Montant à saisir pour ${line}`, s: name, go: { id, r, c: miss[0].c } });
          else if (miss.length && nums.length >= 2 && miss.length < nums.length && miss.some((x) => /^(Q|PU)$/i.test(x.label))) out.push({ lvl: "warn", t: `${miss.map((x) => x.label).join(" et ")} manquant pour ${line}`, s: name, go: { id, r, c: miss[0].c } });
          for (const x of pcts) { const v = raw(s.name, addr(x.c, r)); if (typeof v === "number" && (v < 0 || v > 1)) out.push({ lvl: "err", t: `Taux de vétusté hors limites (${E.format(v, "0%")}) pour ${line}`, s: name, go: { id, r, c: x.c } }); }
          if (pcts.length && pcts.every((x) => !hasInput(s.name, addr(x.c, r))) && nums.some((x) => hasInput(s.name, addr(x.c, r)))) out.push({ lvl: "info", t: `Vétusté non saisie pour ${line} : 0 % appliqué`, s: name, go: { id, r, c: pcts[0].c } });
          const l = barLink(s.name, b, r), puc = b.cols.find((x) => x.role === "in" && /^PU$/i.test(x.label)), z = zoneOf(cur());
          if (l && puc && l.a.prix && l.a.unite !== "%" && z) { const pu = raw(s.name, addr(puc.c, r)), ref = l.a.prix[z - 1]; if (typeof pu === "number" && pu > ref + 0.005) out.push({ lvl: "warn", t: `PU au-dessus du barème IMH pour ${line}`, s: `${l.code} · ${eur(pu)} saisi, ${eur(ref)} en zone ${z} · ${name}`, go: { id, r, c: puc.c } }); }
          for (const x of b.cols.filter((x) => x.role === "out")) { if (E.isErr(book.get(s.name, addr(x.c, r)))) { out.push({ lvl: "err", t: `Calcul impossible (${book.get(s.name, addr(x.c, r)).err}) pour ${line}`, s: `${name} · vérifier les nombres saisis`, go: { id, r, c: x.c } }); break; } }
        }
        if (fr.length && fr.length === b.rows.length) out.push({ lvl: "info", t: `Tableau complet (${b.rows.length} lignes)`, s: `${name} · le classeur n'a pas de ligne supplémentaire ici`, go: { id } });
      }
    });
    if (DEPS.length && !cur().dep && m.sheets.some((s, i) => m.schema[i].blocks.some((b) => filledRows(s.name, b).length))) out.push({ lvl: "info", t: "Lieu du sinistre non renseigné", s: "Le barème IMH fixe ses prix par zone : choisir le département dans la fiche du dossier.", go: { dep: true } });
    const rec = m.sheets.findIndex((s) => /^RECAP/i.test(s.name));
    if (rec >= 0) { const se = m.schema[rec].sections.flatMap((x) => x.rows).find((x) => /^Franchise/i.test(x.label)); if (se) { const a = addr(se.cells[0], se.r); if (!book.get(m.sheets[rec].name, a)) out.push({ lvl: "info", t: "Franchise à 0 €", s: "Récapitulatif · à saisir si le contrat en prévoit une", go: { sheet: rec, a } }); } }
    const rank = { err: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
  }

  /* ----- Bandeau de règlement et contrôles ----- */
  function recapKpis() {
    const m = model(), rec = m.sheets.find((s) => /^RECAP/i.test(s.name)); if (!rec) return [];
    const txt = (row, c) => { const x = row[3].find((y) => y[0] === c); return x && typeof x[3] === "string" ? x[3].trim() : ""; };
    const solde = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /^Solde ou total/i.test(String(x[3]).trim())));
    const head = rec.rows.find((row) => row[3].some((x) => x[2] === 2 && /Acompte/i.test(String(x[3]))) && row[3].some((x) => x[2] === 2 && /^Total/i.test(String(x[3]).trim())));
    if (!solde || !head) return [];
    return head[3].filter((x) => x[2] === 2 && x[0] > 2).map((x) => ({ label: txt(head, x[0]), sheet: rec.name, a: addr(x[0], solde[0]) }));
  }
  const COLORS = ["var(--violet-c)", "var(--bleu-c)", "var(--vert-c)"];
  const SHORT = [[/^Acompte/i, "Acompte"], [/facture/i, "Différé facture"], [/recours/i, "Différé recours"]];
  function renderBandeau() {
    const k = recapKpis(), total = k[k.length - 1], parts = k.slice(0, -1), ctl = controls();
    ui.ctl = ctl;
    const vals = parts.map((x) => book.get(x.sheet, x.a)), pos = vals.map((v) => (typeof v === "number" && v > 0 ? v : 0)), sum = pos.reduce((a, b) => a + b, 0) || 1;
    const nErr = ctl.filter((c) => c.lvl === "err").length, nWarn = ctl.filter((c) => c.lvl === "warn").length;
    const state = nErr ? "err" : nWarn ? "warn" : "ok";
    $("#bandeau").innerHTML = `${total ? `<button class="b-total" type="button" data-act="recap" title="Voir le récapitulatif"><span>${h(total.label === "Total" ? "Total à régler" : total.label)}</span><b data-s="${h(total.sheet)}" data-o="${total.a}" data-money>${eur(book.get(total.sheet, total.a))}</b></button>
      <div class="b-parts">${parts.map((x, j) => `<button class="b-part" type="button" data-act="recap" title="${h(x.label)}"><i style="background:${COLORS[j % 3]}"></i><span>${h((SHORT.find(([re]) => re.test(x.label)) || [, x.label])[1])}</span><b data-s="${h(x.sheet)}" data-o="${x.a}" data-money>${eur(vals[j])}</b></button>`).join("")}
        <div class="barre" aria-hidden="true">${pos.map((v, j) => `<i style="width:${(v / sum * 100).toFixed(2)}%;background:${COLORS[j % 3]}"></i>`).join("")}</div></div>` : ""}
      <button class="b-ctl ${state}" type="button" data-act="controles" aria-haspopup="dialog">${I[state === "ok" ? "ok" : state === "err" ? "err" : "warn"]}<span>${ctl.length ? `${ctl.length} point${ctl.length > 1 ? "s" : ""} à vérifier` : "Tout est cohérent"}</span></button>`;
    if ($("#tiroir").open) renderTiroir();
  }
  function renderTiroir() {
    const ctl = ui.ctl || [];
    $("#tiroir").innerHTML = `<div class="tiroir-tete"><h2>Contrôles</h2><button class="x" type="button" data-act="fermer-tiroir" aria-label="Fermer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <p class="muted">Vérifiés en continu pendant la saisie. Cliquez sur un point pour aller à la ligne.</p>
      <div class="controles">${ctl.length ? ctl.map((c, j) => `<button class="controle ${c.lvl}" type="button" data-act="go" data-v="${j}">${I[c.lvl]}<span>${h(c.t)}<small>${h(c.s)}</small></span></button>`).join("") : `<p class="tout-bon">${I.ok}Aucune anomalie détectée</p>`}</div>`;
  }
  function renderHeader() {
    const d = cur();
    $("#dossier-pick").innerHTML = db.dossiers.slice().sort((a, b) => b.updated - a.updated).map((x) => `<option value="${x.id}"${x.id === d.id ? " selected" : ""}>${h(dossierName(x))}</option>`).join("");
    renderUndo(); renderEtat();
  }
  const dossierName = (d) => { const v = (d.inputs[MODELS[d.key].sheets[0].name] || {}).A1; return (v != null && v !== "" ? `Dossier ${v}` : "Dossier sans référence") + ` · ${PACK[d.key].label}`; };

  /* ----- Menu ----- */
  function renderMenu() {
    const d = cur(), m = model(), s0 = m.sheets[0].name;
    const ph = (a) => { const c = cellOf(s0, a); return c && c.kind === 7 ? c.v : ""; };
    const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest("#menu") ? document.activeElement.id : null;
    const items = m.sheets.map((s, i) => ({ i, s }));
    const main = items.filter((x) => !/^(RECAP|DEPASSEMENT|DOMMAGES NON)/.test(x.s.name)), rest = items.filter((x) => /^(RECAP|DEPASSEMENT|DOMMAGES NON)/.test(x.s.name));
    const item = (x) => { const n = sheetCount(x.i), t = m.schema[x.i].blocks.length ? sheetTotal(x.i) : null; return `<button class="menu-item${x.i === (d.sheet || 0) ? " on" : ""}" type="button" data-act="sheet" data-v="${x.i}"${x.i === (d.sheet || 0) ? ' aria-current="page"' : ""}><span>${h(sheetLabel(x.s.name))}</span>${t ? `<b class="m-v">${eur(t)}</b>` : n ? `<span class="m-n">${n}</span>` : "<span></span>"}</button>`; };
    $("#menu").innerHTML = `<section class="dossier-carte"><div class="d-tete"><span class="chip">${h(PACK[d.key].label)}</span><button class="lien" type="button" data-act="delete">Supprimer</button></div>
        <label>Référence du dossier<input id="ref-A1" data-s="${h(s0)}" data-a="A1" value="${h(shown(s0, "A1"))}" placeholder="${h(ph("A1"))}" autocomplete="off"></label>
        <label>Seconde ligne d'en-tête<input id="ref-A2" data-s="${h(s0)}" data-a="A2" value="${h(shown(s0, "A2"))}" placeholder="${h(ph("A2"))}" autocomplete="off"></label>
        ${DEPS.length ? `<label>Lieu du sinistre${depSelect("dep", d.dep)}</label>${zoneOf(d) ? `<p class="zone">Barème IMH · <b>zone ${zoneOf(d)}</b></p>` : ""}` : ""}</section>
      <p class="menu-titre">Chiffrage</p>${main.map(item).join("")}<p class="menu-titre">Synthèse</p>${rest.map(item).join("")}`;
    if (focused) { const el = document.getElementById(focused); if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch { /* champ sans curseur */ } } }
  }

  const depSelect = (id, v) => `<select id="${id}" aria-label="Département du lieu du sinistre"><option value="">Département…</option>${DEPS.map(([k, [n, z]]) => `<option value="${k}"${v === k ? " selected" : ""}>${k} · ${h(n)} — zone ${z}</option>`).join("")}</select>`;

  /* ----- Cartes de tableau ----- */
  function fieldFor(sheet, x, r, isNew) {
    const a = addr(x.c, r), fmt = fmtOf(sheet, a), k = kindOfCol(x), id = `f-${sid(sheet)}-${a}`, base = `id="${id}" data-s="${h(sheet)}" data-a="${a}" data-c="${x.c}" data-r="${r}" aria-label="${h(x.label)}" autocomplete="off"`;
    if (k === "just") { const v = shown(sheet, a); return `<select ${base}>${["", "Oui", "Non", "Vu"].map((o) => `<option${o === v ? " selected" : ""}>${o}</option>`).join("")}</select>`; }
    const pct = /%/.test(fmt), num = k === "num";
    const ph = isNew && k === "des" ? "Nouvelle ligne…" : k === "date" ? "jj/mm/aaaa" : pct ? "%" : "";
    return `<input ${base}${num ? ' inputmode="decimal" class="n"' : ""}${k === "des" ? ' list="designations"' : ""} value="${h(shown(sheet, a))}"${ph ? ` placeholder="${ph}"` : ""}>`;
  }
  function barLink(sheet, b, r) {
    const dc = b.cols.find((x) => kindOfCol(x) === "des"); if (!dc) return null;
    const l = (cur().bareme || {})[`${sheet}!${addr(dc.c, r)}`];
    return l && raw(sheet, addr(dc.c, r)) === l.t && ART.get(l.code) ? { ...l, a: ART.get(l.code) } : null;
  }
  const imhMark = (sheet, b, r) => { const l = barLink(sheet, b, r); return l ? `<i class="imh" title="Article ${h(l.code)} du barème IMH">IMH</i>` : ""; };
  const colClass = (x, sheet, r) => { const k = kindOfCol(x); return k === "des" ? "c-des" : /%/.test(fmtOf(sheet, addr(x.c, r))) ? "c-pct" : k === "num" ? "c-num" : "c-txt"; };
  function blockBody(i, sheet, b) {
    const filled = filledRows(sheet, b), next = b.rows.find((r) => !rowFilled(sheet, b, r)), rows = next != null ? [...filled, next] : filled, id = blockId(i, b);
    const head = `<tr><th></th>${b.cols.map((x) => `<th class="${kindOfCol(x) === "des" || kindOfCol(x) === "just" || kindOfCol(x) === "date" ? "" : "n"}">${h(x.label)}</th>`).join("")}<th></th></tr>`;
    const body = rows.map((r) => { const isNew = r === next;
      return `<tr data-r="${r}" class="${isNew ? "nouvelle" : "ligne"}"><td class="no">${isNew ? "+" : b.rows.indexOf(r) + 1}${isNew ? "" : imhMark(sheet, b, r)}</td>${b.cols.map((x) => x.role === "in" ? `<td class="${colClass(x, sheet, r)}">${fieldFor(sheet, x, r, isNew)}</td>` : `<td class="calc" data-s="${h(sheet)}" data-o="${addr(x.c, r)}">${h(isNew ? "" : shown(sheet, addr(x.c, r)))}</td>`).join("")}
        <td>${isNew ? "" : `<span class="actions-ligne"><button class="x" type="button" data-act="dup-row" data-b="${id}" data-r="${r}" title="Dupliquer la ligne" aria-label="Dupliquer la ligne">${I.copie}</button><button class="x del" type="button" data-act="clear-row" data-b="${id}" data-r="${r}" title="Effacer la ligne" aria-label="Effacer la ligne">${I.corbeille}</button></span>`}</td></tr>`; }).join("");
    const firstOut = b.cols.findIndex((x) => x.role === "out");
    const foot = b.foot.map((f) => {
      const rate = f.rate ? ` <input data-s="${h(sheet)}" data-a="${addr(f.rate, f.r)}" id="f-${sid(sheet)}-${addr(f.rate, f.r)}" value="${h(shown(sheet, addr(f.rate, f.r)))}" inputmode="decimal" aria-label="Taux de ${h(f.label)}">` : "";
      const span = Math.max(1, firstOut < 0 ? b.cols.length : firstOut) + 1;
      return `<tr><td class="lib" colspan="${span}">${h(nice(f.label))}${rate}</td>${b.cols.slice(span - 1).map((x) => f.cells.includes(x.c) ? `<td data-s="${h(sheet)}" data-o="${addr(x.c, f.r)}">${h(shown(sheet, addr(x.c, f.r)))}</td>` : "<td></td>").join("")}<td></td></tr>`;
    }).join("");
    const extra = b.foot.flatMap((f) => Object.entries(f.extra || {}).map(([c, lbl]) => `<span>${h(lbl)} : <b data-s="${h(sheet)}" data-o="${addr(+c, f.r)}">${h(shown(sheet, addr(+c, f.r)))}</b></span>`)).join("");
    const full = next == null ? `<p class="extra">Tableau complet : ${b.rows.length} lignes, comme dans le classeur.</p>` : "";
    return `<div class="tw"><table class="saisie"><thead>${head}</thead><tbody>${body}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ""}</table></div>${extra ? `<div class="extra">${extra}</div>` : ""}${full}`;
  }
  function blockCard(i, sheet, b) {
    const id = blockId(i, b), n = filledRows(sheet, b).length, open = ui.open[id] != null ? ui.open[id] : false;
    const sum = blockSummary(sheet, b), sub = b.sub.map(nice).join(" · "), showTva = b.tva != null || model().schema[i].blocks.some((x) => x.tva != null);
    const search = [b.group, b.title, ...b.sub, tvaLabel(b.tva)].join(" ").toLowerCase();
    return `<section class="bloc${n ? " plein" : ""}${open ? " ouvert" : ""}" data-id="${id}" data-q="${h(search)}" data-n="${n}">
      <button class="bloc-tete" type="button" data-act="toggle" data-b="${id}" aria-expanded="${open}">${I.fleche}<h3>${h(blockTitle(b))}${sub ? `<small>${h(sub)}</small>` : ""}</h3>
        <span class="tags">${showTva ? `<span class="tag tva">${tvaLabel(b.tva)}</span>` : ""}<span class="tag ${n ? "n" : "zero"}" data-count="${id}">${n ? `${n} ligne${n > 1 ? "s" : ""}` : "Vide"}</span></span>
        ${sum ? `<span class="montant"><small>${h(nice(sum.label))}</small><span data-s="${h(sheet)}" data-o="${sum.a}" data-money>${eur(book.get(sheet, sum.a))}</span></span>` : ""}</button>
      ${open ? `<div class="bloc-corps">${blockBody(i, sheet, b)}</div>` : ""}</section>`;
  }

  /* ----- Composer une ligne : l'expert décrit, l'application range dans le bon tableau du classeur ----- */
  const FACETS = [["local", "Local"], ["ouvrage", "Nature"], ["real", "Réalisé par"], ["tva", "TVA"]];
  function facets(b) {
    const all = [b.title, ...b.sub].join(" ");
    const real = /\bPOSE\b/i.test(all) ? "Pose par l'assuré" : /FOURNITURE/i.test(all) ? "Fourniture par l'assuré" : /R[ÉE]ALIS[ÉE]+S? PAR LE SOCI[ÉE]TAIRE/i.test(all) ? "L'assuré" : /NON ASSUJETTI/i.test(all) ? "Entreprise non assujettie à la TVA" : "Entreprise";
    const strip = (t) => String(t || "").replace(/\s*\b(FOURNITURES?|POSE)\b.*$/i, "").replace(/^Travaux R[ée]alis[ée]s par le Soci[ée]taire$/i, "").replace(/\s*\((exo TVA|e)\)?\s*$/i, "").replace(/\s*\(exo TVA\)/i, "").replace(/\s*-\s*Plafond.*$/i, "").trim();
    let ouvrage = strip(b.title);
    if (!ouvrage) ouvrage = b.sub.map(strip).find((x) => x && !/NON ASSUJETTI/i.test(x)) || b.group;
    const plafond = ([b.title, ...b.sub].join(" ").match(/Plafond.*$/i) || [""])[0];
    return { local: /Garantie acquise/i.test(b.group) ? "" : nice(b.group), ouvrage: nice(ouvrage), real, tva: tvaLabel(b.tva), plafond: nice(plafond) };
  }
  function sheetBlocks(i) { const s = model().sheets[i].name; return model().schema[i].blocks.map((b) => ({ b, id: blockId(i, b), f: facets(b), n: filledRows(s, b).length })); }
  const activeFacets = (list) => FACETS.filter(([k]) => new Set(list.map((x) => x.f[k])).size > 1).map(([k]) => k);
  function lineTitle(i, x, withLocal) { const keys = activeFacets(sheetBlocks(i)).filter((k) => withLocal || k !== "local"); return keys.map((k) => x.f[k]).filter(Boolean).join(" · ") || x.f.ouvrage; }
  function composer(i) {
    const m = model(), s = m.sheets[i], list = sheetBlocks(i); if (!list.length) return "";
    let curId = ui.sel[s.name] && list.find((x) => x.id === ui.sel[s.name]) ? ui.sel[s.name] : list[0].id;
    ui.sel[s.name] = curId;
    const cx = list.find((x) => x.id === curId), keys = activeFacets(list);
    let pool = list;
    const groups = keys.map((k) => {
      const opts = [...new Set(pool.map((x) => x.f[k]))], label = FACETS.find(([kk]) => kk === k)[1];
      const html = opts.length > 6 || opts.some((o) => o.length > 46)
        ? `<label class="facette large"><span>${label}</span><select data-facet="${k}" aria-label="${label}">${opts.map((o) => `<option${o === cx.f[k] ? " selected" : ""}>${h(o)}</option>`).join("")}</select></label>`
        : `<div class="facette" role="radiogroup" aria-label="${label}"><span>${label}</span><div class="segments">${opts.map((o) => `<button type="button" role="radio" aria-checked="${o === cx.f[k]}" class="seg${o === cx.f[k] ? " on" : ""}" data-act="facet" data-k="${k}" data-v="${h(o)}">${h(o)}</button>`).join("")}</div></div>`;
      pool = pool.filter((x) => x.f[k] === cx.f[k]);
      return html;
    }).join("");
    const b = cx.b, ins = b.cols.filter((x) => x.role === "in"), r0 = b.rows[0], free = b.rows.filter((r) => !rowFilled(s.name, b, r)).length;
    const fields = ins.map((x) => {
      const k = kindOfCol(x), pct = /%/.test(fmtOf(s.name, addr(x.c, r0))), id = `qa-${x.c}`;
      if (k === "just") return `<label class="f-just">${h(x.label.replace(/\s*Oui, Non, Vu/i, ""))}<select id="${id}" data-qa="${x.c}" data-lab="${h(x.label)}">${["", "Oui", "Non", "Vu"].map((o) => `<option>${o}</option>`).join("")}</select></label>`;
      const lab = k === "des" ? "Désignation" : x.label.replace(/^Vétusté · Taux$/, "Vétusté");
      return `<label class="${k === "des" ? "f-des" : pct ? "f-pct" : k === "date" ? "f-date" : "f-num"}">${h(lab)}<span class="unite"${pct ? ' data-u="%"' : k === "num" && /PU|valeur|prix|montant/i.test(x.label) ? ' data-u="€"' : ""}><input id="${id}" data-qa="${x.c}" data-lab="${h(x.label)}" autocomplete="off"${k === "des" ? ` data-des="1" placeholder="${BAR.articles.length ? "Que faut-il chiffrer ? (barème IMH)" : "Que faut-il chiffrer ?"}" role="combobox" aria-autocomplete="list" aria-controls="suggest" aria-expanded="false"` : k === "num" ? ' inputmode="decimal"' : ' placeholder="jj/mm/aaaa"'}></span></label>`;
    }).join("");
    const where = `${sheetLabel(s.name)} › ${blockTitle(b)}${b.sub.length ? " · " + b.sub.map(nice).join(" · ") : ""}${b.tva != null || list.some((x) => x.b.tva != null) ? " · " + tvaLabel(b.tva) : ""}`;
    return `<section class="composer" aria-label="Ajouter une ligne"><div class="composer-tete"><h2>${I.plus}Ajouter une ligne</h2>${cx.f.plafond ? `<span class="tag plafond">${h(cx.f.plafond)}</span>` : ""}</div>
      ${groups ? `<div class="facettes">${groups}</div>` : ""}
      <form class="champs" id="qa-form" autocomplete="off">${fields}<button class="btn primary ajouter" type="submit">${I.plus}<span>Ajouter</span></button></form>
      <div class="suggest" id="suggest" role="listbox" aria-label="Articles du barème IMH" hidden></div>${pickNote()}
      <p class="destination">${I.fleche}<span>Ira dans <b>${h(where)}</b>${free ? ` · ${free} ligne${free > 1 ? "s" : ""} libre${free > 1 ? "s" : ""} sur ${b.rows.length}` : " · tableau complet"}</span><span class="muted"><kbd>Entrée</kbd> ajoute · <kbd>/</kbd> revient ici</span></p></section>`;
  }
  /* Article du barème choisi pour la ligne en cours */
  function pickNote() {
    const p = ui.pick; if (!p) return "";
    const a = ART.get(p.code), z = zoneOf(cur());
    return `<p class="choisi">${I.ok}<span>Barème IMH <b>${h(a.code)}</b> · ${h(a.chapitre)} · ${h(artPrice(a, z))} ${a.prix && a.unite !== "%" ? h(UNIT[a.unite] || a.unite) : ""}${z ? ` · zone ${z}` : " · <em>choisir le lieu du sinistre pour le prix de zone</em>"}</span>${a.description ? `<small>${h(a.description.slice(0, 220))}${a.description.length > 220 ? "…" : ""}</small>` : ""}</p>`;
  }
  const sug = { list: [], sel: -1 };
  function drawSuggest(q) {
    const box = $("#suggest"), des = $("[data-des]"); if (!box || !des) return;
    const z = zoneOf(cur());
    sug.list = q && q.trim().length >= 2 && !(ui.pick && ui.pick.t === q) ? searchArticles(q) : []; sug.sel = -1;
    box.hidden = !sug.list.length; des.setAttribute("aria-expanded", String(!!sug.list.length));
    box.innerHTML = sug.list.map((a, j) => `<button type="button" class="sug" role="option" id="sug-${j}" data-sug="${j}" aria-selected="false" tabindex="-1"><span class="code">${h(a.code)}</span><span class="t"><b>${h(sentence(a.titre))}</b><small>${h(a.chapitre)}${a.rubrique && nrm(a.rubrique) !== nrm(a.chapitre) ? " · " + h(sentence(a.rubrique)) : ""}</small></span><span class="p"><b>${h(artPrice(a, z))}</b><small>${a.prix && a.unite !== "%" ? h(UNIT[a.unite] || a.unite) : ""}${z || !a.prix ? "" : " · selon zone"}</small></span></button>`).join("")
      + (sug.list.length ? `<p class="sug-pied"><kbd>↓</kbd> <kbd>Entrée</kbd> choisir un article · <kbd>Échap</kbd> garder le texte tapé${z ? ` · prix zone ${z}` : ""}</p>` : "");
  }
  function moveSuggest(dir) {
    if (!sug.list.length) return false;
    const n = sug.list.length; sug.sel += dir;
    if (sug.sel >= n) sug.sel = -1; else if (sug.sel < -1) sug.sel = n - 1;
    $$("#suggest .sug").forEach((b, j) => b.setAttribute("aria-selected", String(j === sug.sel)));
    const des = $("[data-des]"); if (des) des.setAttribute("aria-activedescendant", sug.sel >= 0 ? `sug-${sug.sel}` : "");
    const it = $(`#sug-${sug.sel}`); if (it) it.scrollIntoView({ block: "nearest" });
    return true;
  }
  const closeSuggest = () => { const box = $("#suggest"); if (box) { box.hidden = true; box.innerHTML = ""; } sug.list = []; sug.sel = -1; const des = $("[data-des]"); if (des) des.setAttribute("aria-expanded", "false"); };
  function pickArticle(a) {
    const d = cur(), z = zoneOf(d), i = d.sheet || 0, s = model().sheets[i].name, list = sheetBlocks(i);
    if (!list.length) { toast("Cette rubrique n'a pas de tableau de saisie."); return; }
    // Nature du tableau d'après le chapitre du barème (embellissement / bâtiment), si la feuille propose ce choix
    const want = /Embellissement|Petites interventions/i.test(a.chapitre) ? /embellissement/i : /Nettoyage/i.test(a.chapitre) ? null : /b[aâ]timent|tce/i;
    const cx = list.find((x) => x.id === ui.sel[s]) || list[0];
    if (want && !want.test(cx.f.ouvrage)) { const opt = [...new Set(list.map((x) => x.f.ouvrage))].find((o) => want.test(o)); if (opt) pickFacet("ouvrage", opt); }
    const t = sentence(a.titre), fld = (re) => $$("[data-qa]").find((el) => re.test(el.dataset.lab));
    const des = $("[data-des]"); if (des) des.value = t;
    const pu = fld(/^PU$/i) || (fld(/^Q/i) ? null : fld(/valeur|prix|montant/i)), q = fld(/^Q/i);
    if (pu && a.prix && a.unite !== "%" && z) pu.value = a.prix[z - 1].toFixed(2).replace(".", ",");
    if (q && !q.value && a.unite === "forfait") q.value = "1";
    ui.pick = { code: a.code, t };
    closeSuggest();
    const note = $(".composer .choisi"); if (note) note.outerHTML = pickNote(); else { const box = $("#suggest"); if (box) box.insertAdjacentHTML("afterend", pickNote()); }
    if (!z && a.prix) toast("Choisissez le lieu du sinistre : le prix du barème dépend de la zone.");
    const next = q && !q.value ? q : $$("[data-qa]").find((el) => el !== des && !el.value && el.tagName === "INPUT") || $(".composer .ajouter");
    if (next) next.focus();
  }
  function pickFacet(k, v) {
    const i = cur().sheet || 0, s = model().sheets[i].name, list = sheetBlocks(i), cx = list.find((x) => x.id === ui.sel[s]) || list[0];
    const keys = activeFacets(list), at = keys.indexOf(k);
    const pool = list.filter((x) => keys.slice(0, at).every((kk) => x.f[kk] === cx.f[kk]) && x.f[k] === v);
    const score = (x) => keys.slice(at + 1).reduce((n, kk) => n + (x.f[kk] === cx.f[kk] ? 1 : 0), 0);
    const best = pool.slice().sort((a, b) => score(b) - score(a))[0];
    if (best) { ui.sel[s] = best.id; try { sessionStorage.setItem(KEY + "-sel", JSON.stringify(ui.sel)); } catch { /* sans stockage */ } }
    redrawComposer();
  }
  function redrawComposer() {
    const keep = Object.fromEntries($$("[data-qa]").map((x) => [x.dataset.lab, x.value]));
    const host = $(".composer"); if (!host) return;
    const had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset : {};
    const pickBefore = ui.pick;
    host.outerHTML = composer(cur().sheet || 0);
    ui.pick = pickBefore;
    for (const el of $$("[data-qa]")) if (keep[el.dataset.lab] != null) el.value = keep[el.dataset.lab];
    if (had.k) { const b = $(`.seg.on[data-k="${had.k}"]`); if (b) b.focus(); } else if (had.facet) { const f = $(`[data-facet="${had.facet}"]`); if (f) f.focus(); }
  }
  function submitQuick() {
    const s = model().sheets[cur().sheet || 0].name, dest = ui.sel[s], { b } = blockById(dest);
    const vals = $$("[data-qa]").map((el) => ({ c: +el.dataset.qa, v: el.value.trim() })).filter((x) => x.v);
    if (!vals.length) { toast("Saisissez au moins une désignation ou un montant."); $("[data-qa]").focus(); return; }
    const r = b.rows.find((r) => !rowFilled(s, b, r));
    if (r == null) { toast(`Le tableau « ${blockTitle(b)} » est complet (${b.rows.length} lignes, comme dans le classeur).`); return; }
    checkpoint();
    for (const x of vals) setInput(s, addr(x.c, r), x.v);
    const dcol = b.cols.find((y) => kindOfCol(y) === "des");
    if (ui.pick && dcol && vals.some((x) => x.c === dcol.c && x.v === ui.pick.t)) { const d = cur(); d.bareme = d.bareme || {}; d.bareme[`${s}!${addr(dcol.c, r)}`] = { code: ui.pick.code, t: ui.pick.t }; save(); }
    ui.pick = null; closeSuggest();
    ui.flashRow = { id: dest, r };
    for (const el of $$("[data-qa]")) el.value = el.tagName === "SELECT" ? "" : "";
    renderLines(); redrawComposer(); refresh(); learn();
    const card = $(`.bloc[data-id="${dest}"]`); if (card) { card.classList.add("cible"); setTimeout(() => card.classList.remove("cible"), 1200); }
    const des = vals.find((x) => b.cols.find((y) => y.c === x.c && kindOfCol(y) === "des"));
    toast(`Ajouté${des ? ` : ${des.v}` : ""}.`, () => undo());
    $("[data-qa]").focus();
  }

  /* ----- Sections (récapitulatif, grilles) ----- */
  function sectionCard(sheet, se) {
    const cols = [...new Set(se.rows.flatMap((x) => x.cells))].sort((a, b) => a - b);
    const head = `<tr><th></th>${cols.map((c) => `<th class="n">${h(nice(se.heads[String(c)] || ""))}</th>`).join("")}</tr>`;
    const body = se.rows.map((x) => `<tr${/^(total|solde)/i.test(nice(x.label)) ? ' class="total"' : ""}><td class="lib">${h(nice(x.label))}</td>${cols.map((c) => {
      if (!x.cells.includes(c)) return "<td></td>";
      const a = addr(c, x.r), cell = cellOf(sheet, a);
      if (cell && cell.kind === 3) return `<td class="calc" data-s="${h(sheet)}" data-o="${a}">${h(shown(sheet, a))}</td>`;
      return `<td class="c-num"><input id="f-${sid(sheet)}-${a}" data-s="${h(sheet)}" data-a="${a}" data-c="${c}" data-r="${x.r}" value="${h(shown(sheet, a))}" class="${typeof (cell && cell.v) === "number" || /0|%/.test(fmtOf(sheet, a)) ? "n" : ""}" autocomplete="off" aria-label="${h(nice(x.label) + " " + nice(se.heads[String(c)] || ""))}"></td>`;
    }).join("")}</tr>`).join("");
    return `<section class="section">${se.title ? `<h2>${h(nice(se.title))}</h2>` : ""}<div class="tw"><table class="saisie">${cols.some((c) => se.heads[String(c)]) ? `<thead>${head}</thead>` : ""}<tbody>${body}</tbody></table></div></section>`;
  }

  /* ----- Vue d'une rubrique : composer + lignes saisies, tableaux vides repliés ----- */
  function linesHtml(i) {
    const s = model().sheets[i], list = sheetBlocks(i), filled = list.filter((x) => x.n || ui.open[x.id]), empty = list.filter((x) => !x.n && !ui.open[x.id]);
    let html = "";
    if (filled.length) {
      let group = null;
      for (const x of filled) {
        const g = x.f.local; if (g && g !== group && activeFacets(list).includes("local")) { group = g; html += `<p class="groupe">${h(g)}</p>`; }
        html += lineCard(i, s.name, x);
      }
    } else if (list.length) html += `<div class="vide-etat"><b>Aucune ligne pour l'instant</b><span>Décrivez la première ligne ci-dessus : l'application la range dans le bon tableau du classeur.</span></div>`;
    if (empty.length) {
      const open = ui.showEmpty;
      html += `<button class="tous" type="button" data-act="show-empty" aria-expanded="${!!open}">${I.fleche}<span>${open ? "Masquer" : "Voir"} les ${empty.length} autres tableaux du classeur</span></button>`;
      if (open) html += `<div class="autres">${empty.map((x) => `<button class="autre" type="button" data-act="open-block" data-b="${x.id}"><span>${h(lineTitle(i, x, true))}</span><small>${h(x.f.plafond || "")}</small>${I.plus}</button>`).join("")}</div>`;
    }
    return html;
  }
  function lineCard(i, sheet, x) {
    const b = x.b, id = x.id, sum = blockSummary(sheet, b);
    return `<section class="bloc ouvert${x.n ? " plein" : ""}" data-id="${id}" data-n="${x.n}">
      <div class="bloc-tete"><h3>${h(lineTitle(i, x))}${x.f.plafond ? `<small>${h(x.f.plafond)}</small>` : ""}</h3>
        <span class="tag ${x.n ? "n" : "zero"}" data-count="${id}">${x.n ? `${x.n} ligne${x.n > 1 ? "s" : ""}` : "Vide"}</span>
        ${sum ? `<span class="montant"><small>${h(nice(sum.label))}</small><span data-s="${h(sheet)}" data-o="${sum.a}" data-money>${eur(book.get(sheet, sum.a))}</span></span>` : ""}
        ${x.n ? "" : `<button class="x" type="button" data-act="close-block" data-b="${id}" aria-label="Refermer ce tableau" title="Refermer">${I.fleche}</button>`}</div>
      <div class="bloc-corps">${blockBody(i, sheet, b)}</div></section>`;
  }
  function renderLines() { const host = $("#lignes"); if (host) { host.innerHTML = linesHtml(cur().sheet || 0); if (ui.flashRow) { const tr = $(`.bloc[data-id="${ui.flashRow.id}"] tr[data-r="${ui.flashRow.r}"]`); if (tr) tr.classList.add("vu"); ui.flashRow = null; } } }
  function renderSheet(keepScroll) {
    const d = cur(), m = model(), i = Math.min(d.sheet || 0, m.sheets.length - 1), s = m.sheets[i], sc = m.schema[i];
    const recap = /^RECAP/i.test(s.name), t = sc.blocks.length ? sheetTotal(i) : null;
    const intro = recap ? "Calculé par le classeur à partir de vos saisies. Seules les cases blanches se modifient (franchise, différés, précisions)."
      : sc.blocks.length ? "Décrivez chaque ligne : ChiffMAT la place dans le bon tableau de la feuille Excel et applique ses formules." : "Saisissez les montants dans les cases blanches.";
    let html = `<div class="tete"><div><h1>${h(sheetLabel(s.name))}</h1><p>${h(intro)}</p></div>${t != null ? `<div class="total-rubrique"><span>Total ${h(sheetLabel(s.name).toLowerCase())}</span><b class="num" id="total-rubrique">${eur(t)}</b></div>` : ""}</div>`;
    html += composer(i);
    if (sc.blocks.length) html += `<div id="lignes" class="lignes">${linesHtml(i)}</div>`;
    const secs = sc.blocks.length ? sc.sections.filter((se) => se.rows.some((x) => x.cells.some((c) => { const k = cellOf(s.name, addr(c, x.r)); return k && k.kind >= 5; }))) : sc.sections;
    if (sc.blocks.length && secs.length) html += `<p class="groupe">Autres cases de la feuille</p>`;
    for (const se of secs) html += sectionCard(s.name, se);
    if (!sc.blocks.length && !sc.sections.length) html += '<p class="vide-etat">Rien à saisir sur cette feuille.</p>';
    const y = window.scrollY;
    $("#contenu").innerHTML = html;
    if (keepScroll) window.scrollTo(0, y);
    renderMenu();
  }
  function refresh() {
    book.reset();
    for (const el of $$("[data-o]")) {
      const v = book.get(el.dataset.s, el.dataset.o), t = el.hasAttribute("data-money") ? eur(v) : E.format(v, fmtOf(el.dataset.s, el.dataset.o));
      if (el.textContent !== t) { el.textContent = t; el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
      el.classList.toggle("err", E.isErr(v));
    }
    const i = cur().sheet || 0, tr = $("#total-rubrique"); if (tr) { const t = eur(sheetTotal(i)); if (tr.textContent !== t) tr.textContent = t; }
    renderMenu(); renderBandeau();
    const opt = $("#dossier-pick").options[$("#dossier-pick").selectedIndex]; if (opt) opt.textContent = dossierName(cur());
  }
  function rerenderBlock(id, focusId) {
    const { i, b } = blockById(id), s = model().sheets[i].name, card = $(`.bloc[data-id="${id}"]`); if (!card) return;
    const x = sheetBlocks(i).find((y) => y.id === id);
    card.outerHTML = lineCard(i, s, x);
    if (ui.flashRow && ui.flashRow.id === id) { const tr = $(`.bloc[data-id="${id}"] tr[data-r="${ui.flashRow.r}"]`); if (tr) tr.classList.add("vu"); ui.flashRow = null; }
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); } }
  }
  function learn() {
    const set = new Set();
    for (const d of db.dossiers) { const m = MODELS[d.key]; m.schema.forEach((sc, i) => { const inp = d.inputs[m.sheets[i].name] || {}; for (const b of sc.blocks) { const dc = b.cols.find((x) => kindOfCol(x) === "des"); if (dc) for (const r of b.rows) { const v = inp[addr(dc.c, r)]; if (typeof v === "string" && v.trim().length > 2) set.add(v.trim()); } } }); }
    $("#designations").innerHTML = [...set].slice(0, 400).sort((a, b) => a.localeCompare(b, "fr")).map((v) => `<option value="${h(v)}">`).join("");
  }
  function goTo(target) {
    const d = cur();
    if ($("#tiroir").open) $("#tiroir").close();
    if (target.ref) { $("#ref-A1").focus(); return; }
    if (target.dep) { const el = $("#dep"); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } return; }
    if (target.sheet != null && target.a) { d.sheet = target.sheet; save(); renderSheet(); const el = document.getElementById(`f-${sid(model().sheets[target.sheet].name)}-${target.a}`); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } return; }
    const { i } = blockById(target.id);
    if ((d.sheet || 0) !== i) { d.sheet = i; save(); }
    ui.open[target.id] = true; ui.sel[model().sheets[i].name] = target.id;
    renderSheet();
    const card = $(`.bloc[data-id="${target.id}"]`); if (!card) return;
    card.scrollIntoView({ block: "start" });
    card.classList.add("cible"); setTimeout(() => card.classList.remove("cible"), 1400);
    if (target.r) { const el = card.querySelector(`[data-r="${target.r}"][data-c="${target.c}"]`) || card.querySelector(`tr[data-r="${target.r}"] input`); if (el) { el.focus(); el.closest("tr").classList.add("vu"); } }
    else { const f = card.querySelector("tr.nouvelle input"); if (f) f.focus({ preventScroll: true }); }
  }

  /* ----- Événements de saisie ----- */
  const contenu = $("#contenu");
  document.addEventListener("focusin", (e) => { const el = e.target; if (!el.dataset || !el.dataset.a || el.tagName !== "INPUT") return; const t = shown(el.dataset.s, el.dataset.a, true); if (el.value !== t) { el.value = t; el.select(); } });
  document.addEventListener("focusout", (e) => { const el = e.target; if (!el.dataset || !el.dataset.a || el.tagName !== "INPUT") return; el.value = shown(el.dataset.s, el.dataset.a, false); hist.editing = null; if (el.closest(".bloc")) learn(); });
  function onEdit(el) {
    checkpoint(el.dataset.s + "!" + el.dataset.a);
    setInput(el.dataset.s, el.dataset.a, el.value);
    const tr = el.closest("tr.nouvelle"), card = el.closest(".bloc");
    if (tr && card && el.value.trim()) rerenderBlock(card.dataset.id, el.id);
    else if (card) { const { i, b } = blockById(card.dataset.id), s = model().sheets[i].name, n = filledRows(s, b).length, t = $(`[data-count="${card.dataset.id}"]`); if (t) { t.textContent = n ? `${n} ligne${n > 1 ? "s" : ""}` : "Vide"; t.className = `tag ${n ? "n" : "zero"}`; } card.dataset.n = n; }
    refresh();
  }
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.des) { if (ui.pick && el.value !== ui.pick.t) { ui.pick = null; const n = $(".composer .choisi"); if (n) n.remove(); } drawSuggest(el.value); return; }
    if (el.dataset && el.dataset.a && el.tagName === "INPUT") onEdit(el);
  });
  document.addEventListener("focusout", (e) => { if (e.target.dataset && e.target.dataset.des) setTimeout(() => { if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest("#suggest")) closeSuggest(); }, 120); });
  document.addEventListener("mousedown", (e) => { if (e.target.closest && e.target.closest("#suggest")) e.preventDefault(); });
  document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-sug]"); if (b) pickArticle(sug.list[+b.dataset.sug]); });
  document.addEventListener("change", (e) => {
    if (e.target.id !== "dep" && e.target.id !== "nd-dep") return;
    if (e.target.id === "nd-dep") return;
    const d = cur(); d.dep = e.target.value || undefined; save();
    const z = zoneOf(d); renderMenu(); redrawComposer(); refresh();
    toast(z ? `Zone ${z} : les prix du barème IMH sont ceux de ce département.` : "Lieu du sinistre retiré.");
  });
  document.addEventListener("change", (e) => { const el = e.target; if (el.dataset && el.dataset.a && el.tagName === "SELECT") onEdit(el); });
  contenu.addEventListener("keydown", (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.des && sug.list.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); moveSuggest(e.key === "ArrowDown" ? 1 : -1); return; }
      if (e.key === "Enter" && sug.sel >= 0) { e.preventDefault(); pickArticle(sug.list[sug.sel]); return; }
      if (e.key === "Escape") { e.preventDefault(); closeSuggest(); return; }
    }
    if (el.dataset && el.dataset.qa != null && e.key === "Enter" && el.tagName === "INPUT" && !(el.list && e.isComposing)) { e.preventDefault(); submitQuick(); return; }
    if (!el.dataset || !el.dataset.a) return;
    if (e.key === "Escape") { el.value = shown(el.dataset.s, el.dataset.a, true); return; }
    const down = (e.key === "Enter" && !e.shiftKey) || (e.key === "ArrowDown" && el.tagName === "INPUT" && !el.list), up = (e.key === "Enter" && e.shiftKey) || (e.key === "ArrowUp" && el.tagName === "INPUT" && !el.list);
    if (!down && !up) return;
    const table = el.closest("table"); if (!table) return;
    e.preventDefault();
    const same = $$(`[data-c="${el.dataset.c}"]`, table), r = +el.dataset.r;
    const next = up ? same.filter((x) => +x.dataset.r < r).pop() : same.find((x) => +x.dataset.r > r);
    if (next) next.focus();
  });
  contenu.addEventListener("submit", (e) => { if (e.target.id === "qa-form") { e.preventDefault(); submitQuick(); } });
  contenu.addEventListener("change", (e) => {
    if (e.target.dataset && e.target.dataset.facet) pickFacet(e.target.dataset.facet, e.target.value);
  });

  /* ----- Palette (Ctrl K) ----- */
  const pal = $("#palette");
  function paletteItems() {
    const m = model(), out = [];
    m.sheets.forEach((s, i) => out.push({ t: sheetLabel(s.name), s: `Rubrique · ${sheetCount(i)} ligne${sheetCount(i) > 1 ? "s" : ""}`, k: "Rubrique", run: () => { cur().sheet = i; save(); renderSheet(); window.scrollTo(0, 0); } }));
    m.sheets.forEach((s, i) => m.schema[i].blocks.forEach((b) => { const n = filledRows(s.name, b).length; out.push({ t: blockTitle(b) + (b.sub.length ? " · " + b.sub.map(nice).join(" · ") : ""), s: `${sheetLabel(s.name)}${b.group && b.group !== b.title ? " › " + nice(b.group) : ""} · ${tvaLabel(b.tva)}${n ? ` · ${n} ligne${n > 1 ? "s" : ""}` : ""}`, k: "Tableau", run: () => goTo({ id: blockId(i, b) }) }); }));
    out.push({ t: "Exporter en Excel", s: "Classeur d'origine rempli", k: "Action", run: exportXlsx }, { t: "Nouveau dossier", s: "Choisir le contrat", k: "Action", run: newDossierDialog }, { t: "Ouvrir un fichier Excel", s: "Reprendre un classeur rempli", k: "Action", run: () => $("#file-xlsx").click() }, { t: "Changer de thème", s: "Clair ou sombre", k: "Action", run: toggleTheme }, { t: "Raccourcis clavier", s: "Aide", k: "Action", run: helpDialog });
    const z = zoneOf(cur());
    if (model().schema[cur().sheet || 0].blocks.length) for (const a of BAR.articles) out.push({ t: sentence(a.titre), s: `${a.code} · ${a.chapitre} · ${artPrice(a, z)}${a.prix && a.unite !== "%" ? " " + (UNIT[a.unite] || a.unite) : ""}`, k: "Barème", run: () => { const f = $("[data-des]"); if (f) { f.scrollIntoView({ block: "center" }); f.focus(); } pickArticle(a); } });
    db.dossiers.filter((d) => d.id !== cur().id).forEach((d) => out.push({ t: dossierName(d), s: "Ouvrir ce dossier", k: "Dossier", run: () => { db.current = d.id; ui.open = {}; save(); renderAll(); } }));
    return out;
  }
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function openPalette() {
    const all = paletteItems(); let sel = 0, list = all;
    pal.innerHTML = `<div class="palette-champ">${I.loupe}<input id="pal-q" placeholder="Rechercher un tableau, un article du barème, une action…" autocomplete="off" aria-label="Rechercher"><kbd>Échap</kbd></div><div class="palette-liste" id="pal-list" role="listbox"></div><div class="palette-pied"><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> ouvrir</span></div>`;
    const draw = () => { $("#pal-list").innerHTML = list.length ? list.slice(0, 60).map((x, j) => `<button class="palette-item" type="button" role="option" data-j="${j}" aria-selected="${j === sel}"><b>${h(x.t)}</b><small>${h(x.s)}</small><em>${x.k}</em></button>`).join("") : '<p class="palette-vide">Aucun résultat.</p>'; const it = $(`#pal-list [data-j="${sel}"]`); if (it) it.scrollIntoView({ block: "nearest" }); };
    const filter = (q) => {
      const w = norm(q).split(/\s+/).filter(Boolean);
      const rank = (x) => { const t = norm(x.t); return (w.every((y) => t.includes(y)) ? 0 : 2) + (t.startsWith(w[0]) ? 0 : 1); };
      list = w.length ? all.filter((x) => { const t = norm(x.t + " " + x.s + " " + x.k); return w.every((y) => t.includes(y)); }).map((x, j) => [rank(x), j, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]) : all;
      sel = 0; draw();
    };
    const run = (j) => { const x = list[j]; if (!x) return; pal.close(); x.run(); };
    draw(); pal.showModal(); $("#pal-q").focus();
    $("#pal-q").addEventListener("input", (e) => filter(e.target.value));
    $("#pal-q").addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, Math.min(list.length, 60) - 1); draw(); } else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); } else if (e.key === "Enter") { e.preventDefault(); run(sel); } });
    $("#pal-list").addEventListener("click", (e) => { const b = e.target.closest("[data-j]"); if (b) run(+b.dataset.j); });
  }
  pal.addEventListener("click", (e) => { if (e.target === pal) pal.close(); });
  $("#tiroir").addEventListener("click", (e) => { if (e.target.id === "tiroir") e.target.close(); });

  /* ----- Fichiers ----- */
  let toastT;
  function toast(msg, onUndo) {
    const t = $("#toast"); t.innerHTML = `<span>${h(msg)}</span>${onUndo ? '<button type="button" id="toast-undo">Annuler</button>' : ""}`; t.classList.add("on");
    if (onUndo) $("#toast-undo").onclick = () => { t.classList.remove("on"); onUndo(); };
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), onUndo ? 5000 : 3200);
  }
  async function saveFile(filename, blob) {
    try { const dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; if (dl) { await dl.save({ filename, data: blob }); return true; } }
    catch (err) { if (err && err.code === "declined") return false; }
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true; }
    catch { toast("Le téléchargement n'est pas disponible dans cette vue."); return false; }
  }
  async function exportXlsx() {
    const d = cur(), ref = (d.inputs[MODELS[d.key].sheets[0].name] || {}).A1, errs = (ui.ctl || []).filter((c) => c.lvl === "err").length;
    try {
      const bytes = await X.exportWorkbook(tplBytes(d.key), MODELS[d.key], d.inputs);
      const name = `CHIFFRAGE DOMMAGES ${String(ref != null && ref !== "" ? ref : PACK[d.key].label.toUpperCase()).replace(/[\\/:*?"<>|]+/g, "-")}.xlsx`;
      if (await saveFile(name, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))) toast(errs ? `Classeur exporté : ${name}. ${errs} erreur${errs > 1 ? "s" : ""} à corriger (voir Contrôles).` : `Classeur exporté : ${name}`);
    } catch (err) { toast("L'export a échoué : " + err.message); }
  }
  async function importXlsx(file) {
    try {
      const { key, inputs } = await X.importWorkbook(new Uint8Array(await file.arrayBuffer()), MODELS);
      const d = { id: newId(), key, inputs, sheet: 0, updated: Date.now() };
      db.dossiers.push(d); db.current = d.id; ui.open = {}; hist.undo = []; hist.redo = []; save(); renderAll();
      toast(`${file.name} ouvert : contrat ${PACK[key].label}.`);
    } catch (err) { toast(err.message); }
  }

  /* ----- Dialogues ----- */
  const dlg = $("#dlg");
  function newDossierDialog() {
    dlg.innerHTML = `<form method="dialog"><h2>Nouveau dossier</h2>
      <fieldset class="gammes"><legend class="sr">Contrat</legend>${KEYS.map((k) => `<label><input type="radio" name="gamme" value="${k}"${cur().key === k ? " checked" : ""}>${h(PACK[k].label)}</label>`).join("")}</fieldset>
      <label for="nd-ref">Référence du dossier<input id="nd-ref" autocomplete="off" placeholder="7443"></label>
      ${DEPS.length ? `<label>Lieu du sinistre <small class="muted">(zone du barème IMH)</small>${depSelect("nd-dep", cur().dep)}</label>` : ""}
      <div class="foot"><button class="btn" value="no">Annuler</button><button class="btn primary" value="ok">Créer le dossier</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const key = ($("input[name=gamme]:checked", dlg) || {}).value || KEYS[0];
      const d = blankDossier(key, $("#nd-ref").value.trim()); const dep = $("#nd-dep") && $("#nd-dep").value; if (dep) d.dep = dep; db.dossiers.push(d); db.current = d.id; ui.open = {}; save(); renderAll();
      toast(`Dossier créé, contrat ${PACK[key].label}.`);
    };
    dlg.returnValue = ""; dlg.showModal(); $("#nd-ref").focus();
  }
  function deleteDialog() {
    const d = cur();
    dlg.innerHTML = `<form method="dialog"><h2>Supprimer ${h(dossierName(d))} ?</h2><p class="muted">Le dossier est retiré de ce navigateur. Exportez-le d'abord en Excel pour le garder.</p>
      <div class="foot"><button class="btn" value="no">Annuler</button><button class="btn danger" value="ok">Supprimer</button></div></form>`;
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      db.dossiers = db.dossiers.filter((x) => x !== d);
      if (!db.dossiers.length) db.dossiers.push(blankDossier(d.key));
      db.current = db.dossiers[0].id; hist.undo = []; hist.redo = []; save(); renderAll();
    };
    dlg.returnValue = ""; dlg.showModal();
  }
  function helpDialog() {
    const k = [["Aller à un tableau, une rubrique, une action", "Ctrl K"], ["Revenir à « Ajouter une ligne »", "/"], ["Ajouter la ligne", "Entrée"], ["Ligne suivante / précédente", "Entrée · Maj Entrée"], ["Annuler / rétablir", "Ctrl Z · Ctrl Y"], ["Exporter en Excel", "Ctrl E"], ["Restaurer la valeur d'une case", "Échap"]];
    dlg.innerHTML = `<form method="dialog"><h2>Raccourcis clavier</h2><div class="raccourcis">${k.map(([a, b]) => `<span>${a}</span><span>${b.split(" · ").map((x) => `<kbd>${x}</kbd>`).join(" ")}</span>`).join("")}</div><div class="foot"><button class="btn primary" value="ok">Compris</button></div></form>`;
    dlg.onclose = null; dlg.returnValue = ""; dlg.showModal();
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
    else if (a === "facet") pickFacet(el.dataset.k, el.dataset.v);
    else if (a === "show-empty") { ui.showEmpty = !ui.showEmpty; renderLines(); }
    else if (a === "open-block") { const id = el.dataset.b; ui.open[id] = true; ui.sel[model().sheets[cur().sheet || 0].name] = id; ui.showEmpty = false; redrawComposer(); renderLines(); const f = $(`.bloc[data-id="${id}"] tr.nouvelle input`); if (f) { f.closest(".bloc").scrollIntoView({ block: "center" }); f.focus(); } }
    else if (a === "close-block") { ui.open[el.dataset.b] = false; renderLines(); }
    else if (a === "controles") { renderTiroir(); $("#tiroir").showModal(); }
    else if (a === "fermer-tiroir") $("#tiroir").close();
    else if (a === "clear-row") { const { i, b } = blockById(el.dataset.b), s = model().sheets[i].name, r = +el.dataset.r, inp = cur().inputs[s] || {}; checkpoint(); for (const x of b.cols) { delete inp[addr(x.c, r)]; if (cur().bareme) delete cur().bareme[`${s}!${addr(x.c, r)}`]; } save(); rerenderBlock(el.dataset.b); refresh(); toast("Ligne effacée.", undo); }
    else if (a === "dup-row") { const { i, b } = blockById(el.dataset.b), s = model().sheets[i].name, r = +el.dataset.r, to = b.rows.find((x) => !rowFilled(s, b, x)); if (to == null) { toast("Tableau complet : pas de ligne libre pour dupliquer."); return; } checkpoint(); for (const x of b.cols.filter((x) => x.role === "in")) { const v = raw(s, addr(x.c, r)); if (v !== undefined) setInput(s, addr(x.c, to), null, v); } ui.flashRow = { id: el.dataset.b, r: to }; rerenderBlock(el.dataset.b); refresh(); toast("Ligne dupliquée.", undo); }
    else if (a === "go") { const c = (ui.ctl || [])[+el.dataset.v]; if (c) goTo(c.go); }
    else if (a === "new") newDossierDialog();
    else if (a === "import") $("#file-xlsx").click();
    else if (a === "export") exportXlsx();
    else if (a === "delete") deleteDialog();
    else if (a === "theme") toggleTheme();
    else if (a === "undo") undo();
    else if (a === "redo") redo();
    else if (a === "palette") openPalette();
    else if (a === "aide") helpDialog();
    else if (a === "recap") { const i = model().sheets.findIndex((s) => /^RECAP/i.test(s.name)); if (i >= 0) { cur().sheet = i; save(); renderSheet(); window.scrollTo(0, 0); } }
  });
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); if (!pal.open) openPalette(); return; }
    if (mod && e.key.toLowerCase() === "e") { e.preventDefault(); exportXlsx(); return; }
    if (dlg.open || pal.open || $("#tiroir").open) return;
    if (mod && !e.shiftKey && e.key.toLowerCase() === "z" && !(typing && hist.editing)) { e.preventDefault(); undo(); return; }
    if (mod && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) { e.preventDefault(); redo(); return; }
    if (e.key === "/" && !typing) { const f = $("[data-qa]"); if (f) { e.preventDefault(); f.focus(); f.scrollIntoView({ block: "center" }); } }
    if (e.key === "?" && !typing) helpDialog();
  });
  $("#dossier-pick").addEventListener("change", (e) => { db.current = e.target.value; ui.open = {}; save(); renderAll(); });
  $("#file-xlsx").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importXlsx(f); e.target.value = ""; });

  function renderAll(keep) { book = new E.Book(model(), cur().inputs); renderHeader(); renderSheet(keep); renderBandeau(); learn(); }
  renderAll();
  /* Chaque tableau de chaque feuille doit être atteignable par une combinaison de critères unique. */
  const facetCheck = () => KEYS.flatMap((k) => MODELS[k].schema.flatMap((sc, i) => { const seen = new Map(), dup = []; for (const b of sc.blocks) { const f = facets(b), key = FACETS.map(([kk]) => f[kk]).join(" | "); if (seen.has(key)) dup.push(`${k} · ${MODELS[k].sheets[i].name} : ${key}`); seen.set(key, b); } return dup; }));
  window.ChiffMAT = { db: () => db, book: () => book, exportXlsx, controls: () => ui.ctl, facetCheck, bareme: BAR, searchArticles };
})();
