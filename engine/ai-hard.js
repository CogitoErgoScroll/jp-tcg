// HardAI — the "Hard" opponent. In its Main Phase it tries each legal move (and each attack target) on a private
// copy of the game, scores the result, and picks the best; then it looks again for the next move.
// Fair play (user decision): the copy hides everything a human couldn't see. The opponent's hand is replaced by
// random unseen cards, both decks are shuffled, and while trying a move it assumes the opponent may block with any
// standing Blocker but never uses Events from their (hidden) hand. Everything else (yes/no, targets, Area Phase)
// reuses GreedyAI's rules, plus a few defensive improvements.
(function () {
  'use strict';
  const JP = window.JP;
  const Game = JP.Game;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const no = (c) => c && c.def && c.def.cardNo;

  // How much a Dinosaur on the Field is worth to its owner.
  function value(g, c) {
    let v = g.costOf(c) * 1.2 + g.attackOf(c) * 1.1 + g.counterOf(c) * 0.7;
    if (g.hasKeyword(c, 'Blocker')) v += 1.5;
    if (g.hasKeyword(c, 'Aerial') || g.hasKeyword(c, 'Aquatic')) v += 1;
    if (g.hasKeyword(c, 'Pierce') || g.hasKeyword(c, 'Critical')) v += 0.8;
    return v;
  }
  // Progress toward losing: 20 = Damage Level 4.
  const dmg = (p) => p.damageDown.length * 5 + p.damageUp.length;
  // A point of damage matters more the closer that player is to losing.
  const dmgScore = (p) => { const d = dmg(p); return d * 2.4 + Math.max(0, d - 10) * 1.2 + Math.max(0, d - 15) * 2; };

  // Score a position from player pi's point of view (higher = better for pi).
  function evaluate(g, pi) {
    const me = g.players[pi], op = g.players[g.opp(pi)];
    let s = dmgScore(op) - dmgScore(me);
    for (const d of me.field) s += value(g, d);
    for (const d of op.field) s -= value(g, d);
    s += 1.6 * (me.hand.length - op.hand.length);
    s += 1.5 * (me.continuous.length - op.continuous.length) + 1.0 * (me.character.length - op.character.length);
    // Cards still to come: Characters waiting in the Character Deck have value, so don't burn them for nothing.
    s += 0.8 * (me.charDeck.length - op.charDeck.length);
    // Standing Areas let a player answer attacks with Events on the opponent's turn.
    s += 0.3 * (g.standingAreas(pi).length - g.standingAreas(g.opp(pi)).length);
    // Next turn the opponent's Dinosaurs all stand; mine that are rested now stay rested and can be attacked.
    const oppAttackers = op.field;
    for (const d of me.field) {
      if (!d.rested) continue;
      const killer = oppAttackers.some((a) => g.canReach(a, d) && g.attackOf(a, true) >= g.counterOf(d, true));
      if (killer) s -= 0.55 * value(g, d);
    }
    // Damage they could push at me next turn, after my standing Blockers each stop one attack.
    const blockers = me.field.filter((d) => !d.rested && g.hasKeyword(d, 'Blocker')).length;
    const swings = oppAttackers.map((a) => g.attackOf(a, true)).sort((x, y) => y - x).slice(blockers);
    const threat = swings.reduce((t, x) => t + x, 0);
    if (dmg(me) + threat >= 20) s -= 60; else s -= 0.35 * threat;
    return s;
  }

  // The opponent inside a look-ahead copy: blocks sensibly with what's on the table, never uses hidden Events.
  class SimOpponent extends JP.GreedyAI {
    constructor() { super({ delay: 0 }); }
    decide(g, pi, req) {
      switch (req.kind) {
        case 'yesno': return false;
        case 'attackResponse': return { type: 'pass' };
        case 'mainAction': return req.options.find((o) => o.type === 'endMain');
        case 'pick':
          if (/^Use Blocker/.test(req.prompt || '')) return this.pick(g, pi, req);
          return req.options.slice(0, req.min);
      }
      return super.decide(g, pi, req);
    }
  }
  // "Me" inside a look-ahead copy: GreedyAI choices, but attacks go at the target being tried.
  class SimSelf extends JP.GreedyAI {
    constructor(target) { super({ delay: 0 }); this.target = target; }
    pick(g, pi, req) {
      if (/^Choose the target of/.test(req.prompt || '') && this.target != null) {
        const t = req.options.find((o) => o === this.target);
        if (t) return [t];
      }
      return super.pick(g, pi, req);
    }
  }

  class HardAI extends JP.GreedyAI {
    constructor(opts) {
      super(opts);
      this.plannedTarget = null; this.simsRun = 0;
      this.playOut = !(opts && opts.playOut === false);
      // Tuned against the Easy AI (Nov 24, 2026): 24 tries looking 3 turns ahead won about 2 games in 3 with the
      // starter decks (65% over 120 games in every seat/deck combination; 80% on another 60-game sample) and
      // 63-68% with BS01/EX01 test decks. 4-6 tries did no better than Easy, because too few tries let lucky
      // copies make bad moves look good.
      this.tries = (opts && opts.tries) || (this.playOut ? 24 : 2);
      this.turnsAhead = (opts && opts.turnsAhead) || 3;
      this.quickWeight = opts && opts.quickWeight != null ? opts.quickWeight : 0.3;
      this.margin = opts && opts.margin != null ? opts.margin : 0.5;
      this.budgetMs = (opts && opts.budgetMs) || 2500;
      // Its own random numbers (seedable for repeatable tests).
      let s = (opts && opts.seed != null ? opts.seed : Math.floor(Math.random() * 2 ** 31)) >>> 0;
      this.rng = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    async choose(g, pi, req) {
      if (this.delay) await sleep(req.kind === 'mainAction' || req.kind === 'attackResponse' ? this.delay : this.delay / 2);
      if (req.kind === 'mainAction' && !req.options.every((o) => o.type === 'endMain' || o.type === 'endEffect')) return this.plan(g, pi, req.options);
      return this.decide(g, pi, req);
    }

    // Try a move on a fair copy of the game and return a score.
    // Quick mode: score the position right after the move. Play-out mode (default): after the move, finish this
    // turn with Easy-AI choices, then play the opponent's whole next turn (Easy AI, using random unseen cards as
    // their hand, so it can't know your real hand), and score that position.
    async trial(g, pi, act, target, seed) {
      const opp = g.opp(pi);
      const ctrls = []; ctrls[pi] = new SimSelf(null); ctrls[opp] = this.playOut ? new JP.GreedyAI({ delay: 0 }) : new SimOpponent();
      const sim = g.clone(ctrls, pi, seed);
      const m = (c) => Game.mapped(sim, c);
      if (target != null) ctrls[pi].target = target === 'player' ? 'player' : m(target);
      const a2 = Object.assign({}, act, { card: m(act.card) });
      this.simsRun++;
      const win = (e) => (e.winner === pi ? 1e6 : e.winner == null ? 0 : -1e6);
      let quick;
      try {
        await sim.doMainAction(pi, a2);
        await sim.flushTriggers();
        quick = evaluate(sim, pi);
        if (!this.playOut) return quick;
        ctrls[pi].target = null;
        if (act.type === 'endMain') { sim.phase = 'end'; await sim.endPhase(pi); } // ending now: no more actions
        else await sim.finishTurn(pi);
        // Play out further turns, alternating (1 = the opponent's next turn only).
        for (let k = 0; k < this.turnsAhead; k++) { sim.active = sim.opp(sim.active); await sim.playTurn(); }
      } catch (e) {
        if (e instanceof JP.GameOver) return quick !== undefined && e.winner !== pi ? quick * this.quickWeight + win(e) * (1 - this.quickWeight) : win(e);
        return -1e5; // a move that breaks the copy is never chosen
      }
      return this.quickWeight * quick + (1 - this.quickWeight) * evaluate(sim, pi);
    }

    async plan(g, pi, opts) {
      const end = opts.find((o) => o.type === 'endMain');
      const greedyPick = super.mainAction(g, pi, opts); // tie-breaker: what the Easy AI would do
      // Average a few tries per move, since copies scramble hidden cards differently.
      const tries = this.tries;
      // Every move is tried on the same set of shuffled copies (same seeds), so luck doesn't favor one move.
      const seeds = [];
      // The AI's own luck, never the game's: thinking must not change the game's shuffles (game logs replay exactly).
      for (let k = 0; k < tries; k++) seeds.push(Math.floor(this.rng() * 2 ** 31));
      // Ending the Main Phase is scored the same way as any other move; another move must beat it by a margin.
      let endScore = 0;
      for (let k = 0; k < tries; k++) endScore += await this.trial(g, pi, end, null, seeds[k]);
      let best = { act: end, target: null, score: endScore / tries + this.margin };
      // Time limit per decision, so a slow computer never stalls the game: moves not yet tried when time runs out
      // are skipped, except the Easy AI's own choice, which is always considered.
      const started = Date.now();
      const ordered = [greedyPick, ...opts.filter((a) => a !== greedyPick)];
      for (const act of ordered) {
        if (!act || act === end) continue;
        if (act !== greedyPick && Date.now() - started > this.budgetMs) break;
        const targets = act.type === 'attack' ? g.attackTargets(act.card) : [null];
        for (const t of targets) {
          let s = 0;
          for (let k = 0; k < tries; k++) s += await this.trial(g, pi, act, t, seeds[k]);
          s /= tries;
          if (act === greedyPick) s += 0.3;
          if (s > best.score) best = { act, target: t, score: s };
        }
      }
      this.plannedTarget = best.act && best.act.type === 'attack' ? best.target : null;
      return best.act;
    }

    pick(g, pi, req) {
      const P = req.prompt || '';
      if (/^Choose the target of/.test(P) && this.plannedTarget != null && req.options.includes(this.plannedTarget)) {
        const t = this.plannedTarget; this.plannedTarget = null; return [t];
      }
      // Blocking an attack on me that would finish me (or nearly): block even if the Blocker dies.
      if (/^Use Blocker/.test(P) && g.battle && g.battle.target === 'player') {
        const me = g.players[pi], a = g.attackOf(g.battle.attacker);
        if (dmg(me) + a >= 20 || (dmg(me) + a >= 15 && a >= 3)) {
          const sorted = req.options.slice().sort((x, y) => value(g, x) - value(g, y));
          const survivor = sorted.find((d) => g.counterOf(d) > a);
          return [survivor || sorted[0]];
        }
      }
      return super.pick(g, pi, req);
    }
  }

  JP.HardAI = HardAI;
  JP.HardAIinternals = { evaluate, value };
})();
