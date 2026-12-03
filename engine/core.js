// Jurassic Park TCG — rules engine core.
// Plain script (no modules) so the game works when TCG_DEMO.html is opened straight from a folder.
// Rules follow data/RULES_REFERENCE.md. Card-specific behavior lives in engine/effects-*.js.
//
// How choices work: whenever a player must decide something, the engine calls
//   await controller.choose(game, playerIndex, request)
// The same requests are answered by the human interface, the AI, or a test script.
// Request kinds: 'yesno', 'pick', 'payment', 'mainAction', 'attackResponse', 'mulligan', 'goFirst'.
(function () {
  'use strict';
  const JP = (window.JP = window.JP || {});
  JP.effects = JP.effects || {}; // cardNo -> effect script

  class GameOver extends Error {
    constructor(winner, reason) {
      super('Game over: ' + reason);
      this.winner = winner; // player index, or null for a draw
      this.reason = reason;
    }
  }
  JP.GameOver = GameOver;

  // ---------- card database helpers ----------
  let defIndex = null;
  function def(id) {
    if (!defIndex) {
      defIndex = {};
      for (const c of window.JP_DB.cards) defIndex[c.id] = c;
    }
    const d = defIndex[id];
    if (!d) throw new Error('Unknown card id: ' + id);
    return d;
  }
  JP.def = def;

  function script(d) {
    return JP.effects[d.cardNo] || null;
  }
  JP.script = script;

  // A keyword is printed on the card itself only when its line starts with {Keyword}.
  // (The database also lists keywords a card can merely *grant*, e.g. Baryonyx "gains {Assault}".)
  function innateKeywords(d) {
    const s = script(d);
    if (s && s.keywords) return s.keywords;
    const text = d.effect || '';
    return (d.keywords || []).filter((kw) =>
      new RegExp('(^|\\n)\\s*\\{' + kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\}').test(text)
    );
  }
  JP.innateKeywords = innateKeywords;

  function buildDeckList(starter) {
    const out = { main: [], characters: [], areas: [] };
    for (const k of ['main', 'characters', 'areas'])
      for (const e of starter[k]) for (let i = 0; i < e.qty; i++) out[k].push(e.id);
    return out;
  }
  JP.buildDeckList = buildDeckList;

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const ZONES = ['deck', 'hand', 'field', 'trash', 'damageUp', 'damageDown', 'areaDeck', 'areaZone',
    'charDeck', 'character', 'continuous', 'removed', 'limbo'];
  JP.ZONES = ZONES;

  // ---------- the game ----------
  class Game {
    constructor(opts) {
      this.seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31);
      this.rand = mulberry32(this.seed);
      this.controllers = opts.controllers;
      this.onLog = opts.onLog || null;
      this.onUpdate = opts.onUpdate || null; // called after each visible change (for the interface)
      this.onToss = opts.onToss || null; this.onTurnOrder = opts.onTurnOrder || null; // egg toss screen (optional)
      // Animations (optional): every card move is noted, and before each decision the interface plays the moves
      // so far and the game waits for it. Without onAnim (tests, AI look-ahead, replays) nothing is recorded.
      this.onAnim = opts.onAnim || null; this.animQueue = [];
      this.onReveal = opts.onReveal || null; // damage cards shown large one by one (with their Excavate)
      this.onBattleUI = opts.onBattleUI || null; this.holdAnim = false; // attack arrow and battle scene
      this.maxTurns = opts.maxTurns || 300;
      this.logLines = [];
      this.nextUid = 1;
      this.turn = 0;
      this.active = 0;
      this.phase = 'setup';
      this.winner = undefined;
      this.pendingTriggers = [];
      this.battle = null; // current attack context
      this.players = [0, 1].map((i) => {
        const p = { idx: i, name: (opts.names && opts.names[i]) || 'Player ' + (i + 1), markerUsedThisTurn: false };
        for (const z of ZONES) p[z] = [];
        return p;
      });
      if (opts.decks) {
        opts.decks.forEach((dl, i) => {
          const p = this.players[i];
          for (const id of dl.main) this.put(this.make(id, i), 'deck');
          for (const id of dl.characters) this.put(this.make(id, i), 'charDeck');
          for (const id of dl.areas) this.put(this.make(id, i), 'areaDeck');
          p.totalCards = dl.main.length + dl.characters.length + dl.areas.length;
        });
      }
    }

    // ----- look-ahead copy (for the Hard AI) -----
    // A private copy of the game that the AI can try moves on. Fair play (user decision): pass `viewer` and every
    // card that player couldn't see is scrambled: the opponent's hand is replaced by unknown cards drawn from their
    // unseen cards, and both decks are shuffled. The copy never logs or redraws the screen.
    // `seed` (optional) fixes the copy's luck, so several moves can be compared on identically shuffled copies.
    clone(controllers, viewer, seed) {
      const g = Object.create(Game.prototype);
      Object.assign(g, this);
      g.controllers = controllers;
      g.onLog = null; g.onUpdate = null; g.onToss = null; g.onTurnOrder = null; g.onAnim = null; g.onReveal = null; g.onBattleUI = null; g.holdAnim = false; g.animQueue = []; g.logLines = [];
      g.rand = mulberry32(seed != null ? seed : Math.floor(this.rand() * 2 ** 31));
      const map = new Map();
      const cc = (c) => {
        if (!c || typeof c !== 'object' || !c.def) return c;
        let n = map.get(c);
        if (!n) {
          n = Object.assign({}, c, { tempMods: c.tempMods.map((m) => Object.assign({}, m)), grants: c.grants.slice(),
            turnGrants: (c.turnGrants || []).slice(), usedOPT: Object.assign({}, c.usedOPT) });
          map.set(c, n);
        }
        return n;
      };
      g.players = this.players.map((p) => {
        const q = Object.assign({}, p);
        for (const z of ZONES) q[z] = p[z].map(cc);
        return q;
      });
      g.pendingTriggers = this.pendingTriggers.map((t) => Object.assign({}, t, { card: cc(t.card) }));
      g.battle = this.battle ? Object.assign({}, this.battle, { attacker: cc(this.battle.attacker), target: cc(this.battle.target),
        blockerBans: this.battle.blockerBans.slice(), usedResponses: (this.battle.usedResponses || []).map(cc) }) : null;
      g.cloneMap = map;
      if (viewer != null) {
        const opp = g.players[this.opp(viewer)];
        // The opponent's hand: same number of cards, but drawn at random from everything of theirs the viewer can't see.
        const unseen = g.shuffle([...opp.hand, ...opp.deck]);
        opp.hand = unseen.slice(0, opp.hand.length);
        opp.deck = unseen.slice(opp.hand.length);
        for (const c of opp.hand) c.zone = 'hand';
        for (const c of opp.deck) c.zone = 'deck';
        g.shuffle(g.players[viewer].deck);
      }
      return g;
    }
    // The copy of a card from this game inside a clone.
    static mapped(clone, c) { return (clone.cloneMap && clone.cloneMap.get(c)) || c; }

    // ----- basics -----
    log(msg) {
      const line = '[T' + this.turn + '] ' + msg;
      this.logLines.push(line);
      if (this.onLog) this.onLog(line);
    }
    update() { if (this.onUpdate) this.onUpdate(this); }
    opp(pi) { return 1 - pi; }
    // A full random shuffle (Fisher-Yates). Shuffling a player's deck is also noted for the shuffle animation.
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      if (this.onAnim) { const p = this.players && this.players.find((q) => q.deck === arr); if (p) this.animQueue.push({ type: 'shuffle', owner: p.idx }); }
      return arr;
    }
    make(id, owner) {
      return { uid: this.nextUid++, id, def: def(id), owner, zone: null, rested: false,
        enteredTurn: null, tempMods: [], grants: [], usedOPT: {} };
    }
    put(card, zone, position) {
      const arr = this.players[card.owner][zone];
      if (position === 'top') arr.unshift(card); else arr.push(card);
      card.zone = zone;
    }
    // Move a card to a zone (deck index 0 is the top of the deck).
    move(card, zone, position) {
      const p = this.players[card.owner];
      const from = card.zone;
      if (from) {
        const arr = p[from];
        const i = arr.indexOf(card);
        if (i >= 0) arr.splice(i, 1);
      }
      if (from === 'field' || from === 'character' || from === 'continuous' || zone === 'field') {
        card.rested = false;
        card.tempMods = [];
        card.grants = [];
        card.turnGrants = [];
        card.usedOPT = {};
        card.skipNextRefresh = false;
      }
      this.put(card, zone, position);
      if (this.onAnim && from !== zone) this.animQueue.push({ uid: card.uid, from, to: zone, owner: card.owner });
      if (zone === 'field') card.enteredTurn = this.turn;
      if (from === 'deck' && p.deck.length === 0) {
        this.log(p.name + "'s deck is empty.");
        this.endGame(this.opp(p.idx), p.name + ' ran out of cards');
      }
      return card;
    }
    endGame(winner, reason) {
      if (this.winner !== undefined) return;
      this.winner = winner;
      this.endReason = reason;
      this.log('GAME OVER — ' + reason + (winner != null ? '. ' + this.players[winner].name + ' wins.' : '.'));
      throw new GameOver(winner, reason);
    }
    level(pi) { return this.players[pi].damageDown.length; }
    name(card) { return card.def.name; }
    isTurnPlayer(pi) { return this.active === pi; }

    // ----- stats -----
    // Always-on ("static") bonuses come from a card script's `static(game, card, stat)`.
    // noStatic: ignore them (used by static conditions themselves, to avoid loops).
    staticBonus(c, stat) {
      if (c.zone !== 'field') return 0;
      const s = script(c.def);
      return (s && s.static && s.static(this, c, stat)) || 0;
    }
    attackOf(c, noStatic) {
      let v = c.def.attack || 0;
      for (const m of c.tempMods) if (m.stat === 'attack') v += m.n;
      if (!noStatic) v += this.staticBonus(c, 'attack');
      return Math.max(0, v);
    }
    counterOf(c, noStatic) {
      let v = c.def.counter || 0;
      for (const m of c.tempMods) if (m.stat === 'counter') v += m.n;
      if (!noStatic) v += this.staticBonus(c, 'counter');
      return Math.max(0, v);
    }
    // Current Cost (printed Cost plus "during this turn" changes, never below 0). Effects that say
    // "with N or less Cost" check this value.
    costOf(c) {
      let v = c.def.cost || 0;
      for (const m of c.tempMods) if (m.stat === 'cost') v += m.n;
      return Math.max(0, v);
    }
    hasKeyword(c, kw) {
      return innateKeywords(c.def).includes(kw) || c.grants.includes(kw) || (c.turnGrants || []).includes(kw);
    }
    // "during this turn" modifier; cleared in step 2 of the End Phase.
    // duration 'battle': cleared when the current battle ends ("during this battle").
    async modify(c, stat, n, source, duration) {
      if (c.zone !== 'field') return;
      c.tempMods.push({ stat, n, source: source ? source.def.name : '', duration: duration || 'turn' });
      this.log(this.name(c) + ' gets ' + (n > 0 ? '+' : '') + n + ' ' + stat + (duration === 'battle' ? ' during this battle' : ' this turn') +
        (stat === 'cost' ? ' (Cost now ' + this.costOf(c) + ').' : ' (now ' + this.attackOf(c) + '/' + this.counterOf(c) + ').'));
      await this.checkZero();
    }
    // Gain a keyword. untilEndOfTurn: "gains X during this turn" (cleared in the End Phase with other turn effects).
    // Special grant 'reach:Aquatic' / 'reach:Aerial' = "can attack Dinosaurs with Aquatic/Aerial".
    grant(c, kw, untilEndOfTurn) {
      if (c.zone !== 'field') return;
      const list = untilEndOfTurn ? (c.turnGrants = c.turnGrants || []) : c.grants;
      if (!list.includes(kw)) list.push(kw);
      this.log(this.name(c) + (kw.startsWith('reach:') ? ' can attack Dinosaurs with ' + kw.slice(6) : ' gains ' + kw) +
        (untilEndOfTurn ? ' this turn.' : '.'));
    }
    // Count Areas of a color in a player's Area Card Zone, standing or rested (Markers are colorless; user ruling, BS01).
    areaCount(pi, color) { return this.players[pi].areaZone.filter((a) => !a.def.isMarker && a.def.color === color).length; }
    // A Dinosaur whose Attack or Counter becomes 0 is defeated (Rulebook; FAQ 34).
    // Cost reaching 0 does NOT defeat it (user correction, EX01, Nov 24, 2026; replaces the ST02 ruling).
    // A 0-Cost Dinosaur stays on the Field and can be hit by "N or less Cost" / "0 Cost" effects (Daspletosaurus).
    async checkZero() {
      for (const p of this.players)
        for (const c of p.field.slice()) {
          if (c.zone !== 'field') continue;
          if (this.attackOf(c) <= 0 || this.counterOf(c) <= 0) {
            this.log(this.name(c) + ' has 0 power and is defeated.');
            await this.defeat(c, 'zero');
          }
        }
    }

    // ----- choices -----
    // Let the interface play the card moves noted so far, and wait until it has.
    async flushAnim() {
      if (!this.onAnim || !this.animQueue.length || this.holdAnim) return;
      const q = this.animQueue; this.animQueue = [];
      await this.onAnim(q);
    }
    // Attack visuals (interface, optional): 'declare' / 'block' (arrow), 'clash' and 'result' (battle scene), 'end'.
    async battleUI(e) { if (this.onBattleUI) await this.onBattleUI(e); }
    async ask(pi, req) {
      if (this.winner !== undefined) throw new GameOver(this.winner, this.endReason);
      await this.flushAnim();
      if (this.winner !== undefined) throw new GameOver(this.winner, this.endReason);
      this.update();
      return this.controllers[pi].choose(this, pi, req);
    }
    async yesNo(pi, prompt, source) {
      return !!(await this.ask(pi, { kind: 'yesno', prompt, source }));
    }
    // Pick between min and max cards from a list; returns the chosen cards.
    async pick(pi, prompt, cards, min, max, source) {
      if (max > cards.length) max = cards.length;
      if (min > max) min = max;
      if (max === 0) return [];
      const ans = (await this.ask(pi, { kind: 'pick', prompt, options: cards, min, max, source })) || [];
      const chosen = [];
      for (const a of ans) {
        const c = cards.find((x) => x === a || x.uid === a);
        if (c && !chosen.includes(c)) chosen.push(c);
      }
      if (chosen.length < min || chosen.length > max) {
        // Invalid answer: fall back to the first legal choice so the game can never get stuck.
        return cards.slice(0, min);
      }
      return chosen;
    }
    async pickOne(pi, prompt, cards, optional, source) {
      const r = await this.pick(pi, prompt, cards, optional ? 0 : 1, 1, source);
      return r[0] || null;
    }

    // ----- costs -----
    standingAreas(pi) {
      return this.players[pi].areaZone.filter((a) => !a.def.isMarker && !a.rested);
    }
    usableMarkers(pi) {
      const p = this.players[pi];
      if (p.markerUsedThisTurn) return [];
      return p.areaZone.filter((a) => a.def.isMarker).slice(0, 1);
    }
    canPay(pi, cost, colorCost, color) {
      const areas = this.standingAreas(pi);
      const matching = areas.filter((a) => a.def.color === color).length;
      if (matching < (colorCost || 0)) return false;
      return areas.length + this.usableMarkers(pi).length >= (cost || 0);
    }
    canPayCard(pi, d) { return this.canPay(pi, d.cost || 0, d.colorCost || 0, d.color); }
    // Suggested payment: colored part from matching Areas; the rest from a Marker first,
    // then non-matching Areas, then matching ones.
    suggestPayment(pi, cost, colorCost, color) {
      const areas = this.standingAreas(pi);
      const matching = areas.filter((a) => a.def.color === color);
      const chosen = matching.slice(0, colorCost);
      let need = cost - chosen.length;
      const generic = [...this.usableMarkers(pi), ...areas.filter((a) => a.def.color !== color),
        ...matching.slice(colorCost)];
      for (const a of generic) { if (need <= 0) break; chosen.push(a); need--; }
      return chosen;
    }
    validPayment(pi, sel, cost, colorCost, color) {
      if (sel.length !== cost) return false;
      const markers = sel.filter((a) => a.def.isMarker);
      if (markers.length > 1) return false;
      if (markers.length && this.players[pi].markerUsedThisTurn) return false;
      if (sel.some((a) => a.owner !== pi || a.zone !== 'areaZone' || (!a.def.isMarker && a.rested))) return false;
      return sel.filter((a) => !a.def.isMarker && a.def.color === color).length >= colorCost;
    }
    // Pays a cost by resting Areas (a used Marker is removed from the game). Returns false if impossible.
    async pay(pi, cost, colorCost, color, reason) {
      if (!cost) return true;
      if (!this.canPay(pi, cost, colorCost, color)) return false;
      const suggested = this.suggestPayment(pi, cost, colorCost, color);
      const options = [...this.standingAreas(pi), ...this.usableMarkers(pi)];
      let sel = suggested;
      if (options.length > cost) {
        const ans = await this.ask(pi, { kind: 'payment', prompt: 'Pay ' + cost + ' for ' + reason, cost, colorCost,
          color, options, suggested });
        if (Array.isArray(ans)) {
          const picked = ans.map((a) => options.find((o) => o === a || o.uid === a)).filter(Boolean);
          if (this.validPayment(pi, picked, cost, colorCost, color)) sel = picked;
        }
      }
      const p = this.players[pi];
      for (const a of sel) {
        if (a.def.isMarker) { p.markerUsedThisTurn = true; this.move(a, 'removed'); }
        else a.rested = true;
      }
      this.log(p.name + ' pays ' + cost + ' (' + sel.map((a) => a.def.isMarker ? 'Marker' : a.def.color).join(', ') + ') for ' + reason + '.');
      return true;
    }
    canRestAreas(pi, n) { return this.canPay(pi, n, 0, null); }
    // Effect cost "rest N Areas" (a Marker may be used and counts toward N; FAQ 3, 45).
    async restAreas(pi, n, reason) { return this.pay(pi, n, 0, null, reason); }

    // ----- common effect actions -----
    async draw(pi, n) {
      const p = this.players[pi];
      for (let i = 0; i < n; i++) {
        if (!p.deck.length) { this.endGame(this.opp(pi), p.name + ' could not draw'); }
        const c = p.deck[0];
        this.move(c, 'hand');
        this.log(p.name + ' draws a card.');
        await this.flushAnim(); // one card at a time on screen (user decision); no-op without an interface
      }
    }
    async rest(c) { if (c.zone === 'field' && !c.rested) { c.rested = true; this.log(this.name(c) + ' is rested.'); } }
    async stand(c) { if (c.zone === 'field' && c.rested) { c.rested = false; this.log(this.name(c) + ' stands.'); } }
    // "That Dinosaur does not stand during your opponent's next Refresh Phase." Lost if it leaves the Field.
    preventNextStand(c) {
      if (c.zone !== 'field') return;
      c.skipNextRefresh = true;
      this.log(this.name(c) + " will not stand during its owner's next Refresh Phase.");
    }
    // how: 'battle' | 'effect' | 'zero' | 'rule' (rule = making room on a full Field; no When Defeated)
    async defeat(c, how) {
      if (c.zone !== 'field') return;
      // Last known information, for effects like "if 1 of your Dinosaurs with 3 or less Attack is defeated".
      const info = { defeated: c, attack: this.attackOf(c), counter: this.counterOf(c), cost: this.costOf(c), color: c.def.color, how };
      this.move(c, 'trash');
      if (how !== 'rule') {
        this.log(this.name(c) + ' is defeated' + (how === 'battle' ? ' in battle' : '') + '.');
        const s = script(c.def);
        if (s && s.whenDefeated) this.pendingTriggers.push({ card: c, fn: s.whenDefeated, label: 'When Defeated', ctx: info });
        // Other Dinosaurs that react to an ally being defeated (e.g. Diplodocus).
        for (const ally of this.players[c.owner].field) {
          const sa = script(ally.def);
          if (sa && sa.allyDefeated && (!sa.allyDefeated.when || sa.allyDefeated.when(this, ally, info)))
            this.pendingTriggers.push({ card: ally, fn: sa.allyDefeated.run, label: 'Ally defeated', ctx: info });
        }
      } else {
        this.log(this.name(c) + ' is sent to the Trash to make room.');
      }
    }
    // Return a Dinosaur on the Field to its owner's hand (not a defeat; no When Defeated).
    async bounce(c) {
      if (c.zone !== 'field') return;
      this.move(c, 'hand');
      this.log(this.name(c) + " is returned to " + this.players[c.owner].name + "'s hand.");
    }
    // Look at the top n cards of a deck without moving them out of the deck (so looking never
    // counts as the deck reaching 0). Returns the cards, top first.
    peekTop(pi, n) { return this.players[pi].deck.slice(0, n); }
    // Put the given cards (currently on top of the deck) back in the given order, together,
    // on the top or bottom (FAQ 46: the group is not split). order[0] ends up closest to the top.
    reorderTop(pi, order, where) {
      const deck = this.players[pi].deck;
      for (const c of order) deck.splice(deck.indexOf(c), 1);
      if (where === 'bottom') deck.push(...order); else deck.unshift(...order);
    }
    async discard(pi, n, prompt, source) {
      const p = this.players[pi];
      const cards = await this.pick(pi, prompt || 'Discard ' + n + ' card(s)', p.hand.slice(), n, n, source);
      for (const c of cards) { this.move(c, 'trash'); this.log(p.name + ' discards ' + this.name(c) + '.'); }
      this.noteDiscard(pi, cards.length);
      return cards;
    }
    // Discards made by card effects this turn (Missing Goat checks the opponent's; user ruling, EX01).
    // Every effect discard goes through discard() or calls this directly.
    noteDiscard(pi, n) { if (n > 0) this.players[pi].discardedThisTurn = (this.players[pi].discardedThisTurn || 0) + n; }
    // Resolve triggered effects that waited for the previous effect to finish (FAQ 1).
    async flushTriggers() {
      while (this.pendingTriggers.length) {
        const t = this.pendingTriggers.shift();
        this.log('[' + t.label + '] ' + this.name(t.card));
        await t.fn(this, t.card, t.ctx);
        await this.checkZero();
      }
    }

    // ----- damage -----
    // Deals damage one card at a time. `remaining` (optional) recalculates how much is still owed
    // after each step (attacks: the attacker's current Attack; FAQ 11).
    async damage(pi, n, opts) {
      opts = opts || {};
      const p = this.players[pi];
      let dealt = 0;
      while (true) {
        const total = opts.total ? opts.total() : n;
        if (dealt >= total) break;
        if (opts.stillValid && !opts.stillValid()) { this.log('The attack stops.'); break; }
        const c = p.deck[0];
        if (!c) { this.endGame(this.opp(pi), p.name + ' ran out of cards'); }
        this.move(c, 'damageUp');
        dealt++;
        this.log(p.name + ' takes 1 damage: ' + this.name(c) + ' goes to the Damage Zone.');
        if (this.onReveal) {
          // The interface shows the card large first (with its Excavate, if any), then sends it to the Damage Zone.
          this.animQueue = this.animQueue.filter((e) => e.uid !== c.uid);
          await this.flushAnim();
          await this.onReveal({ kind: 'damage', pi, uid: c.uid, excavate: opts.excavate === false ? 'none' : this.excavateStatus(c) });
        } else await this.flushAnim(); // each damage card lands before the next (and before its Excavate choice)
        if (opts.excavate !== false) await this.offerExcavate(pi, c);
        if (p.damageUp.length >= 5) await this.levelUp(pi);
        await this.flushTriggers();
      }
      return dealt;
    }
    // For the interface: 'none' (no Excavate), 'unscripted', 'cant' (its requirement isn't met now) or 'can'.
    excavateStatus(card) {
      if (!card.def.excavate) return 'none';
      const s = script(card.def);
      if (!s || !s.excavate) return 'unscripted';
      if (s.excavate.canUse && !s.excavate.canUse(this, card)) return 'cant';
      return 'can';
    }
    async offerExcavate(pi, card) {
      const s = script(card.def);
      if (!card.def.excavate) return;
      if (!s || !s.excavate) { this.log('(Excavate of ' + this.name(card) + ' is not scripted yet.)'); return; }
      if (s.excavate.canUse && !s.excavate.canUse(this, card)) return;
      if (!(await this.yesNo(pi, 'Use Excavate of ' + this.name(card) + '? "' + card.def.excavate + '"', card))) return;
      this.log('[Excavate] ' + this.players[pi].name + ' uses ' + this.name(card) + '.');
      await s.excavate.run(this, card, pi);
      await this.checkZero();
    }
    // 5th face-up card: (its Excavate already resolved) flip 1 face-down, the other 4 go to the Trash (FAQ 17).
    async levelUp(pi) {
      const p = this.players[pi];
      const keep = await this.pickOne(pi, 'Level Up: choose 1 Damage card to turn face-down as a Level card',
        p.damageUp.slice(), false);
      for (const c of p.damageUp.slice()) this.move(c, c === keep ? 'damageDown' : 'trash');
      this.log(p.name + ' levels up to Level ' + p.damageDown.length + '.');
      if (p.damageDown.length >= 4) this.endGame(this.opp(pi), p.name + ' reached Damage Level 4');
    }

    // ----- playing cards -----
    fieldFull(pi) { return this.players[pi].field.length >= 5; }
    async makeRoom(pi) {
      if (!this.fieldFull(pi)) return;
      const c = await this.pickOne(pi, 'Your Field is full. Choose a Dinosaur to send to the Trash', this.players[pi].field.slice(), false);
      await this.defeat(c, 'rule');
    }
    // Puts a Dinosaur onto the Field (cost already handled) and resolves its On Play.
    async enterField(pi, card, how) {
      await this.makeRoom(pi);
      this.move(card, 'field');
      this.log(this.players[pi].name + ' plays ' + this.name(card) + (how ? ' ' + how : '') + '.');
      const s = script(card.def);
      if (s && s.onPlay) { this.log('[On Play] ' + this.name(card)); await s.onPlay(this, card); await this.checkZero(); }
      else if (card.def.timings && card.def.timings.includes('On Play')) this.log('(On Play of ' + this.name(card) + ' is not scripted yet.)');
      await this.flushTriggers();
    }
    async playDinosaur(pi, card) {
      if (!(await this.pay(pi, card.def.cost, card.def.colorCost, card.def.color, this.name(card)))) return false;
      await this.enterField(pi, card);
      return true;
    }
    async playCharacter(pi, card) {
      if (!(await this.pay(pi, card.def.cost, card.def.colorCost, card.def.color, this.name(card)))) return false;
      const p = this.players[pi];
      for (const old of p.character.slice()) { this.move(old, 'trash'); this.log(this.name(old) + ' is replaced and goes to the Trash.'); }
      this.move(card, 'character');
      this.log(p.name + ' plays Character ' + this.name(card) + '.');
      const s = script(card.def);
      if (s && s.onPlay) { await s.onPlay(this, card); await this.checkZero(); }
      await this.flushTriggers();
      return true;
    }
    // Plays an Event from hand. timing: 'main' or 'attack' (On Opponent's Attack).
    async playEvent(pi, card, timing) {
      if (!(await this.pay(pi, card.def.cost, card.def.colorCost, card.def.color, this.name(card)))) return false;
      const p = this.players[pi];
      const s = script(card.def);
      if (this.isContinuous(card)) {
        for (const old of p.continuous.slice()) { this.move(old, 'trash'); this.log(this.name(old) + ' is replaced and goes to the Trash.'); }
        this.move(card, 'continuous');
        this.log(p.name + ' plays Continuous Event ' + this.name(card) + '.');
        return true;
      }
      this.move(card, 'limbo');
      this.log(p.name + ' plays Event ' + this.name(card) + '.');
      const fn = s && (timing === 'attack' ? s.onOpponentsAttack && s.onOpponentsAttack.run : s.mainPhase && s.mainPhase.run);
      if (fn) await fn(this, card, pi);
      else this.log('(Effect of ' + this.name(card) + ' is not scripted yet.)');
      await this.checkZero();
      if (card.zone === 'limbo') this.move(card, 'trash');
      await this.flushTriggers();
      return true;
    }
    isContinuous(card) { return innateKeywords(card.def).includes('Continuous'); }
    hasTiming(card, t) { return (card.def.timings || []).includes(t); }

    // ----- legal actions -----
    canAttackNow(c) {
      if (c.zone !== 'field' || c.rested || c.def.type !== 'dinosaur') return false;
      if (c.enteredTurn === this.turn && !this.hasKeyword(c, 'Rush') && !this.hasKeyword(c, 'Assault')) return false;
      return this.attackTargets(c).length > 0;
    }
    attackTargets(c) {
      const pi = c.owner, opp = this.opp(pi);
      const out = [];
      const fresh = c.enteredTurn === this.turn;
      // Newly played: Rush may attack players or Dinosaurs; Assault only Dinosaurs (FAQ 33).
      if (!fresh || this.hasKeyword(c, 'Rush')) out.push('player');
      const s = script(c.def);
      for (const d of this.players[opp].field) {
        const standingOk = d.rested || (s && s.canAttackStanding && s.canAttackStanding(this, c, d));
        if (!standingOk) continue;
        if (!this.canReach(c, d)) continue;
        out.push(d);
      }
      return out;
    }
    // Aquatic / Aerial Dinosaurs can only be attacked by Dinosaurs sharing that keyword (FAQ 16, 31).
    // Some cards "can also attack your opponent's Dinosaurs with Aquatic/Aerial": script `reach: ['Aquatic']`,
    // or a granted 'reach:Aquatic' (e.g. Experimental Amphibian).
    canReach(attacker, defender) {
      const s = script(attacker.def);
      for (const kw of ['Aquatic', 'Aerial']) {
        if (!this.hasKeyword(defender, kw) || this.hasKeyword(attacker, kw)) continue;
        if ((s && s.reach && s.reach.includes(kw)) || this.hasKeyword(attacker, 'reach:' + kw)) continue;
        return false;
      }
      return true;
    }
    activatedAbilities(pi, window) {
      const p = this.players[pi];
      const out = [];
      for (const c of [...p.field, ...p.character, ...p.continuous]) {
        const s = script(c.def);
        const list = s && (window === 'end' ? s.endOfYourTurn : s.activateMain);
        if (!list) continue;
        (Array.isArray(list) ? list : [list]).forEach((ab, i) => {
          const key = (window === 'end' ? 'e' : 'a') + i;
          // End-of-turn effects can each be used once per End Phase.
          if ((ab.oncePerTurn || window === 'end') && c.usedOPT[key]) return;
          if (ab.canUse && !ab.canUse(this, c)) return;
          out.push({ type: window === 'end' ? 'endEffect' : 'activate', card: c, index: i, key, ability: ab,
            label: (ab.label || 'Use ' + this.name(c)) });
        });
      }
      return out;
    }
    mainActions(pi) {
      const p = this.players[pi];
      const acts = [];
      for (const c of p.hand) {
        if (c.def.type === 'dinosaur' && this.canPayCard(pi, c.def))
          acts.push({ type: 'playDinosaur', card: c, label: 'Play ' + this.name(c) });
        if (c.def.type === 'event' && this.canPayCard(pi, c.def)) {
          const s = script(c.def);
          const main = this.isContinuous(c) || this.hasTiming(c, 'Main Phase');
          const ok = main && (!s || !s.mainPhase || !s.mainPhase.canUse || s.mainPhase.canUse(this, c, pi));
          if (ok) acts.push({ type: 'playEvent', card: c, label: 'Play ' + this.name(c) });
        }
      }
      for (const c of p.charDeck)
        if (this.canPayCard(pi, c.def)) acts.push({ type: 'playCharacter', card: c, label: 'Play Character ' + this.name(c) });
      for (const c of p.field)
        if (this.canAttackNow(c)) acts.push({ type: 'attack', card: c, label: 'Attack with ' + this.name(c) });
      acts.push(...this.activatedAbilities(pi, 'main'));
      acts.push({ type: 'endMain', label: 'End Main Phase' });
      return acts;
    }
    async useAbility(act) {
      const c = act.card, ab = act.ability;
      if (ab.cost && !(await ab.cost(this, c))) return false;
      if (ab.oncePerTurn || act.type === 'endEffect') c.usedOPT[act.key] = true;
      this.log('[' + (act.type === 'endEffect' ? 'End of Your Turn' : 'Activate: Main') + '] ' + this.name(c));
      await ab.run(this, c);
      await this.checkZero();
      await this.flushTriggers();
      return true;
    }

    // ----- attacking -----
    async attack(pi, attacker) {
      const opp = this.opp(pi);
      const targets = this.attackTargets(attacker);
      if (!targets.length || attacker.rested) return;
      let target;
      if (targets.length === 1) target = targets[0];
      else {
        const ans = await this.ask(pi, { kind: 'pick', prompt: 'Choose the target of ' + this.name(attacker) + "'s attack",
          options: targets, min: 1, max: 1, source: attacker });
        const a = Array.isArray(ans) ? ans[0] : ans;
        target = targets.find((t) => t === a || (t !== 'player' && t.uid === a)) || targets[0];
      }
      attacker.rested = true;
      const ctx = (this.battle = { attacker, target, attackerOwner: pi, blocked: false, blockerBans: [] });
      try {
        await this.resolveAttack(pi, opp, attacker, ctx);
      } finally {
        // "During this battle" changes end with the battle, however it ends.
        for (const p of this.players) for (const c of p.field) c.tempMods = c.tempMods.filter((m) => m.duration !== 'battle');
        this.battle = null;
        this.holdAnim = false;
        if (this.onBattleUI) this.onBattleUI({ type: 'end' }); // clear the arrow (not awaited: nothing to wait for)
      }
    }
    async resolveAttack(pi, opp, attacker, ctx) {
      const target = ctx.target;
      this.log(this.name(attacker) + ' (' + this.attackOf(attacker) + ') attacks ' +
        (target === 'player' ? this.players[opp].name : this.name(target) + ' (' + this.counterOf(target) + ')') + '.');
      await this.battleUI({ type: 'declare', attacker: attacker.uid, target: target === 'player' ? 'player' : target.uid });
      // [When Attacking] effects. A script may add ctx.blockerBans (functions: Dinosaur -> true if it can't use Blocker).
      const sa = script(attacker.def);
      const wa = sa && (sa.whenAttacking || sa.onAttack);
      if (wa) { this.log('[When Attacking] ' + this.name(attacker)); await wa(this, attacker, ctx); await this.checkZero(); await this.flushTriggers(); }

      // Defender's responses: Blocker first, then "On Opponent's Attack" Events (confirmed by user, ST01 review).
      if (attacker.zone === 'field') {
        const blockers = this.players[opp].field.filter((d) => d !== ctx.target && !d.rested && this.hasKeyword(d, 'Blocker') &&
          !ctx.blockerBans.some((ban) => ban(d)));
        if (blockers.length) {
          const b = await this.pickOne(opp, 'Use Blocker? Choose a Dinosaur to rest and redirect the attack to it', blockers, true);
          if (b) {
            b.rested = true; ctx.target = b; ctx.blocked = true; this.log(this.name(b) + ' blocks! The attack is redirected.');
            await this.battleUI({ type: 'block', attacker: attacker.uid, target: b.uid });
            const sb = script(b.def);
            if (sb && sb.whenBlocking) { this.log('[When Blocking] ' + this.name(b)); await sb.whenBlocking(this, b, ctx); await this.checkZero(); await this.flushTriggers(); }
          }
        }
      }
      while (attacker.zone === 'field' && this.winner === undefined) {
        const opts = this.attackResponses(opp, ctx);
        if (!opts.length) break;
        const ans = await this.ask(opp, { kind: 'attackResponse', prompt: 'Respond to the attack?', options: [...opts, { type: 'pass', label: 'No response' }], battle: ctx });
        const act = ans && opts.find((o) => o === ans || (o.card && ans.card === o.card));
        if (!act) break;
        if (act.type === 'fieldResponse') await this.useFieldResponse(opp, act.card, ctx);
        else await this.playEvent(opp, act.card, 'attack');
      }

      // Resolve the battle.
      if (attacker.zone !== 'field') { this.log('The attacker left the Field; the attack ends.'); return; }
      if (ctx.target === 'player') {
        await this.damage(opp, 0, {
          total: () => this.attackOf(attacker),
          stillValid: () => attacker.zone === 'field',
        });
      } else {
        const d = ctx.target;
        if (d.zone !== 'field') { this.log('The target left the Field; the attack ends.'); return; }
        // "When the battle starts" effects (Lycaenops: applied before Attack vs Counter is compared; user ruling, BS01 purple).
        for (const [c, other] of [[attacker, d], [d, attacker]]) {
          const s = script(c.def);
          if (s && s.battleStart && c.zone === 'field' && other.zone === 'field') { await s.battleStart(this, c, other, ctx); await this.checkZero(); }
        }
        await this.flushTriggers();
        if (attacker.zone !== 'field' || d.zone !== 'field') { this.log('A battling Dinosaur left the Field; there is no battle.'); return; }
        const a = this.attackOf(attacker), cv = this.counterOf(d);
        this.log('Battle: ' + this.name(attacker) + ' Attack ' + a + ' vs ' + this.name(d) + ' Counter ' + cv + '.');
        // "When this Dinosaur battles ..." effects check their condition now and resolve after the battle
        // (they happen even if their own Dinosaur is defeated in the battle; user ruling, BS01).
        const afterEffects = [];
        for (const [c, other] of [[attacker, d], [d, attacker]]) {
          const s = script(c.def);
          if (s && s.atBattle) { const f = s.atBattle(this, c, other, ctx); if (f) afterEffects.push({ card: c, fn: f }); }
        }
        // Battle scene (interface): the cards ram each other; card moves wait until the result has been shown.
        await this.flushAnim();
        await this.battleUI({ type: 'clash', attacker: attacker.uid, defender: d.uid, a, cv });
        this.holdAnim = true;
        // Remember who has Critical now: a Critical Dinosaur defeated in this battle can still use it.
        const critical = new Set([attacker, d].filter((c) => this.hasKeyword(c, 'Critical')));
        const ds = script(d.def);
        const survives = a >= cv && ds && ds.survivesBattle && ds.survivesBattle(this, d);
        try {
          if (survives) this.log(this.name(d) + ' is not defeated in battle.');
          else if (a >= cv) await this.defeat(d, 'battle');
        } finally { this.holdAnim = false; }
        await this.battleUI({ type: 'result', attacker: attacker.uid, defender: d.uid, result: a >= cv && !survives ? 'defeated' : 'guarded' });
        if (survives) {
          // (logged above)
        } else if (a >= cv) {
          // "When this Dinosaur defeats an opposing Dinosaur" (Tylosaurus).
          const sa2 = script(attacker.def);
          if (sa2 && sa2.defeatsInBattle && attacker.zone === 'field') { await sa2.defeatsInBattle(this, attacker, d); await this.checkZero(); }
          if (this.hasKeyword(attacker, 'Pierce') && a - cv > 0) {
            this.log('Pierce: ' + (a - cv) + ' excess damage.');
            await this.damage(opp, a - cv);
          }
        } else this.log('The attack is not strong enough. Nothing happens.');
        // Critical (after Pierce, FAQ 48): its owner may defeat both Dinosaurs. Works whether the Critical
        // Dinosaur attacked or was attacked, and even if it was itself just defeated in the battle
        // (user ruling, Dec 1, 2026, replacing "both must still be on the Field"). The other Dinosaur
        // must still be on the Field.
        for (const [c, other] of [[attacker, d], [d, attacker]]) {
          if (!critical.has(c) || other.zone !== 'field') continue;
          const gone = c.zone !== 'field';
          const q = gone ? 'Critical: ' + this.name(c) + ' was defeated. Defeat ' + this.name(other) + ' too?'
            : 'Critical: defeat both ' + this.name(c) + ' and ' + this.name(other) + '?';
          if (await this.yesNo(c.owner, q, c)) {
            this.log('Critical!');
            await this.battleUI({ type: 'result', attacker: attacker.uid, defender: d.uid, result: 'traded' });
            await this.defeat(other, 'effect');
            if (c.zone === 'field') await this.defeat(c, 'effect');
          }
        }
        await this.flushTriggers();
        for (const e of afterEffects) { await e.fn(); await this.checkZero(); await this.flushTriggers(); }
        for (const c of [attacker, d]) {
          const s = script(c.def);
          if (s && s.afterBattle && c.zone === 'field') { await s.afterBattle(this, c, ctx); await this.checkZero(); await this.flushTriggers(); }
        }
      }
      await this.checkZero();
      await this.flushTriggers();
    }
    attackResponses(pi, ctx) {
      const out = [];
      for (const c of this.players[pi].hand) {
        if (c.def.type !== 'event' || !this.hasTiming(c, "On Opponent's Attack")) continue;
        if (!this.canPayCard(pi, c.def)) continue;
        const s = script(c.def);
        if (s && s.onOpponentsAttack && s.onOpponentsAttack.canUse && !s.onOpponentsAttack.canUse(this, c, pi, ctx)) continue;
        out.push({ type: 'playEvent', card: c, label: 'Play ' + this.name(c) });
      }
      // "On Opponent's Attack" abilities of Dinosaurs on the Field (e.g. Chasmosaurus) and of the Character
      // (e.g. Tim Murphy): once per attack per card (user ruling, BS01 green). Script: onOpponentsAttack {label, canUse, cost, run}.
      ctx.usedResponses = ctx.usedResponses || [];
      for (const c of [...this.players[pi].field, ...this.players[pi].character]) {
        const s = script(c.def), r = s && s.onOpponentsAttack;
        if (!r || ctx.usedResponses.includes(c)) continue;
        if (r.canUse && !r.canUse(this, c, pi, ctx)) continue;
        out.push({ type: 'fieldResponse', card: c, label: r.label || 'Use ' + this.name(c) });
      }
      return out;
    }
    async useFieldResponse(pi, c, ctx) {
      const r = script(c.def).onOpponentsAttack;
      ctx.usedResponses.push(c);
      if (r.cost && !(await r.cost(this, c, pi, ctx))) return;
      this.log("[On Opponent's Attack] " + this.name(c));
      await r.run(this, c, pi, ctx);
      await this.checkZero();
      await this.flushTriggers();
    }

    // ----- game flow -----
    async run() {
      try {
        await this.setup();
        while (true) {
          await this.playTurn();
          if (this.turn >= this.maxTurns) { this.winner = null; this.endReason = 'turn limit'; break; }
          this.active = this.opp(this.active);
        }
      } catch (e) {
        if (!(e instanceof GameOver)) throw e;
      }
      await this.flushAnim(); // show the final moves before the result
      this.update();
      return { winner: this.winner, reason: this.endReason, turns: this.turn };
    }
    async setup() {
      for (const p of this.players) this.shuffle(p.deck);
      // The opening shuffle is shown after the egg toss, just before the cards are dealt.
      const openingShuffles = this.animQueue.splice(0);
      const coin = this.rand() < 0.5 ? 0 : 1;
      // Interface hooks (the egg toss screen): show who won before the winner chooses, then show the choice.
      // They never change the game or its random numbers.
      if (this.onToss) await this.onToss(coin);
      const goFirst = await this.ask(coin, { kind: 'goFirst', prompt: 'You won the coin toss. Go first?' });
      this.first = goFirst === false ? this.opp(coin) : coin;
      if (this.onTurnOrder) await this.onTurnOrder(this.first, coin);
      this.animQueue.push(...openingShuffles);
      this.active = this.first;
      this.log(this.players[coin].name + ' wins the toss; ' + this.players[this.first].name + ' goes first.');
      // Second player starts with the 2 Area Markers in their Area Card Zone (FAQ 27).
      // The first player never uses Area Markers: theirs are set aside (removed from the game) so they can't be
      // chosen in the Area Phase (user ruling, Nov 24, 2026).
      const second = this.players[this.opp(this.first)], firstP = this.players[this.first];
      for (const m of second.areaDeck.filter((a) => a.def.isMarker)) this.move(m, 'areaZone');
      for (const m of firstP.areaDeck.filter((a) => a.def.isMarker)) this.move(m, 'removed');
      this.log(second.name + ' places 2 Area Markers in their Area Card Zone; ' + firstP.name + "'s Area Markers are set aside.");
      for (const p of this.players) await this.drawOpening(p.idx);
      for (const pi of [this.first, this.opp(this.first)]) {
        if (await this.ask(pi, { kind: 'mulligan', prompt: 'Mulligan (shuffle your hand back and draw 5)?' })) {
          const p = this.players[pi];
          for (const c of p.hand.slice()) this.move(c, 'deck');
          this.shuffle(p.deck);
          await this.drawOpening(pi);
          this.log(p.name + ' mulligans.');
        }
      }
    }
    async drawOpening(pi) {
      const p = this.players[pi];
      for (let i = 0; i < 5; i++) this.move(p.deck[0], 'hand');
    }
    async playTurn() {
      this.turn++;
      const pi = this.active, p = this.players[pi];
      this.log('=== ' + p.name + "'s turn ===");
      for (const q of this.players) for (const z of ['field', 'character', 'continuous']) for (const c of q[z]) c.usedOPT = {};
      p.markerUsedThisTurn = false;
      for (const q of this.players) q.discardedThisTurn = 0;
      // Refresh
      this.phase = 'refresh';
      for (const c of [...p.field, ...p.areaZone]) {
        if (c.skipNextRefresh) {
          c.skipNextRefresh = false;
          if (c.rested) { this.log(this.name(c) + ' does not stand this Refresh Phase.'); continue; }
        }
        c.rested = false;
      }
      // Draw (first player skips their first draw)
      this.phase = 'draw';
      if (!(pi === this.first && this.turn === 1)) await this.draw(pi, 1);
      // Area
      this.phase = 'area';
      if (p.areaDeck.length) {
        const options = p.areaDeck.slice();
        const a = await this.pickOne(pi, 'Area Phase: choose a card from your Area Deck', options, false);
        this.move(a, 'areaZone');
        this.log(p.name + ' puts ' + (a.def.isMarker ? 'an Area Marker' : 'a ' + a.def.color + ' Area') + ' into the Area Card Zone.');
      }
      // Main
      this.phase = 'main';
      await this.finishTurn(pi);
    }
    // The rest of a turn from inside the Main Phase: more Main Phase actions, then the End Phase.
    // (Also used by the Hard AI to play out a turn on a look-ahead copy.)
    async finishTurn(pi) {
      let guard = 0;
      while (guard++ < 200) {
        const acts = this.mainActions(pi);
        const ans = await this.ask(pi, { kind: 'mainAction', prompt: 'Main Phase', options: acts });
        const act = acts.find((a) => a === ans) || acts.find((a) => ans && a.type === ans.type && a.card === ans.card && a.index === ans.index);
        if (!act || act.type === 'endMain') break;
        await this.doMainAction(pi, act);
      }
      this.phase = 'end';
      await this.endPhase(pi);
    }
    async doMainAction(pi, act) {
      if (act.type === 'playDinosaur') await this.playDinosaur(pi, act.card);
      else if (act.type === 'playEvent') await this.playEvent(pi, act.card, 'main');
      else if (act.type === 'playCharacter') await this.playCharacter(pi, act.card);
      else if (act.type === 'attack') await this.attack(pi, act.card);
      else if (act.type === 'activate') await this.useAbility(act);
    }
    async endPhase(pi) {
      // 1. End-of-turn effects: turn player first, then opponent (FAQ 8, 25).
      let guard = 0;
      while (guard++ < 20) {
        const acts = this.activatedAbilities(pi, 'end');
        if (!acts.length) break;
        const ans = await this.ask(pi, { kind: 'mainAction', prompt: 'End of turn effects', options: [...acts, { type: 'endMain', label: 'Done' }] });
        const act = acts.find((a) => a === ans || (ans && a.card === ans.card && a.index === ans.index));
        if (!act) break;
        if (!(await this.useAbility(act))) break;
      }
      // Mandatory end-of-turn effects (no "you may", e.g. Orodromeus) still resolve if the player didn't pick them.
      for (const act of this.activatedAbilities(pi, 'end')) if (act.ability.mandatory) await this.useAbility(act);
      // 2. "During this turn" effects expire together.
      for (const q of this.players) for (const c of q.field) { c.tempMods = []; c.turnGrants = []; }
      await this.checkZero();
    }
  }
  JP.Game = Game;
})();
