// ST01 "When Dinosaurs Ruled the Earth" — card effect scripts.
// Each entry is keyed by card number, so parallel/promo printings share the script.
// Keep the printed text in the comment above each script so it can be checked against the card.
(function () {
  'use strict';
  const JP = window.JP;
  const E = JP.effects;

  // Shared helpers live in effects-common.js.
  const { yours, theirs, trashSelf, oppMinusAttack, defeatOppWithAttackAtMost, restOppWithCostAtMost } = JP.fx;

  // ST01-001 Tyrannosaurus rex
  // {On Play} Defeat up to 1 of your opponent's Dinosaurs with 3 or less {attack}.
  E['ST01-001'] = { keywords: [], onPlay: (g, c) => defeatOppWithAttackAtMost(g, c, c.owner, 3) };

  // ST01-002 Baryonyx
  // {On Play} You may rest 1 Area: This Dinosaur gains {Assault}.
  E['ST01-002'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (!g.canRestAreas(c.owner, 1)) return;
      if (!(await g.yesNo(c.owner, 'Baryonyx: rest 1 Area to give it Assault?', c))) return;
      if (await g.restAreas(c.owner, 1, 'Baryonyx')) g.grant(c, 'Assault');
    },
  };

  // ST01-003 Segisaurus — no effect.
  E['ST01-003'] = { keywords: [] };

  // ST01-004 Herrerasaurus
  // {On Play} You may rest 1 Area: This Dinosaur gains {Rush}.
  E['ST01-004'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (!g.canRestAreas(c.owner, 1)) return;
      if (!(await g.yesNo(c.owner, 'Herrerasaurus: rest 1 Area to give it Rush?', c))) return;
      if (await g.restAreas(c.owner, 1, 'Herrerasaurus')) g.grant(c, 'Rush');
    },
  };

  // ST01-005 Proceratosaurus — no effect.
  E['ST01-005'] = { keywords: [] };

  // ST01-006 Compsognathus
  // {Activate:Main} You may rest this Dinosaur and 1 Area: Up to 1 of your RED Dinosaurs gets +1 {attack} during this turn.
  E['ST01-006'] = {
    keywords: [],
    activateMain: [{
      label: 'Compsognathus: rest it + 1 Area, a RED Dinosaur gets +1 Attack',
      canUse: (g, c) => !c.rested && g.canRestAreas(c.owner, 1),
      cost: async (g, c) => { c.rested = true; return g.restAreas(c.owner, 1, 'Compsognathus'); },
      run: async (g, c) => {
        const t = await g.pickOne(c.owner, 'Choose up to 1 of your RED Dinosaurs to get +1 Attack this turn',
          yours(g, c.owner, (d) => d.def.color === 'red'), true, c);
        if (t) await g.modify(t, 'attack', 1, c);
      },
    }],
  };

  // ST01-007 Metriacanthosaurus — {Pierce}
  E['ST01-007'] = { keywords: ['Pierce'] };

  // ST01-008 Triceratops
  // {Once Per Turn}{During Your Turn} After this Dinosaur battles an opponent's Dinosaur, stand this Dinosaur.
  E['ST01-008'] = {
    keywords: [],
    afterBattle: async (g, c, ctx) => {
      if (g.active !== c.owner || ctx.attacker !== c || ctx.target === 'player') return;
      if (c.usedOPT.tri) return;
      c.usedOPT.tri = true;
      g.log('Triceratops battled an opposing Dinosaur.');
      await g.stand(c);
    },
  };

  // ST01-009 Brachiosaurus
  // {On Play} Up to 1 of your opponent's Dinosaurs gets -1 {counter} during this turn.
  E['ST01-009'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const t = await g.pickOne(c.owner, "Choose up to 1 of your opponent's Dinosaurs to get -1 Counter this turn", theirs(g, c.owner), true, c);
      if (t) await g.modify(t, 'counter', -1, c);
    },
  };

  // ST01-010 Parasaurolophus — no effect.
  E['ST01-010'] = { keywords: [] };
  // ST01-011 Stegosaurus — {Blocker}
  E['ST01-011'] = { keywords: ['Blocker'] };
  // ST01-012 Pachycephalosaurus — {Blocker}
  E['ST01-012'] = { keywords: ['Blocker'] };
  // ST01-013 Ankylosaurus — no effect.
  E['ST01-013'] = { keywords: [] };

  // ST01-014 Impact Tremor of T.rex (Event)
  // {On Opponent's Attack} Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  // Excavate: You may discard 1 card: Defeat up to 1 of your opponent's Dinosaurs with 2 or less {attack}.
  E['ST01-014'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
    excavate: {
      canUse: (g, c) => g.players[c.owner].hand.length >= 1, // the discard is a cost (FAQ 13)
      run: async (g, c, pi) => {
        await g.discard(pi, 1, 'Impact Tremor of T.rex: discard 1 card', c);
        await defeatOppWithAttackAtMost(g, c, pi, 2);
      },
    },
  };

  // ST01-015 Precarious Goat (Event)
  // {Main Phase} Up to 1 of your Dinosaurs gets +1 {attack} during this turn.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST01-015'] = {
    keywords: ['Excavate'],
    mainPhase: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs to get +1 Attack this turn', yours(g, pi), true, c);
        if (t) await g.modify(t, 'attack', 1, c);
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST01-016 Objects in mirror are closer than they appear (Event)
  // {Main Phase} Defeat up to 1 of your opponent's Dinosaurs with 3 or less {attack}.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST01-016'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => defeatOppWithAttackAtMost(g, c, pi, 3) },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST01-017 Raptor Claw (Event)
  // {On Opponent's Attack} Up to 1 of your Dinosaurs gets +1 {counter} during this turn.
  // Excavate: Rest up to 1 of your opponent's Dinosaurs with 3 or less Cost.
  E['ST01-017'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs to get +1 Counter this turn', yours(g, pi), true, c);
        if (t) await g.modify(t, 'counter', 1, c);
      },
    },
    excavate: { run: (g, c, pi) => restOppWithCostAtMost(g, c, pi, 3, false) },
  };

  // ST01-018 Triceratops Infection (Event)
  // {Main Phase} Rest up to 1 of your opponent's Dinosaurs with 4 or less Cost.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['ST01-018'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => restOppWithCostAtMost(g, c, pi, 4, false) },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // ST01-019 Mosquito in Amber (Continuous Event)
  // {Main Phase} You may trash this Event: Rest up to 1 of your opponent's Dinosaurs with 3 or less Cost,
  // then play up to 1 Dinosaur with 4 or less Cost from your hand.
  // FAQ 20-24: usable with no targets; must rest an eligible Dinosaur if one exists; may decline to play;
  // the Dinosaur is played without paying its cost.
  E['ST01-019'] = {
    keywords: ['Continuous'],
    activateMain: [{
      label: 'Mosquito in Amber: trash it, rest a Cost 3 or less Dinosaur, then play a Cost 4 or less Dinosaur',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        const pi = c.owner;
        await restOppWithCostAtMost(g, c, pi, 3, true);
        const hand = g.players[pi].hand.filter((h) => h.def.type === 'dinosaur' && g.costOf(h) <= 4);
        const d = await g.pickOne(pi, 'Play up to 1 Dinosaur with 4 or less Cost from your hand (free)', hand, true, c);
        if (d) await g.enterField(pi, d, 'with Mosquito in Amber');
      },
    }],
  };

  // ST01-020 Dr. Ellie Sattler (Character)
  // {Activate:Main} You may trash this Character: Choose up to 1 of your RED Dinosaurs. That Dinosaur gains {Assault}.
  E['ST01-020'] = {
    keywords: [],
    activateMain: [{
      label: 'Dr. Ellie Sattler: trash her, a RED Dinosaur gains Assault',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        const t = await g.pickOne(c.owner, 'Choose up to 1 of your RED Dinosaurs to gain Assault',
          yours(g, c.owner, (d) => d.def.color === 'red'), true, c);
        if (t) g.grant(t, 'Assault');
      },
    }],
  };

  // ST01-021 Dr. John Hammond (Character)
  // {Activate:Main} You may trash this Character: Draw 1 card, then take 2 damage.
  E['ST01-021'] = {
    keywords: [],
    activateMain: [{
      label: 'Dr. John Hammond: trash him, draw 1 then take 2 damage',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        await g.draw(c.owner, 1);
        await g.damage(c.owner, 2);
      },
    }],
  };

  // ST01-022 Dr. Sarah Harding (Character)
  // {End of Your Turn} You may trash this Character: Stand up to 1 of your GREEN Dinosaurs with 4 or more {attack}.
  E['ST01-022'] = {
    keywords: [],
    endOfYourTurn: [{
      label: 'Dr. Sarah Harding: trash her, stand a GREEN Dinosaur with 4+ Attack',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        const t = await g.pickOne(c.owner, 'Stand up to 1 of your GREEN Dinosaurs with 4 or more Attack',
          yours(g, c.owner, (d) => d.rested && d.def.color === 'green' && g.attackOf(d) >= 4), true, c);
        if (t) await g.stand(t);
      },
    }],
  };
})();
