// ST02 "The Gate Is Open" — card effect scripts.
// Each entry is keyed by card number, so parallel/promo printings share the script.
// Keep the printed text in the comment above each script so it can be checked against the card.
(function () {
  'use strict';
  const JP = window.JP;
  const E = JP.effects;
  const { yours, theirs, trashSelf, oppMod, oppMinusAttack, yourMod, defeatOppWithCostAtMost,
    bounceOppWithCostAtMost, oppDiscards } = JP.fx;

  // ST02-001 Spinosaurus
  // {Aquatic} (This Dinosaur cannot be attacked by Dinosaurs without {Aquatic}.)
  // {On Play} You may discard 1 card: Defeat up to 1 of your opponent's Dinosaurs with 3 or less Cost.
  E['ST02-001'] = {
    keywords: ['Aquatic'],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!g.players[pi].hand.length) return; // the discard is a cost (FAQ 13)
      if (!(await g.yesNo(pi, 'Spinosaurus: discard 1 card to defeat an opposing Dinosaur with 3 or less Cost?', c))) return;
      await g.discard(pi, 1, 'Spinosaurus: discard 1 card', c);
      await defeatOppWithCostAtMost(g, c, pi, 3);
    },
  };

  // ST02-002 Lowland Velociraptor
  // {When Defeated} Your opponent discards 1 card.
  E['ST02-002'] = { keywords: [], whenDefeated: (g, c) => oppDiscards(g, c, c.owner, 1) };

  // ST02-003 Allosaurus — no effect.
  E['ST02-003'] = { keywords: [] };

  // ST02-004 Ceratosaurus
  // {On Play} Defeat up to 1 of your opponent's Dinosaurs with 1 or less Cost.
  E['ST02-004'] = { keywords: [], onPlay: (g, c) => defeatOppWithCostAtMost(g, c, c.owner, 1) };

  // ST02-005 Concavenator — {Blocker}
  E['ST02-005'] = { keywords: ['Blocker'] };

  // ST02-006 Carnotaurus — no effect.
  E['ST02-006'] = { keywords: [] };

  // ST02-007 Dilophosaurus
  // {Critical} (After this Dinosaur battles another Dinosaur, you may defeat both Dinosaurs.)
  E['ST02-007'] = { keywords: ['Critical'] };

  // ST02-008 Highland Pteranodon
  // {Aerial} (This Dinosaur cannot be attacked by Dinosaurs without {Aerial}.)
  // {On Play} Up to 1 of your Dinosaurs gets +1 {attack} during this turn.
  E['ST02-008'] = { keywords: ['Aerial'], onPlay: (g, c) => yourMod(g, c, c.owner, 'attack', 1) };

  // ST02-009 Inland Pteranodon
  // {Aerial}  {On Play} Draw 1 card.
  E['ST02-009'] = { keywords: ['Aerial'], onPlay: (g, c) => g.draw(c.owner, 1) };

  // ST02-010 Mononykus — {Blocker}
  E['ST02-010'] = { keywords: ['Blocker'] };
  // ST02-011 Gallimimus — no effect.
  E['ST02-011'] = { keywords: [] };
  // ST02-012 Microceratus — no effect.
  E['ST02-012'] = { keywords: [] };

  // ST02-013 Dimorphodon
  // {When Defeated} Return up to 1 of your opponent's Dinosaurs with 2 or less Cost to its owner's hand.
  E['ST02-013'] = { keywords: [], whenDefeated: (g, c) => bounceOppWithCostAtMost(g, c, c.owner, 2) };

  // ST02-014 Jurassic Park Gate (Continuous Event)
  // {Main Phase} You may trash this Event: Up to 1 of your opponent's Dinosaurs gets -2 Cost during this turn.
  E['ST02-014'] = {
    keywords: ['Continuous'],
    activateMain: [{
      label: "Jurassic Park Gate: trash it, an opponent's Dinosaur gets -2 Cost this turn",
      cost: (g, c) => trashSelf(g, c),
      run: (g, c) => oppMod(g, c, c.owner, 'cost', -2),
    }],
  };

  // ST02-015 Flare (Event)
  // {On Opponent's Attack} Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  // Excavate: Defeat up to 1 of your opponent's Dinosaurs with 2 or less Cost.
  E['ST02-015'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
    excavate: { run: (g, c, pi) => defeatOppWithCostAtMost(g, c, pi, 2) },
  };

  // ST02-016 Barbasol Can (Event)
  // {Main Phase} Up to 1 of your opponent's Dinosaurs with 6 or less Cost gets -2 {counter} during this turn.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST02-016'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => oppMod(g, c, pi, 'counter', -2, (d) => g.costOf(d) <= 6,
      "Choose up to 1 of your opponent's Dinosaurs with 6 or less Cost to get -2 Counter this turn") },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST02-017 Night Vision Goggles (Event)
  // {Main Phase} Look at the top 3 cards of your deck and place all of them on the top or bottom of the deck in any order.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST02-017'] = {
    keywords: ['Excavate'],
    mainPhase: {
      run: async (g, c, pi) => {
        const top = g.peekTop(pi, 3);
        if (!top.length) return;
        const order = await g.pick(pi, 'Night Vision Goggles: put these cards in order (first = closest to the top)', top, top.length, top.length, c);
        const toTop = await g.yesNo(pi, 'Place them on the TOP of your deck? (No = bottom)', c);
        g.reorderTop(pi, order, toTop ? 'top' : 'bottom');
        g.log(g.players[pi].name + ' looks at the top ' + top.length + ' cards and puts them on the ' + (toTop ? 'top' : 'bottom') + ' of the deck.');
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST02-018 10,000 Volts High-Voltage (Event)
  // {Main Phase} Return up to 1 of your opponent's Dinosaurs with 4 or less Cost to its owner's hand.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST02-018'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => bounceOppWithCostAtMost(g, c, pi, 4) },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST02-019 Electric Shock (Event)
  // {On Opponent's Attack} Up to 1 of your Dinosaurs gets +1 {counter} during this turn.
  // Excavate: Return up to 1 of your opponent's Dinosaurs with 2 or less Cost to its owner's hand.
  E['ST02-019'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: { run: (g, c, pi) => yourMod(g, c, pi, 'counter', 1) },
    excavate: { run: (g, c, pi) => bounceOppWithCostAtMost(g, c, pi, 2) },
  };

  // ST02-020 Dr. Alan Grant (Character)
  // {On Play} Up to 1 of your opponent's Dinosaurs gets -1 Cost during this turn.
  E['ST02-020'] = { keywords: [], onPlay: (g, c) => oppMod(g, c, c.owner, 'cost', -1) };

  // ST02-021 Robert Muldoon (Character)
  // {Activate:Main} You may trash this Character and rest 1 Area: Your opponent discards 1 card.
  E['ST02-021'] = {
    keywords: [],
    activateMain: [{
      label: 'Robert Muldoon: trash him + rest 1 Area, opponent discards 1 card',
      canUse: (g, c) => g.canRestAreas(c.owner, 1),
      cost: async (g, c) => { trashSelf(g, c); return g.restAreas(c.owner, 1, 'Robert Muldoon'); },
      run: (g, c) => oppDiscards(g, c, c.owner, 1),
    }],
  };

  // ST02-022 Dr. Ian Malcolm (Character)
  // {Activate:Main} You may trash this Character: Return all cards in your hand to your deck and shuffle it.
  // Then draw cards equal to the number returned +1.
  E['ST02-022'] = {
    keywords: [],
    activateMain: [{
      label: 'Dr. Ian Malcolm: trash him, shuffle your hand into your deck, draw that many +1',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        const p = g.players[c.owner];
        const n = p.hand.length;
        for (const h of p.hand.slice()) g.move(h, 'deck');
        g.shuffle(p.deck);
        g.log(p.name + ' shuffles ' + n + ' card(s) from hand into the deck.');
        await g.draw(c.owner, n + 1);
      },
    }],
  };
})();
