// Jurassic Park TCG — Battle Arena interface.
// The engine asks questions through controller.choose(); HumanController turns each question into
// highlighted cards / buttons, and resolves when the player answers. GreedyAI plays the other side.
(function () {
  'use strict';
  const JP = window.JP, DB = window.JP_DB;
  const $app = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const HEX = { red: '#d9503f', green: '#3fa45a', purple: '#9a62d6', blue: '#3f82d8' };
  const SPEED = { slow: 1000, normal: 550, fast: 150 };
  const PUBLIC = ['field', 'character', 'continuous', 'trash', 'damageUp', 'areaZone'];
  const BOARD_PICKABLE = ['field', 'hand', 'areaZone', 'damageUp', 'character', 'continuous'];

  const UI = {
    screen: 'start', g: null, human: 0, pending: null, sel: [], menu: null, detail: null, modal: false,
    viewTrash: null, over: null, overHidden: false, log: [], deckChoice: 'starter:ST01', oppChoice: 'starter:ST02',
    settings: { autoPay: false, speed: 'normal', level: 'hard', anim: 'normal' },
  };

  // ---------- text helpers ----------
  function fmt(text) {
    return esc(text).replace(/\{([^}]+)\}/g, (m, k) => k === 'attack' ? '<b>Attack</b>' : k === 'counter' ? '<b>Counter</b>' : '<span class="tok">' + k + '</span>')
      .replace(/\n/g, '<br>');
  }
  // Card art: data/images.js (built by tools/update-image-list.ps1) maps each card ID to its file.
  // JP_THUMBS are small copies (images/thumbs) for the board; JP_IMAGES are the full-size originals for the details panel.
  const imageUrl = (id) => { const p = window.JP_IMAGES && window.JP_IMAGES[id]; return p ? encodeURI(p) : null; };
  const thumbUrl = (id) => { const p = window.JP_THUMBS && window.JP_THUMBS[id]; return p ? encodeURI(p) : imageUrl(id); };
  // If an image file is missing, fall back to the text layout of the card.
  const IMG_FAIL = "this.closest('.card')&&this.closest('.card').classList.remove('hasimg');this.remove()";
  const short = (text) => fmt((text || '').replace(/\s*\([^)]*\)/g, ''));
  // Keywords a card gained from effects (permanent or "this turn"), in plain words.
  const gainLabel = (k) => k.startsWith('reach:') ? 'Hits ' + k.slice(6) : k;
  const gainedLabels = (c) => [...(c.grants || []), ...(c.turnGrants || [])].map(gainLabel);
  const typeLabel = (d) => d.type === 'dinosaur' ? 'Dinosaur' : d.type === 'event' ? (JP.innateKeywords(d).includes('Continuous') ? 'Continuous' : 'Event') : d.type === 'character' ? 'Character' : 'Area';

  // ---------- the human player ----------
  class HumanController {
    choose(g, pi, req) {
      return new Promise((resolve) => {
        if (g !== UI.g) return; // an abandoned game: never answer
        if (req.kind === 'payment' && UI.settings.autoPay) { resolve(req.suggested); return; }
        // "Look at the top cards" effects ask for the order, then top or bottom. Both are chosen together on the
        // arrange screen, so the second question is answered here with the choice already made there.
        if (req.kind === 'yesno' && /^Place them on the TOP/.test(req.prompt || '') && UI.arrangeTop != null) {
          const top = UI.arrangeTop; UI.arrangeTop = null; resolve(top); return;
        }
        UI.pending = {
          req, resolve: (v) => {
            UI.pending = null; UI.sel = []; UI.menu = null; UI.modal = false;
            resolve(v); render();
          },
        };
        UI.sel = req.kind === 'payment' ? req.suggested.slice() : [];
        UI.menu = null;
        if (req.source && req.source.def) UI.detail = req.source;
        UI.modal = req.kind === 'pick' && !isAreaDeckPick(req) && !req.options.every((o) => o === 'player' || (BOARD_PICKABLE.includes(o.zone) && (o.zone !== 'hand' || o.owner === UI.human)));
        render();
      });
    }
  }

  // Area Phase choices are shown as one button per kind of Area, so the board stays visible.
  function isAreaDeckPick(req) { return req.kind === 'pick' && req.options.length && req.options.every((o) => o && o.zone === 'areaDeck'); }

  // ---------- start (Play) screen ----------
  // Both decks come from the same list: the starter decks plus the player's saved decks (user decision).
  // Decks that aren't legal yet are listed but can't be chosen.
  function deckPicker(id, label, value) {
    const D = JP.Decks;
    const opts = D.all().map((d) => {
      const ok = D.validate(d).ok;
      return '<option value="' + esc(d.id) + '"' + (d.id === value ? ' selected' : '') + (ok ? '' : ' disabled') + '>' + esc(d.name) + (ok ? '' : ' (not legal yet)') + '</option>';
    }).join('');
    const d = D.get(value);
    const dots = d ? D.colors(d).map((c) => '<span class="dot" style="background:' + HEX[c] + '" title="' + c + '"></span>').join('') : '';
    return '<label class="deck-pick"><span class="zlabel">' + label + '</span><select id="' + id + '">' + opts + '</select><span class="dots">' + dots + '</span></label>';
  }
  // ---------- pre-game screens (user decision: step by step, like the official tutorial) ----------
  // Play tab → "Battle on Your Own" card → difficulty pop-up → deck choice screen → match (egg toss, opening hand).
  const LEVELS = [['easy', 'Easy', 'Plays its strongest card each turn.'], ['hard', 'Hard', 'Thinks a few turns ahead before every move.']];
  function renderStart() {
    const D = JP.Decks;
    const legal = (id) => { const d = D.get(id); return d && D.validate(d).ok; };
    if (!legal(UI.deckChoice)) UI.deckChoice = 'starter:ST01';
    if (!legal(UI.oppChoice)) UI.oppChoice = 'starter:ST02';
    if (UI.flow === 'decks') { renderDeckChoice(); return; }
    // The user's own poster image (images/menu-poster.jpg, from reference/, Nov 25, 2026), used as-is.
    const art = 'images/menu-poster.jpg';
    $app.innerHTML = '<div class="lib pg">' + (JP.Library ? JP.Library.navHTML('start') : '') + '<div class="screen"><div class="pg-landing">' +
      '<h1 class="pg-title">Battle Arena</h1><p class="sub">Build your own decks in the Decks tab, then test them here.</p>' +
      '<button class="scn-card" data-act="pg-battle"><span class="scn-art"' + (art ? ' style="background-image:url(\'' + art + '\')"' : '') + '></span>' +
      '<span class="scn-kicker">VS AI</span><span class="scn-name">Battle on Your Own</span></button>' +
      '</div></div></div>' + (UI.flow === 'difficulty' ? difficultyHTML() : '');
    if (UI.flow === 'difficulty') { const b = document.querySelector('.paper .pg-level'); if (b) b.focus(); }
  }
  function difficultyHTML() {
    return '<div class="modal-bg" data-act="pg-close"><div class="paper" role="dialog" aria-modal="true" aria-labelledby="pgDiffT" data-stop="1">' +
      '<button class="paper-x" data-act="pg-close" aria-label="Close">✕</button><h2 id="pgDiffT">Opponent Difficulty</h2>' +
      LEVELS.map(([k, t, d]) => '<button class="pg-level" data-act="pg-level" data-i="' + k + '">' + t + '</button><p class="pg-level-d">' + d + '</p>').join('') + '</div></div>';
  }
  // The 3 most expensive different Dinosaurs: the deck's "cover" cards.
  function keyCards(deck) {
    const seen = new Set(), out = [];
    const ids = Object.keys(deck.cards).map((id) => JP.def(id)).filter((c) => c.type === 'dinosaur')
      .sort((a, b) => b.cost - a.cost || b.attack - a.attack || a.id.localeCompare(b.id));
    for (const c of ids) { if (seen.has(c.cardNo)) continue; seen.add(c.cardNo); out.push(c); if (out.length === 3) break; }
    return out;
  }
  function legalDecks() { const D = JP.Decks; return D.all().filter((d) => D.validate(d).ok); }
  function deckShowcase(side, id) {
    const D = JP.Decks, d = D.get(id);
    const keys = keyCards(d), fan = [keys[1], keys[0], keys[2]].filter(Boolean);
    // Color order follows the deck's name when it says, e.g. "(Red/Blue)"; otherwise the deck's own color list.
    let colors = D.colors(d);
    const named = (d.name.match(/\(([a-z]+(?:\s*\/\s*[a-z]+)+)\)/i) || [])[1];
    if (named) { const order = named.toLowerCase().split('/').map((s) => s.trim()); if (order.every((c) => colors.includes(c)) && order.length === colors.length) colors = order; }
    const title = colors.map((c) => c.toUpperCase()).join(' / ') || 'COLORLESS';
    const opts = legalDecks().map((x) => '<option value="' + esc(x.id) + '"' + (x.id === id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('');
    return '<section class="showcase ' + (colors[0] || '') + '" aria-label="' + (side === 'mine' ? 'Your deck' : "Opponent's deck") + '">' +
      '<div class="sc-who">' + (side === 'mine' ? 'Your deck' : "Opponent's deck") + '</div>' +
      // The small copy shows at once as a backdrop while the full-size image loads over it.
      '<div class="sc-fan">' + fan.map((c) => { const u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
        return u ? '<img src="' + u + '" alt="' + esc(c.name) + '" draggable="false"' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + '>' : ''; }).join('') + '</div>' +
      '<div class="sc-title">' + esc(title) + '</div><div class="sc-name">' + esc(d.name) + '</div>' +
      ((d.tags || []).length ? '<div class="sc-tags">' + d.tags.map((t) => '<span class="sc-tag ' + (colors[0] || '') + '">' + esc(t) + '</span>').join('') + '</div>' : '') +
      (d.desc ? '<p class="sc-desc">' + esc(d.desc) + '</p>' : '') +
      '<div class="sc-pick"><button class="btn" data-act="pg-cycle" data-i="' + side + ':-1" aria-label="Previous deck">‹</button>' +
      '<select id="' + (side === 'mine' ? 'pickMine' : 'pickOpp') + '" aria-label="' + (side === 'mine' ? 'Your deck' : "Opponent's deck") + '">' + opts + '</select>' +
      '<button class="btn" data-act="pg-cycle" data-i="' + side + ':1" aria-label="Next deck">›</button></div></section>';
  }
  function renderDeckChoice() {
    const lv = LEVELS.find(([k]) => k === UI.settings.level) || LEVELS[1];
    $app.innerHTML = '<div class="lib pg pg-decks">' + (JP.Library ? JP.Library.navHTML('start') : '') + '<div class="pg-wrap">' +
      '<h1 class="pg-title">Choose Your Decks</h1><p class="sub">Pick your deck and your opponent\'s. Build more in the Decks tab.</p>' +
      '<div class="showcases">' + deckShowcase('mine', UI.deckChoice) + '<div class="sc-vs" aria-hidden="true">VS</div>' + deckShowcase('opp', UI.oppChoice) + '</div>' +
      '<div class="pg-opts"><span class="pg-chip">Opponent: <b>' + lv[1] + '</b> <button class="linkish" data-act="pg-difficulty">change</button></span>' +
      '<label>Opponent speed <select id="optSpeed">' + ['slow', 'normal', 'fast'].map((s) => '<option value="' + s + '"' + (UI.settings.speed === s ? ' selected' : '') + '>' + s[0].toUpperCase() + s.slice(1) + '</option>').join('') + '</select></label>' +
      '<label>Animations <select id="optAnim">' + [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['off', 'Off']].map(([v, t]) => '<option value="' + v + '"' + (UI.settings.anim === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label><input type="checkbox" id="optAutoPay"' + (UI.settings.autoPay ? ' checked' : '') + '> Pay costs automatically</label></div>' +
      '<div class="pg-actions"><button class="brush dark" data-act="pg-back">Back</button><button class="brush" data-act="start">Start Match</button></div>' +
      '</div></div>' + (UI.flowModal === 'difficulty' ? difficultyHTML() : '');
  }

  // ---------- egg toss (decides who chooses the turn order) ----------
  // The game's own coin toss picks the winner (so saved game logs replay exactly); this screen only shows it.
  // pick an egg → opponent picks → both eggs wobble and crack → the winner hatches → winner picks First/Second.
  // Clicking anywhere during the animation skips to the result.
  const TOSS_MS = { opp: 900, crack: 2300, hatched: 1300, result: 1700 };
  function tossTimer(fn, ms) { const t = UI.toss; if (!t) return; t.timers.push(setTimeout(() => { if (UI.toss === t) fn(); }, ms)); }
  function runToss(winner) {
    return new Promise((resolve) => {
      UI.toss = { phase: 'pick', egg: null, winner: winner === UI.human ? 'me' : 'opp', timers: [], done: resolve };
      render();
    });
  }
  function tossPlay() {
    const t = UI.toss; t.phase = 'opp'; render();
    tossTimer(() => { t.phase = 'crack'; render(); tossTimer(() => tossHatch(), TOSS_MS.crack); }, TOSS_MS.opp);
  }
  function tossHatch() {
    const t = UI.toss; if (!t) return;
    t.timers.forEach(clearTimeout); t.timers = [];
    t.phase = 'hatched'; render();
    tossTimer(() => tossFinish(), TOSS_MS.hatched);
  }
  function tossFinish() { const t = UI.toss; if (t && t.done) { const d = t.done; t.done = null; d(); } }
  function tossSkip() {
    const t = UI.toss; if (!t) return;
    if (t.phase === 'opp' || t.phase === 'crack') { tossHatch(); tossFinish(); }
    else if (t.phase === 'hatched') { t.timers.forEach(clearTimeout); t.timers = []; tossFinish(); }
    else if (t.phase === 'result') endToss();
  }
  function showTurnOrder(first) {
    return new Promise((resolve) => {
      const t = UI.toss; if (!t) { resolve(); return; }
      t.timers.forEach(clearTimeout); t.timers = [];
      Object.assign(t, { phase: 'result', first: first === UI.human ? 'me' : 'opp', done: resolve });
      render();
      tossTimer(() => endToss(), TOSS_MS.result);
    });
  }
  function endToss() {
    const t = UI.toss; if (!t) return;
    t.timers.forEach(clearTimeout); UI.toss = null;
    if (t.done) t.done();
    render();
  }
  // Drawings (our own, made in code): a speckled egg, its crack, the hatched shell, and a little green hatchling.
  const EGG_SHAPE = 'M50 4 C78 4 96 52 96 82 C96 110 76 126 50 126 C24 126 4 110 4 82 C4 52 22 4 50 4Z';
  const SPECKS = [[34, 30, 3], [60, 22, 2.5], [70, 48, 4], [28, 60, 3.5], [52, 70, 2.5], [76, 84, 3], [24, 92, 2.5], [46, 104, 3.5], [66, 110, 2.5], [40, 44, 2]];
  const speckles = () => SPECKS.map(([x, y, r]) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>').join('');
  function eggSVG(state) {
    const bottom = 'M5 80 L17 67 L28 77 L40 63 L52 77 L64 64 L76 76 L86 65 L95 78 C96 110 76 126 50 126 C24 126 4 110 5 80Z';
    const top = 'M50 4 C78 4 96 52 95 78 L86 65 L76 76 L64 64 L52 77 L40 63 L28 77 L17 67 L5 80 C6 52 22 4 50 4Z';
    const shade = '<ellipse cx="38" cy="50" rx="16" ry="26" fill="#fff" opacity=".28"/>';
    if (state !== 'hatched') {
      return '<svg viewBox="0 0 100 130" class="egg-svg" aria-hidden="true"><path d="' + EGG_SHAPE + '" fill="#f2e2c9" stroke="#b98d60" stroke-width="1.5"/>' + shade +
        '<g fill="#c4935f" opacity=".85">' + speckles() + '</g>' +
        (state === 'crack' ? '<polyline class="crack" points="22,70 32,62 40,72 50,60 58,70 68,62 78,70" fill="none" stroke="#5a3d22" stroke-width="2.4" stroke-linejoin="round"/>' : '') + '</svg>';
    }
    // Hatched: the top of the shell has popped off and a baby dinosaur peeks out.
    const baby = '<g class="baby">' +
      '<path d="M30 78 C26 52 40 34 58 36 C76 38 84 52 80 64 C78 72 70 74 62 72 L60 80Z" fill="#7fbf55" stroke="#3f6b2a" stroke-width="2"/>' + // head and neck
      '<circle cx="64" cy="50" r="7.5" fill="#fff" stroke="#3f6b2a" stroke-width="1.5"/><circle cx="66" cy="51" r="3.6" fill="#1b2414"/><circle cx="67.3" cy="49.6" r="1.2" fill="#fff"/>' +
      '<circle cx="78" cy="60" r="1.4" fill="#3f6b2a"/><path d="M68 66 Q74 68 79 64" fill="none" stroke="#3f6b2a" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="44" cy="46" r="3" fill="#5f9a3e"/><circle cx="38" cy="58" r="2.4" fill="#5f9a3e"/><circle cx="50" cy="38" r="2" fill="#5f9a3e"/>' +
      '<ellipse cx="57" cy="61" rx="3.5" ry="2.2" fill="#f2a7a0" opacity=".7"/>' +
      '<path d="M34 80 q-2 -8 4 -9 q4 0 4 9Z M58 80 q-1 -8 5 -8 q4 1 3 8Z" fill="#7fbf55" stroke="#3f6b2a" stroke-width="1.5"/></g>';
    return '<svg viewBox="-20 -20 140 150" class="egg-svg hatched" aria-hidden="true">' + baby +
      '<path d="' + bottom + '" fill="#f2e2c9" stroke="#b98d60" stroke-width="1.5"/><g fill="#c4935f" opacity=".85" clip-path="url(#eggBottom)">' + speckles() + '</g>' +
      '<defs><clipPath id="eggBottom"><path d="' + bottom + '"/></clipPath></defs>' +
      '<g class="shell-top" transform="translate(62 -14) rotate(28 50 40)"><path d="' + top + '" fill="#f2e2c9" stroke="#b98d60" stroke-width="1.5" opacity=".95"/></g></svg>';
  }
  function tossHTML() {
    const t = UI.toss; if (!t) return '';
    const p = UI.pending, choosing = p && p.req.kind === 'goFirst';
    const skippable = ['opp', 'crack', 'hatched', 'result'].includes(t.phase) && !choosing;
    let title = '', sub = '', stage = '', below = '';
    if (t.phase === 'pick') {
      title = 'Pick an egg'; sub = 'Whoever hatches first chooses the turn order.';
      stage = [1, 2, 3].map((n) => '<button class="egg-slot' + (t.egg === n ? ' chosen' : '') + '" data-act="toss-egg" data-i="' + n + '" aria-pressed="' + (t.egg === n) + '" aria-label="Egg ' + n + '">' +
        eggSVG('whole') + '<span class="egg-tag' + (t.egg === n ? ' on' : '') + '">0' + n + '</span></button>').join('');
      below = t.egg != null ? '<button class="brush" data-act="toss-confirm">Choose this egg</button>' : '<p class="toss-hint">Click an egg.</p>';
    } else {
      const meWins = t.winner === 'me';
      const eggFor = (who) => {
        const hatched = (t.phase === 'hatched' || t.phase === 'result' || choosing) && t.winner === who;
        const state = hatched ? 'hatched' : t.phase === 'opp' ? 'whole' : 'crack';
        const wobble = t.phase === 'crack' ? (t.winner === who ? ' wobble fast' : ' wobble') : '';
        const firstLabel = t.phase === 'result' ? (t.first === who ? '<span class="order-tag on">First</span>' : '<span class="order-tag">Second</span>') : '';
        const inner = firstLabel + '<span class="egg-art' + wobble + (hatched ? ' is-hatched' : '') + '">' + eggSVG(state) + '</span><span class="egg-tag' + (who === 'me' ? ' on' : '') + '">' + (who === 'me' ? 'Me' : 'Opponent') + '</span>';
        // The winner picks the egg that goes first.
        return choosing ? '<button class="egg-slot pickable" data-act="' + (who === 'me' ? 'yes' : 'no') + '" aria-label="' + (who === 'me' ? 'I go first' : 'Opponent goes first') + '">' + inner + '</button>'
          : '<div class="egg-slot">' + inner + '</div>';
      };
      stage = eggFor('me') + eggFor('opp');
      if (t.phase === 'opp') { title = 'Opponent is choosing an egg…'; }
      else if (t.phase === 'crack') { title = 'Who will hatch first?'; }
      else if (choosing) { title = 'You hatched first!'; sub = 'Pick the egg that goes first.'; below = '<div class="toss-choice"><button class="brush" data-act="yes">I go first</button><button class="brush dark" data-act="no">Opponent goes first</button></div>'; }
      else if (t.phase === 'hatched') { title = meWins ? 'You hatched first!' : 'Opponent hatched first!'; sub = meWins ? '' : 'The opponent is choosing the turn order…'; }
      else if (t.phase === 'result') { title = t.first === 'me' ? 'You go first!' : 'Opponent goes first!'; sub = meWins ? '' : 'The opponent chose to go ' + (t.first === 'opp' ? 'first.' : 'second.'); }
    }
    return '<div class="toss" role="dialog" aria-modal="true" aria-label="Egg toss"' + (skippable ? ' data-act="toss-skip"' : '') + '>' +
      '<div class="lamp" aria-hidden="true"></div><div class="toss-head"><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<div class="tray"><div class="soil"></div><div class="eggs">' + stage + '</div><div class="plate">Incubation Tray · 07</div></div>' +
      '<div class="toss-below">' + below + '</div>' + (skippable ? '<div class="toss-skip">Click anywhere to skip</div>' : '') + '</div>';
  }

  // ---------- opening hand (Keep / Mulligan) ----------
  function openingHandHTML() {
    const p = UI.pending; if (!p || p.req.kind !== 'mulligan' || UI.toss) return '';
    const hand = UI.g.players[UI.human].hand;
    const zoomed = UI.zoom != null && hand.find((c) => c.uid === UI.zoom);
    const cards = hand.map((c) => { const u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
      return '<button class="oh-card" data-act="mull-zoom" data-i="' + c.uid + '" title="Click to see it larger" aria-label="' + esc(c.def.name) + '">' +
        (u ? '<img src="' + u + '" alt="" draggable="false"' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + '>' : '<span>' + esc(c.def.name) + '</span>') + '</button>'; }).join('');
    return '<div class="oh" role="dialog" aria-modal="true" aria-labelledby="ohT"><h2 id="ohT">Opening Hand</h2><p class="oh-sub">Keep these 5 cards, or shuffle them back and draw 5 new ones? You can do this once.</p>' +
      '<div class="oh-cards">' + cards + '</div><p class="oh-hint">Click a card to see it larger.</p>' +
      '<div class="oh-btns"><button class="brush" data-act="no">Keep Hand</button><button class="brush dark" data-act="yes">Mulligan</button></div>' +
      (zoomed ? '<div class="oh-zoom" data-act="mull-zoom" data-i="' + zoomed.uid + '"><img src="' + (imageUrl(zoomed.id) || thumbUrl(zoomed.id)) + '" alt="' + esc(zoomed.def.name) + '"><span>Click to close</span></div>' : '') + '</div>';
  }

  // ---------- animations (step 1: groundwork) ----------
  // The engine notes every card move and, before each decision, hands the list here and waits (engine onAnim).
  // Each moved card flies from where it was to where it landed: a "ghost" copy travels while the real card waits
  // hidden. Face-down for cards the player can't see. Speed comes from the Animations setting (user decision);
  // Off skips them, and a click anywhere finishes every animation at once.
  const ANIM_MS = { slow: 750, normal: 450, fast: 220, off: 0 };
  const ANIM_STAGGER = { slow: 140, normal: 90, fast: 45, off: 0 };
  const Anim = { running: [], resolve: null, hidden: [] };
  function anchorEl(owner, zone) {
    const side = document.querySelector('.side.' + (owner === UI.human ? 'me' : 'them'));
    if (zone === 'hand' && owner === UI.human) return document.querySelector('.hand.me');
    if (zone === 'damageUp' || zone === 'damageDown') zone = 'damage';
    return (side && side.querySelector('[data-anchor="' + zone + '"]')) || document.querySelector('.vs-row');
  }
  const cardEl = (uid) => document.querySelector('.board [data-uid="' + uid + '"]');
  function rectOf(el) { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
  // A card-sized box centered in a zone (where a card "comes from" or "goes to" when it isn't shown there).
  function slotIn(el) { const r = rectOf(el), h = Math.min(r.h, 118), w = h * 63 / 88; return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }; }
  // Finish every running animation now. Cleanup runs right here, not when the browser later reports the
  // animation finished (that report can be delayed, e.g. in a background tab).
  function finishAnims(keepGoing) {
    if (!keepGoing) Anim.skip = true; // a click also skips the rest of the queued animations for this step
    for (const r of Anim.running.splice(0)) { try { r.a.cancel(); } catch (e) { /* already gone */ } r.end(); }
  }
  // Step 2: events play in order (a run of moves, a shuffle, more moves...). Draws and damage come off the deck
  // one card after another; a card that is revealed or hidden on the way flips over mid-flight.
  const HIDDEN_FOR_ME = ['hand', 'charDeck', 'limbo'];
  function seenAt(zone, owner) { return PUBLIC.includes(zone) || (owner === UI.human && HIDDEN_FOR_ME.includes(zone)); }
  async function animateMoves(q) {
    const ms = ANIM_MS[UI.settings.anim] || 0;
    // Browsers pause animations in a hidden tab, so skip them there rather than make the game wait.
    if (!ms || document.hidden || UI.screen !== 'game' || !document.querySelector('.board')) { renderNow(); return; }
    // Before drawing the new board: where each moving card is now (its own picture, or the zone it leaves).
    const dropped = UI.dropped; UI.dropped = null;
    const events = q.slice(-24).map((e) => {
      if (e.type === 'shuffle') return e;
      // A card you just dragged starts its flight from where you let go of it.
      if (dropped && dropped.uid === e.uid && e.from === 'hand' || dropped && dropped.uid === e.uid && e.from === 'charDeck') return Object.assign({}, e, { fromRect: dropped.rect });
      const el = cardEl(e.uid);
      return Object.assign({}, e, { fromRect: el ? rectOf(el) : (e.from ? slotIn(anchorEl(e.owner, e.from)) : null) });
    });
    renderNow();
    // Hide every card that is about to arrive, so it doesn't appear before its flying copy lands.
    for (const e of events) { if (e.type === 'shuffle') continue; const el = cardEl(e.uid); if (el) { el.style.visibility = 'hidden'; Anim.hidden.push(el); } }
    // Group: consecutive moves play together; shuffles (one per deck) play on their own.
    const groups = [];
    for (const e of events) {
      const kind = e.type === 'shuffle' ? 'shuffle' : 'move', last = groups[groups.length - 1];
      if (last && last.kind === kind && !(kind === 'shuffle' && last.items.some((x) => x.owner === e.owner))) last.items.push(e);
      else groups.push({ kind, items: [e] });
    }
    Anim.skip = false;
    for (const grp of groups) {
      if (Anim.skip || UI.screen !== 'game') break;
      await (grp.kind === 'shuffle' ? playShuffles(grp.items, ms) : playMoves(grp.items, ms));
    }
    for (const el of Anim.hidden.splice(0)) el.style.visibility = '';
  }
  // Run a set of Web Animations; resolves when all are done (or finished early by a click / the safety timer).
  function runAnims(list, total) {
    return new Promise((resolve) => {
      let left = list.length;
      if (!left) { resolve(); return; }
      for (const { a, cleanup } of list) {
        let ended = false;
        const end = () => { if (ended) return; ended = true; cleanup(); const k = Anim.running.findIndex((r) => r.a === a); if (k >= 0) Anim.running.splice(k, 1); if (--left === 0) resolve(); };
        Anim.running.push({ a, end });
        a.onfinish = end;
      }
      // Safety net: if the browser stalls the animations (e.g. the tab is hidden), finish them on schedule anyway,
      // so the game can never get stuck waiting.
      const mine = list.map((x) => x.a);
      setTimeout(() => { for (const r of Anim.running.filter((x) => mine.includes(x.a))) { try { r.a.cancel(); } catch (e) { /* gone */ } r.end(); } }, total + 400);
    });
  }
  function makeGhost(rect, front, startBack) {
    const g = document.createElement('div');
    g.className = 'ghost';
    g.innerHTML = '<div class="gi"' + (startBack ? ' style="transform:rotateY(180deg)"' : '') + '>' +
      (front ? '<div class="gf front" style="background-image:url(&quot;' + front + '&quot;)"></div>' : '') + '<div class="gf back"></div></div>';
    Object.assign(g.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
    document.body.appendChild(g);
    return g;
  }
  function playMoves(moves, ms) {
    const list = [];
    let delay = 0;
    const base = ANIM_STAGGER[UI.settings.anim] || 0;
    for (const m of moves) {
      if (!m.fromRect) continue;
      const c = findCard(m.uid); if (!c) continue;
      const el = cardEl(m.uid), to = el ? rectOf(el) : slotIn(anchorEl(m.owner, m.to));
      const seenFrom = seenAt(m.from, m.owner), seenTo = c.zone === m.to ? visibleToHuman(c) : seenAt(m.to, m.owner);
      const front = (seenFrom || seenTo) ? thumbUrl(c.id) : null;
      const ghost = makeGhost(m.fromRect, front, !seenFrom || !front);
      const dx = to.x - m.fromRect.x, dy = to.y - m.fromRect.y, sx = to.w / m.fromRect.w, sy = to.h / m.fromRect.h;
      const a = ghost.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')', opacity: m.to === 'removed' ? 0 : 1 }],
        { duration: ms, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' });
      // Flip over on the way when the card is revealed (e.g. drawn into your hand) or hidden.
      if (front && seenFrom !== seenTo) {
        const inner = ghost.firstChild;
        const flip = inner.animate([{ transform: 'rotateY(' + (seenFrom ? 0 : 180) + 'deg)' }, { transform: 'rotateY(' + (seenFrom ? 180 : 0) + 'deg)' }],
          { duration: ms * 0.6, delay: delay + ms * 0.2, easing: 'ease-in-out', fill: 'both' });
        list.push({ a: flip, cleanup: () => {} });
      }
      list.push({ a, cleanup: () => { ghost.remove(); if (el) el.style.visibility = ''; } });
      // Cards coming off the top of a deck (draws, damage) arrive one after another; other moves overlap a little.
      delay += m.from === 'deck' ? ms * 0.65 : base;
    }
    return runAnims(list, ms + delay);
  }
  // Overhand shuffle without hands: a packet is lifted off the deck and dropped back on, 3 times.
  function playShuffles(items, ms) {
    const list = [], dur = ms * 3;
    for (const s of items) {
      const zone = anchorEl(s.owner, 'deck'), pile = zone && zone.querySelector('.pile-stack');
      if (!pile || pile.classList.contains('empty')) continue;
      const r = rectOf(pile);
      const base = makeGhost(r, null, true), packet = makeGhost(r, null, true);
      pile.style.visibility = 'hidden';
      const lift = -r.h * 0.62, side = r.w * 0.22, kf = [];
      for (let k = 0; k < 3; k++) {
        const o = k / 3, dir = k % 2 ? -1 : 1;
        kf.push({ offset: o, transform: 'translate(0,0) rotate(0)' },
          { offset: o + 0.12, transform: 'translate(' + dir * side + 'px,' + lift + 'px) rotate(' + dir * 6 + 'deg)' },
          { offset: o + 0.22, transform: 'translate(' + dir * side * 0.4 + 'px,' + lift * 0.5 + 'px) rotate(' + dir * 3 + 'deg)' });
      }
      kf.push({ offset: 1, transform: 'translate(0,0) rotate(0)' });
      const a = packet.animate(kf, { duration: dur, easing: 'ease-in-out', fill: 'both' });
      const b = base.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(2px)' }, { transform: 'translateY(0)' }], { duration: dur, iterations: 1 });
      list.push({ a, cleanup: () => { packet.remove(); base.remove(); pile.style.visibility = ''; } }, { a: b, cleanup: () => {} });
    }
    return runAnims(list, dur);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) finishAnims(); });
  // ---------- damage reveal and Excavate (step 4, user decisions) ----------
  // Each damage card comes off the deck to the middle of the screen, large, with its Excavate text lit up:
  // usable → Use / Skip (you) or a short pause (opponent); not usable now → shown briefly marked "can't use";
  // no Excavate → shown briefly. Then it moves to the Damage Zone and the next card comes.
  function bigRect() {
    const w = Math.min(250, window.innerWidth * 0.28), h = w * 88 / 63;
    return { x: (window.innerWidth - w) / 2 - Math.min(170, window.innerWidth * 0.12), y: Math.max(20, (window.innerHeight - h) / 2 - 20), w, h };
  }
  function flyGhost(from, to, img, flipIn, ms) {
    const ghost = makeGhost(from, img, flipIn);
    const a = ghost.animate([{ transform: 'translate(0,0) scale(1)' },
      { transform: 'translate(' + (to.x - from.x) + 'px,' + (to.y - from.y) + 'px) scale(' + to.w / from.w + ',' + to.h / from.h + ')' }],
      { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' });
    const list = [{ a, cleanup: () => ghost.remove() }];
    if (flipIn) list.push({ a: ghost.firstChild.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0deg)' }], { duration: ms * 0.6, delay: ms * 0.2, fill: 'both' }), cleanup: () => {} });
    return runAnims(list, ms);
  }
  const pause = (ms) => new Promise((resolve) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); Anim.pauseEnd = null; resolve(); } Anim.pauseEnd = done; });
  async function showReveal(info) {
    const ms = ANIM_MS[UI.settings.anim] || 0;
    const animOn = ms && !document.hidden;
    const c = findCard(info.uid); if (!c || UI.screen !== 'game') return;
    const st = info.excavate === 'unscripted' ? 'none' : info.excavate;
    // With animations off, only a usable Excavate gets the big card (it needs the Use / Skip choice).
    if (!animOn && !(st === 'can' && info.pi === UI.human)) { renderNow(); return; }
    UI.reveal = { uid: c.uid, pi: info.pi, st, phase: 'fly' };
    renderNow();
    if (animOn) await flyGhost(slotIn(anchorEl(info.pi, 'deck')), bigRect(), thumbUrl(c.id), true, ms);
    if (!UI.reveal || UI.reveal.uid !== c.uid) return;
    UI.reveal.phase = 'show'; renderNow();
    if (st === 'can' && info.pi === UI.human) return; // the Use / Skip question comes next; closeReveal() after it
    await pause(animOn ? Math.max(1300, ms * 3.5) : 0);
    await closeReveal();
  }
  // Send the revealed card on to the Damage Zone and clear the big view.
  async function closeReveal() {
    const r = UI.reveal; if (!r) return;
    UI.reveal = null;
    const ms = ANIM_MS[UI.settings.anim] || 0, c = findCard(r.uid);
    renderNow();
    const el = cardEl(r.uid);
    if (ms && !document.hidden && c) {
      if (el) el.style.visibility = 'hidden';
      await flyGhost(bigRect(), el ? rectOf(el) : slotIn(anchorEl(r.pi, 'damage')), thumbUrl(c.id), false, ms);
      if (el) el.style.visibility = '';
    }
  }
  function revealHTML() {
    const r = UI.reveal; if (!r || r.phase !== 'show') return '';
    const c = findCard(r.uid); if (!c) return '';
    const d = c.def, mine = r.pi === UI.human, p = UI.pending;
    const asking = mine && r.st === 'can' && p && p.req.kind === 'yesno' && /^Use Excavate/.test(p.req.prompt || '');
    const img = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
    const note = r.st === 'can' ? (mine ? (asking ? 'You may use this Excavate.' : '') : 'The opponent may use this Excavate.')
      : r.st === 'cant' ? "Can't use this Excavate right now: its requirement isn't met." : d.excavate ? '' : 'No Excavate on this card.';
    const big = bigRect();
    return '<div class="reveal" role="dialog" aria-modal="true" aria-label="Damage card">' +
      '<div class="rv-card" style="left:' + big.x + 'px;top:' + big.y + 'px;width:' + big.w + 'px;height:' + big.h + 'px"><img src="' + img + '" alt="' + esc(d.name) + '"' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + '></div>' +
      '<div class="rv-panel" style="left:' + (big.x + big.w + 28) + 'px;top:' + (big.y + 10) + 'px">' +
      '<div class="rv-kicker">' + (mine ? 'You take damage' : 'Opponent takes damage') + '</div><h2>' + esc(d.name) + '</h2>' +
      (d.excavate ? '<div class="rv-exc' + (r.st === 'cant' ? ' off' : '') + '"><span class="rv-tag">Excavate</span> ' + fmt(d.excavate) + '</div>' : '') +
      (note ? '<p class="rv-note' + (r.st === 'cant' ? ' warn' : '') + '">' + esc(note) + '</p>' : '') +
      (asking ? '<div class="rv-btns"><button class="brush" data-act="yes">Use</button><button class="brush dark" data-act="no">Skip</button></div>'
        : r.st === 'can' && mine ? '' : '<p class="rv-skip">Click to continue</p>') + '</div></div>';
  }

  // ---------- attacks (step 5): dashed arrow, battle scene, result word ----------
  // Declaring an attack draws a dashed arrow from the attacker to its target (redrawn if a Blocker steps in).
  // A battle between two Dinosaurs opens a full-screen scene: the cards ram each other, then a result word —
  // DEFEATED / "Defender destroyed", GUARDED / "Attack repelled", TRADED / "Both destroyed" (user wording).
  // The defeated card then moves to its Trash. With Animations Off the arrow still shows, without the scene.
  const RESULT = { defeated: ['Defeated', 'Defender destroyed'], guarded: ['Guarded', 'Attack repelled'], traded: ['Traded', 'Both destroyed'] };
  function arrowEnds() {
    const a = UI.arrow; if (!a) return null;
    const from = cardEl(a.from); if (!from) return null;
    let to;
    if (a.to === 'player') { const att = findCard(a.from); to = att && document.querySelector('.side.' + (att.owner === UI.human ? 'them' : 'me') + ' .z-info'); }
    else to = cardEl(a.to);
    if (!to) return null;
    const r1 = from.getBoundingClientRect(), r2 = to.getBoundingClientRect();
    return { x1: r1.left + r1.width / 2, y1: r1.top + r1.height / 2, x2: r2.left + r2.width / 2, y2: r2.top + r2.height / 2 };
  }
  function drawArrow(animateMs) {
    const old = document.getElementById('atkArrow'); if (old) old.remove();
    const e = arrowEnds(); if (!e) return null;
    const mx = (e.x1 + e.x2) / 2 + (e.y2 - e.y1) * 0.12, my = (e.y1 + e.y2) / 2 - (e.x2 - e.x1) * 0.12;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'atkArrow'; svg.setAttribute('class', 'atk-arrow'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><marker id="atkHead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#e2533f"/></marker></defs>' +
      '<path class="atk-path" d="M' + e.x1 + ' ' + e.y1 + ' Q' + mx + ' ' + my + ' ' + e.x2 + ' ' + e.y2 + '" marker-end="url(#atkHead)"/>';
    document.body.appendChild(svg);
    if (!animateMs) return null;
    const path = svg.querySelector('.atk-path'), len = path.getTotalLength();
    // The dashes march out from the attacker as the arrow fades in.
    const a = path.animate([{ opacity: 0, strokeDashoffset: len }, { opacity: 1, strokeDashoffset: 0 }], { duration: animateMs, easing: 'ease-out' });
    return runAnims([{ a, cleanup: () => {} }], animateMs);
  }
  async function onBattleUI(e) {
    if (UI.screen !== 'game') return;
    const ms = ANIM_MS[UI.settings.anim] || 0, on = ms && !document.hidden;
    if (e.type === 'declare' || e.type === 'block') {
      UI.arrow = { from: e.attacker, to: e.target };
      renderNow();
      if (on) { const p = drawArrow(ms * 1.2); if (p) await p; await pause(ms * 0.6); }
      return;
    }
    if (e.type === 'end') { UI.arrow = null; UI.battle = null; render(); return; }
    if (!on) return;
    if (e.type === 'clash') {
      UI.battle = { att: e.attacker, def: e.defender, a: e.a, cv: e.cv, phase: 'clash' };
      renderNow();
      await pause(ms * 2.6);
      return;
    }
    if (e.type === 'result') {
      UI.battle = Object.assign(UI.battle || { att: e.attacker, def: e.defender }, { phase: 'result', result: e.result });
      renderNow();
      await pause(Math.max(1400, ms * 3.4));
      UI.battle = null;
      renderNow();
    }
  }
  function battleHTML() {
    const b = UI.battle; if (!b) return '';
    const att = findCard(b.att), def = findCard(b.def); if (!att || !def) return '';
    // Your card on the left, the opponent's on the right.
    const mineAtt = att.owner === UI.human, left = mineAtt ? att : def, right = mineAtt ? def : att;
    const gone = (c) => b.phase === 'result' && (b.result === 'traded' || (b.result === 'defeated' && c === def));
    const card = (c, side) => { const u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id), isAtt = c === att;
      return '<div class="bt-side ' + side + (gone(c) ? ' gone' : '') + '"><div class="bt-card"><img src="' + u + '" alt="' + esc(c.def.name) + '"' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + '></div>' +
        '<div class="bt-stat">' + (isAtt ? 'Attack <b>' + (b.a != null ? b.a : UI.g.attackOf(c)) + '</b>' : 'Counter <b>' + (b.cv != null ? b.cv : UI.g.counterOf(c)) + '</b>') + '</div>' +
        '<span class="egg-tag' + (c.owner === UI.human ? ' on' : '') + '">' + (c.owner === UI.human ? 'Me' : 'Opponent') + '</span></div>'; };
    const word = b.phase === 'result' ? RESULT[b.result] : null;
    return '<div class="battle ' + b.phase + '" role="dialog" aria-modal="true" aria-label="Battle">' + card(left, 'left') +
      '<div class="bt-mid">' + (word ? '<div class="bt-word ' + b.result + '"><h2>' + word[0] + '</h2><p>' + word[1] + '</p></div>' : '<div class="bt-flash"></div>') + '</div>' +
      card(right, 'right') + '<p class="bt-skip">Click to continue</p></div>';
  }

  // ---------- step 6: Notice panel, ability banners, Character Deck preview ----------
  // Arrange screen (Dr. Grant's Hat, Night Vision Goggles, ...): the looked-at cards side by side, the leftmost
  // goes on top; arrows move the chosen card; Top of Deck / Bottom of Deck places the whole group (user request).
  const isArrange = (r) => r && r.kind === 'pick' && /put these cards in order/.test(r.prompt || '');
  function arrangeHTML() {
    const p = UI.pending; if (!p || !isArrange(p.req)) return '';
    const r = p.req;
    if (!UI.arr || UI.arr.req !== r) UI.arr = { req: r, order: r.options.slice(), top: true, sel: 0 };
    const a = UI.arr, src = r.source && r.source.def ? r.source.def.name : 'Arrange cards';
    const cards = a.order.map((c, i) => { const u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
      return '<div class="ar-slot"><span class="ar-pos">' + (i === 0 ? 'Top' : i + 1) + '</span><button class="ar-card' + (a.sel === i ? ' on' : '') + '" data-act="arr-sel" data-i="' + i + '" aria-pressed="' + (a.sel === i) + '" aria-label="' + esc(c.def.name) + ', position ' + (i + 1) + '">' +
        '<img src="' + u + '" alt=""' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + ' draggable="false"></button></div>'; }).join('');
    return '<div class="arrange" role="dialog" aria-modal="true" aria-labelledby="arT"><h2 id="arT">' + esc(src) + '</h2>' +
      '<p class="ar-sub">Put the cards in order: the leftmost card will be on top. Click a card, then use the arrows to move it. Then choose where the whole group goes.</p>' +
      '<div class="ar-cards">' + cards + '</div><div class="ar-ctrls">' +
      '<button class="ar-btn' + (a.top ? ' on' : '') + '" data-act="arr-top" aria-pressed="' + a.top + '">Top of Deck</button>' +
      '<button class="ar-btn' + (!a.top ? ' on' : '') + '" data-act="arr-bottom" aria-pressed="' + !a.top + '">Bottom of Deck</button>' +
      '<span class="ar-arrows"><button class="ar-btn" data-act="arr-left" aria-label="Move the chosen card left"' + (a.sel <= 0 ? ' disabled' : '') + '>◀</button>' +
      '<button class="ar-btn" data-act="arr-right" aria-label="Move the chosen card right"' + (a.sel >= a.order.length - 1 ? ' disabled' : '') + '>▶</button></span></div>' +
      '<button class="brush" data-act="arr-confirm">Confirm</button></div>';
  }
  // Yes / no questions (other than the Excavate choice on a revealed damage card) appear on a paper "Notice".
  function noticeHTML() {
    const p = UI.pending; if (!p || p.req.kind !== 'yesno' || UI.reveal || UI.battle || UI.toss) return '';
    const r = p.req, src = r.source && r.source.def ? r.source : null, th = src && thumbUrl(src.id);
    // "Use this ability?"-style questions get Activate / Cancel; any other question (e.g. "top of the deck?
    // No = bottom") gets plain Yes / No so the buttons always match the question.
    const isUse = /^(Use |Activate |Critical)|\bability\b|^You may /i.test(r.prompt || '') && !/No =/.test(r.prompt || '');
    const topQ = /^Place them on the TOP/.test(r.prompt || ''); // one looked-at card: just top or bottom
    const [yesL, noL] = topQ ? ['Top of Deck', 'Bottom of Deck'] : isUse ? ['Activate', 'Cancel'] : ['Yes', 'No'];
    return '<div class="modal-bg notice-bg"><div class="paper notice" role="dialog" aria-modal="true" aria-labelledby="ntT">' +
      '<h2 id="ntT">Notice</h2><div class="nt-body">' + (th ? '<img class="nt-card" src="' + th + '" alt="' + esc(src.def.name) + '">' : '') +
      '<p>' + esc(topQ ? 'Put the looked-at card on the top or the bottom of your deck?' : r.prompt) + '</p></div><div class="nt-btns"><button class="brush" data-act="yes">' + yesL + '</button><button class="brush dark" data-act="no">' + noL + '</button></div></div></div>';
  }
  // Ability banners: while an effect resolves, its card and text show briefly — the opponent's top-right,
  // yours bottom-left (from the screenshots). They never block play.
  const BANNER_MS = 2800;
  function findVisibleByName(name, owner) {
    const g = UI.g; if (!g) return null;
    const zones = ['field', 'character', 'continuous', 'trash', 'damageUp', 'limbo', 'removed', 'hand'];
    for (const pi of owner == null ? [0, 1] : [owner]) for (const z of zones) {
      const list = g.players[pi][z];
      for (let i = list.length - 1; i >= 0; i--) if (list[i].def.name === name && (z !== 'hand' || pi === UI.human)) return list[i];
    }
    return null;
  }
  function bannerFromLog(line) {
    const text = line.replace(/^\[T\d+\] /, '');
    let m, card = null, label = '', body = '';
    if ((m = text.match(/^\[Excavate\] (Player|Opponent) uses (.+)\.$/))) {
      card = findVisibleByName(m[2], m[1] === 'Player' ? UI.human : 1 - UI.human); label = 'Excavate'; body = card && card.def.excavate;
    } else if ((m = text.match(/^\[([^\]]+)\] (.+?)\.?$/))) {
      card = findVisibleByName(m[2]); label = m[1]; body = card && card.def.effect;
    } else if ((m = text.match(/^(Player|Opponent) plays Event (.+)\.$/))) {
      card = findVisibleByName(m[2], m[1] === 'Player' ? UI.human : 1 - UI.human); label = 'Event'; body = card && card.def.effect;
    }
    if (!card || !body) return;
    showBanner(card, label, body);
  }
  function showBanner(card, label, body) {
    if (UI.screen !== 'game' || ANIM_MS[UI.settings.anim] === 0) return;
    const mine = card.owner === UI.human;
    const old = document.getElementById(mine ? 'bannerMe' : 'bannerThem'); if (old) old.remove();
    const el = document.createElement('div');
    el.id = mine ? 'bannerMe' : 'bannerThem';
    el.className = 'ab-banner ' + (mine ? 'me' : 'them');
    el.setAttribute('role', 'status');
    const th = thumbUrl(card.id);
    el.innerHTML = (th ? '<img src="' + th + '" alt="">' : '') + '<div class="ab-text"><div class="ab-kicker">' + (mine ? 'Your ability' : "Opponent's ability") + '</div>' +
      '<div class="ab-name">' + esc(card.def.name) + '</div><div class="ab-body"><span class="tok">' + esc(label) + '</span> ' + short(body).slice(0, 400) + '</div></div>';
    document.body.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, BANNER_MS);
  }
  // Character Deck preview: every Character large, the ones you can play right now highlighted.
  function charDeckHTML() {
    if (!UI.charView || UI.screen !== 'game') return '';
    const g = UI.g, me = g.players[UI.human];
    const pick = UI.charPick != null ? me.charDeck.find((c) => c.uid === UI.charPick) : null;
    const cards = me.charDeck.map((c) => { const act = playActionFor(c), u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
      return '<button class="cd-card' + (act ? ' ok' : ' no') + (pick === c ? ' on' : '') + '" data-act="cdeck-pick" data-i="' + c.uid + '"' + (act ? '' : ' aria-disabled="true"') + ' aria-label="' + esc(c.def.name) + (act ? '' : ' (can\'t play now)') + '">' +
        '<img src="' + u + '" alt=""' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + ' draggable="false"></button>'; }).join('');
    return '<div class="cdeck" role="dialog" aria-modal="true" aria-labelledby="cdT"><h2 id="cdT">Character Deck</h2>' +
      '<p class="cd-sub">You can look through your Character Deck at any time. Highlighted Characters can be played now.</p>' +
      '<div class="cd-cards">' + (cards || '<p class="cd-sub">Your Character Deck is empty.</p>') + '</div>' +
      '<div class="cd-btns"><button class="brush" data-act="cdeck-play"' + (pick && playActionFor(pick) ? '' : ' disabled') + '>Play</button><button class="brush dark" data-act="cdeck-close">Close</button></div></div>';
  }

  // A click anywhere while cards are moving finishes them all (and does nothing else).
  document.addEventListener('click', (e) => {
    if (Anim.running.length) { e.stopPropagation(); e.preventDefault(); finishAnims(); return; }
    // A shown damage card that isn't waiting for a choice: a click moves on.
    if (Anim.pauseEnd && !e.target.closest('button')) { e.stopPropagation(); e.preventDefault(); Anim.pauseEnd(); }
  }, true);

  // ---------- game ----------
  function startGame() {
    const a = document.getElementById('optAutoPay'), s = document.getElementById('optSpeed'), lv = document.getElementById('optLevel');
    if (a) UI.settings.autoPay = a.checked;
    if (s) UI.settings.speed = s.value;
    if (lv) UI.settings.level = lv.value;
    const an = document.getElementById('optAnim'); if (an) UI.settings.anim = an.value;
    const Opp = UI.settings.level === 'hard' && JP.HardAI ? JP.HardAI : JP.GreedyAI;
    const D = JP.Decks, mine = D.get(UI.deckChoice), theirs = D.get(UI.oppChoice);
    if (!mine || !theirs || !D.validate(mine).ok || !D.validate(theirs).ok) { renderStart(); return; }
    Object.assign(UI, { screen: 'game', pending: null, sel: [], menu: null, detail: null, modal: false, viewTrash: null, over: null, overHidden: false, log: [], saveMsg: '' });
    // Every answer is recorded so "Save game log" can write a file that replays this exact game (bug reports).
    const seed = Math.floor(Math.random() * 2 ** 31), decks = [D.toList(mine), D.toList(theirs)], names = ['Player', 'Opponent'];
    const book = JP.GameLog.startRecording({ seed, decks, deckNames: [mine.name, theirs.name], names, level: UI.settings.level });
    const g = new JP.Game({
      seed, decks, names,
      controllers: [new JP.GameLog.Recorder(new HumanController(), 0, book), new JP.GameLog.Recorder(new Opp({ delay: SPEED[UI.settings.speed] }), 1, book)],
      onLog: (line) => { if (g === UI.g) { UI.log.push(line); if (UI.log.length > 500) UI.log.shift(); bannerFromLog(line); } },
      onUpdate: () => { if (g === UI.g) render(); },
      onToss: (winner) => (g === UI.g ? runToss(winner) : null),
      onTurnOrder: (first) => (g === UI.g ? showTurnOrder(first) : null),
      onAnim: (q) => (g === UI.g ? animateMoves(q) : null),
      onReveal: (info) => (g === UI.g ? showReveal(info) : null),
      onBattleUI: (e) => (g === UI.g ? onBattleUI(e) : null),
    });
    book.game = g;
    UI.g = g; UI.book = book;
    render();
    g.run().then((res) => { if (g === UI.g) { UI.over = res; UI.pending = null; render(); } })
      .catch((e) => { console.error(e); if (g === UI.g) { UI.over = { winner: null, reason: 'Engine error: ' + e.message }; render(); } });
  }

  // Save game log: the whole play-by-play plus replay data, as a .txt file (Save As window in Chrome/Edge,
  // otherwise the Downloads folder). Works mid-game too.
  function saveGameLog() {
    if (!UI.book || !UI.g || !JP.Library) return;
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const filename = 'JP game log ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + pad(d.getMinutes()) + '.txt';
    JP.Library.saveFile(filename, JP.GameLog.toText(UI.book)).then((how) => {
      UI.saveMsg = how === 'saved' ? 'Game log saved as "' + filename + '".'
        : how === 'cancelled' ? 'Save cancelled.'
        : 'Game log saved as "' + filename + '" in your Downloads folder.';
      render();
    });
  }

  let raf = 0;
  // Draw the board right now (the animator needs the new layout to know where cards land).
  function renderNow() { if (raf) { clearTimeout(raf); raf = 0; } if (UI.screen === 'game') renderGame(); else render(); }
  function render() {
    if (raf) return;
    // setTimeout (not requestAnimationFrame) so the board still updates when the window is in the background.
    raf = setTimeout(() => {
      raf = 0;
      if (UI.screen === 'start') renderStart();
      else if (UI.screen === 'game') renderGame();
      else if (JP.Library) JP.Library.render(UI.screen);
    }, 0);
  }

  function findCard(uid) {
    const g = UI.g; if (!g) return null;
    for (const p of g.players) for (const z of JP.ZONES) for (const c of p[z]) if (c.uid === uid) return c;
    return null;
  }
  function visibleToHuman(c) {
    if (!c) return false;
    if (PUBLIC.includes(c.zone)) return true;
    if (c.owner === UI.human && ['hand', 'charDeck', 'limbo'].includes(c.zone)) return true;
    const p = UI.pending;
    return !!(p && p.req.options && p.req.options.includes(c));
  }

  // which cards are clickable right now, and how
  function interaction() {
    const p = UI.pending, out = { actionable: new Set(), selectable: new Set(), player: false };
    if (!p) return out;
    const r = p.req;
    if (r.kind === 'mainAction' || r.kind === 'attackResponse') for (const o of r.options) if (o.card) out.actionable.add(o.card);
    if ((r.kind === 'pick' && !UI.modal) || r.kind === 'payment') for (const o of r.options) { if (o === 'player') out.player = true; else out.selectable.add(o); }
    return out;
  }

  function cardHTML(c, ix, opts) {
    const g = UI.g, d = c.def;
    const cls = ['card', d.color || 'none'];
    if (c.zone === 'field' && c.rested) cls.push('rested');
    if (c.zone === 'field' && c.enteredTurn === g.turn) cls.push('fresh');
    // "Can't attack yet" mark: played this turn and without Rush / Assault (from the screenshots).
    const waiting = c.zone === 'field' && d.type === 'dinosaur' && c.enteredTurn === g.turn && c.owner === g.active && !g.hasKeyword(c, 'Rush') && !g.hasKeyword(c, 'Assault');
    if (waiting) cls.push('waiting');
    if (ix && ix.actionable.has(c)) cls.push('actionable');
    if (ix && ix.selectable.has(c)) cls.push('selectable');
    const selIdx = UI.sel.indexOf(c);
    if (selIdx >= 0) cls.push('selected');
    let stats = '';
    if (d.type === 'dinosaur') {
      const a = g.attackOf(c), ct = g.counterOf(c);
      const k = (v, base) => v > base ? ' up' : v < base ? ' down' : '';
      stats = '<div class="stats"><span class="atk' + k(a, d.attack) + '">' + a + '</span><span class="ctr' + k(ct, d.counter) + '">' + ct + '</span></div>';
    }
    const gained = gainedLabels(c);
    const kws = [...JP.innateKeywords(d), ...gained].filter((k) => k !== 'Continuous');
    const cost = c.zone === 'field' ? g.costOf(c) : d.cost;
    const costCls = cost < d.cost ? ' style="background:#c0392b"' : '';
    const showOrder = selIdx >= 0 && UI.pending && UI.pending.req.max > 1;
    const img = thumbUrl(c.id);
    if (img) {
      cls.push('hasimg');
      // Overlays show only what differs from the printed card: changed stats, lowered Cost, gained keywords.
      const a = d.type === 'dinosaur' ? g.attackOf(c) : null, ct = d.type === 'dinosaur' ? g.counterOf(c) : null;
      const k = (v, base) => v > base ? ' up' : v < base ? ' down' : '';
      const ov = (d.type === 'dinosaur' && c.zone === 'field' ? '<div class="ov-stats"><span class="atk' + k(a, d.attack) + '">' + a + '</span><span class="ctr' + k(ct, d.counter) + '">' + ct + '</span></div>' : '') +
        (cost !== d.cost ? '<span class="ov-cost">' + cost + '</span>' : '') +
        (gained.length ? '<div class="ov-kws">' + gained.map((x) => '<span class="kw">' + esc(x) + '</span>').join('') + '</div>' : '');
      return '<div class="' + cls.join(' ') + '" data-uid="' + c.uid + '" tabindex="0" role="button" aria-label="' + esc(d.name) + '">' +
        '<img class="art" src="' + img + '" alt="" draggable="false" onerror="' + IMG_FAIL + '">' + ov +
        (waiting ? '<span class="wait-mark" title="Played this turn: can\'t attack yet" aria-label="Can\'t attack this turn">⏳</span>' : '') +
        '<div class="band"><span class="cost">' + cost + '</span><span class="ctype">' + typeLabel(d) + '</span></div>' +
        '<div class="name">' + esc(d.name) + '</div>' +
        (kws.length ? '<div class="kws">' + kws.map((x) => '<span class="kw">' + esc(x) + '</span>').join('') + '</div>' : '') +
        '<div class="txt">' + short(d.effect) + '</div>' + stats +
        (showOrder ? '<span class="order">' + (selIdx + 1) + '</span>' : '') + '</div>';
    }
    return '<div class="' + cls.join(' ') + '" data-uid="' + c.uid + '" tabindex="0" role="button" aria-label="' + esc(d.name) + '">' +
      '<div class="band"><span class="cost"' + costCls + '>' + cost + '</span><span class="ctype">' + typeLabel(d) + '</span></div>' +
      '<div class="name">' + esc(d.name) + '</div>' +
      (kws.length ? '<div class="kws">' + kws.map((k) => '<span class="kw">' + esc(k) + '</span>').join('') + '</div>' : '') +
      '<div class="txt">' + short(d.effect) + '</div>' + stats +
      (showOrder ? '<span class="order">' + (selIdx + 1) + '</span>' : '') + '</div>';
  }
  function miniHTML(c, ix, big) {
    const cls = ['card', 'mini', c.def.color || 'none'];
    if (big) cls.push('wide');
    if (ix && ix.actionable.has(c)) cls.push('actionable');
    if (ix && ix.selectable.has(c)) cls.push('selectable');
    if (UI.sel.includes(c)) cls.push('selected');
    // A damage card being shown large in the middle isn't drawn in the Damage Zone until it gets there.
    const away = UI.reveal && UI.reveal.uid === c.uid ? ' style="visibility:hidden"' : '';
    return '<div class="' + cls.join(' ') + '" data-uid="' + c.uid + '" tabindex="0" role="button"' + away + '>' + (c.def.excavate ? '<span class="exc">EXC</span>' : '') +
      '<span class="name">' + esc(c.def.name) + '</span>' + (big ? '<span class="mtxt">' + short(c.def.effect) + '</span>' : '') + '</div>';
  }
  // Areas and Markers are shown as their card images (turned sideways when rested).
  function areaHTML(a, ix, big) {
    const cls = ['area'];
    if (big) cls.push('big');
    if (a.def.isMarker) cls.push('marker');
    if (a.rested) cls.push('rested');
    if (ix && ix.selectable.has(a)) cls.push('selectable');
    if (UI.sel.includes(a)) cls.push('selected');
    const label = a.def.isMarker ? 'Area Marker' : a.def.color.toUpperCase() + ' Area';
    const img = thumbUrl(a.id);
    return '<div class="' + cls.join(' ') + '" data-uid="' + a.uid + '" role="button" tabindex="0" title="' + esc(label) + (a.rested ? ' (rested)' : '') + '"' +
      (a.def.isMarker || img ? '' : ' style="background:' + HEX[a.def.color] + '"') + '>' +
      (img ? '<img src="' + img + '" alt="' + esc(label) + '" draggable="false">' : '<span>' + (a.def.isMarker ? 'M' : a.def.color[0].toUpperCase()) + '</span>') + '</div>';
  }
  // A face-down pile (deck, Area deck, opponent's Character deck) with a count.
  function pileHTML(n, label) {
    return '<div class="pile-stack' + (n ? '' : ' empty') + '" title="' + esc(label + ': ' + n) + '">' + (n ? '<span class="back"></span>' : '') + '<span class="count">' + n + '</span></div>';
  }
  // "3 (R1 M2)": how many Areas can pay right now, by color.
  function areaSummary(pi) {
    const g = UI.g, stand = g.standingAreas(pi), markers = g.usableMarkers(pi).length;
    const by = {}; for (const a of stand) by[a.def.color] = (by[a.def.color] || 0) + 1;
    const parts = Object.entries(by).map(([c, n]) => '<span class="asum ' + c + '">' + c[0].toUpperCase() + n + '</span>');
    if (markers) parts.push('<span class="asum marker">M' + markers + '</span>');
    return '<div class="area-sum" title="Areas you can rest to pay costs right now"><b>' + (stand.length + markers) + '</b>' + (parts.length ? ' (' + parts.join(' ') + ')' : '') + '</div>';
  }

  // One player's half of the table. Same layout as the playmat; the opponent's half is mirrored (user decision),
  // with labels and cards kept right-side up.
  function sideHTML(pi, ix) {
    const g = UI.g, p = g.players[pi], me = pi === UI.human;
    const lv = p.damageDown.length;
    const pips = [0, 1, 2, 3].map((i) => '<span class="pip' + (i < lv ? ' on' : '') + '"></span>').join('');
    const zname = (t, show) => (show ? '<div class="zname">' + t + '</div>' : '');
    const charDeck = me ? (p.charDeck.length ? '<div class="mini-list">' + p.charDeck.map((c) => miniHTML(c, ix)).join('') + '</div>' +
      '<button class="view-chars" data-act="cdeck-open" title="See your Characters large">View</button>' : '') : pileHTML(p.charDeck.length, 'Character Deck');
    const topTrash = p.trash[p.trash.length - 1];
    const trashImg = topTrash && thumbUrl(topTrash.id);
    return '<div class="side ' + (me ? 'me' : 'them') + '">' +
      '<div class="zone z-dmg" data-anchor="damage"><div class="lv">LV <b>' + lv + '</b></div><div class="pips" title="Damage Level ' + lv + ' of 4">' + pips + '</div>' +
      zname('Damage Zone', true) + '<div class="stat-line">Face-up <b>' + p.damageUp.length + '</b> / 5</div><div class="mini-list">' + p.damageUp.map((c) => miniHTML(c, ix)).join('') + '</div></div>' +
      '<div class="zone z-field" data-anchor="field">' + zname('Field', true) + '<div class="slots">' + p.field.map((c) => cardHTML(c, ix)).join('') + '</div><span class="zcount">' + p.field.length + ' / 5</span></div>' +
      '<div class="zone z-info"' + (me ? '' : ' data-anchor="hand"') + '><div class="target-player' + (ix.player && !me ? ' selectable' : '') + '"' + (!me ? ' data-target="player" role="button" tabindex="0"' : '') + '>' +
      '<div class="who' + (g.active === pi ? ' active' : '') + '">' + (me ? 'You' : 'Opponent') + '</div>' +
      '<div class="stat-line">Hand <b>' + p.hand.length + '</b> · Deck <b>' + p.deck.length + '</b></div>' +
      (!me ? '<div class="backs">' + p.hand.map(() => '<span class="cardback"></span>').join('') + '</div>' : '') +
      (ix.player && !me ? '<div class="attack-me">Click to attack</div>' : '') + '</div></div>' +
      '<div class="z-mid"><div class="zone z-cdeck" data-anchor="charDeck">' + zname('Character Deck', true) + charDeck + '</div>' +
      '<div class="zone z-char" data-anchor="character">' + zname('Character Card', !p.character.length) + p.character.map((c) => miniHTML(c, ix, true)).join('') + '</div>' +
      '<div class="zone z-cont" data-anchor="continuous">' + zname('Continuous Effect', !p.continuous.length) + p.continuous.map((c) => miniHTML(c, ix, true)).join('') + '</div></div>' +
      '<div class="zone z-deck" data-anchor="deck">' + zname('Main Deck', true) + pileHTML(p.deck.length, 'Main Deck') + '</div>' +
      '<div class="zone z-adeck" data-anchor="areaDeck">' + zname('Area Deck', true) + pileHTML(p.areaDeck.length, 'Area Deck') + '</div>' +
      '<div class="zone z-areas" data-anchor="areaZone">' + zname('Area Card Zone', !p.areaZone.length) + '<div class="areas-row">' + p.areaZone.map((a) => areaHTML(a, ix)).join('') + '</div>' + areaSummary(pi) + '</div>' +
      '<div class="zone z-trash" data-anchor="trash" data-trash="' + pi + '" role="button" tabindex="0" title="View Trash">' + zname('Trash', true) +
      (trashImg ? '<img class="trash-top" src="' + trashImg + '" alt="" draggable="false">' : '') + '<span class="count">' + p.trash.length + '</span></div>' +
      '</div>';
  }

  // Phase tracker (left rail): the current phase sits on a paper tag.
  function railHTML() {
    const g = UI.g;
    const ph = [['refresh', 'Refresh Phase'], ['draw', 'Draw Phase'], ['area', 'Area Phase'], ['main', 'Main Phase'], ['end', 'End Phase']];
    const whose = g.turn === 0 ? 'Game setup' : g.active === UI.human ? 'Your turn' : "Opponent's turn";
    return '<nav class="rail" aria-label="Turn phases"><div class="rail-turn">' + (g.turn ? 'Turn ' + g.turn : '') + '<span class="' + (g.active === UI.human && g.turn ? 'mine' : '') + '">' + whose + '</span></div>' +
      '<ol class="phase-list">' + ph.map(([k, t]) => '<li class="' + (g.turn && g.phase === k ? 'on' : '') + '"' + (g.turn && g.phase === k ? ' aria-current="step"' : '') + '>' + t + '</li>').join('') + '</ol></nav>';
  }
  // The big round End Turn button beside the table. Active only during your Main Phase (or End-of-turn effects).
  function endTurnHTML() {
    const p = UI.pending, r = p && p.req;
    if (r && r.kind === 'mainAction' && !UI.menu) {
      const i = r.options.findIndex((o) => o.type === 'endMain');
      const label = r.prompt === 'End of turn effects' ? 'Done' : 'End Turn';
      return '<button class="end-turn" data-act="action" data-i="' + i + '"><span class="et-icon" aria-hidden="true">⇄</span>' + label + '</button>';
    }
    // Not your decision right now: during the opponent's turn the button says so (hourglass).
    const theirs = UI.g.active !== UI.human;
    return '<button class="end-turn' + (theirs ? ' theirs' : '') + '" disabled><span class="et-icon" aria-hidden="true">' + (theirs ? '⌛' : '⇄') + '</span>' + (theirs ? "Opponent's Turn" : 'End Turn') + '</button>';
  }

  function btn(act, label, extra, i) {
    return '<button class="btn' + (extra ? ' ' + extra : '') + '" data-act="' + act + '"' + (i != null ? ' data-i="' + i + '"' : '') + '>' + esc(label) + '</button>';
  }
  function rangeText(r) { return r.min === r.max ? 'choose ' + r.min : r.min === 0 ? 'choose up to ' + r.max : 'choose ' + r.min + '–' + r.max; }

  function promptHTML() {
    const g = UI.g, p = UI.pending;
    const idle = (t) => '<div class="prompt idle"><div class="ptext">' + t + '</div></div>';
    if (UI.over) return idle('Game over.');
    if (!p) return idle(g.active === UI.human ? 'Resolving…' : "Opponent's turn. Watch the log on the right.");
    const r = p.req;
    let text = '', btns = '', hint = '';
    switch (r.kind) {
      case 'goFirst': text = 'You won the coin toss. Go first or second?'; btns = btn('yes', 'Go first', 'primary') + btn('no', 'Go second'); break;
      case 'mulligan': text = 'Your opening hand is below. Keep it, or shuffle it back and draw 5 new cards (once)?'; btns = btn('no', 'Keep', 'primary') + btn('yes', 'Mulligan'); break;
      case 'yesno': text = r.prompt; btns = btn('yes', 'Yes', 'primary') + btn('no', 'No'); break;
      case 'mainAction': {
        const endTurn = r.prompt === 'End of turn effects';
        if (UI.menu) {
          text = 'What should ' + UI.menu.card.def.name + ' do?';
          btns = UI.menu.acts.map((a) => btn('action', a.label, 'primary', r.options.indexOf(a))).join('') + btn('cancelMenu', 'Cancel');
        } else {
          text = endTurn ? 'End of your turn: use an effect, or press Done.' : 'Your Main Phase. Click a glowing card, or press End Turn.';
          // Ending is the round End Turn / Done button beside the table.
          btns = r.options.filter((o) => o.type !== 'endMain').map((o) => btn('action', o.label, '', r.options.indexOf(o))).join('');
          if (!endTurn) hint = 'Attacks: newly played Dinosaurs can\'t attack this turn (unless Rush/Assault). You may attack the player or a rested Dinosaur.';
        }
        break;
      }
      case 'attackResponse': {
        const b = r.battle;
        text = "Opponent's " + b.attacker.def.name + ' (Attack ' + g.attackOf(b.attacker) + ') is attacking ' +
          (b.target === 'player' ? 'you' : 'your ' + b.target.def.name + ' (Counter ' + g.counterOf(b.target) + ')') + '. Respond?';
        btns = r.options.filter((o) => o.type !== 'pass').map((o) => btn('action', o.label, '', r.options.indexOf(o))).join('') +
          btn('action', 'No response', 'primary', r.options.findIndex((o) => o.type === 'pass'));
        break;
      }
      case 'payment': {
        text = r.prompt + ': choose ' + r.cost + ' Area(s) to rest' + (r.colorCost ? ', at least ' + r.colorCost + ' ' + r.color : '') + '.';
        const ok = g.validPayment(UI.human, UI.sel, r.cost, r.colorCost, r.color);
        btns = '<button class="btn primary" data-act="confirm"' + (ok ? '' : ' disabled') + '>Pay</button>' + btn('suggested', 'Use suggested');
        hint = 'Click Areas to change the selection. A Marker can be used once per turn and is removed after use.';
        break;
      }
      case 'pick': {
        text = r.prompt + ' (' + rangeText(r) + ').';
        if (isAreaDeckPick(r)) {
          text = 'Area Phase: choose an Area to put into your Area Card Zone.';
          const kinds = new Map();
          for (const a of r.options) { const k = a.def.isMarker ? 'Marker' : a.def.color; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(a); }
          for (const [k, list] of kinds) {
            const label = k === 'Marker' ? 'Area Marker' : k[0].toUpperCase() + k.slice(1) + ' Area';
            btns += '<button class="btn" data-act="pickUid" data-i="' + list[0].uid + '"' + (k === 'Marker' ? '' : ' style="border-color:' + HEX[k] + ';box-shadow:inset 4px 0 0 ' + HEX[k] + '"') + '>' + esc(label) + ' (' + list.length + ' left)</button>';
          }
          hint = 'Look at your hand to see which colors you need. Markers are colorless, one use, then removed.';
          break;
        }
        if (UI.modal) { hint = 'Choose in the window.'; break; }
        if (r.options.includes('player')) btns += btn('attackPlayer', 'Attack the opponent directly', 'primary');
        const n = UI.sel.length, ok = n >= r.min && n <= r.max;
        if (!(r.max === 1)) btns += '<button class="btn primary" data-act="confirm"' + (ok ? '' : ' disabled') + '>Confirm (' + n + ')</button>';
        if (r.min === 0) btns += btn('none', r.max === 1 ? 'None' : 'Choose none');
        hint = r.max === 1 ? 'Click a highlighted card to choose it.' : 'Click highlighted cards to select them, then Confirm.';
        break;
      }
    }
    return '<div class="prompt"><div class="ptext">' + esc(text) + '</div>' + (btns ? '<div class="pbtns">' + btns + '</div>' : '') +
      (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') + '</div>';
  }

  function detailHTML() {
    const c = UI.detail;
    if (!c || !visibleToHuman(c)) return '<div class="placeholder">Point at a card to read it here.</div>';
    const g = UI.g, d = c.def;
    let meta = typeLabel(d) + ' · ' + (d.color ? d.color.toUpperCase() : 'colorless');
    if (d.type !== 'area') meta += ' · Cost ' + d.cost + (d.colorCost ? ' (' + d.colorCost + ' ' + d.color + ')' : '');
    let stats = '';
    if (d.type === 'dinosaur') {
      stats = '<div class="meta">Attack <b>' + g.attackOf(c) + '</b> (printed ' + d.attack + ') · Counter <b>' + g.counterOf(c) + '</b> (printed ' + d.counter + ')' +
        (c.zone === 'field' && g.costOf(c) !== d.cost ? ' · Cost now <b>' + g.costOf(c) + '</b>' : '') + (c.rested ? ' · rested' : '') + '</div>';
    }
    const traits = (d.traits || []).length ? '<div class="meta">' + esc(d.traits.join(' / ')) + '</div>' : '';
    const gl = [...(c.grants || []).map(gainLabel), ...(c.turnGrants || []).map((k) => gainLabel(k) + ' (this turn)')];
    const grants = gl.length ? '<div class="meta">Gained: ' + esc(gl.join(', ')) + '</div>' : '';
    // The small copy shows instantly as a backdrop while the full-size original loads on top of it.
    const img = imageUrl(c.id), th = thumbUrl(c.id);
    return (img ? '<div class="dimg" style="background-image:url(\'' + th + '\')"><img src="' + img + '" alt="' + esc(d.name) + '" onerror="this.remove()"></div>' : '') +
      '<h3>' + esc(d.name) + '</h3><div class="meta">' + esc(c.id) + ' · ' + esc(meta) + '</div>' + stats + traits + grants +
      '<div class="dtext">' + (d.effect ? fmt(d.effect) : '<span class="placeholder">No effect.</span>') + '</div>' +
      (d.excavate ? '<div class="dexc"><span class="tok" style="background:var(--accent);color:#1b1305">Excavate</span> ' + fmt(d.excavate) + '</div>' : '');
  }

  function modalHTML(ix) {
    const p = UI.pending;
    // Level Up: a full overlay. Choose the card that stays face down as your Level card, then press Flip.
    if (p && p.req.kind === 'pick' && /^Level Up/.test(p.req.prompt || '')) {
      const r = p.req, pick = UI.sel[0];
      const cards = r.options.map((c) => { const u = imageUrl(c.id) || thumbUrl(c.id), th = thumbUrl(c.id);
        return '<button class="lv-card' + (pick === c ? ' on' : pick ? ' dim' : '') + '" data-act="lvl-pick" data-i="' + c.uid + '" aria-pressed="' + (pick === c) + '" aria-label="' + esc(c.def.name) + '">' +
          '<img src="' + u + '" alt=""' + (th ? ' style="background-image:url(\'' + th + '\')"' : '') + ' draggable="false"></button>'; }).join('');
      return '<div class="lvlup" role="dialog" aria-modal="true" aria-labelledby="lvT"><h2 id="lvT">Level Up</h2><p class="lv-sub">Choose 1 card to keep face down.</p>' +
        '<p class="lv-sub2">The chosen card stays as your Level card; the other 4 go to the Trash.</p><div class="lv-cards">' + cards + '</div>' +
        '<button class="brush" data-act="confirm"' + (pick ? '' : ' disabled') + '>Flip</button></div>';
    }
    if (p && isArrange(p.req)) return ''; // shown by arrangeHTML instead
    if (UI.modal && p && p.req.kind === 'pick') {
      const r = p.req, n = UI.sel.length, ok = n >= r.min && n <= r.max;
      const all = { actionable: new Set(), selectable: new Set(r.options) };
      const tiles = r.options.map((c) => c.def.type === 'area' ? areaHTML(c, all, true) : cardHTML(c, all)).join('');
      return '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true"><h3>' + esc(r.prompt) + ' (' + rangeText(r) + ')</h3>' +
        '<div class="mcards">' + tiles + '</div><div class="mbtns">' +
        (r.min === 0 ? btn('none', 'None') : '') +
        (r.max === 1 ? '' : '<button class="btn primary" data-act="confirm"' + (ok ? '' : ' disabled') + '>Confirm (' + n + ')</button>') + '</div></div></div>';
    }
    if (UI.viewTrash != null) {
      const pl = UI.g.players[UI.viewTrash];
      return '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true"><h3>' + (UI.viewTrash === UI.human ? 'Your' : "Opponent's") + ' Trash (' + pl.trash.length + ')</h3>' +
        '<div class="mcards">' + (pl.trash.map((c) => cardHTML(c, null)).join('') || '<span class="stat-line">Empty.</span>') + '</div>' +
        '<div class="mbtns">' + btn('closeTrash', 'Close', 'primary') + '</div></div></div>';
    }
    return '';
  }

  function overHTML() {
    if (!UI.over || UI.overHidden) return '';
    const w = UI.over.winner;
    const title = w === UI.human ? 'You win!' : w == null ? 'Draw' : 'You lose';
    return '<div class="modal-bg"><div class="modal over-box"><h2>' + title + '</h2><p>' + esc(UI.over.reason || '') + '</p>' +
      '<div class="mbtns" style="justify-content:center">' + btn('new', 'New game', 'primary') + btn('hideOver', 'Look at the board') + btn('saveLog', 'Save game log') + '</div>' +
      (UI.saveMsg ? '<p class="save-msg">' + esc(UI.saveMsg) + '</p>' : '') + '</div></div>';
  }

  function renderGame() {
    const g = UI.g, ix = interaction();
    const opp = g.players[1 - UI.human], me = g.players[UI.human];
    const scroll = document.getElementById('log');
    const atBottom = !scroll || scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 30;
    // Layout: phase rail | table (opponent half, VS row with the prompt and End Turn, your half, your fanned hand) | sidebar.
    const n = me.hand.length;
    const hand = me.hand.map((c, i) => cardHTML(c, ix).replace('<div class="card', '<div style="--i:' + (i - (n - 1) / 2) + '" class="card')).join('');
    $app.innerHTML = '<div class="arena">' + railHTML() + '<div class="board table">' +
      sideHTML(1 - UI.human, ix) +
      '<div class="vs-row"><span class="vs" aria-hidden="true">VS</span>' + promptHTML() + endTurnHTML() + '</div>' +
      sideHTML(UI.human, ix) +
      '<div class="hand me fan" aria-label="Your hand (' + n + ' cards)">' + hand + '</div>' +
      '</div><aside class="sidebar"><div class="detail" id="detail">' + detailHTML() + '</div>' +
      '<div class="log" id="log">' + UI.log.map((l) => '<div' + (l.includes('===') ? ' class="turnline"' : '') + '>' + esc(l.replace(/^\[T\d+\] /, '')) + '</div>').join('') + '</div>' +
      '<div class="side-btns">' + btn('new', 'New game') + btn('saveLog', 'Save game log') + (UI.over && UI.overHidden ? btn('showOver', 'Result') : '') + '</div>' +
      (UI.saveMsg && !(UI.over && !UI.overHidden) ? '<div class="save-msg">' + esc(UI.saveMsg) + '</div>' : '') + '</aside></div>' +
      modalHTML(ix) + overHTML() + openingHandHTML() + tossHTML() + revealHTML() + battleHTML() + noticeHTML() + charDeckHTML() + arrangeHTML();
    const log = document.getElementById('log');
    if (log && atBottom) log.scrollTop = log.scrollHeight;
    drawArrow(0); // keep the attack arrow in place after the board is redrawn
  }

  // ---------- input ----------
  function resolveWith(v) { if (UI.pending) UI.pending.resolve(v); }
  function onCard(c) {
    UI.detail = c;
    const p = UI.pending;
    if (!p) { refreshDetail(); return; }
    const r = p.req;
    if (r.kind === 'pick' || r.kind === 'payment') {
      if (!r.options.includes(c)) { refreshDetail(); return; }
      const max = r.kind === 'payment' ? r.cost : r.max;
      const i = UI.sel.indexOf(c);
      if (i >= 0) UI.sel.splice(i, 1);
      else if (UI.sel.length < max) UI.sel.push(c);
      else if (max === 1) UI.sel = [c];
      if (r.kind === 'pick' && r.max === 1 && UI.sel.length === 1) { resolveWith([c]); return; }
      render(); return;
    }
    if (r.kind === 'mainAction' || r.kind === 'attackResponse') {
      const acts = r.options.filter((o) => o.card === c);
      if (acts.length === 1) { resolveWith(acts[0]); return; }
      if (acts.length > 1) { UI.menu = { card: c, acts }; render(); return; }
    }
    refreshDetail();
  }
  function refreshDetail() { const d = document.getElementById('detail'); if (d) d.innerHTML = detailHTML(); }

  function onAct(act, i) {
    const p = UI.pending, r = p && p.req;
    if (act.startsWith('lib-') && JP.Library && JP.Library.onAct(act, i)) return;
    switch (act) {
      case 'nav': UI.screen = i; if (i === 'start') { UI.flow = null; UI.flowModal = null; } render(); return;
      case 'start': startGame(); return;
      case 'new': finishAnims(); endToss(); UI.arrow = null; UI.battle = null; UI.reveal = null; { const ar = document.getElementById('atkArrow'); if (ar) ar.remove(); } UI.g = null; UI.screen = 'start'; UI.pending = null; UI.flow = 'decks'; UI.flowModal = null; renderStart(); return;
      // pre-game screens
      case 'pg-battle': UI.flow = 'difficulty'; renderStart(); return;
      case 'pg-level': UI.settings.level = i; UI.flowModal = null; UI.flow = 'decks'; renderStart(); return;
      case 'pg-close': if (UI.flow === 'difficulty') UI.flow = null; UI.flowModal = null; renderStart(); return;
      case 'pg-difficulty': UI.flowModal = 'difficulty'; renderStart(); return;
      case 'pg-back': UI.flow = null; renderStart(); return;
      case 'pg-cycle': {
        const [side, dir] = i.split(':'), list = legalDecks(), key = side === 'mine' ? 'deckChoice' : 'oppChoice';
        const at = list.findIndex((d) => d.id === UI[key]);
        UI[key] = list[(at + +dir + list.length) % list.length].id; renderStart(); return;
      }
      // egg toss
      case 'toss-egg': if (UI.toss && UI.toss.phase === 'pick') { UI.toss.egg = +i; render(); } return;
      case 'toss-confirm': if (UI.toss && UI.toss.phase === 'pick' && UI.toss.egg != null) tossPlay(); return;
      case 'toss-skip': tossSkip(); return;
      // Character Deck preview
      case 'cdeck-open': UI.charView = true; UI.charPick = null; render(); return;
      case 'cdeck-close': UI.charView = false; UI.charPick = null; render(); return;
      case 'cdeck-pick': { const c = UI.g && UI.g.players[UI.human].charDeck.find((x) => x.uid === +i); if (c && playActionFor(c)) { UI.charPick = c.uid; render(); } return; }
      // opening hand: click a card to see it larger
      case 'mull-zoom': UI.zoom = UI.zoom === +i ? null : +i; render(); return;
      case 'saveLog': saveGameLog(); return;
      case 'hideOver': UI.overHidden = true; render(); return;
      case 'showOver': UI.overHidden = false; render(); return;
      case 'closeTrash': UI.viewTrash = null; render(); return;
      case 'cancelMenu': UI.menu = null; render(); return;
    }
    if (!p) return;
    switch (act) {
      case 'yes': case 'no': {
        UI.zoom = null;
        const closing = UI.reveal && r.kind === 'yesno'; // answered the Excavate question: the card moves on
        resolveWith(act === 'yes');
        if (closing) closeReveal();
        break;
      }
      case 'action': resolveWith(r.options[+i]); break;
      case 'confirm': resolveWith(UI.sel.slice()); break;
      case 'none': resolveWith([]); break;
      case 'suggested': resolveWith(r.suggested); break;
      case 'attackPlayer': resolveWith(['player']); break;
      case 'pickUid': { const c = r.options.find((o) => o && o.uid === +i); if (c) resolveWith([c]); break; }
      case 'lvl-pick': { const c = r.options.find((o) => o && o.uid === +i); if (c) { UI.sel = [c]; render(); } break; }
      // arrange screen
      case 'arr-sel': if (UI.arr) { UI.arr.sel = +i; render(); } break;
      case 'arr-left': case 'arr-right': {
        const a = UI.arr; if (!a) break;
        const j = a.sel + (act === 'arr-left' ? -1 : 1);
        if (j >= 0 && j < a.order.length) { [a.order[a.sel], a.order[j]] = [a.order[j], a.order[a.sel]]; a.sel = j; }
        render(); break;
      }
      case 'arr-top': case 'arr-bottom': if (UI.arr) { UI.arr.top = act === 'arr-top'; render(); } break;
      case 'arr-confirm': { const a = UI.arr; if (!a) break; UI.arr = null; UI.arrangeTop = a.top; resolveWith(a.order.slice()); break; }
      case 'cdeck-play': {
        const c = UI.g.players[UI.human].charDeck.find((x) => x.uid === UI.charPick), act = c && playActionFor(c);
        UI.charView = false; UI.charPick = null;
        if (act) resolveWith(act); else render();
        break;
      }
    }
  }

  // ---------- drag to play (step 3, user decision) ----------
  // Drag a playable card from your hand (or Character Deck) onto its zone: Dinosaur → Field, Character →
  // Character Card, Continuous Event → Continuous Effect, any other Event → anywhere on the table (it resolves
  // right away). Clicking still works. Dropping somewhere else sends the card back to your hand.
  const PLAY_TYPES = ['playDinosaur', 'playCharacter', 'playEvent'];
  function playActionFor(c) {
    const p = UI.pending;
    if (!p || p.req.kind !== 'mainAction' || UI.menu) return null;
    return p.req.options.find((o) => o.card === c && PLAY_TYPES.includes(o.type)) || null;
  }
  function dropZonesFor(act) {
    const me = document.querySelector('.side.me');
    if (!me) return [];
    if (act.type === 'playDinosaur') return [me.querySelector('[data-anchor="field"]')];
    if (act.type === 'playCharacter') return [me.querySelector('[data-anchor="character"]')];
    if (JP.innateKeywords(act.card.def).includes('Continuous')) return [me.querySelector('[data-anchor="continuous"]')];
    return [document.querySelector('.board')]; // regular Event: anywhere on the table
  }
  const Drag = { start: null, active: false, ghost: null, zones: [], over: null, suppressClick: false };
  function dragTargetAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    if (!hit) return null;
    return Drag.zones.find((z) => z && z.contains(hit)) || null;
  }
  $app.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || Anim.running.length) return;
    const el = e.target.closest('[data-uid]');
    if (!el || !(el.closest('.hand.me') || el.closest('.z-cdeck'))) return;
    const c = findCard(+el.dataset.uid), act = c && playActionFor(c);
    if (!act) return;
    Drag.start = { x: e.clientX, y: e.clientY, el, c, act, id: e.pointerId };
  });
  window.addEventListener('pointermove', (e) => {
    const s = Drag.start;
    if (!s || e.pointerId !== s.id) return;
    if (!Drag.active) {
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return;
      // Start dragging: a copy of the card follows the pointer; valid zones light up.
      Drag.active = true;
      const r = rectOf(s.el);
      s.offX = s.x - r.x; s.offY = s.y - r.y; s.rect = r;
      Drag.ghost = makeGhost(r, thumbUrl(s.c.id), false);
      Drag.ghost.classList.add('dragging');
      s.el.style.visibility = 'hidden';
      Drag.zones = dropZonesFor(s.act).filter(Boolean);
      Drag.zones.forEach((z) => z.classList.add('drop-ok'));
      document.body.classList.add('is-dragging');
    }
    Drag.ghost.style.left = (e.clientX - s.offX) + 'px';
    Drag.ghost.style.top = (e.clientY - s.offY) + 'px';
    const over = dragTargetAt(e.clientX, e.clientY);
    if (over !== Drag.over) { if (Drag.over) Drag.over.classList.remove('drop-hover'); if (over) over.classList.add('drop-hover'); Drag.over = over; }
  });
  function endDrag(e, cancel) {
    const s = Drag.start;
    Drag.start = null;
    if (!s || !Drag.active) return;
    Drag.active = false;
    Drag.suppressClick = true; setTimeout(() => { Drag.suppressClick = false; }, 0);
    const target = !cancel && e ? dragTargetAt(e.clientX, e.clientY) : null;
    Drag.zones.forEach((z) => z.classList.remove('drop-ok', 'drop-hover'));
    document.body.classList.remove('is-dragging');
    const ghost = Drag.ghost; Drag.ghost = null; Drag.over = null;
    if (target && UI.pending && playActionFor(s.c) === s.act) {
      // Dropped on its zone: play it. The card's flight starts from where it was dropped.
      UI.dropped = { uid: s.c.uid, rect: rectOf(ghost) };
      ghost.remove();
      resolveWith(s.act);
      return;
    }
    // Not a valid spot: the card glides back into the hand.
    const from = rectOf(ghost), to = s.rect;
    const a = ghost.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(' + (to.x - from.x) + 'px,' + (to.y - from.y) + 'px)' }], { duration: 220, easing: 'ease-out', fill: 'both' });
    const back = () => { ghost.remove(); s.el.style.visibility = ''; };
    a.onfinish = back; setTimeout(back, 400);
  }
  window.addEventListener('pointerup', (e) => endDrag(e, false));
  window.addEventListener('pointercancel', () => endDrag(null, true));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && Drag.active) endDrag(null, true); });
  // The click that follows a drag must not also play / select the card.
  document.addEventListener('click', (e) => { if (Drag.suppressClick) { e.stopPropagation(); e.preventDefault(); Drag.suppressClick = false; } }, true);

  $app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-uid],[data-target],[data-trash]');
    if (!t) return;
    // A panel marked data-stop (e.g. the card viewer) swallows clicks so they don't reach its backdrop.
    const stop = e.target.closest('[data-stop]');
    if (stop && t.contains(stop)) return;
    if (t.dataset.act) { onAct(t.dataset.act, t.dataset.i); return; }
    if (t.dataset.target) { const p = UI.pending; if (p && p.req.kind === 'pick' && p.req.options.includes('player')) resolveWith(['player']); return; }
    if (t.dataset.trash != null && !UI.pending?.req?.options?.some?.((o) => o && o.zone === 'trash')) { UI.viewTrash = +t.dataset.trash; render(); return; }
    if (t.dataset.uid) { const c = findCard(+t.dataset.uid); if (c && visibleToHuman(c)) onCard(c); }
  });
  $app.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-uid],[data-trash],[data-target],.tile[data-act]')) { e.preventDefault(); e.target.click(); }
  });
  // Form controls: Play screen deck choices, and the Catalog / Deck Builder filters.
  const onField = (e) => {
    const t = e.target;
    if (UI.screen === 'start') {
      if (t.id === 'pickMine') { UI.deckChoice = t.value; renderStart(); }
      else if (t.id === 'pickOpp') { UI.oppChoice = t.value; renderStart(); }
      else if (t.id === 'optLevel') UI.settings.level = t.value;
      else if (t.id === 'optSpeed') UI.settings.speed = t.value;
      else if (t.id === 'optAnim') UI.settings.anim = t.value;
      else if (t.id === 'optAutoPay') UI.settings.autoPay = t.checked;
      return;
    }
    if ((UI.screen === 'catalog' || UI.screen === 'decks') && JP.Library) JP.Library.onInput(e);
  };
  $app.addEventListener('input', (e) => { if (e.target.matches('input[type=search],input[type=text]')) { if (e.target.id !== 'deckName') onField(e); } });
  $app.addEventListener('change', (e) => { if (!e.target.matches('input[type=search]')) onField(e); });
  $app.addEventListener('mouseover', (e) => {
    if ((UI.screen === 'catalog' || UI.screen === 'decks') && JP.Library) { JP.Library.onHover(e); return; }
    const t = e.target.closest('[data-uid]');
    if (!t || !UI.g) return;
    const c = findCard(+t.dataset.uid);
    if (c && c !== UI.detail && visibleToHuman(c)) { UI.detail = c; refreshDetail(); }
  });

  JP.UI = UI; // exposed for debugging
  // Shared helpers for ui/library.js (Catalog and Deck Builder).
  JP.UIH = { esc, fmt, thumbUrl, imageUrl, HEX, typeLabel, IMG_FAIL, btn, screen: () => UI.screen };
  // First draw once every script (including ui/library.js, loaded after this file) is in.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
})();
