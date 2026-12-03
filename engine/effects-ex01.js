// EX01 "Raptor Strike" (and the EX02-002 promo) — card effect scripts, keyed by card number.
// Batch 1: RED + GREEN (EX01-001 to 021, 043 to 046, 051) + EX02-002 (approved).
// Batch 2: PURPLE + BLUE (EX01-022 to 042, 047 to 050, 052) (approved).
// Keep the printed text in the comment above each script so it can be checked against the card.
(function () {
  'use strict';
  const JP = window.JP;
  const E = JP.effects;
  const { yours, theirs, trashSelf, oppMod, oppMinusAttack, yourMod, excavatePlay, restOppWithCostAtMost,
    mayRestOwn, restableOpp, playFromHand, mayDiscard, oppDiscards, defeatOppWithCostAtMost, bounceOppWithCostAtMost,
    lookTopPlace } = JP.fx;

  // Scripted but not yet approved by the user: shown as "Not playable yet" in the deck builder until approved
  // (user decision). Remove a card number from this list once its review is approved.
  JP.pendingReview = JP.pendingReview || new Set();
  const pending = (...nos) => nos.forEach((n) => JP.pendingReview.add(n));

  // "You may take N damage: ..." where the text adds "(Excavate effects do not trigger when you take damage this way.)"
  const takeDamageNoExcavate = async (g, c, pi, n, prompt) => {
    if (!(await g.yesNo(pi, prompt, c))) return false;
    await g.damage(pi, n, { excavate: false });
    return true;
  };
  // "If your Level is 2 or higher and you have 3 or more <COLOR> Areas" (EX01 Event Excavates).
  const levelAndAreas = (color) => (g, c) => g.level(c.owner) >= 2 && g.areaCount(c.owner, color) >= 3;

  // =================== RED ===================

  // EX01-001 M-Raptor
  // {On Play} Draw 1 card. Then, defeat up to 1 of your opponent's Dinosaurs with 4 or less Cost and 2 or less {attack}.
  E['EX01-001'] = {
    keywords: [],
    onPlay: async (g, c) => {
      await g.draw(c.owner, 1);
      const t = await g.pickOne(c.owner, "Defeat up to 1 of your opponent's Dinosaurs with 4 or less Cost and 2 or less Attack",
        theirs(g, c.owner, (d) => g.costOf(d) <= 4 && g.attackOf(d) <= 2), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // EX01-002 Velociraptor [Night]
  // {On Play} If you have another Dinosaur with 3 or more {attack} on your field, this Dinosaur gains {Rush}.
  E['EX01-002'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (yours(g, c.owner, (d) => d !== c && g.attackOf(d) >= 3).length) g.grant(c, 'Rush');
      else g.log('Velociraptor [Night]: no other Dinosaur with 3 or more Attack, no Rush.');
    },
  };

  // EX01-003 Spinosaurus [Jungle]
  // {On Play} You may take 1 damage: Up to 1 of your opponent's Dinosaurs gets -2 {counter} during this turn.
  // (Excavate effects do not trigger when you take damage this way.)
  E['EX01-003'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!theirs(g, pi).length) return;
      if (await takeDamageNoExcavate(g, c, pi, 1, 'Spinosaurus [Jungle]: take 1 damage (no Excavate) to give an opposing Dinosaur -2 Counter?'))
        await oppMod(g, c, pi, 'counter', -2);
    },
  };

  // EX01-004 Velociraptor [Pack]
  // If your opponent has 2 or more Dinosaurs with 4 or more {attack} on their field, this Dinosaur gets +1 {attack}.
  // Excavate: You may discard 1 card: If you have 2 or more RED Areas, play this Dinosaur.
  E['EX01-004'] = {
    keywords: ['Excavate'],
    static: (g, c, stat) => (stat === 'attack' && theirs(g, c.owner, (d) => g.attackOf(d, true) >= 4).length >= 2 ? 1 : 0),
    excavate: excavatePlay(1, 'red', 2),
  };

  // EX01-005 Rajasaurus
  // {Pierce}
  // {When Attacking} You may rest 1 of your Areas: This Dinosaur gets +1 {attack} during this turn.
  E['EX01-005'] = {
    keywords: ['Pierce'],
    whenAttacking: async (g, c) => {
      const pi = c.owner;
      if (!g.canRestAreas(pi, 1)) return;
      if (!(await g.yesNo(pi, 'Rajasaurus: rest 1 of your Areas for +1 Attack this turn?', c))) return;
      await g.restAreas(pi, 1, 'Rajasaurus');
      await g.modify(c, 'attack', 1, c);
    },
  };

  // EX01-006 Corythosaurus [Redwood]
  // {On Play} Defeat up to 1 of your opponent's Dinosaurs with 1 {attack}. (Exactly 1, as with Acrocanthosaurus.)
  E['EX01-006'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const t = await g.pickOne(c.owner, "Defeat up to 1 of your opponent's Dinosaurs with 1 Attack", theirs(g, c.owner, (d) => g.attackOf(d) === 1), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // EX01-007 Charonosaurus
  // {Activate:Main} You may trash this Dinosaur: Up to 1 of your Dinosaurs gets +1 {attack} during this turn.
  // Trashing it as a cost is not a defeat (no When Defeated).
  E['EX01-007'] = {
    keywords: [],
    activateMain: [{
      label: 'Charonosaurus: trash it so 1 of your Dinosaurs gets +1 Attack this turn',
      canUse: (g, c) => yours(g, c.owner, (d) => d !== c).length > 0,
      cost: (g, c) => trashSelf(g, c),
      run: (g, c) => yourMod(g, c, c.owner, 'attack', 1),
    }],
  };

  // EX01-008 Psittacosaurus [Aventura]
  // {When Defeated} You may discard 1 Dinosaur with 2 or less {attack} from your hand: Draw 2 cards.
  E['EX01-008'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const pi = c.owner, p = g.players[pi];
      const ok = p.hand.filter((h) => h.def.type === 'dinosaur' && (h.def.attack || 0) <= 2);
      if (!ok.length) return;
      if (!(await g.yesNo(pi, 'Psittacosaurus [Aventura]: discard a Dinosaur with 2 or less Attack to draw 2 cards?', c))) return;
      const d = await g.pickOne(pi, 'Choose a Dinosaur with 2 or less Attack to discard', ok, false, c);
      if (!d) return;
      g.move(d, 'trash'); g.log(p.name + ' discards ' + g.name(d) + '.'); g.noteDiscard(pi, 1);
      await g.draw(pi, 2);
    },
  };

  // EX01-009 Allosaurus [Ravage]
  // {On Play} You may take 1 damage: Deal 1 damage to your opponent. (Excavate effects do not trigger when you take
  // damage this way.) The opponent's damage is normal: their Excavate can trigger (user ruling).
  E['EX01-009'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (await takeDamageNoExcavate(g, c, pi, 1, 'Allosaurus [Ravage]: take 1 damage (no Excavate) to deal 1 damage to your opponent?'))
        await g.damage(g.opp(pi), 1);
    },
  };

  // EX01-010 Megalosaurus, EX01-011 Indosaurus — no effect.
  E['EX01-010'] = { keywords: [] };
  E['EX01-011'] = { keywords: [] };

  // =================== GREEN ===================

  // EX01-012 Baryonyx [Snapper]
  // {Blocker}
  // {When Attacking/When Blocking} If your opponent has 2 or more rested Dinosaurs on their field, draw 1 card.
  const snapper = async (g, c) => {
    const n = theirs(g, c.owner, (d) => d.rested).length;
    if (n >= 2) await g.draw(c.owner, 1); else g.log('Baryonyx [Snapper]: opponent has ' + n + ' rested Dinosaur(s), no draw.');
  };
  E['EX01-012'] = { keywords: ['Blocker'], whenAttacking: snapper, whenBlocking: snapper };

  // EX01-013 Amargasaurus
  // {On Play} Up to 1 of your Dinosaurs gets +1 {attack} during this turn. Then, you may rest 2 of your Areas:
  // Defeat up to 1 of your opponent's rested Dinosaurs with 4 or less Cost.
  E['EX01-013'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      await yourMod(g, c, pi, 'attack', 1);
      const targets = () => theirs(g, pi, (d) => d.rested && g.costOf(d) <= 4);
      if (!targets().length || !g.canRestAreas(pi, 2)) return;
      if (!(await g.yesNo(pi, 'Amargasaurus: rest 2 of your Areas to defeat a rested opposing Dinosaur with 4 or less Cost?', c))) return;
      await g.restAreas(pi, 2, 'Amargasaurus');
      const t = await g.pickOne(pi, "Defeat up to 1 of your opponent's rested Dinosaurs with 4 or less Cost", targets(), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // EX01-014 Velociraptor [Cyclops]
  // {On Play} You may rest 2 of your cards: Draw 1 card.
  // "Cards" = any mix of your standing Dinosaurs (itself included) and standing Areas; a Marker may count (user ruling).
  E['EX01-014'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner, p = g.players[pi];
      const options = () => [...yours(g, pi, (d) => !d.rested), ...g.standingAreas(pi), ...g.usableMarkers(pi)];
      if (options().length < 2) return;
      if (!(await g.yesNo(pi, 'Velociraptor [Cyclops]: rest 2 of your cards (Dinosaurs and/or Areas) to draw 1 card?', c))) return;
      const picks = await g.pick(pi, 'Choose 2 of your cards to rest (standing Dinosaurs or Areas)', options(), 2, 2, c);
      for (const x of picks) {
        if (x.def.isMarker) { p.markerUsedThisTurn = true; g.move(x, 'removed'); g.log('An Area Marker is used and removed.'); }
        else if (x.zone === 'field') await g.rest(x);
        else { x.rested = true; g.log('A ' + x.def.color + ' Area is rested.'); }
      }
      await g.draw(pi, 1);
    },
  };

  // EX01-015 Velociraptor [Slashing]
  // {During Your Turn}{On Play} Rest up to 1 of your opponent's Dinosaurs with 3 or less Cost.
  // Excavate: You may discard 1 card: If you have 2 or more GREEN Areas, play this Dinosaur.
  E['EX01-015'] = {
    keywords: ['Excavate'],
    onPlay: async (g, c) => { if (g.active === c.owner) await restOppWithCostAtMost(g, c, c.owner, 3); },
    excavate: excavatePlay(1, 'green', 2),
  };

  // EX01-016 Saltasaurus
  // {On Play} You may rest 1 of your Dinosaurs: Rest up to 2 of your opponent's Dinosaurs with 5 or less Cost.
  // "1 of your Dinosaurs" includes itself (as with Chasmosaurus / Tropeognathus).
  E['EX01-016'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!(await mayRestOwn(g, c, pi, restableOpp(g, pi, 5).length > 0, 'Saltasaurus: rest 1 of your Dinosaurs (it may be Saltasaurus) to rest up to 2 opposing Dinosaurs with 5 or less Cost? (choose one, or skip)', true))) return;
      const ts = await g.pick(pi, "Rest up to 2 of your opponent's Dinosaurs with 5 or less Cost", restableOpp(g, pi, 5), 0, 2, c);
      for (const t of ts) await g.rest(t);
    },
  };

  // EX01-017 Hadrosaurus
  // {On Play} If your opponent has 3 or more rested Dinosaurs on their field, this Dinosaur gains {Assault}.
  E['EX01-017'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const n = theirs(g, c.owner, (d) => d.rested).length;
      if (n >= 3) g.grant(c, 'Assault'); else g.log('Hadrosaurus: opponent has ' + n + ' rested Dinosaur(s), no Assault.');
    },
  };

  // EX01-018 Mussaurus
  // {End of Your Turn} You may rest this Dinosaur: Stand up to 1 of your Dinosaurs with 2 or less {attack}.
  // Only offered when another rested Dinosaur with 2 or less Attack could stand (standing itself would undo the cost).
  const mussaurusTargets = (g, c) => yours(g, c.owner, (d) => d !== c && d.rested && g.attackOf(d) <= 2);
  E['EX01-018'] = {
    keywords: [],
    endOfYourTurn: [{
      label: 'Mussaurus: rest it to stand 1 of your Dinosaurs with 2 or less Attack',
      canUse: (g, c) => !c.rested && mussaurusTargets(g, c).length > 0,
      cost: async (g, c) => { await g.rest(c); return true; },
      run: async (g, c) => {
        const t = await g.pickOne(c.owner, 'Stand up to 1 of your Dinosaurs with 2 or less Attack', mussaurusTargets(g, c), true, c);
        if (t) await g.stand(t);
      },
    }],
  };

  // EX01-019 Stegosaurus [Spike Tail]
  // {On Opponent's Attack} You may rest this Dinosaur: Rest up to 1 of your opponent's Dinosaurs with 5 or less Cost.
  E['EX01-019'] = {
    keywords: [],
    onOpponentsAttack: {
      label: 'Stegosaurus [Spike Tail]: rest it to rest an opposing Dinosaur with 5 or less Cost',
      canUse: (g, c) => !c.rested && restableOpp(g, c.owner, 5).length > 0,
      cost: async (g, c) => { await g.rest(c); return true; },
      run: (g, c) => restOppWithCostAtMost(g, c, c.owner, 5),
    },
  };

  // EX01-020 Kentrosaurus, EX01-021 Silvisaurus — no effect.
  E['EX01-020'] = { keywords: [] };
  E['EX01-021'] = { keywords: [] };

  // EX01-043 Tour Vehicle (Event, red)
  // {Main Phase} Up to 1 of your Dinosaurs with 2 or less {attack} gets +1 {attack} during this turn.
  // Excavate: If your Level is 2 or higher and you have 3 or more RED Areas, up to 1 of your opponent's Dinosaurs gets
  // -3 {attack} during this turn. Then, discard 1 card.
  E['EX01-043'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => yourMod(g, c, pi, 'attack', 1, (d) => g.attackOf(d) <= 2, 'Choose up to 1 of your Dinosaurs with 2 or less Attack to get +1 Attack this turn') },
    excavate: {
      canUse: levelAndAreas('red'),
      run: async (g, c, pi) => { await oppMod(g, c, pi, 'attack', -3); await g.discard(pi, 1, 'Tour Vehicle: discard 1 card', c); },
    },
  };

  // EX01-044 Raptor Cage (Event, red)
  // {On Opponent's Attack} Up to 1 of your Dinosaurs with 3 or less {attack} gets +2 {counter} during this battle.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['EX01-044'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs with 3 or less Attack to get +2 Counter during this battle', yours(g, pi, (d) => g.attackOf(d) <= 3), true, c);
        if (t) await g.modify(t, 'counter', 2, c, 'battle');
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // EX01-045 East Dock (Event, green)
  // {Main Phase} You may rest 2 of your Dinosaurs: Draw 1 card.
  // Playing it means paying the "you may" cost (BS01 red Q4 ruling), so it needs 2 standing Dinosaurs (FAQ 13).
  // Excavate: If your Level is 2 or higher and you have 3 or more GREEN Areas, rest up to 1 of your opponent's Dinosaurs
  // with 7 or less Cost.
  E['EX01-045'] = {
    keywords: ['Excavate'],
    mainPhase: {
      canUse: (g, c, pi) => yours(g, pi, (d) => !d.rested).length >= 2,
      run: async (g, c, pi) => {
        const ds = await g.pick(pi, 'East Dock: choose 2 of your Dinosaurs to rest', yours(g, pi, (d) => !d.rested), 2, 2, c);
        for (const d of ds) await g.rest(d);
        await g.draw(pi, 1);
      },
    },
    excavate: { canUse: levelAndAreas('green'), run: (g, c, pi) => restOppWithCostAtMost(g, c, pi, 7) },
  };

  // EX01-046 Vehicle ID Card (Event, green)
  // {On Opponent's Attack} Stand up to 1 of your rested Dinosaurs.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['EX01-046'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Stand up to 1 of your rested Dinosaurs', yours(g, pi, (d) => d.rested), true, c);
        if (t) await g.stand(t);
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // EX01-051 Tim Murphy (Character, green)
  // {On Play} Play up to 1 GREEN Dinosaur with 3 or less Cost from your hand.
  // {On Opponent's Attack} You may trash this Character: Up to 1 of your Dinosaurs gets +1 {counter} during this battle.
  E['EX01-051'] = {
    keywords: [],
    onPlay: (g, c) => playFromHand(g, c, c.owner, 'green', 3),
    onOpponentsAttack: {
      label: 'Tim Murphy: trash him so 1 of your Dinosaurs gets +1 Counter this battle',
      canUse: (g, c, pi) => yours(g, pi).length > 0,
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs to get +1 Counter during this battle', yours(g, pi), true, c);
        if (t) await g.modify(t, 'counter', 1, c, 'battle');
      },
    },
  };

  // EX02-002 Tyrannosaurus rex [Harbor] (promo, red)
  // {On Play}{Rampage 2}: Defeat your opponent's Dinosaurs with a total of 3 or less {attack}.
  // (You take damage equal to its Rampage value. Excavate effects do not trigger when you take damage this way.)
  // Any number of opposing Dinosaurs whose current Attack adds up to 3 or less (user ruling). Rampage is optional (FAQ 6).
  E['EX02-002'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!theirs(g, pi, (d) => g.attackOf(d) <= 3).length) return;
      if (!(await takeDamageNoExcavate(g, c, pi, 2, 'Tyrannosaurus rex [Harbor] Rampage 2: take 2 damage (no Excavate) to defeat opposing Dinosaurs with a total of 3 or less Attack?'))) return;
      const chosen = [];
      let budget = 3;
      while (true) {
        const opts = theirs(g, pi, (d) => !chosen.includes(d) && g.attackOf(d) <= budget);
        if (!opts.length) break;
        const t = await g.pickOne(pi, 'Choose an opposing Dinosaur to defeat (' + budget + ' Attack left in the total), or stop', opts, true, c);
        if (!t) break;
        chosen.push(t); budget -= g.attackOf(t);
      }
      for (const t of chosen) await g.defeat(t, 'effect');
    },
  };

  // =================== PURPLE ===================
  // User ruling (EX01 batch 2, before scripting): Missing Goat counts any discard the opponent made earlier this turn
  // because of a card effect (theirs or yours), checked when it resolves.
  const oppCostAtMost = (g, pi, n, f) => theirs(g, pi, (d) => g.costOf(d) <= n && (!f || f(d)));

  // EX01-022 Tyrannosaurus rex [BULL]
  // {On Play} Your opponent discards 1 card. Then, you may rest 3 of your Areas: Up to 1 of your opponent's Dinosaurs
  // gets -2 {counter} during this turn.
  E['EX01-022'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      await oppDiscards(g, c, pi, 1);
      if (!theirs(g, pi).length || !g.canRestAreas(pi, 3)) return;
      if (!(await g.yesNo(pi, 'Tyrannosaurus rex [BULL]: rest 3 of your Areas to give an opposing Dinosaur -2 Counter?', c))) return;
      await g.restAreas(pi, 3, 'Tyrannosaurus rex [BULL]');
      await oppMod(g, c, pi, 'counter', -2);
    },
  };

  // EX01-023 Velociraptor [Corts]
  // {During Your Turn}{On Play} If your opponent has a Dinosaur with 2 or less Cost on their field, up to 1 of your
  // opponent's Dinosaurs gets -1 {counter} during this turn.
  // Excavate: You may discard 1 card: If you have 2 or more PURPLE Areas, play this Dinosaur.
  E['EX01-023'] = {
    keywords: ['Excavate'],
    onPlay: async (g, c) => {
      if (g.active !== c.owner) return;
      if (oppCostAtMost(g, c.owner, 2).length) await oppMod(g, c, c.owner, 'counter', -1);
      else g.log('Velociraptor [Corts]: no opposing Dinosaur with 2 or less Cost.');
    },
    excavate: excavatePlay(1, 'purple', 2),
  };

  // EX01-024 Pachycephalosaurus [Ram Head]
  // {On Play} If your opponent has a Dinosaur with 2 or less Cost on their field, this Dinosaur gains {Assault}.
  E['EX01-024'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (oppCostAtMost(g, c.owner, 2).length) g.grant(c, 'Assault');
      else g.log('Pachycephalosaurus [Ram Head]: no opposing Dinosaur with 2 or less Cost, no Assault.');
    },
  };

  // EX01-025 Deltadromeus
  // {When Attacking} You may rest 1 of your Areas: Up to 1 of your opponent's Dinosaurs with 4 or less Cost gets -2 Cost
  // during this turn.
  E['EX01-025'] = {
    keywords: [],
    whenAttacking: async (g, c) => {
      const pi = c.owner;
      if (!oppCostAtMost(g, pi, 4).length || !g.canRestAreas(pi, 1)) return;
      if (!(await g.yesNo(pi, 'Deltadromeus: rest 1 of your Areas to give an opposing Dinosaur (4 or less Cost) -2 Cost?', c))) return;
      await g.restAreas(pi, 1, 'Deltadromeus');
      await oppMod(g, c, pi, 'cost', -2, (d) => g.costOf(d) <= 4, "Choose up to 1 of your opponent's Dinosaurs with 4 or less Cost to get -2 Cost this turn");
    },
  };

  // EX01-026 Styracosaurus
  // {On Play} Up to 1 of your opponent's Dinosaurs with 2 or less Cost gets -2 {counter} during this turn.
  E['EX01-026'] = {
    keywords: [],
    onPlay: (g, c) => oppMod(g, c, c.owner, 'counter', -2, (d) => g.costOf(d) <= 2, "Choose up to 1 of your opponent's Dinosaurs with 2 or less Cost to get -2 Counter this turn"),
  };

  // EX01-027 Kritosaurus
  // {When Defeated} You may rest 1 of your Areas: Add this Dinosaur to your hand.
  E['EX01-027'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const pi = c.owner;
      if (c.zone !== 'trash' || !g.canRestAreas(pi, 1)) return;
      if (!(await g.yesNo(pi, 'Kritosaurus: rest 1 of your Areas to return it from the Trash to your hand?', c))) return;
      await g.restAreas(pi, 1, 'Kritosaurus');
      g.move(c, 'hand'); g.log('Kritosaurus returns to ' + g.players[pi].name + "'s hand.");
    },
  };

  // EX01-028 Scutellosaurus
  // {On Play} Trash 1 card from the top of your deck. (Mandatory; if that empties the deck, its owner loses, FAQ 37.)
  E['EX01-028'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const p = g.players[c.owner];
      if (!p.deck.length) return;
      const top = p.deck[0];
      g.log(p.name + ' trashes ' + g.name(top) + ' from the top of the deck.');
      g.move(top, 'trash');
    },
  };

  // EX01-029 Daspletosaurus
  // {When Attacking} Defeat up to 1 of your opponent's Dinosaurs with 0 Cost.
  E['EX01-029'] = {
    keywords: [],
    whenAttacking: async (g, c) => {
      const t = await g.pickOne(c.owner, "Defeat up to 1 of your opponent's Dinosaurs with 0 Cost", theirs(g, c.owner, (d) => g.costOf(d) === 0), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // EX01-030 Abelisaurus
  // {On Play} If your opponent has a Dinosaur with 3 or less Cost on their field, draw 1 card.
  E['EX01-030'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (oppCostAtMost(g, c.owner, 3).length) await g.draw(c.owner, 1);
      else g.log('Abelisaurus: no opposing Dinosaur with 3 or less Cost, no draw.');
    },
  };

  // EX01-031 Barosaurus, EX01-032 Astrodon — no effect.
  E['EX01-031'] = { keywords: [] };
  E['EX01-032'] = { keywords: [] };

  // =================== BLUE ===================

  // EX01-033 Geosternbergia
  // {Aerial}
  // {On Play} Draw 2 cards, then discard 1 card.
  E['EX01-033'] = {
    keywords: ['Aerial'],
    onPlay: async (g, c) => { await g.draw(c.owner, 2); await g.discard(c.owner, 1, 'Geosternbergia: discard 1 card', c); },
  };

  // EX01-034 Tapejara
  // {Aerial}
  // Excavate: You may discard 1 card: If you have 2 or more BLUE Areas, play this Dinosaur.
  E['EX01-034'] = { keywords: ['Aerial', 'Excavate'], excavate: excavatePlay(1, 'blue', 2) };

  // EX01-035 Henodus
  // {Aquatic}
  // {When Defeated} Draw 1 card.
  E['EX01-035'] = { keywords: ['Aquatic'], whenDefeated: (g, c) => g.draw(c.owner, 1) };

  // EX01-036 Anhanguera
  // {Aerial}
  // {On Play} Return up to 1 of your opponent's Dinosaurs with 3 or less Cost to its owner's hand.
  E['EX01-036'] = { keywords: ['Aerial'], onPlay: (g, c) => bounceOppWithCostAtMost(g, c, c.owner, 3) };

  // EX01-037 Shuvuuia
  // {On Play} Return up to 1 of your opponent's Dinosaurs with 1 or less Cost to its owner's hand.
  E['EX01-037'] = { keywords: [], onPlay: (g, c) => bounceOppWithCostAtMost(g, c, c.owner, 1) };

  // EX01-038 Procompsognathus <Venom>
  // {When Attacking} You may discard 2 cards: This Dinosaur gains {Critical} during this turn.
  // Offered when it is attacking a Dinosaur, or when the opponent has a standing Blocker that could redirect it into one.
  E['EX01-038'] = {
    keywords: [],
    whenAttacking: async (g, c, ctx) => {
      const pi = c.owner;
      const useful = ctx.target !== 'player' || theirs(g, pi, (d) => !d.rested && g.hasKeyword(d, 'Blocker')).length > 0;
      if (await mayDiscard(g, c, pi, 2, useful, 'Procompsognathus: discard 2 cards to gain Critical this turn?')) g.grant(c, 'Critical', true);
    },
  };

  // EX01-039 Tylosaurus
  // {Aquatic}
  // When this Dinosaur defeats an opposing Dinosaur, draw 1 card.
  E['EX01-039'] = { keywords: ['Aquatic'], defeatsInBattle: (g, c) => g.draw(c.owner, 1) };

  // EX01-040 Xiphactinus
  // {Aquatic}
  // {On Play} If you have 0 cards in hand, this Dinosaur gains {Rush}.
  E['EX01-040'] = {
    keywords: ['Aquatic'],
    onPlay: async (g, c) => {
      const n = g.players[c.owner].hand.length;
      if (n === 0) g.grant(c, 'Rush'); else g.log('Xiphactinus: ' + n + ' card(s) in hand, no Rush.');
    },
  };

  // EX01-041 Ophthalmosaurus, EX01-042 Hesperornis — {Aquatic}
  E['EX01-041'] = { keywords: ['Aquatic'] };
  E['EX01-042'] = { keywords: ['Aquatic'] };

  // EX01-047 Mr. DNA (Event, purple)
  // {Main Phase} Up to 1 of your opponent's Dinosaurs with 4 or less Cost gets -2 Cost during this turn.
  // Excavate: If your Level is 2 or higher and you have 3 or more PURPLE Areas, defeat up to 1 of your opponent's
  // Dinosaurs with 5 or less Cost. Then, discard 1 card.
  E['EX01-047'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => oppMod(g, c, pi, 'cost', -2, (d) => g.costOf(d) <= 4, "Choose up to 1 of your opponent's Dinosaurs with 4 or less Cost to get -2 Cost this turn") },
    excavate: {
      canUse: levelAndAreas('purple'),
      run: async (g, c, pi) => { await defeatOppWithCostAtMost(g, c, pi, 5); await g.discard(pi, 1, 'Mr. DNA: discard 1 card', c); },
    },
  };

  // EX01-048 Missing Goat (Event, purple)
  // {Main Phase} If your opponent discards a card by an effect during this turn, defeat up to 1 of your opponent's
  // Dinosaurs with 2 or less Cost.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['EX01-048'] = {
    keywords: ['Excavate'],
    mainPhase: {
      run: async (g, c, pi) => {
        if (g.players[g.opp(pi)].discardedThisTurn > 0) await defeatOppWithCostAtMost(g, c, pi, 2);
        else g.log('Missing Goat: your opponent has not discarded by an effect this turn, so nothing happens.');
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // EX01-049 Flipped Tour Vehicle (Event, blue)
  // {Main Phase} You may discard 2 cards: Draw 2 cards.
  // Playing it means paying the cost (BS01 red Q4 ruling): needs 2 other cards in hand.
  // Excavate: If your Level is 2 or higher and you have 3 or more BLUE Areas, return up to 1 of your opponent's
  // Dinosaurs with 6 or less Cost to its owner's hand. Then, discard 1 card.
  E['EX01-049'] = {
    keywords: ['Excavate'],
    mainPhase: {
      canUse: (g, c, pi) => g.players[pi].hand.filter((h) => h !== c).length >= 2,
      run: async (g, c, pi) => { await g.discard(pi, 2, 'Flipped Tour Vehicle: discard 2 cards', c); await g.draw(pi, 2); },
    },
    excavate: {
      canUse: levelAndAreas('blue'),
      run: async (g, c, pi) => { await bounceOppWithCostAtMost(g, c, pi, 6); await g.discard(pi, 1, 'Flipped Tour Vehicle: discard 1 card', c); },
    },
  };

  // EX01-050 Compass (Event, blue)
  // {On Opponent's Attack} Look at the top 3 cards of your deck and place all of them on the top or bottom of the deck in any order.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['EX01-050'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: { run: (g, c, pi) => lookTopPlace(g, c, pi, 3) },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // EX01-052 Donald Gennaro (Character, blue)
  // {On Play} Draw 2 cards.
  // {End of Your Turn} If you have a Dinosaur with [Tyrannosaurus] in its name on your field, trash this Character and
  // discard 2 cards. (Mandatory; discard as many as you can.)
  E['EX01-052'] = {
    keywords: [],
    onPlay: (g, c) => g.draw(c.owner, 2),
    endOfYourTurn: [{
      label: 'Donald Gennaro: trash him and discard 2 cards (you have a Tyrannosaurus)',
      mandatory: true,
      canUse: (g, c) => yours(g, c.owner, (d) => d.def.name.includes('Tyrannosaurus')).length > 0,
      run: async (g, c) => {
        if (c.zone === 'character') trashSelf(g, c);
        await g.discard(c.owner, 2, 'Donald Gennaro: discard 2 cards', c);
      },
    }],
  };

  // Both batches approved by the user on Nov 24, 2026: nothing pending. (Use pending('EX..-...') for future sets.)
  void pending;
})();
