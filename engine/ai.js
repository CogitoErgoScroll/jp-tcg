// GreedyAI — a simple opponent that plays legally and makes sensible greedy choices:
// develops its board with the biggest Dinosaur it can afford, uses removal when there is a target,
// attacks Dinosaurs it can defeat, otherwise attacks the player, and defends with Blocker / Events
// when that changes the outcome. (Plan step 4 will make it smarter; this is the starter-deck version.)
(function () {
  'use strict';
  const JP = window.JP;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const value = (g, c) => g.costOf(c) * 2 + g.attackOf(c) + g.counterOf(c) / 2;
  const by = (arr, f) => arr.slice().sort((a, b) => f(b) - f(a)); // descending
  const no = (c) => c && c.def && c.def.cardNo;

  class GreedyAI {
    constructor(opts) { this.delay = (opts && opts.delay != null) ? opts.delay : 500; }
    async choose(g, pi, req) {
      if (this.delay) await sleep(req.kind === 'mainAction' || req.kind === 'attackResponse' ? this.delay : this.delay / 2);
      return this.decide(g, pi, req);
    }

    decide(g, pi, req) {
      switch (req.kind) {
        case 'goFirst': return true;
        case 'mulligan': return !g.players[pi].hand.some((c) => c.def.type === 'dinosaur' && c.def.cost <= 3);
        case 'payment': return req.suggested;
        case 'yesno': return this.yesNo(g, pi, req);
        case 'pick': return this.pick(g, pi, req);
        case 'mainAction': return this.mainAction(g, pi, req.options);
        case 'attackResponse': return this.respond(g, pi, req);
      }
      return JP.defaultAnswer(req);
    }

    // ---------- helpers ----------
    opp(g, pi) { return g.players[g.opp(pi)]; }
    readyAttackers(g, pi) { return g.players[pi].field.filter((c) => g.canAttackNow(c)); }
    // Best Dinosaur this attacker can defeat, if any.
    bestKill(g, attacker) {
      // A Critical Dinosaur takes the attacker down with it, so only kill one worth at least as much.
      const kills = g.attackTargets(attacker).filter((t) => t !== 'player' && g.attackOf(attacker) >= g.counterOf(t) &&
        !(g.hasKeyword(t, 'Critical') && value(g, t) < value(g, attacker)));
      return by(kills, (t) => value(g, t))[0] || null;
    }
    bestTarget(g, attacker, targets) {
      const kill = this.bestKill(g, attacker);
      if (kill && targets.includes(kill)) return kill;
      if (targets.includes('player')) return 'player';
      // Critical: worth trading into a bigger Dinosaur.
      if (g.hasKeyword(attacker, 'Critical')) {
        const big = by(targets.filter((t) => t !== 'player'), (t) => value(g, t))[0];
        if (big && value(g, big) > value(g, attacker)) return big;
      }
      return targets[0];
    }
    // Would +n Attack on some ready attacker let it defeat a rested opposing Dinosaur it can't beat now?
    buffEnables(g, pi, n, filter) {
      for (const a of this.readyAttackers(g, pi)) {
        if (filter && !filter(a)) continue;
        for (const t of g.attackTargets(a)) {
          if (t === 'player') continue;
          const at = g.attackOf(a), ct = g.counterOf(t);
          if (at < ct && at + n >= ct) return true;
        }
      }
      return false;
    }
    spareAreas(g, pi) { return g.standingAreas(pi).length + g.usableMarkers(pi).length; }

    // ---------- Main Phase ----------
    mainAction(g, pi, opts) {
      const end = opts.find((o) => o.type === 'endMain');
      if (opts.every((o) => o.type === 'endMain' || o.type === 'endEffect')) {
        // End-of-turn window (Dr. Sarah Harding): use it if it stands a useful Dinosaur.
        const harding = opts.find((o) => o.type === 'endEffect' && no(o.card) === 'ST01-022');
        if (harding && g.players[pi].field.some((d) => d.rested && d.def.color === 'green' && g.attackOf(d) >= 4)) return harding;
        const troodon = opts.find((o) => o.type === 'endEffect' && no(o.card) === 'BS01-016');
        if (troodon && g.level(pi) <= 1 && g.players[pi].damageUp.length <= 3) return troodon; // stand as a Blocker-bait for 1 damage
        const oro = opts.find((o) => o.type === 'endEffect' && no(o.card) === 'BS01-035');
        if (oro) return oro;
        const mus = opts.find((o) => o.type === 'endEffect' && no(o.card) === 'EX01-018');
        if (mus) return mus;
        const ccc = opts.find((o) => o.type === 'endEffect' && no(o.card) === 'BS01-086'); // Central Control Computer
        if (ccc && g.players[pi].hand.length <= 2) return ccc;

        return end;
      }
      const p = g.players[pi], o = this.opp(g, pi);
      const of = (t) => opts.filter((a) => a.type === t);

      // 1. Abilities that open up plays (before spending Areas).
      for (const a of of('activate')) {
        const n = no(a.card);
        // Gate (-2 Cost): only when a "1 or less Cost" removal in hand (Ceratosaurus) can then reach a Cost 2-3 Dinosaur.
        if (n === 'ST02-014' && p.hand.some((h) => no(h) === 'ST02-004' && g.canPayCard(pi, h.def)) &&
          o.field.some((d) => g.costOf(d) >= 2 && g.costOf(d) <= 3)) return a;
        if (n === 'BS01-089') return a; // Crashed Private Jet (only offered with a 2-or-less-Cost target)
        if (n === 'BS01-095' && p.field.length < 5) return a; // Dennis Nedry: free <Venom> Dinosaur
        if (n === 'BS01-075' && p.hand.length >= 2) return a; // Elasmosaurus: bounce a 1-Cost Dinosaur
        if (n === 'BS01-096' && p.damageUp.length >= 3 && p.field.some((d) => d.def.color === 'blue' && d.rested && (d.def.cost || 0) <= 3)) return a; // John Arnold
        if (n === 'ST01-019' && (o.field.some((d) => !d.rested && g.costOf(d) <= 3) ||
          (p.field.length < 5 && p.hand.some((h) => h.def.type === 'dinosaur' && h.def.cost <= 4 && h.def.cost >= 3)))) return a;
      }

      // 2. Develop: biggest affordable Dinosaur.
      const dinos = by(of('playDinosaur'), (a) => a.card.def.cost * 10 + (a.card.def.attack || 0));
      for (const a of dinos) {
        if (p.field.length < 5) return a;
        const worst = by(p.field, (d) => -value(g, d))[0];
        if (value(g, a.card) > value(g, worst) + 3) return a;
      }

      // 3. Removal and enabling Events.
      for (const a of of('playEvent')) {
        const n = no(a.card);
        const has = (f) => o.field.some(f);
        if (n === 'ST01-016' && has((d) => g.attackOf(d) <= 3)) return a;
        if (n === 'ST02-018' && has((d) => g.costOf(d) <= 4 && g.costOf(d) >= 3)) return a;
        if (n === 'ST01-018' && has((d) => !d.rested && g.costOf(d) <= 4) && this.readyAttackers(g, pi).length) return a;
        if (n === 'ST02-016' && this.readyAttackers(g, pi).some((at) => o.field.some((d) => d.rested && g.costOf(d) <= 6 && g.attackOf(at) < g.counterOf(d) && g.attackOf(at) >= g.counterOf(d) - 2))) return a;
        if (n === 'ST01-015' && this.buffEnables(g, pi, 1)) return a;
        if (n === 'BS01-085' && has((d) => d.rested && (g.counterOf(d) <= 3 || this.readyAttackers(g, pi).some((at) => g.attackOf(at) >= g.counterOf(d) - 3)))) return a;
        if (n === 'BS01-087' && has((d) => g.costOf(d) <= 1)) return a;
        if (n === 'EX01-048' && o.discardedThisTurn > 0 && has((d) => g.costOf(d) <= 2)) return a; // Missing Goat
        if (n === 'EX01-043' &&this.buffEnables(g, pi, 1, (x) => g.attackOf(x) <= 2)) return a; // Tour Vehicle
        if (n === 'BS01-088' && has((d) => g.counterOf(d) <= 1 || (d.rested && this.readyAttackers(g, pi).some((at) => g.attackOf(at) === g.counterOf(d) - 1)))) return a;
        if (n === 'BS01-084' &&has((d) => d.rested && g.hasKeyword(d, 'Aerial') && g.costOf(d) <= 5)) return a;
        if (g.isContinuous(a.card) && !p.continuous.length) return a;
      }

      // 4. Character, if none in play.
      if (!p.character.length) {
        const ch = by(of('playCharacter'), (a) => a.card.def.cost)[0];
        if (ch) return ch;
      }

      // 5. Abilities that help the attack step.
      for (const a of of('activate')) {
        const n = no(a.card);
        if (n === 'ST01-020' && p.field.some((d) => d.def.color === 'red' && d.enteredTurn === g.turn &&
          !g.hasKeyword(d, 'Assault') && !g.hasKeyword(d, 'Rush') && o.field.some((t) => t.rested && g.attackOf(d) >= g.counterOf(t)))) return a;
        if (n === 'ST01-006' && this.buffEnables(g, pi, 1, (x) => x.def.color === 'red' && x !== a.card)) return a;
        if (n === 'BS01-083' && this.buffEnables(g, pi, 1)) return a;
        if (n === 'EX01-007' && this.buffEnables(g, pi, 1, (x) => x !== a.card)) return a; // Charonosaurus
        if (n === 'ST02-022' && p.hand.length <= 1) return a;
        // Rest a cheap opposing Dinosaur so a ready attacker can defeat it.
        if (n === 'BS01-031' && this.readyAttackers(g, pi).some((at) => o.field.some((d) => !d.rested && g.costOf(d) <= 1 && g.attackOf(at) >= g.counterOf(d)))) return a;
        // Rest the opponent's Areas before attacking, so they can't pay for Events.
        if (n === 'BS01-038' && o.hand.length && this.readyAttackers(g, pi).some((at) => at !== a.card)) return a;
        // Dr. Gerald Harding: replay a 2-Cost Dinosaur's On Play, or upgrade into a 3-Cost GREEN Dinosaur.
        if (n === 'BS01-094' && p.hand.some((h) => h.def.type === 'dinosaur' && h.def.color === 'green' && h.def.cost === 3)) return a;
      }

      // 6. Attacks: kills first, then the player.
      const atks = of('attack');
      const kill = atks.find((a) => this.bestKill(g, a.card));
      if (kill) return kill;
      const face = atks.find((a) => g.attackTargets(a.card).includes('player'));
      if (face) return face;
      const crit = atks.find((a) => g.hasKeyword(a.card, 'Critical') && g.attackTargets(a.card).some((t) => t !== 'player' && value(g, t) > value(g, a.card)));
      if (crit) return crit;

      // 7. Leftover Areas: disruption and filtering.
      for (const a of of('activate')) {
        const n = no(a.card);
        if (n === 'ST02-021' && o.hand.length) return a;
      }
      for (const a of of('playEvent')) if (no(a.card) === 'ST02-017' && this.spareAreas(g, pi) >= 2) return a;
      return end;
    }

    // ---------- defending ----------
    respond(g, pi, req) {
      const b = req.battle, pass = req.options.find((o) => o.type === 'pass');
      if (!b) return pass;
      const att = b.attacker, a = g.attackOf(att);
      const evs = req.options.filter((o) => o.type === 'playEvent');
      const plusCounter = evs.find((o) => ['ST01-017', 'ST02-019'].includes(no(o.card)));
      const minusAttack = evs.find((o) => ['ST01-014', 'ST02-015'].includes(no(o.card)));
      const helmet = g.level(pi) <= 2 ? evs.find((o) => no(o.card) === 'BS01-082') : null; // +3 Counter for 1 damage
      if (b.target !== 'player') {
        const c = g.counterOf(b.target);
        if (a < c) return pass;
        const chasmo = req.options.find((o) => o.type === 'fieldResponse' && o.card === b.target && no(o.card) === 'BS01-036');
        if (chasmo && a < c + 1) return chasmo;
        const tim = req.options.find((o) => o.type === 'fieldResponse' && no(o.card) === 'EX01-051');
        if (tim && a < c + 1 && value(g, b.target) >= 6) return tim;
        const cage = evs.find((o) => no(o.card) === 'EX01-044');
        if (cage && g.attackOf(b.target) <= 3 && a < c + 2) return cage;
        if (plusCounter && a < c + 1) return plusCounter;
        if (minusAttack && a - 1 < c) return minusAttack;
        if (helmet && a < c + 3 && value(g, b.target) >= 6) return helmet;
        return pass;
      }
      if (minusAttack && a >= 3) return minusAttack;
      return pass;
    }

    // ---------- yes / no ----------
    yesNo(g, pi, req) {
      const n = no(req.source), o = this.opp(g, pi), p = g.players[pi];
      if (/^Use Excavate/.test(req.prompt)) return n !== 'BS01-087' || (p.hand.length <= 2 && o.field.length > 0); // Biohazard discards your hand
      if (n === 'EX02-002') return g.level(pi) <= 1 && p.damageUp.length <= 2; // Rampage 2: only while far from losing
      if (n === 'EX01-014') return g.standingAreas(pi).length >= 2; // Cyclops: pay with spare Areas only
      if (n === 'EX01-022') return o.field.some((d) => g.counterOf(d) <= 2); // T. rex [BULL]: -2 Counter only if it defeats
      if (n === 'EX01-025') return p.field.some((x) => no(x) === 'EX01-029') && o.field.some((d) => g.costOf(d) <= 2); // Deltadromeus -> Daspletosaurus
      if (n === 'BS01-047') return false; // Utahraptor: -1 Cost no longer defeats; not worth an Area for this simple AI
      // Optional self-damage: only while it can't cost the game soon.
      if (/take \d+ damage/i.test(req.prompt)) return g.level(pi) <= 2 && !(g.level(pi) === 2 && p.damageUp.length >= 3);
      if (n === 'ST01-002') return this.spareAreas(g, pi) >= 1 && o.field.some((t) => t.rested && 4 >= g.counterOf(t));
      if (n === 'ST01-004') return this.spareAreas(g, pi) >= 1;
      if (n === 'ST02-001') return p.hand.length >= 1 && o.field.some((d) => g.costOf(d) <= 3);
      if (/discard 1 card to/.test(req.prompt)) return p.hand.length >= 2; // keep the last card
      if (n === 'BS01-074') return p.hand.length >= 4; // Kronosaurus: discard 2, draw 2 (only with spare cards)
      if (/discard 2 cards to/.test(req.prompt)) return false; // Ornithomimus, Barasuchus: card disadvantage
      if (n === 'BS01-076') return false; // Avimimus: putting it back on the deck replaces a fresh draw
      if (/^Critical/.test(req.prompt)) {
        const b = g.battle; if (!b) return false;
        const mine = b.attacker.owner === pi ? b.attacker : b.target, theirs = mine === b.attacker ? b.target : b.attacker;
        if (theirs === 'player') return false;
        if (mine.zone !== 'field') return true; // already defeated: taking theirs with it is free
        return value(g, theirs) >= value(g, mine);
      }
      return true;
    }

    // ---------- picking ----------
    pick(g, pi, req) {
      const opts = req.options, P = req.prompt || '';
      const take = (list) => list.slice(0, Math.max(req.min, Math.min(req.max, list.length)));
      if (/^Choose the target of/.test(P)) return [this.bestTarget(g, req.source, opts)];
      if (/^Area Phase/.test(P)) return [this.pickArea(g, pi, opts)];
      if (/^Level Up/.test(P)) return [opts[0]];
      if (/Field is full/.test(P)) return [by(opts, (d) => -value(g, d))[0]];
      if (/^Use Blocker/.test(P)) {
        const b = g.battle; if (!b) return [];
        const a = g.attackOf(b.attacker);
        // The attacked Dinosaur survives on its own (its Counter beats the Attack): never block — a block only
        // risks or rests the Blocker for nothing. (Found from a user's game log, Nov 30, 2026: the Hard AI,
        // which predicts your blocks with these rules, kept attacking a high-Counter Dinosaur expecting a chump
        // block that a sensible player never makes.)
        if (b.target !== 'player' && g.counterOf(b.target) > a) return [];
        const survivor = by(opts.filter((d) => g.counterOf(d) > a), (d) => -value(g, d))[0];
        if (survivor) return [survivor];
        if (b.target !== 'player') {
          // Chump-block only to save something more valuable.
          const cheap = by(opts, (d) => -value(g, d))[0];
          if (value(g, cheap) < value(g, b.target)) return [cheap];
          return [];
        }
        // Attacked directly: chump with the cheapest Blocker once damage starts to matter.
        if (g.level(pi) >= 2 && a >= 3) return [by(opts, (d) => -value(g, d))[0]];
        return [];
      }
      if (/discard/i.test(P)) return take(by(opts, (c) => -((c.def.cost || 0) + (c.def.attack || 0))));
      if (/put these cards in order/.test(P)) return opts.slice();
      // Resting your own Dinosaurs as a cost: the cheapest ones (Chasmosaurus: the attacked Dinosaur itself costs nothing extra).
      if (/^Tropeognathus: return/.test(P)) {
        // Return our cheapest other Dinosaur only if it's worth less than the best opposing 2-Cost target.
        const best = by(g.players[g.opp(pi)].field.filter((d) => g.costOf(d) <= 2), (d) => value(g, d))[0];
        const cheap = by(opts.filter((d) => d !== req.source), (d) => -value(g, d))[0];
        return best && cheap && value(g, cheap) <= value(g, best) ? [cheap] : [];
      }
      if (/^Choose 1 of your BLUE Dinosaurs to return|^InGen Site B: choose/.test(P)) return [by(opts, (d) => -value(g, d))[0]];
      if (/^Choose 2 of your cards to rest/.test(P)) // Cyclops: Areas first, then a Marker, then the cheapest Dinosaurs
        return by(opts, (x) => (x.def.type === 'area' ? (x.def.isMarker ? 50 : 100) : -value(g, x))).slice(0, 2);
      if (/^(Parasaurolophus|Maiasaura): rest 1 other|^Chasmosaurus: choose 1|^Choose 2 of your Dinosaurs to rest/.test(P)) {
        const b = g.battle;
        if (b && opts.includes(b.target)) return [b.target];
        return take(by(opts, (d) => (d.enteredTurn === g.turn ? 100 : 0) - value(g, d)));
      }
      if (/^Play up to 1 Dinosaur/.test(P)) return take(by(opts, (c) => c.def.cost));

      const cards = opts.filter((o) => o !== 'player');
      const theirs = cards.filter((c) => c.owner !== pi);
      const mine = cards.filter((c) => c.owner === pi);
      if (theirs.length && !mine.length) {
        const b = g.battle;
        if (b && theirs.includes(b.attacker) && /Attack/.test(P)) return [b.attacker];
        if (/Cost this turn/.test(P)) {
          // Lowered Cost sets up "1 or less Cost" removal: pick the best Dinosaur that ends at Cost 1 or less.
          const n = /-2/.test(P) ? 2 : 1;
          const setUp = by(theirs.filter((d) => g.costOf(d) <= n + 1), (d) => value(g, d));
          if (setUp.length) return [setUp[0]];
        }
        return take(by(theirs, (d) => value(g, d)));
      }
      if (mine.length) {
        const b = g.battle;
        if (b && b.target !== 'player' && mine.includes(b.target) && /Counter/.test(P)) return [b.target];
        if (/Attack/.test(P)) {
          const ready = mine.filter((d) => g.canAttackNow(d));
          return take(by(ready.length ? ready : mine, (d) => g.attackOf(d)));
        }
        return take(by(mine, (d) => value(g, d)));
      }
      return take(opts);
    }

    // Area Phase: keep Area colors in line with the deck's color mix; never waste a Marker.
    pickArea(g, pi, opts) {
      const p = g.players[pi];
      const areas = opts.filter((a) => !a.def.isMarker);
      if (!areas.length) return opts[0];
      const weight = {};
      for (const c of [...p.deck, ...p.hand, ...p.field, ...p.trash]) weight[c.def.color] = (weight[c.def.color] || 0) + 1;
      // Prioritise the color needed by the hand's most expensive Dinosaur that we can't pay yet.
      const have = {};
      for (const a of p.areaZone) if (!a.def.isMarker) have[a.def.color] = (have[a.def.color] || 0) + 1;
      const needs = p.hand.filter((h) => h.def.colorCost && (have[h.def.color] || 0) < h.def.colorCost)
        .sort((x, y) => x.def.cost - y.def.cost);
      for (const h of needs) { const a = areas.find((x) => x.def.color === h.def.color); if (a) return a; }
      const total = Object.values(weight).reduce((s, v) => s + v, 0) || 1;
      const zone = Object.values(have).reduce((s, v) => s + v, 0) + 1;
      return by(areas, (a) => (weight[a.def.color] || 0) / total * zone - (have[a.def.color] || 0))[0];
    }
  }
  JP.GreedyAI = GreedyAI;
})();
