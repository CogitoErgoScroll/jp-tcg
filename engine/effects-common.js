// Helpers shared by the card effect scripts (engine/effects-*.js). Load after core.js, before the set files.
(function () {
  'use strict';
  const JP = window.JP;
  const fx = (JP.fx = {});

  fx.yours = (g, pi, f) => g.players[pi].field.filter((c) => !f || f(c));
  fx.theirs = (g, pi, f) => g.players[g.opp(pi)].field.filter((c) => !f || f(c));
  fx.trashSelf = (g, c) => { g.move(c, 'trash'); g.log(g.name(c) + ' is trashed (cost).'); return true; };

  // "Up to 1 of your opponent's Dinosaurs gets -N {attack}/{counter}/Cost during this turn."
  fx.oppMod = async (g, card, pi, stat, n, filter, label) => {
    const word = stat === 'attack' ? 'Attack' : stat === 'counter' ? 'Counter' : 'Cost';
    const t = await g.pickOne(pi, label || "Choose up to 1 of your opponent's Dinosaurs to get " + n + ' ' + word + ' this turn',
      fx.theirs(g, pi, filter), true, card);
    if (t) await g.modify(t, stat, n, card);
    return t;
  };
  fx.oppMinusAttack = (g, card, pi) => fx.oppMod(g, card, pi, 'attack', -1);

  // "Up to 1 of your Dinosaurs gets +N ... during this turn."
  fx.yourMod = async (g, card, pi, stat, n, filter, label) => {
    const word = stat === 'attack' ? 'Attack' : 'Counter';
    const t = await g.pickOne(pi, label || 'Choose up to 1 of your Dinosaurs to get +' + n + ' ' + word + ' this turn',
      fx.yours(g, pi, filter), true, card);
    if (t) await g.modify(t, stat, n, card);
    return t;
  };

  fx.defeatOppWithAttackAtMost = async (g, card, pi, n) => {
    const t = await g.pickOne(pi, "Defeat up to 1 of your opponent's Dinosaurs with " + n + ' or less Attack',
      fx.theirs(g, pi, (c) => g.attackOf(c) <= n), true, card);
    if (t) await g.defeat(t, 'effect');
  };
  fx.defeatOppWithCostAtMost = async (g, card, pi, n) => {
    const t = await g.pickOne(pi, "Defeat up to 1 of your opponent's Dinosaurs with " + n + ' or less Cost',
      fx.theirs(g, pi, (c) => g.costOf(c) <= n), true, card);
    if (t) await g.defeat(t, 'effect');
  };
  fx.restOppWithCostAtMost = async (g, card, pi, n, mandatory) => {
    const list = fx.theirs(g, pi, (c) => !c.rested && g.costOf(c) <= n);
    const t = await g.pickOne(pi, "Rest up to 1 of your opponent's Dinosaurs with " + n + ' or less Cost', list, !mandatory, card);
    if (t) await g.rest(t);
  };
  fx.bounceOppWithCostAtMost = async (g, card, pi, n) => {
    const t = await g.pickOne(pi, "Return up to 1 of your opponent's Dinosaurs with " + n + " or less Cost to its owner's hand",
      fx.theirs(g, pi, (c) => g.costOf(c) <= n), true, card);
    if (t) await g.bounce(t);
  };
  // Excavate on a Dinosaur: "You may discard N card(s): If you have M or more <COLOR> Areas, play this Dinosaur."
  // Played from the Damage Zone without paying its cost. Only offered when both the discard and the condition can be met.
  fx.excavatePlay = (discards, color, areas) => ({
    canUse: (g, c) => g.players[c.owner].hand.length >= discards && g.areaCount(c.owner, color) >= areas,
    run: async (g, c, pi) => {
      await g.discard(pi, discards, g.name(c) + ' Excavate: discard ' + discards + ' card(s)', c);
      if (g.areaCount(pi, color) >= areas) await g.enterField(pi, c, 'from the Damage Zone (Excavate)');
    },
  });
  // "Up to N of your Dinosaurs ..." with N > 1.
  fx.yourModMany = async (g, card, pi, stat, n, count, filter) => {
    const word = stat === 'attack' ? 'Attack' : 'Counter';
    const picks = await g.pick(pi, 'Choose up to ' + count + ' of your Dinosaurs to get +' + n + ' ' + word + ' this turn', fx.yours(g, pi, filter), 0, count, card);
    for (const t of picks) await g.modify(t, stat, n, card);
  };
  // "If you have N or more RED Dinosaurs with 2 or less Attack on your field" (counts the card itself; user ruling, BS01).
  fx.countRedSmall = (g, pi) => fx.yours(g, pi, (d) => d.def.color === 'red' && g.attackOf(d, true) <= 2).length;
  // Optional costs on Dinosaur effects ("You may <cost>: <effect>"): per user ruling (BS01 green), the offer is
  // skipped when the effect could do nothing. `useful` = can the effect do anything right now?
  // "You may discard N card(s): ..."
  fx.mayDiscard = async (g, card, pi, n, useful, prompt) => {
    if (!useful || g.players[pi].hand.length < n) return false;
    if (!(await g.yesNo(pi, prompt, card))) return false;
    await g.discard(pi, n, g.name(card) + ': discard ' + n + ' card(s)', card);
    return true;
  };
  // "You may rest 1 (other) Dinosaur you control: ..." — one optional pick doubles as the yes/no.
  fx.mayRestOwn = async (g, card, pi, useful, prompt, includeSelf) => {
    if (!useful) return false;
    const list = fx.yours(g, pi, (d) => !d.rested && (includeSelf || d !== card));
    const t = await g.pickOne(pi, prompt, list, true, card);
    if (!t) return false;
    await g.rest(t);
    return true;
  };
  // Standing opposing Dinosaurs with N or less Cost (targets for "rest up to 1 ...").
  fx.restableOpp = (g, pi, n) => fx.theirs(g, pi, (c) => !c.rested && g.costOf(c) <= n);
  // "Play up to 1 <COLOR> Dinosaur with N or less Cost from your hand" (free, like Mosquito in Amber).
  fx.playFromHand = async (g, card, pi, color, n) => {
    const hand = g.players[pi].hand.filter((d) => d.def.type === 'dinosaur' && (!color || d.def.color === color) && (d.def.cost || 0) <= n);
    const d = await g.pickOne(pi, 'Play up to 1 ' + (color ? color.toUpperCase() + ' ' : '') + 'Dinosaur with ' + n + ' or less Cost from your hand (free)', hand, true, card);
    if (d) await g.enterField(pi, d, 'with ' + g.name(card));
    return d;
  };
  // "Look at the top N cards of your deck and place all of them on the top or bottom of the deck in any order." (FAQ 46)
  fx.lookTopPlace = async (g, card, pi, n) => {
    const top = g.peekTop(pi, n);
    if (!top.length) return;
    const order = top.length > 1 ? await g.pick(pi, g.name(card) + ': put these cards in order (first = closest to the top)', top, top.length, top.length, card) : top;
    const toTop = await g.yesNo(pi, 'Place them on the TOP of your deck? (No = bottom)', card);
    g.reorderTop(pi, order, toTop ? 'top' : 'bottom');
    g.log(g.players[pi].name + ' looks at the top ' + top.length + ' card(s) and puts them on the ' + (toTop ? 'top' : 'bottom') + ' of the deck.');
  };
  // "Trash up to N of your face-up damage cards" (any of them, FAQ 2; Excavation Work may pick itself, FAQ 18).
  fx.trashFaceUpDamage = async (g, card, pi, n) => {
    const p = g.players[pi];
    const picks = await g.pick(pi, 'Trash up to ' + n + ' of your face-up damage cards', p.damageUp.slice(), 0, n, card);
    for (const d of picks) g.move(d, 'trash');
    if (picks.length) g.log(p.name + ' trashes ' + picks.length + ' face-up damage card(s).');
  };
  // "Your opponent discards N cards" — the opponent chooses which.
  fx.oppDiscards = async (g, card, pi, n) => {
    const opp = g.opp(pi);
    if (!g.players[opp].hand.length) { g.log(g.players[opp].name + ' has no cards to discard.'); return; }
    await g.discard(opp, n, g.name(card) + ': discard ' + n + ' card', card);
  };
})();
