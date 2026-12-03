// Deck storage, legality checks and conversion to the engine's deck lists. No screen code here
// (so the tests can load it). Decks are kept in this browser's localStorage (user decision, Nov 24, 2026;
// file import/export is plan step 5).
//
// A deck: { id, name, cards: { printingId: count }, updated }
// Sections are worked out from each card's type: Dinosaurs + Events = Main Deck, Characters = Character Deck,
// Areas + Markers = Area Card Deck.
(function () {
  'use strict';
  const JP = window.JP, DB = window.JP_DB;
  const KEY = 'jptcg.decks.v1';
  const D = (JP.Decks = {});

  // A card can go in a deck once its effect is scripted and approved (user decision: unscripted cards are shown
  // in the catalog but can't be added yet). Areas have no effect text.
  D.playable = (def) => def.type === 'area' || (!!JP.effects[def.cardNo] && !(JP.pendingReview && JP.pendingReview.has(def.cardNo)));

  D.section = (def) => def.type === 'character' ? 'characters' : def.type === 'area' ? 'areas' : 'main';

  // ---------- legality (Rulebook; FAQ 44) ----------
  // Main Deck exactly 60, max 4 per card number (all printings together); Character Deck up to 3, one per name;
  // Area Card Deck 10 Areas + 2 Area Markers.
  D.validate = (deck) => {
    const errors = [];
    let main = 0, chars = 0, areas = 0, markers = 0;
    const perNo = {}, charNames = {}, unplayable = [];
    for (const [id, n] of Object.entries(deck.cards || {})) {
      if (!n) continue;
      const def = JP.def(id), sec = D.section(def);
      if (!D.playable(def)) unplayable.push(def.name);
      if (sec === 'main') { main += n; perNo[def.cardNo] = (perNo[def.cardNo] || { n: 0, name: def.name }); perNo[def.cardNo].n += n; }
      else if (sec === 'characters') { chars += n; charNames[def.name] = (charNames[def.name] || 0) + n; }
      else if (def.isMarker) markers += n; else areas += n;
    }
    if (main !== 60) errors.push('Main Deck has ' + main + ' cards; it needs exactly 60.');
    for (const v of Object.values(perNo)) if (v.n > 4) errors.push(v.name + ': ' + v.n + ' copies (max 4 per card, all printings together).');
    if (chars > 3) errors.push('Character Deck has ' + chars + ' cards; the limit is 3.');
    for (const [name, n] of Object.entries(charNames)) if (n > 1) errors.push('Character ' + name + ' appears ' + n + ' times (max 1 per name).');
    if (areas !== 10) errors.push('Area Card Deck has ' + areas + ' Areas; it needs exactly 10.');
    if (markers !== 2) errors.push('Area Card Deck has ' + markers + ' Area Markers; it needs exactly 2.');
    for (const name of [...new Set(unplayable)]) errors.push(name + "'s effect isn't playable yet.");
    return { ok: errors.length === 0, errors, counts: { main, chars, areas, markers } };
  };

  // Would adding one more of this printing break a hard limit? Returns a reason, or '' if it's fine.
  D.addBlocked = (deck, def) => {
    if (!D.playable(def)) return 'Not playable yet: its effect is still being scripted.';
    const v = D.validate(deck).counts;
    const sec = D.section(def);
    const sameNo = (pred) => Object.entries(deck.cards).reduce((s, [id, n]) => s + (pred(JP.def(id)) ? n : 0), 0);
    if (sec === 'main') {
      if (sameNo((x) => D.section(x) === 'main' && x.cardNo === def.cardNo) >= 4) return 'Already 4 copies of this card (all printings count together).';
      if (v.main >= 60) return 'Main Deck is full (60).';
    } else if (sec === 'characters') {
      if (sameNo((x) => x.type === 'character' && x.name === def.name) >= 1) return 'Only 1 Character per name.';
      if (v.chars >= 3) return 'Character Deck is full (3).';
    } else if (def.isMarker) { if (v.markers >= 2) return 'Already 2 Area Markers.'; }
    else if (v.areas >= 10) return 'Already 10 Areas.';
    return '';
  };

  // Engine deck list: { main: [ids], characters: [ids], areas: [ids] }
  D.toList = (deck) => {
    const out = { main: [], characters: [], areas: [] };
    for (const [id, n] of Object.entries(deck.cards)) for (let i = 0; i < n; i++) out[D.section(JP.def(id))].push(id);
    return out;
  };

  // ---------- built-in starter decks (read-only) ----------
  // Tutorial decks (user-provided lists, Nov 24, 2026), written in the deck-file text format.
  D.TUTORIALS = {
    T01: `# Deck: Tutorial Deck 01 (Red/Blue)
# Main Deck (60)
4 BS01-012 Cryolophosaurus
4 BS01-004 Carnotaurus [Camouflage]
4 BS01-069 Plesiosaurus
4 ST02-010 Mononykus
4 BS01-072 Cameroceras
4 BS01-073 Ichthyosaurus
4 ST02-012 Microceratus
4 BS01-001 Spinosaurus [Flame]
4 BS01-015 Carcharodontosaurus
4 ST01-014 Impact Tremor of T.rex
4 BS01-083 Imprinting
4 BS01-081 Experimental Amphibian
4 BS01-091 Dr. Grant's Hat
4 BS01-090 Excavation Work
4 ST01-016 Objects in mirror are closer than they appear
# Character Deck (3)
1 BS01-093 Dr. Henry Wu
1 ST02-022 Dr. Ian Malcolm
1 ST01-021 Dr. John Hammond
# Area Card Deck (12)
5 ARXB-001 BLUE
2 ARXM-001 Area Marker
5 ARXR-001 RED`,
    T02: `# Deck: Tutorial Deck 02 (Blue/Purple)
# Main Deck (60)
2 BS01-041 Tyrannosaurus rex [Alpha]
4 BS01-072 Cameroceras
4 BS01-061 Cearadactylus
4 BS01-073 Ichthyosaurus
4 BS01-059 Sinornithosaurus
4 BS01-053 Troodon pectinodon
4 BS01-050 Gorgosaurus
4 ST02-010 Mononykus
4 ST02-009 Inland Pteranodon
4 BS01-043 Dimetrodon
2 BS01-049 Giganotosaurus
4 BS01-091 Dr. Grant's Hat
4 BS01-090 Excavation Work
4 ST02-015 Flare
4 ST02-016 Barbasol Can
4 ST02-014 Jurassic Park Gate
# Character Deck (3)
1 BS01-095 Dennis Nedry
1 ST02-022 Dr. Ian Malcolm
1 ST02-020 Dr. Alan Grant
# Area Card Deck (12)
5 ARXB-001 BLUE
2 ARXM-001 Area Marker
5 ARXP-001 PURPLE`,
  };
  // Tags and one-line description for the deck choice screen (user's wording, Nov 25, 2026).
  D.TUTORIAL_INFO = {
    T01: { tags: ['SELF-DAMAGE', 'EXCAVATE', 'CONTROL'], desc: 'Stack your Own Damage to fuel Excavate.' },
    T02: { tags: ['REVIVE', 'SWARM', 'AGGRO'], desc: 'Call dinosaurs back from Damage Zone, wave after wave.' },
  };
  let tutorialCache = null;
  D.tutorials = () => {
    if (!tutorialCache) tutorialCache = Object.entries(D.TUTORIALS).map(([key, text]) => {
      const d = D.parseText(text, key).decks[0];
      const info = D.TUTORIAL_INFO[key] || {};
      return { id: 'tutorial:' + key, name: d.name, cards: d.cards, builtIn: true, tags: info.tags || [], desc: info.desc || '' };
    });
    return tutorialCache.map((d) => ({ ...d, cards: { ...d.cards }, tags: d.tags.slice() }));
  };
  D.starters = () => [...Object.entries(DB.starterDecks).map(([key, s]) => {
    const cards = {};
    for (const sec of ['main', 'characters', 'areas']) for (const e of s[sec]) cards[e.id] = (cards[e.id] || 0) + e.qty;
    return { id: 'starter:' + key, name: s.name + ' (' + key + ' starter)', cards, builtIn: true };
  }), ...D.tutorials()];

  // ---------- browser storage ----------
  // Every access is wrapped: storage can be unavailable (private windows, blocked site data).
  D.storageOk = true;
  D.load = () => {
    try {
      const raw = window.localStorage.getItem(KEY);
      const list = raw ? JSON.parse(raw) : [];
      // Drop printings that no longer exist in the database rather than crashing.
      for (const d of list) for (const id of Object.keys(d.cards || {})) { try { JP.def(id); } catch (e) { delete d.cards[id]; } }
      return Array.isArray(list) ? list : [];
    } catch (e) { D.storageOk = false; return []; }
  };
  D.saveAll = (list) => {
    try { window.localStorage.setItem(KEY, JSON.stringify(list)); D.storageOk = true; return true; }
    catch (e) { D.storageOk = false; return false; }
  };
  D.all = () => [...D.starters(), ...D.load()];
  D.get = (id) => D.all().find((d) => d.id === id) || null;
  D.upsert = (deck) => {
    const list = D.load();
    deck.updated = Date.now();
    const i = list.findIndex((d) => d.id === deck.id);
    if (i >= 0) list[i] = deck; else list.push(deck);
    return D.saveAll(list);
  };
  D.remove = (id) => D.saveAll(D.load().filter((d) => d.id !== id));
  D.newId = () => 'deck:' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  D.blank = (name) => {
    const marker = DB.cards.find((c) => c.isMarker && c.variant === 'base');
    return { id: D.newId(), name: name || 'New deck', cards: marker ? { [marker.id]: 2 } : {} };
  };
  D.copyOf = (deck, name) => ({ id: D.newId(), name: name || deck.name.replace(/ \(.*starter\)$/, '') + ' (copy)', cards: Object.assign({}, deck.cards) });
  // ---------- text files (user decision: readable .txt, e.g. "4 BS01-020 Pachyrhinosaurus") ----------
  // One file can hold several decks; each starts with "# Deck: <name>". Other "#" lines are section headings.
  const SECTION_TITLE = { main: 'Main Deck', characters: 'Character Deck', areas: 'Area Card Deck' };
  const cardLabel = (def) => def.isMarker ? 'Area Marker' : def.name;
  D.toText = (deck) => {
    const lines = ['# Deck: ' + deck.name];
    for (const sec of ['main', 'characters', 'areas']) {
      const ids = Object.keys(deck.cards).filter((id) => deck.cards[id] > 0 && D.section(JP.def(id)) === sec)
        .sort((a, b) => (JP.def(a).cost ?? 99) - (JP.def(b).cost ?? 99) || a.localeCompare(b));
      const total = ids.reduce((s, id) => s + deck.cards[id], 0);
      lines.push('# ' + SECTION_TITLE[sec] + ' (' + total + ')');
      for (const id of ids) lines.push(deck.cards[id] + ' ' + id + ' ' + cardLabel(JP.def(id)));
    }
    return lines.join('\r\n') + '\r\n';
  };
  D.toTextAll = (decks) => '# Jurassic Park TCG deck backup (' + decks.length + ' deck' + (decks.length === 1 ? '' : 's') + ')\r\n\r\n' +
    decks.map(D.toText).join('\r\n');

  // Find a printing from what's written on a line: a printing ID (any case) or, failing that, a card name
  // (base printing preferred). Returns a card definition or null.
  let byId = null, byName = null;
  function lookup(token, rest) {
    if (!byId) {
      byId = {}; byName = {};
      for (const c of DB.cards) {
        byId[c.id.toLowerCase()] = c;
        const k = cardLabel(c).toLowerCase();
        if (!byName[k] || (byName[k].variant !== 'base' && c.variant === 'base')) byName[k] = c;
      }
    }
    return byId[token.toLowerCase()] || byName[(token + ' ' + rest).trim().toLowerCase()] || null;
  }
  // Returns { decks: [{ name, cards }], warnings: [text] }. fallbackName names a file with no "# Deck:" line.
  D.parseText = (text, fallbackName) => {
    const decks = [], warnings = [];
    let cur = null;
    const start = (name) => { cur = { name: (name || '').trim().slice(0, 60) || 'Imported deck', cards: {} }; decks.push(cur); };
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const head = line.match(/^#\s*Deck:\s*(.*)$/i);
      if (head) { start(head[1]); return; }
      if (line.startsWith('#') || line.startsWith('//')) return;
      const m = line.match(/^(\d+)\s*[xX]?\s+(\S+)\s*(.*)$/);
      if (!m) { warnings.push('Line ' + (i + 1) + ' skipped (expected "count card"): ' + line.slice(0, 60)); return; }
      const def = lookup(m[2], m[3]);
      if (!def) { warnings.push('Line ' + (i + 1) + ': unknown card "' + (m[2] + ' ' + m[3]).trim().slice(0, 60) + '"'); return; }
      if (!cur) start(fallbackName);
      cur.cards[def.id] = (cur.cards[def.id] || 0) + Math.min(+m[1], 99);
    });
    return { decks: decks.filter((d) => Object.keys(d.cards).length), warnings };
  };
  D.uniqueName = (name) => {
    const taken = new Set(D.all().map((d) => d.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) if (!taken.has(name + ' (' + n + ')')) return name + ' (' + n + ')';
  };

  D.colors = (deck) => {
    const set = new Set();
    for (const [id, n] of Object.entries(deck.cards)) { const d = JP.def(id); if (n && d.type === 'area' && d.color) set.add(d.color); }
    return [...set];
  };
})();
