// Card Catalog and Deck Builder screens. Loaded after app.js, which provides the shared helpers (JP.UIH)
// and routes the top menu here. Deck rules and storage live in ui/decks.js.
(function () {
  'use strict';
  const JP = window.JP, DB = window.JP_DB, Decks = JP.Decks, H = JP.UIH;
  const { esc, fmt, thumbUrl, imageUrl, HEX, typeLabel, IMG_FAIL } = H;
  const $app = document.getElementById('app');

  // ---------- catalog data ----------
  const SET_LABEL = { ST01: 'ST01 When Dinosaurs Ruled the Earth', ST02: 'ST02 The Gate Is Open', BS01: 'BS01 Outland Predator',
    EX01: 'EX01 Raptor Strike', PROMO: 'Promo cards', AREA: 'Area cards' };
  const SET_ORDER = ['ST01', 'ST02', 'BS01', 'EX01', 'PROMO', 'AREA'];
  const groupOf = (c) => c.type === 'area' ? 'AREA' : c.isPromo ? 'PROMO' : c.set;
  // Rarities as printed on the cards, lowest to highest.
  const RARITIES = ['C', 'UC', 'R', 'SR', 'SSR', 'SEC'];
  const RARITY_LABEL = { C: 'Common', UC: 'Uncommon', R: 'Rare', SR: 'Super Rare', SSR: 'Special Super Rare', SEC: 'Secret Rare' };
  const VARIANT_ORDER ={ base: 0, p1: 1, pm1: 2, pm2: 3, pm3: 4 };
  const ALL = DB.cards.slice().sort((a, b) =>
    SET_ORDER.indexOf(groupOf(a)) - SET_ORDER.indexOf(groupOf(b)) || a.cardNo.localeCompare(b.cardNo) ||
    (VARIANT_ORDER[a.variant] ?? 9) - (VARIANT_ORDER[b.variant] ?? 9) || a.id.localeCompare(b.id));

  const L = {
    f: { q: '', set: '', color: '', type: '', cost: '', rarity: '', hidePromos: false, hideParallels: false, playableOnly: false },
    deckId: null, // deck open in the builder
    confirmDelete: false,
    msg: '',
  };

  const variantTag = (c) => c.isPromo ? 'Promo' : c.isParallel ? 'Parallel art' : '';
  function matches(c) {
    const f = L.f;
    if (f.hidePromos && c.isPromo) return false;
    if (f.hideParallels && c.isParallel) return false;
    if (f.playableOnly && !Decks.playable(c)) return false;
    if (f.set && groupOf(c) !== f.set) return false;
    if (f.color && (f.color === 'none' ? c.color : c.color !== f.color)) return false;
    if (f.type) {
      const t = c.type === 'event' && JP.innateKeywords(c).includes('Continuous') ? 'continuous' : c.isMarker ? 'marker' : c.type;
      if (f.type === 'event' ? !(t === 'event' || t === 'continuous') : t !== f.type) return false;
    }
    if (f.rarity && c.rarity !== f.rarity) return false;
    if (f.cost !== '') {
      if (c.cost == null) return false;
      if (f.cost === '7' ? c.cost < 7 : c.cost !== +f.cost) return false;
    }
    if (f.q) {
      const q = f.q.toLowerCase();
      const hay = (c.name + ' ' + c.id + ' ' + (c.effect || '') + ' ' + (c.excavate || '') + ' ' + (c.traits || []).join(' ')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  // ---------- shared pieces ----------
  function navHTML(active) {
    const tab = (k, label) => '<button class="navtab" data-act="nav" data-i="' + k + '" aria-current="' + (active === k ? 'page' : 'false') + '">' + label + '</button>';
    return '<header class="topnav"><span class="brand">Jurassic Park TCG</span><nav>' + tab('start', 'Play') + tab('catalog', 'Catalog') + tab('decks', 'Decks') + '</nav></header>';
  }
  function sel(id, label, value, opts) {
    return '<label class="fl">' + label + '<select id="' + id + '" data-f="' + id.slice(2) + '">' +
      opts.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(value) === String(v) ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></label>';
  }
  function filtersHTML() {
    const f = L.f;
    return '<div class="filters">' +
      '<label class="fl grow">Search<input id="f-q" data-f="q" type="search" placeholder="Name, number, text or trait" value="' + esc(f.q) + '"></label>' +
      sel('f-set', 'Set', f.set, [['', 'All sets'], ...SET_ORDER.map((k) => [k, SET_LABEL[k]])]) +
      sel('f-color', 'Color', f.color, [['', 'All colors'], ['red', 'Red'], ['green', 'Green'], ['purple', 'Purple'], ['blue', 'Blue'], ['none', 'Colorless']]) +
      sel('f-type', 'Type', f.type, [['', 'All types'], ['dinosaur', 'Dinosaur'], ['event', 'Event (incl. Continuous)'], ['continuous', 'Continuous Event'], ['character', 'Character'], ['area', 'Area'], ['marker', 'Area Marker']]) +
      sel('f-cost', 'Cost', f.cost, [['', 'Any'], ...[1, 2, 3, 4, 5, 6].map((n) => [String(n), String(n)]), ['7', '7+']]) +
      sel('f-rarity', 'Rarity', f.rarity, [['', 'All rarities'], ...RARITIES.map((r) => [r, RARITY_LABEL[r] + ' (' + r + ')'])]) +
      '<div class="checks">' +
      '<label><input type="checkbox" data-f="hidePromos"' + (f.hidePromos ? ' checked' : '') + '> Hide promos</label>' +
      '<label><input type="checkbox" data-f="hideParallels"' + (f.hideParallels ? ' checked' : '') + '> Hide parallel art</label>' +
      '<label><input type="checkbox" data-f="playableOnly"' + (f.playableOnly ? ' checked' : '') + '> Playable only</label>' +
      '</div></div>';
  }
  function tileHTML(c, deck) {
    const img = thumbUrl(c.id), playable = Decks.playable(c);
    const n = deck ? (deck.cards[c.id] || 0) : 0;
    const blocked = deck && !deck.builtIn ? Decks.addBlocked(deck, c) : '';
    const tags = [variantTag(c), playable ? '' : 'Not playable yet'].filter(Boolean);
    const cls = ['tile', c.color || 'none', img ? 'hasimg' : '', playable ? '' : 'unplayable', n ? 'indeck' : '', blocked ? 'blocked' : ''].filter(Boolean).join(' ');
    const adds = deck && !deck.builtIn;
    const title = c.name + ' (' + c.id + ')' + (blocked ? ' — ' + blocked : adds ? ' — click to add' : ' — click to open');
    // Catalog (and read-only decks): clicking opens the card viewer. Editable decks: clicking adds; the ⓘ button opens.
    return '<div class="' + cls + '" data-cid="' + esc(c.id) + '" data-act="' + (adds ? 'lib-add' : 'lib-view') + '" data-i="' + esc(c.id) + '" role="button" tabindex="0"' +
      ' title="' + esc(title) + '">' +
      (adds ? '<button class="tile-info" data-act="lib-view" data-i="' + esc(c.id) + '" title="Open card details" aria-label="Open details for ' + esc(c.name) + '">i</button>' : '') +
      (img ? '<img src="' + img + '" alt="" loading="lazy" draggable="false" onerror="' + IMG_FAIL.split('.card').join('.tile') + '">' : '') +
      '<div class="tinfo"><span class="tname">' + esc(c.name) + '</span><span class="tid">' + esc(c.id) + (c.cost != null ? ' · Cost ' + c.cost : '') +
      (c.type === 'dinosaur' ? ' · ' + c.attack + '/' + c.counter : '') + '</span>' +
      (tags.length ? '<span class="ttags">' + tags.map((t) => '<span class="ttag' + (t === 'Not playable yet' ? ' warn' : '') + '">' + esc(t) + '</span>').join('') + '</span>' : '') + '</div>' +
      (n ? '<span class="tcount">×' + n + '</span>' : '') + '</div>';
  }
  function detailHTML(c) {
    if (!c) return '<div class="placeholder">Point at a card to read it here. Click it (or its <b>i</b> button in the Deck Builder) to open it in the middle of the screen, where the text stays put so you can select and copy it.</div>';
    let meta = typeLabel(c) + ' · ' + (c.color ? c.color.toUpperCase() : 'colorless');
    if (c.type !== 'area') meta += ' · Cost ' + c.cost + (c.colorCost ? ' (' + c.colorCost + ' ' + c.color + ')' : '');
    const stats = c.type === 'dinosaur' ? '<div class="meta">Attack <b>' + c.attack + '</b> · Counter <b>' + c.counter + '</b></div>' : '';
    const traits = (c.traits || []).length ? '<div class="meta">' + esc(c.traits.join(' / ')) + '</div>' : '';
    const img = imageUrl(c.id), th = thumbUrl(c.id);
    const play = Decks.playable(c) ? '' : '<div class="meta warn-text">Not playable yet: this card\'s effect hasn\'t been scripted and approved.</div>';
    return (img ? '<div class="dimg" style="background-image:url(\'' + th + '\')"><img src="' + img + '" alt="' + esc(c.name) + '" onerror="this.remove()"></div>' : '') +
      '<h3>' + esc(c.name) + '</h3><div class="meta">' + esc(c.id) + ' · ' + esc(c.variantLabel || c.variant) + (c.rarity ? ' · ' + esc(c.rarity) : '') + ' · ' + esc(meta) + '</div>' + stats + traits + play +
      '<div class="dtext">' + (c.effect ? fmt(c.effect) : '<span class="placeholder">No effect.</span>') + '</div>' +
      (c.excavate ? '<div class="dexc"><span class="tok" style="background:var(--accent);color:#1b1305">Excavate</span> ' + fmt(c.excavate) + '</div>' : '');
  }

  // ---------- card viewer (click a card) ----------
  // A centered panel that stays open until closed, so the text can be selected and copied (user request).
  // Previous / Next step through the cards currently shown by the filters. Esc or clicking outside closes it.
  let viewing = null;
  function viewList() { return ALL.filter(matches); }
  function openViewer(id) {
    viewing = id;
    let host = document.getElementById('cardViewer');
    if (!host) { host = document.createElement('div'); host.id = 'cardViewer'; $app.appendChild(host); }
    const c = JP.def(id), list = viewList(), i = list.findIndex((x) => x.id === id);
    const deck = H.screen() === 'decks' ? currentDeck() : null;
    const addLine = deck && !deck.builtIn ? (() => {
      const n = deck.cards[id] || 0, blocked = Decks.addBlocked(deck, c);
      return '<div class="cv-deck"><span>In "' + esc(deck.name) + '": <b>' + n + '</b></span>' +
        H.btn('lib-view-sub', '−1') + '<button class="btn" data-act="lib-view-add"' + (blocked ? ' disabled title="' + esc(blocked) + '"' : '') + '>+1</button></div>';
    })() : '';
    host.innerHTML = '<div class="modal-bg cv-bg" data-act="lib-view-close"><div class="modal cv" role="dialog" aria-modal="true" aria-label="' + esc(c.name) + '" data-stop="1">' +
      '<div class="cv-top"><span class="stat-line">' + (i >= 0 ? (i + 1) + ' of ' + list.length : '') + '</span>' +
      '<span class="cv-nav">' + '<button class="btn" data-act="lib-view-prev"' + (i <= 0 ? ' disabled' : '') + ' aria-label="Previous card">‹ Previous</button>' +
      '<button class="btn" data-act="lib-view-next"' + (i < 0 || i >= list.length - 1 ? ' disabled' : '') + ' aria-label="Next card">Next ›</button>' +
      '<button class="btn primary" data-act="lib-view-close" aria-label="Close">Close</button></span></div>' +
      '<div class="cv-body detail">' + detailHTML(c) + addLine + '</div></div></div>';
    const close = host.querySelector('.cv-top .btn.primary');
    if (close && document.activeElement && !host.contains(document.activeElement)) close.focus({ preventScroll: true });
  }
  function closeViewer() {
    const host = document.getElementById('cardViewer');
    if (host) host.remove();
    const back = viewing && document.querySelector('.tile[data-cid="' + CSS.escape(viewing) + '"]');
    viewing = null;
    if (back) back.focus({ preventScroll: true });
  }
  function stepViewer(dir) {
    const list = viewList(), i = list.findIndex((x) => x.id === viewing);
    const next = list[i + dir];
    if (next) openViewer(next.id);
  }
  document.addEventListener('keydown', (e) => {
    if (!viewing || !document.getElementById('cardViewer')) return;
    if (e.key === 'Escape') { e.preventDefault(); closeViewer(); }
    else if (e.key === 'ArrowLeft' && !e.target.matches('input,textarea')) { e.preventDefault(); stepViewer(-1); }
    else if (e.key === 'ArrowRight' && !e.target.matches('input,textarea')) { e.preventDefault(); stepViewer(1); }
  });

  // ---------- catalog screen ----------
  function renderCatalog() {
    $app.innerHTML = '<div class="lib">' + navHTML('catalog') +
      '<div class="lib-body cat"><section class="lib-main"><h1 class="lib-h">Card Catalog</h1>' + filtersHTML() +
      '<div class="countline" id="countline"></div><div class="grid" id="grid"></div></section>' +
      '<aside class="lib-side"><div class="detail sticky" id="ldetail">' + detailHTML(null) + '</div></aside></div></div>';
    updateGrid();
  }
  function updateGrid() {
    const deck = H.screen() === 'decks' ? currentDeck() : null;
    const list = ALL.filter(matches);
    const grid = document.getElementById('grid');
    if (!grid) return;
    grid.innerHTML = list.map((c) => tileHTML(c, deck)).join('') || '<div class="placeholder">No cards match these filters.</div>';
    const cl = document.getElementById('countline');
    if (cl) cl.textContent = list.length + ' of ' + ALL.length + ' printings' + (deck && !deck.builtIn ? ' · click a card to add it to the deck' : '');
  }

  // ---------- deck builder screen ----------
  function currentDeck() {
    if (!L.deckId) return null;
    return Decks.get(L.deckId);
  }
  function renderDecks() {
    const all = Decks.all();
    if (!L.deckId || !all.some((d) => d.id === L.deckId)) L.deckId = (Decks.load()[0] || all[0]).id;
    $app.innerHTML = '<div class="lib">' + navHTML('decks') +
      '<div class="lib-body build"><section class="lib-main"><h1 class="lib-h">Deck Builder</h1>' +
      (Decks.storageOk ? '' : '<div class="banner">This browser is blocking storage, so decks can\'t be saved here.</div>') +
      filtersHTML() + '<div class="countline" id="countline"></div><div class="grid" id="grid"></div></section>' +
      '<aside class="lib-side"><div class="deckpanel" id="deckpanel"></div><div class="detail" id="ldetail">' + detailHTML(null) + '</div></aside></div></div>';
    updateDeckPanel();
    updateGrid();
  }
  function deckRow(id, n, editable) {
    const c = JP.def(id);
    const extra = variantTag(c);
    return '<li class="drow ' + (c.color || 'none') + '" data-cid="' + esc(id) + '"><span class="dcost">' + (c.cost != null ? c.cost : '–') + '</span>' +
      '<span class="dname">' + esc(c.name) + (extra ? ' <span class="dvar">' + esc(extra) + '</span>' : '') + '</span>' +
      (editable ? '<button class="mini-btn" data-act="lib-sub" data-i="' + esc(id) + '" aria-label="Remove one ' + esc(c.name) + '">−</button>' : '') +
      '<span class="dn">' + n + '</span>' +
      (editable ? '<button class="mini-btn" data-act="lib-add" data-i="' + esc(id) + '" aria-label="Add one ' + esc(c.name) + '"' + (Decks.addBlocked(Decks.get(L.deckId), c) ? ' disabled' : '') + '>+</button>' : '') + '</li>';
  }
  function section(title, ids, deck, editable, count, target) {
    const rows = ids.sort((a, b) => (JP.def(a).type === 'dinosaur' ? 0 : 1) - (JP.def(b).type === 'dinosaur' ? 0 : 1) || (JP.def(a).cost ?? 99) - (JP.def(b).cost ?? 99) || JP.def(a).name.localeCompare(JP.def(b).name) || a.localeCompare(b))
      .map((id) => deckRow(id, deck.cards[id], editable)).join('');
    return '<div class="dsec"><div class="dsec-h"><span>' + title + '</span><span class="' + (count === target || (target === '≤3' && count <= 3) ? 'okc' : 'badc') + '">' + count + ' / ' + target.replace('≤', '') + '</span></div>' +
      '<ul class="dlist">' + (rows || '<li class="placeholder">Empty</li>') + '</ul></div>';
  }
  function updateDeckPanel() {
    const host = document.getElementById('deckpanel');
    if (!host) return;
    const deck = currentDeck();
    const all = Decks.all();
    const editable = !deck.builtIn;
    const v = Decks.validate(deck);
    const ids = Object.keys(deck.cards).filter((id) => deck.cards[id] > 0);
    const by = (sec) => ids.filter((id) => Decks.section(JP.def(id)) === sec);
    const areaIds = by('areas');
    const mainIds = by('main');
    const dinos = mainIds.filter((id) => JP.def(id).type === 'dinosaur'), events = mainIds.filter((id) => JP.def(id).type !== 'dinosaur');
    const dinoCount = dinos.reduce((s, id) => s + deck.cards[id], 0);
    host.innerHTML =
      '<div class="dpick"><label class="fl grow">Deck<select id="deckSelect">' +
      all.map((d) => '<option value="' + esc(d.id) + '"' + (d.id === deck.id ? ' selected' : '') + '>' + esc(d.name) + (d.builtIn ? '' : Decks.validate(d).ok ? '' : ' (not legal yet)') + '</option>').join('') +
      '</select></label></div>' +
      '<div class="dbtns">' + H.btn('lib-new', 'New deck') + H.btn('lib-copy', editable ? 'Duplicate' : 'Copy to edit', editable ? '' : 'primary') +
      (editable ? (L.confirmDelete ? H.btn('lib-del-yes', 'Delete for good?', 'danger') + H.btn('lib-del-no', 'Keep') : H.btn('lib-del', 'Delete')) : '') + '</div>' +
      '<div class="dbtns files"><span class="stat-line">Files:</span>' + H.btn('lib-export', 'Export this deck') + H.btn('lib-export-all', 'Export all my decks') +
      H.btn('lib-import', 'Import…') + '<input type="file" id="importFile" accept=".txt,text/plain" multiple hidden></div>' +
      '<div class="dbtns files"><span class="stat-line">Text:</span>' + H.btn('lib-copy-list', 'Copy deck list') + H.btn('lib-paste', 'Paste deck list…') + '</div>' +
      (editable ? '<label class="fl">Name<input id="deckName" type="text" maxlength="60" value="' + esc(deck.name) + '"></label>'
        : '<p class="stat-line">Starter decks can\'t be changed. Use <b>Copy to edit</b> to make your own version.</p>') +
      '<div class="dstatus ' + (v.ok ? 'ok' : 'bad') + '">' + (v.ok ? '✓ Legal: ready to play in the arena.' : '<b>Not legal yet</b><ul>' + v.errors.map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul>') + '</div>' +
      (L.msg ? '<div class="stat-line" role="status">' + esc(L.msg) + '</div>' : '') +
      (L.importWarnings && L.importWarnings.length ? '<ul class="impwarn">' + L.importWarnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') +
      '<div class="dcolors">' + Decks.colors(deck).map((c) => '<span class="dot" style="background:' + HEX[c] + '" title="' + c + '"></span>').join('') + '</div>' +
      section('Main Deck · Dinosaurs ' + dinoCount + ', Events ' + (v.counts.main - dinoCount), dinos.concat(events), deck, editable, v.counts.main, '60') +
      section('Character Deck', by('characters'), deck, editable, v.counts.chars, '≤3') +
      section('Area Card Deck · Markers ' + v.counts.markers + ' / 2', areaIds, deck, editable, v.counts.areas, '10');
  }
  function mutate(fn) {
    const deck = currentDeck();
    if (!deck || deck.builtIn) return;
    fn(deck);
    for (const k of Object.keys(deck.cards)) if (!deck.cards[k]) delete deck.cards[k];
    Decks.upsert(deck);
    L.msg = Decks.storageOk ? '' : "Couldn't save: this browser is blocking storage.";
    updateDeckPanel(); updateGrid();
  }

  // ---------- deck files (export / import) ----------
  // Export: a .txt download (works when the game is opened straight from a folder; no internet needed).
  function download(filename, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }
  const safeFile = (name) => (name.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'deck').slice(0, 60);
  // Chrome/Edge: a real "Save As" window so the player picks the folder (user decision). Other browsers can't open
  // one from a web page, so the file goes to their usual download location. Resolves to 'saved' | 'downloaded' | 'cancelled'.
  async function saveFile(filename, text) {
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: 'Text file', accept: { 'text/plain': ['.txt'] } }] });
        const w = await handle.createWritable();
        await w.write(text); await w.close();
        return 'saved';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        // Anything else (e.g. blocked in this context): fall back to a normal download.
      }
    }
    download(filename, text);
    return 'downloaded';
  }
  function exportText(filename, text, what) {
    saveFile(filename, text).then((how) => {
      L.msg = how === 'saved' ? 'Saved ' + what + ' as "' + filename + '" in the folder you chose.'
        : how === 'cancelled' ? 'Save cancelled.'
        : 'Saved ' + what + ' as "' + filename + '" in your Downloads folder (your browser\'s usual download location).';
      updateDeckPanel();
    });
  }

  // Copy deck list: put the text on the clipboard; if the browser refuses, show it selected so Ctrl+C / Cmd+C works.
  function copyText(text, what) {
    const fallback = () => showTextModal('copy', text, what);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => { L.msg = 'Copied ' + what + ' to your clipboard. Paste it anywhere (Ctrl+V / Cmd+V).'; updateDeckPanel(); }, fallback);
    } else fallback();
  }
  // Text window: 'copy' shows a deck list ready to copy; 'paste' takes a pasted list and imports it.
  function showTextModal(mode, text, what) {
    let host = document.getElementById('textModal');
    if (!host) { host = document.createElement('div'); host.id = 'textModal'; $app.appendChild(host); }
    const copy = mode === 'copy';
    host.innerHTML = '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="txtTitle">' +
      '<h3 id="txtTitle">' + (copy ? 'Copy ' + esc(what) : 'Paste a deck list') + '</h3>' +
      '<p class="stat-line">' + (copy ? 'Your browser didn\'t allow automatic copying. The list is selected below: press Ctrl+C (Cmd+C on a Mac).'
        : 'Paste one or more deck lists (Ctrl+V / Cmd+V), in the same format as the deck files, e.g. "4 BS01-020 Pachyrhinosaurus". A list without a "# Deck:" line is named "Pasted deck".') + '</p>' +
      '<textarea id="deckText" class="decktext" spellcheck="false"' + (copy ? ' readonly' : ' placeholder="# Deck: My deck&#10;4 BS01-020 Pachyrhinosaurus&#10;..."') + '>' + esc(copy ? text : '') + '</textarea>' +
      '<div class="mbtns">' + (copy ? H.btn('lib-text-close', 'Done', 'primary') : H.btn('lib-text-close', 'Cancel') + H.btn('lib-paste-go', 'Import', 'primary')) + '</div></div></div>';
    const ta = document.getElementById('deckText');
    if (ta) { ta.focus(); if (copy) ta.select(); }
  }
  const closeTextModal = () => { const h = document.getElementById('textModal'); if (h) h.remove(); };

  // Import: each deck is added; when its name matches one of your saved decks, ask "Replace" or "Keep both"
  // (user decision). Starter decks are never replaced. Sources: files (Import…) or pasted text (Paste deck list).
  const IMP = { queue: [], clash: null, added: 0, replaced: 0, skipped: 0, warnings: [] };
  const resetImport = () => Object.assign(IMP, { queue: [], clash: null, added: 0, replaced: 0, skipped: 0, warnings: [] });
  function importPasted(text) {
    resetImport();
    const res = Decks.parseText(text, 'Pasted deck');
    IMP.queue.push(...res.decks);
    IMP.warnings.push(...res.warnings);
    if (!res.decks.length) IMP.warnings.push('No cards found in the pasted text.');
    nextImport();
  }
  function startImport(files) {
    resetImport();
    let left = files.length;
    for (const f of files) {
      const r = new FileReader();
      r.onload = () => {
        const res = Decks.parseText(r.result, f.name.replace(/\.[^.]+$/, ''));
        IMP.queue.push(...res.decks);
        IMP.warnings.push(...res.warnings.map((w) => f.name + ': ' + w));
        if (!res.decks.length) IMP.warnings.push(f.name + ': no cards found.');
        if (--left === 0) nextImport();
      };
      r.onerror = () => { IMP.warnings.push(f.name + ": couldn't be read."); if (--left === 0) nextImport(); };
      r.readAsText(f);
    }
  }
  function nextImport() {
    while (IMP.queue.length) {
      const d = IMP.queue.shift();
      const existing = Decks.load().find((x) => x.name === d.name);
      if (existing) { IMP.clash = { incoming: d, existing }; renderImportModal(); return; }
      addImported(d, Decks.uniqueName(d.name)); // only differs from d.name if a starter deck has that name
    }
    IMP.clash = null;
    renderImportModal();
    const parts = [];
    if (IMP.added) parts.push(IMP.added + ' deck' + (IMP.added === 1 ? '' : 's') + ' added');
    if (IMP.replaced) parts.push(IMP.replaced + ' replaced');
    if (IMP.skipped) parts.push(IMP.skipped + ' skipped');
    L.msg = 'Import finished: ' + (parts.join(', ') || 'nothing imported') + '.' + (IMP.warnings.length ? ' Some lines were skipped (see below).' : '');
    L.importWarnings = IMP.warnings.slice(0, 20);
    renderDecks();
  }
  function addImported(d, name) {
    const deck = { id: Decks.newId(), name, cards: d.cards };
    Decks.upsert(deck); L.deckId = deck.id; IMP.added++;
  }
  function renderImportModal() {
    let host = document.getElementById('importModal');
    if (!IMP.clash) { if (host) host.remove(); return; }
    if (!host) { host = document.createElement('div'); host.id = 'importModal'; $app.appendChild(host); }
    const c = IMP.clash;
    host.innerHTML = '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="impTitle">' +
      '<h3 id="impTitle">You already have a deck named "' + esc(c.existing.name) + '"</h3>' +
      '<p class="stat-line">Replace it with the deck from the file, or keep both (the imported one gets a number added to its name)?</p>' +
      '<div class="mbtns">' + H.btn('lib-imp-skip', "Don't import this one") + H.btn('lib-imp-both', 'Keep both') + H.btn('lib-imp-replace', 'Replace mine', 'danger') + '</div></div></div>';
  }
  function resolveClash(choice) {
    const c = IMP.clash; if (!c) return;
    if (choice === 'replace') {
      Decks.upsert({ id: c.existing.id, name: c.existing.name, cards: c.incoming.cards });
      L.deckId = c.existing.id; IMP.replaced++;
    } else if (choice === 'both') addImported(c.incoming, Decks.uniqueName(c.incoming.name));
    else IMP.skipped++;
    IMP.clash = null;
    nextImport();
  }

  // ---------- events ----------
  function onAct(act, i) {
    switch (act) {
      case 'lib-view': openViewer(i); return true;
      case 'lib-view-close': closeViewer(); return true;
      case 'lib-view-prev': stepViewer(-1); return true;
      case 'lib-view-next': stepViewer(1); return true;
      case 'lib-view-add': case 'lib-view-sub': {
        const id = viewing;
        mutate((d) => { const c = JP.def(id); if (act === 'lib-view-sub') d.cards[id] = Math.max(0, (d.cards[id] || 0) - 1); else if (!Decks.addBlocked(d, c)) d.cards[id] = (d.cards[id] || 0) + 1; });
        openViewer(id); return true;
      }
      case 'lib-export': { const d = currentDeck(); exportText(safeFile(d.name) + '.txt', Decks.toText(d), '"' + d.name + '"'); return true; }
      case 'lib-export-all': {
        const mine = Decks.load();
        if (!mine.length) { L.msg = 'You have no saved decks yet (starter decks are built in).'; updateDeckPanel(); return true; }
        exportText('jurassic-park-decks-' + new Date().toISOString().slice(0, 10) + '.txt', Decks.toTextAll(mine), 'all ' + mine.length + ' of your decks');
        return true;
      }
      case 'lib-copy-list': { const d = currentDeck(); copyText(Decks.toText(d), 'the list for "' + d.name + '"'); return true; }
      case 'lib-paste': showTextModal('paste'); return true;
      case 'lib-paste-go': { const ta = document.getElementById('deckText'); const text = ta ? ta.value : ''; closeTextModal(); importPasted(text); return true; }
      case 'lib-text-close': closeTextModal(); return true;
      case 'lib-import': { const inp = document.getElementById('importFile'); if (inp) { inp.value = ''; inp.click(); } return true; }
      case 'lib-imp-replace': resolveClash('replace'); return true;
      case 'lib-imp-both': resolveClash('both'); return true;
      case 'lib-imp-skip': resolveClash('skip'); return true;
      case 'lib-add': mutate((d) => { const c = JP.def(i); if (!Decks.addBlocked(d, c)) d.cards[i] = (d.cards[i] || 0) + 1; }); return true;
      case 'lib-sub': mutate((d) => { d.cards[i] = Math.max(0, (d.cards[i] || 0) - 1); }); return true;
      case 'lib-new': { const d = Decks.blank('New deck ' + (Decks.load().length + 1)); Decks.upsert(d); L.deckId = d.id; L.confirmDelete = false; L.msg = ''; renderDecks(); return true; }
      case 'lib-copy': { const d = Decks.copyOf(currentDeck()); Decks.upsert(d); L.deckId = d.id; L.confirmDelete = false; L.msg = 'Copied. This is your own deck now.'; renderDecks(); return true; }
      case 'lib-del': L.confirmDelete = true; updateDeckPanel(); return true;
      case 'lib-del-no': L.confirmDelete = false; updateDeckPanel(); return true;
      case 'lib-del-yes': Decks.remove(L.deckId); L.deckId = null; L.confirmDelete = false; L.msg = 'Deck deleted.'; renderDecks(); return true;
    }
    return false;
  }
  function onInput(e) {
    const t = e.target;
    if (t.dataset && t.dataset.f) {
      L.f[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
      updateGrid();
      return true;
    }
    if (t.id === 'deckName' && e.type === 'change') { const v = t.value.trim() || 'Untitled deck'; mutate((d) => { d.name = v; }); return true; }
    if (t.id === 'deckSelect') { L.deckId = t.value; L.confirmDelete = false; L.msg = ''; L.importWarnings = null; updateDeckPanel(); updateGrid(); return true; }
    if (t.id === 'importFile' && e.type === 'change') { if (t.files && t.files.length) startImport([...t.files]); return true; }
    return false;
  }
  function onHover(e) {
    const t = e.target.closest('[data-cid]');
    if (!t) return;
    const d = document.getElementById('ldetail');
    if (d && d.dataset.cid !== t.dataset.cid) { d.dataset.cid = t.dataset.cid; d.innerHTML = detailHTML(JP.def(t.dataset.cid)); }
  }

  JP.Library = {
    render: (screen) => (screen === 'catalog' ? renderCatalog() : renderDecks()),
    navHTML, onAct, onInput, onHover, saveFile,
    openDeck: (id) => { L.deckId = id; },
  };
})();
