// BS01 "Outland Predator" — card effect scripts, scripted in color batches.
// Batch 1: RED (BS01-001 to 019, 081 to 083, 093). Batch 2: GREEN (BS01-020 to 040, 084 to 086, 094).
// Batch 3: PURPLE (BS01-041 to 059, 087 to 089, 095). Batch 4: BLUE (BS01-060 to 080, 090 to 092, 096).
// Each entry is keyed by card number, so parallel/promo printings share the script.
// Keep the printed text in the comment above each script so it can be checked against the card.
(function () {
  'use strict';
  const JP = window.JP;
  const E = JP.effects;
  const { yours, theirs, trashSelf, oppMod, oppMinusAttack, yourMod, yourModMany, excavatePlay, countRedSmall,
    restOppWithCostAtMost, mayDiscard, mayRestOwn, restableOpp, playFromHand, defeatOppWithCostAtMost, oppDiscards,
    bounceOppWithCostAtMost, lookTopPlace, trashFaceUpDamage } = JP.fx;

  // =================== RED ===================

  // BS01-001 Spinosaurus [Flame]
  // This Dinosaur can also attack your opponent's Dinosaurs with {Aquatic} or standing Dinosaurs.
  // {Assault}
  E['BS01-001'] = { keywords: ['Assault'], reach: ['Aquatic'], canAttackStanding: () => true };

  // BS01-002 Velociraptor [Male]
  // {When Defeated} Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['BS01-002'] = { keywords: [], whenDefeated: (g, c) => oppMinusAttack(g, c, c.owner) };

  // BS01-003 Dilophosaurus [Downpour]
  // When this Dinosaur battles a Dinosaur with 2 or less {attack}, defeat the opposing Dinosaur after the battle.
  E['BS01-003'] = {
    keywords: [],
    atBattle: (g, c, other) => {
      if (g.attackOf(other) > 2) return null;
      return async () => {
        if (other.zone !== 'field') return;
        g.log('Dilophosaurus [Downpour]: ' + g.name(other) + ' (2 or less Attack) is defeated after the battle.');
        await g.defeat(other, 'effect');
      };
    },
  };

  // BS01-004 Carnotaurus [Camouflage]
  // {During Your Turn}{On Play} Up to 1 of your opponent's Dinosaurs gets -1 {counter} during this turn.
  // Excavate: You may discard 1 card: If you have 2 or more RED Areas, play this Dinosaur.
  E['BS01-004'] = {
    keywords: ['Excavate'],
    onPlay: async (g, c) => { if (g.active === c.owner) await oppMod(g, c, c.owner, 'counter', -1); },
    excavate: excavatePlay(1, 'red', 2),
  };

  // BS01-005 Ornitholestes
  // {When Attacking} Your opponent cannot use the {Blocker} effect of a Dinosaur with 2 or less {attack} during this battle.
  E['BS01-005'] = {
    keywords: [],
    whenAttacking: async (g, c, ctx) => {
      ctx.blockerBans.push((d) => g.attackOf(d) <= 2);
      g.log('Dinosaurs with 2 or less Attack cannot use Blocker this battle.');
    },
  };

  // BS01-006 Brachiosaurus [Leader]
  // {On Play} Up to 1 of your Dinosaurs gets +1 {attack} during this turn.
  E['BS01-006'] = { keywords: [], onPlay: (g, c) => yourMod(g, c, c.owner, 'attack', 1) };

  // BS01-007 Mamenchisaurus
  // This Dinosaur can also attack your opponent's Dinosaurs with {Aerial}.
  // {On Play} Up to 1 of your opponent's Dinosaurs gets -2 {counter} during this turn.
  E['BS01-007'] = { keywords: [], reach: ['Aerial'], onPlay: (g, c) => oppMod(g, c, c.owner, 'counter', -2) };

  // BS01-008 Diplodocus
  // {During Opponent's Turn} If 1 of your Dinosaurs with 3 or less {attack} is defeated, stand this Dinosaur.
  E['BS01-008'] = {
    keywords: [],
    allyDefeated: {
      when: (g, c, info) => g.active !== c.owner && info.attack <= 3,
      run: async (g, c) => { if (c.zone === 'field') await g.stand(c); },
    },
  };

  // BS01-009 Camarasaurus — no effect.
  E['BS01-009'] = { keywords: [] };

  // BS01-010 Acrocanthosaurus
  // This Dinosaur can also attack your opponent's standing Dinosaurs with 1 {attack}.
  E['BS01-010'] = { keywords: [], canAttackStanding: (g, c, d) => g.attackOf(d) <= 1 };

  // BS01-011 Deinonychus
  // {On Play} If you have 3 or more RED Dinosaurs with 2 or less {attack} on your field, this Dinosaur gains {Rush}.
  E['BS01-011'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const n = countRedSmall(g, c.owner);
      if (n >= 3) g.grant(c, 'Rush'); else g.log('Deinonychus: only ' + n + ' RED Dinosaur(s) with 2 or less Attack, no Rush.');
    },
  };

  // BS01-012 Cryolophosaurus — {Blocker}
  E['BS01-012'] = { keywords: ['Blocker'] };

  // BS01-013 Staurikosaurus
  // {During Opponent's Turn} If 1 of your RED Dinosaurs with 2 or less {attack} is defeated, stand this Dinosaur.
  E['BS01-013'] = {
    keywords: [],
    allyDefeated: {
      when: (g, c, info) => g.active !== c.owner && info.color === 'red' && info.attack <= 2,
      run: async (g, c) => { if (c.zone === 'field') await g.stand(c); },
    },
  };

  // BS01-014 Coelophysis
  // {During Your Turn} If you have 3 or more RED Dinosaurs with 2 or less {attack} on your field, this Dinosaur gets +1 {attack}.
  E['BS01-014'] = {
    keywords: [],
    static: (g, c, stat) => (stat === 'attack' && g.active === c.owner && countRedSmall(g, c.owner) >= 3 ? 1 : 0),
  };

  // BS01-015 Carcharodontosaurus
  // {When Attacking} You may take 1 damage: This Dinosaur gets +3 {attack} during this turn.
  E['BS01-015'] = {
    keywords: [],
    whenAttacking: async (g, c) => {
      if (!(await g.yesNo(c.owner, 'Carcharodontosaurus: take 1 damage to give it +3 Attack this turn?', c))) return;
      await g.damage(c.owner, 1);
      await g.modify(c, 'attack', 3, c);
    },
  };

  // BS01-016 Troodon
  // {End of Your Turn} You may take 1 damage: Stand this Dinosaur.
  E['BS01-016'] = {
    keywords: [],
    endOfYourTurn: [{
      label: 'Troodon: take 1 damage to stand it',
      canUse: (g, c) => c.rested,
      cost: async (g, c) => { await g.damage(c.owner, 1); return true; },
      run: async (g, c) => g.stand(c),
    }],
  };

  // BS01-017 Albertosaurus — no effect.
  E['BS01-017'] = { keywords: [] };

  // BS01-018 Apatosaurus
  // This Dinosaur can also attack your opponent's Dinosaurs with {Aerial}.
  // Excavate: You may discard 2 cards: If you have 5 or more RED Areas, play this Dinosaur. (FAQ 13: needs 2 cards in hand)
  E['BS01-018'] = { keywords: ['Excavate'], reach: ['Aerial'], excavate: excavatePlay(2, 'red', 5) };

  // BS01-019 Alamosaurus — no effect.
  E['BS01-019'] = { keywords: [] };

  // BS01-081 Experimental Amphibian (Event)
  // {Main Phase} Choose up to 1 of your Dinosaurs. That Dinosaur can attack your opponent's Dinosaurs with {Aquatic} during this turn.
  // Excavate: If you have 2 or more RED Areas, up to 1 of your opponent's Dinosaurs gets -3 {attack} during this turn. Then, discard 2 cards.
  E['BS01-081'] = {
    keywords: ['Excavate'],
    mainPhase: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs: it can attack Aquatic Dinosaurs this turn', yours(g, pi), true, c);
        if (t) g.grant(t, 'reach:Aquatic', true);
      },
    },
    excavate: {
      canUse: (g, c) => g.areaCount(c.owner, 'red') >= 2,
      run: async (g, c, pi) => {
        await oppMod(g, c, pi, 'attack', -3);
        await g.discard(pi, 2, 'Experimental Amphibian: discard 2 cards', c);
      },
    },
  };

  // BS01-082 Park Safety Helmet (Event)
  // {On Opponent's Attack} You may take 1 damage: Up to 1 of your Dinosaurs gets +3 {counter} during this battle.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['BS01-082'] = {
    keywords: ['Excavate'],
    onOpponentsAttack: {
      // User ruling (BS01 red review): choosing to play this Event is choosing to take the damage;
      // no second yes/no after paying (declining is done by not playing the card).
      run: async (g, c, pi) => {
        await g.damage(pi, 1);
        const t = await g.pickOne(pi, 'Choose up to 1 of your Dinosaurs to get +3 Counter during this battle', yours(g, pi), true, c);
        if (t) await g.modify(t, 'counter', 3, c, 'battle');
      },
    },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // BS01-083 Imprinting (Continuous Event)
  // {Activate:Main} You may trash this Event: Up to 2 of your Dinosaurs get +1 {attack} during this turn.
  E['BS01-083'] = {
    keywords: ['Continuous'],
    activateMain: [{
      label: 'Imprinting: trash it, up to 2 of your Dinosaurs get +1 Attack this turn',
      cost: (g, c) => trashSelf(g, c),
      run: (g, c) => yourModMany(g, c, c.owner, 'attack', 1, 2),
    }],
  };

  // BS01-093 Dr. Henry Wu (Character)
  // {Activate:Main} You may trash this Character: Choose up to 1 of your RED Dinosaurs. That Dinosaur gains {Pierce} during this turn.
  E['BS01-093'] = {
    keywords: [],
    activateMain: [{
      label: 'Dr. Henry Wu: trash him, a RED Dinosaur gains Pierce this turn',
      cost: (g, c) => trashSelf(g, c),
      run: async (g, c) => {
        const t = await g.pickOne(c.owner, 'Choose up to 1 of your RED Dinosaurs to gain Pierce this turn', yours(g, c.owner, (d) => d.def.color === 'red'), true, c);
        if (t) g.grant(t, 'Pierce', true);
      },
    }],
  };

  // =================== GREEN ===================
  // User rulings (BS01 green, before scripting): optional costs are only offered when the effect could do something;
  // Chasmosaurus once per attack, may rest itself; Orodromeus counts itself.

  // BS01-020 Pachyrhinosaurus
  // {Blocker}
  // {On Play} Choose up to 1 of your opponent's rested Dinosaurs with 4 or less {attack}. That Dinosaur does not stand
  // during your opponent's next Refresh Phase.
  E['BS01-020'] = {
    keywords: ['Blocker'],
    onPlay: async (g, c) => {
      const t = await g.pickOne(c.owner, "Choose up to 1 of your opponent's rested Dinosaurs with 4 or less Attack: it won't stand next Refresh",
        theirs(g, c.owner, (d) => d.rested && g.attackOf(d) <= 4), true, c);
      if (t) g.preventNextStand(t);
    },
  };

  // BS01-021 Triceratops [Female]
  // {On Play} You may discard 1 card: Defeat up to 1 of your opponent's rested Dinosaurs with 2 or less {attack} or {counter}.
  E['BS01-021'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      const targets = () => theirs(g, pi, (d) => d.rested && (g.attackOf(d) <= 2 || g.counterOf(d) <= 2));
      if (!(await mayDiscard(g, c, pi, 1, targets().length > 0, 'Triceratops [Female]: discard 1 card to defeat a rested Dinosaur with 2 or less Attack or Counter?'))) return;
      const t = await g.pickOne(pi, "Defeat up to 1 of your opponent's rested Dinosaurs with 2 or less Attack or Counter", targets(), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // BS01-022 Ankylosaurus [Iron Mace]
  // {When Attacking} You may discard 1 card: Rest up to 1 of your opponent's Dinosaurs with 6 or less Cost.
  E['BS01-022'] = {
    keywords: [],
    whenAttacking: async (g, c) => {
      const pi = c.owner;
      if (!(await mayDiscard(g, c, pi, 1, restableOpp(g, pi, 6).length > 0, 'Ankylosaurus [Iron Mace]: discard 1 card to rest an opposing Dinosaur with 6 or less Cost?'))) return;
      await restOppWithCostAtMost(g, c, pi, 6);
    },
  };

  // BS01-023 Euoplocephalus
  // If you have 2 or more other rested Dinosaurs besides this Dinosaur, this Dinosaur gets +2 {counter}.
  // {Blocker}
  E['BS01-023'] = {
    keywords: ['Blocker'],
    static: (g, c, stat) => (stat === 'counter' && yours(g, c.owner, (d) => d !== c && d.rested).length >= 2 ? 2 : 0),
  };

  // BS01-024 Dracorex
  // {When Defeated} Stand up to 1 of your GREEN Areas.
  E['BS01-024'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const list = g.players[c.owner].areaZone.filter((a) => !a.def.isMarker && a.def.color === 'green' && a.rested);
      const a = await g.pickOne(c.owner, 'Stand up to 1 of your GREEN Areas', list, true, c);
      if (a) { a.rested = false; g.log('A GREEN Area stands.'); }
    },
  };

  // BS01-025 Parasaurolophus [Nublar]
  // {On Play} You may rest 1 other Dinosaur you control: Rest up to 1 of your opponent's Dinosaurs with 6 or less Cost.
  E['BS01-025'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!(await mayRestOwn(g, c, pi, restableOpp(g, pi, 6).length > 0, 'Parasaurolophus: rest 1 other Dinosaur of yours to rest an opposing Dinosaur with 6 or less Cost? (choose one, or skip)'))) return;
      await restOppWithCostAtMost(g, c, pi, 6);
    },
  };

  // BS01-026 Edmontosaurus — no effect.
  E['BS01-026'] = { keywords: [] };

  // BS01-027 Maiasaura
  // {On Play} You may rest 1 other Dinosaur you control: Draw 1 card.
  E['BS01-027'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (await mayRestOwn(g, c, c.owner, true, 'Maiasaura: rest 1 other Dinosaur of yours to draw 1 card? (choose one, or skip)')) await g.draw(c.owner, 1);
    },
  };

  // BS01-028 Corythosaurus — no effect.
  E['BS01-028'] = { keywords: [] };

  // BS01-029 Saurolophus
  // {On Play} Play up to 1 GREEN Dinosaur with 1 or less Cost from your hand.
  E['BS01-029'] = { keywords: [], onPlay: (g, c) => playFromHand(g, c, c.owner, 'green', 1) };

  // BS01-030 Lambeosaurus
  // {Blocker}
  // Excavate: You may discard 1 card: If you have 4 or more GREEN Areas, play this Dinosaur.
  E['BS01-030'] = { keywords: ['Blocker', 'Excavate'], excavate: excavatePlay(1, 'green', 4) };

  // BS01-031 Dryosaurus
  // {Activate:Main} You may rest this Dinosaur: Rest up to 1 of your opponent's Dinosaurs with 1 or less Cost.
  E['BS01-031'] = {
    keywords: [],
    activateMain: [{
      label: 'Dryosaurus: rest it to rest an opposing Dinosaur with 1 or less Cost',
      canUse: (g, c) => !c.rested && restableOpp(g, c.owner, 1).length > 0,
      cost: async (g, c) => { await g.rest(c); return true; },
      run: (g, c) => restOppWithCostAtMost(g, c, c.owner, 1),
    }],
  };

  // BS01-032 Centrosaurus
  // {During Your Turn}{On Play} Rest up to 1 of your opponent's Dinosaurs with 4 or less Cost.
  // Excavate: You may discard 1 card: If you have 2 or more GREEN Areas, play this Dinosaur.
  E['BS01-032'] = {
    keywords: ['Excavate'],
    onPlay: async (g, c) => { if (g.active === c.owner) await restOppWithCostAtMost(g, c, c.owner, 4); },
    excavate: excavatePlay(1, 'green', 2),
  };

  // BS01-033 Psittacosaurus
  // {On Play} Rest up to 1 of your opponent's Dinosaurs with 1 or less Cost.
  E['BS01-033'] = { keywords: [], onPlay: (g, c) => restOppWithCostAtMost(g, c, c.owner, 1) };

  // BS01-034 Leptoceratops — no effect.
  E['BS01-034'] = { keywords: [] };

  // BS01-035 Orodromeus
  // {End of Your Turn} If you have 2 or more rested Dinosaurs on your field, stand this Dinosaur. (Counts itself.)
  E['BS01-035'] = {
    keywords: [],
    endOfYourTurn: [{
      label: 'Orodromeus: stand it (2 or more rested Dinosaurs)',
      mandatory: true,
      canUse: (g, c) => c.rested && yours(g, c.owner, (d) => d.rested).length >= 2,
      run: (g, c) => g.stand(c),
    }],
  };

  // BS01-036 Chasmosaurus
  // {On Opponent's Attack} You may rest 1 of your Dinosaurs: This Dinosaur gets +1 {counter} during this turn.
  E['BS01-036'] = {
    keywords: [],
    onOpponentsAttack: {
      label: 'Chasmosaurus: rest 1 of your Dinosaurs for +1 Counter this turn',
      canUse: (g, c, pi) => yours(g, pi, (d) => !d.rested).length > 0,
      cost: async (g, c, pi) => {
        const t = await g.pickOne(pi, 'Chasmosaurus: choose 1 of your Dinosaurs to rest (it may be Chasmosaurus itself)', yours(g, pi, (d) => !d.rested), false, c);
        if (!t) return false;
        await g.rest(t);
        return true;
      },
      run: (g, c) => g.modify(c, 'counter', 1, c),
    },
  };

  // BS01-037 Homalocephale
  // {When Defeated} Defeat up to 1 of your opponent's rested Dinosaurs with 2 or less Cost.
  E['BS01-037'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const t = await g.pickOne(c.owner, "Defeat up to 1 of your opponent's rested Dinosaurs with 2 or less Cost",
        theirs(g, c.owner, (d) => d.rested && g.costOf(d) <= 2), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // BS01-038 Muttaburrasaurus
  // {Activate:Main} You may rest this Dinosaur: Rest up to 2 of your opponent's Areas.
  E['BS01-038'] = {
    keywords: [],
    activateMain: [{
      label: "Muttaburrasaurus: rest it to rest up to 2 of your opponent's Areas",
      canUse: (g, c) => !c.rested && g.standingAreas(g.opp(c.owner)).length > 0,
      cost: async (g, c) => { await g.rest(c); return true; },
      run: async (g, c) => {
        const areas = await g.pick(c.owner, "Rest up to 2 of your opponent's Areas", g.standingAreas(g.opp(c.owner)), 0, 2, c);
        for (const a of areas) a.rested = true;
        if (areas.length) g.log(areas.length + " of the opponent's Areas are rested.");
      },
    }],
  };

  // BS01-039 Iguanodon — no effect.
  E['BS01-039'] = { keywords: [] };

  // BS01-040 Ouranosaurus
  // {On Play} Rest up to 1 of your opponent's Dinosaurs with 4 or less Cost.
  E['BS01-040'] = { keywords: [], onPlay: (g, c) => restOppWithCostAtMost(g, c, c.owner, 4) };

  // BS01-084 Aviary (Event)
  // {Main Phase} Choose up to 1 of your opponent's Dinosaurs with {Aerial} and 5 or less Cost. That Dinosaur does not
  // stand during your opponent's next Refresh Phase.
  // Excavate: If you have 2 or more GREEN Areas, rest up to 2 of your opponent's Dinosaurs. Then, discard 1 card.
  E['BS01-084'] = {
    keywords: ['Excavate'],
    mainPhase: {
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, "Choose up to 1 of your opponent's Aerial Dinosaurs with 5 or less Cost: it won't stand next Refresh",
          theirs(g, pi, (d) => g.hasKeyword(d, 'Aerial') && g.costOf(d) <= 5), true, c);
        if (t) g.preventNextStand(t);
      },
    },
    excavate: {
      canUse: (g, c) => g.areaCount(c.owner, 'green') >= 2,
      run: async (g, c, pi) => {
        const ts = await g.pick(pi, "Rest up to 2 of your opponent's Dinosaurs", theirs(g, pi, (d) => !d.rested), 0, 2, c);
        for (const t of ts) await g.rest(t);
        await g.discard(pi, 1, 'Aviary: discard 1 card', c);
      },
    },
  };

  // BS01-085 You Didn't Say the Magic Word! (Event)
  // {Main Phase} Up to 1 of your opponent's rested Dinosaurs gets -3 {counter} during this turn.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['BS01-085'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => oppMod(g, c, pi, 'counter', -3, (d) => d.rested, "Choose up to 1 of your opponent's rested Dinosaurs to get -3 Counter this turn") },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // BS01-086 Central Control Computer (Continuous Event)
  // {End of Your Turn} You may trash this Event and rest 2 of your Dinosaurs: Draw 2 cards.
  E['BS01-086'] = {
    keywords: ['Continuous'],
    endOfYourTurn: [{
      label: 'Central Control Computer: trash it and rest 2 of your Dinosaurs to draw 2',
      canUse: (g, c) => yours(g, c.owner, (d) => !d.rested).length >= 2,
      cost: async (g, c) => {
        const ds = await g.pick(c.owner, 'Choose 2 of your Dinosaurs to rest', yours(g, c.owner, (d) => !d.rested), 2, 2, c);
        trashSelf(g, c);
        for (const d of ds) await g.rest(d);
        return true;
      },
      run: (g, c) => g.draw(c.owner, 2),
    }],
  };

  // BS01-094 Dr. Gerald Harding (Character)
  // {Activate:Main} You may trash this Character and return 1 of your rested Dinosaurs with 2 Cost to your hand:
  // Play up to 1 GREEN Dinosaur with 3 or less Cost from your hand.
  // "with 2 Cost" = current Cost exactly 2 (same reading as Acrocanthosaurus "with 1 Attack", approved in BS01 red Q5).
  const geraldReturnable = (g, pi) => yours(g, pi, (d) => d.rested && g.costOf(d) === 2);
  E['BS01-094'] = {
    keywords: [],
    activateMain: [{
      label: 'Dr. Gerald Harding: trash him and return a rested 2-Cost Dinosaur to play a GREEN Dinosaur (3 or less Cost)',
      // Only offered when something could be played afterwards (the returned Dinosaur itself counts if it is GREEN).
      canUse: (g, c) => {
        const ret = geraldReturnable(g, c.owner);
        const handOk = g.players[c.owner].hand.some((d) => d.def.type === 'dinosaur' && d.def.color === 'green' && (d.def.cost || 0) <= 3);
        return ret.length > 0 && (handOk || ret.some((d) => d.def.color === 'green' && (d.def.cost || 0) <= 3));
      },
      cost: async (g, c) => {
        const d = await g.pickOne(c.owner, 'Choose 1 of your rested Dinosaurs with 2 Cost to return to your hand', geraldReturnable(g, c.owner), false, c);
        if (!d) return false;
        trashSelf(g, c);
        await g.bounce(d);
        return true;
      },
      run: (g, c) => playFromHand(g, c, c.owner, 'green', 3),
    }],
  };

  // =================== PURPLE ===================
  // User rulings (BS01 purple, before scripting): Lycaenops's -1 Cost applies when the battle starts;
  // Giganotosaurus must defeat a different Dinosaur. Database keyword tags that the text only mentions don't count
  // (Suchomimus is not Aquatic, Monolophosaurus is not a Blocker; BS01 red Q1).
  const oppCostAtMost = (g, pi, n, f) => theirs(g, pi, (d) => g.costOf(d) <= n && (!f || f(d)));

  // BS01-041 Tyrannosaurus rex [Alpha]
  // {On Play} Defeat up to 1 of your opponent's Dinosaurs with 4 or less Cost.
  E['BS01-041'] = { keywords: [], onPlay: (g, c) => defeatOppWithCostAtMost(g, c, c.owner, 4) };

  // BS01-042 Suchomimus
  // {On Play} Defeat up to 1 of your opponent's Dinosaurs with {Aquatic} and 3 or less Cost.
  E['BS01-042'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const t = await g.pickOne(c.owner, "Defeat up to 1 of your opponent's Aquatic Dinosaurs with 3 or less Cost",
        oppCostAtMost(g, c.owner, 3, (d) => g.hasKeyword(d, 'Aquatic')), true, c);
      if (t) await g.defeat(t, 'effect');
    },
  };

  // BS01-043 Dimetrodon — {Blocker}
  E['BS01-043'] = { keywords: ['Blocker'] };

  // BS01-044 Lycaenops
  // The opposing Dinosaur battling this Dinosaur gets -1 Cost during this turn.
  E['BS01-044'] = {
    keywords: [],
    battleStart: async (g, c, other) => {
      g.log('Lycaenops: the opposing Dinosaur gets -1 Cost.');
      await g.modify(other, 'cost', -1, c);
    },
  };

  // BS01-045 Velociraptor Tribe B
  // {On Play} You may discard 1 card: Your opponent discards 1 card.
  E['BS01-045'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (await mayDiscard(g, c, pi, 1, g.players[g.opp(pi)].hand.length > 0, 'Velociraptor Tribe B: discard 1 card so your opponent discards 1 card?'))
        await oppDiscards(g, c, pi, 1);
    },
  };

  // BS01-046 Velociraptor Tribe C
  // {On Play} If your opponent has 3 or fewer cards in hand, this Dinosaur gains {Rush} during this turn.
  E['BS01-046'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const n = g.players[g.opp(c.owner)].hand.length;
      if (n <= 3) g.grant(c, 'Rush', true); else g.log('Velociraptor Tribe C: opponent has ' + n + ' cards in hand, no Rush.');
    },
  };

  // BS01-047 Utahraptor
  // {When Attacking} You may rest 1 of your Areas: Up to 1 of your opponent's Dinosaurs gets -1 Cost during this turn.
  E['BS01-047'] = {
    keywords: [],
    whenAttacking: async (g, c) => {
      const pi = c.owner;
      if (!theirs(g, pi).length || !g.canRestAreas(pi, 1)) return;
      if (!(await g.yesNo(pi, 'Utahraptor: rest 1 of your Areas to give an opposing Dinosaur -1 Cost this turn?', c))) return;
      await g.restAreas(pi, 1, 'Utahraptor');
      await oppMod(g, c, pi, 'cost', -1);
    },
  };

  // BS01-048 Estemmenosuchus — no effect.
  E['BS01-048'] = { keywords: [] };

  // BS01-049 Giganotosaurus
  // {End of Your Turn} You may defeat 1 of your Dinosaurs: Stand this Dinosaur. (Another Dinosaur; user ruling.)
  E['BS01-049'] = {
    keywords: [],
    endOfYourTurn: [{
      label: 'Giganotosaurus: defeat 1 of your other Dinosaurs to stand it',
      canUse: (g, c) => c.rested && yours(g, c.owner, (d) => d !== c).length > 0,
      cost: async (g, c) => {
        const d = await g.pickOne(c.owner, 'Giganotosaurus: choose 1 of your other Dinosaurs to defeat', yours(g, c.owner, (x) => x !== c), false, c);
        if (!d) return false;
        await g.defeat(d, 'effect');
        return true;
      },
      run: (g, c) => g.stand(c),
    }],
  };

  // BS01-050 Gorgosaurus
  // {During Your Turn}{On Play} Defeat up to 1 of your opponent's Dinosaurs with 2 or less Cost.
  // Excavate: You may discard 1 card: If you have 2 or more PURPLE Areas, play this Dinosaur.
  E['BS01-050'] = {
    keywords: ['Excavate'],
    onPlay: async (g, c) => { if (g.active === c.owner) await defeatOppWithCostAtMost(g, c, c.owner, 2); },
    excavate: excavatePlay(1, 'purple', 2),
  };

  // BS01-051 Timimus
  // If you have 3 or more Dinosaurs with 3 or more Cost on your field, this Dinosaur is not defeated in battle.
  E['BS01-051'] = {
    keywords: [],
    survivesBattle: (g, c) => yours(g, c.owner, (d) => g.costOf(d) >= 3).length >= 3,
  };

  // BS01-052 Alioramus — no effect.
  E['BS01-052'] = { keywords: [] };

  // BS01-053 Troodon pectinodon <Venom>
  // {Critical}
  // Excavate: You may discard 1 card: If you have 3 or more PURPLE Areas, play this Dinosaur.
  E['BS01-053'] = { keywords: ['Critical', 'Excavate'], excavate: excavatePlay(1, 'purple', 3) };

  // BS01-054 Microraptor
  // {Aerial}
  // {On Play} Up to 1 of your opponent's Dinosaurs with 1 or less Cost gets -1 {counter} during this turn.
  E['BS01-054'] = {
    keywords: ['Aerial'],
    onPlay: (g, c) => oppMod(g, c, c.owner, 'counter', -1, (d) => g.costOf(d) <= 1, "Choose up to 1 of your opponent's Dinosaurs with 1 or less Cost to get -1 Counter this turn"),
  };

  // BS01-055 Elaphrosaurus
  // This Dinosaur can also attack your opponent's standing Dinosaurs with 1 or less Cost.
  E['BS01-055'] = { keywords: [], canAttackStanding: (g, c, d) => g.costOf(d) <= 1 };

  // BS01-056 Monolophosaurus
  // {When Attacking} Your opponent cannot use the {Blocker} effect of a Dinosaur with 3 or less Cost during this battle.
  E['BS01-056'] = {
    keywords: [],
    whenAttacking: async (g, c, ctx) => {
      ctx.blockerBans.push((d) => g.costOf(d) <= 3);
      g.log('Dinosaurs with 3 or less Cost cannot use Blocker this battle.');
    },
  };

  // BS01-057 Scutosaurus — no effect.
  E['BS01-057'] = { keywords: [] };

  // BS01-058 Irritator
  // {On Play} You may discard 1 card: Defeat up to 1 of your opponent's Dinosaurs with 1 or less Cost.
  E['BS01-058'] = {
    keywords: [],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (await mayDiscard(g, c, pi, 1, oppCostAtMost(g, pi, 1).length > 0, 'Irritator: discard 1 card to defeat an opposing Dinosaur with 1 or less Cost?'))
        await defeatOppWithCostAtMost(g, c, pi, 1);
    },
  };

  // BS01-059 Sinornithosaurus
  // {When Defeated} You may discard 1 card: Up to 1 of your opponent's Dinosaurs with 3 or less Cost gets -2 {attack} during this turn.
  E['BS01-059'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const pi = c.owner;
      if (await mayDiscard(g, c, pi, 1, oppCostAtMost(g, pi, 3).length > 0, 'Sinornithosaurus: discard 1 card to give an opposing Dinosaur (3 or less Cost) -2 Attack?'))
        await oppMod(g, c, pi, 'attack', -2, (d) => g.costOf(d) <= 3, "Choose up to 1 of your opponent's Dinosaurs with 3 or less Cost to get -2 Attack this turn");
    },
  };

  // BS01-087 Biohazard (Event)
  // {Main Phase} Defeat up to 1 of your opponent's Dinosaurs with 1 or less Cost.
  // Excavate: If you have 2 or more PURPLE Areas, defeat up to 1 of your opponent's Dinosaurs. Then, discard your entire hand.
  E['BS01-087'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => defeatOppWithCostAtMost(g, c, pi, 1) },
    excavate: {
      canUse: (g, c) => g.areaCount(c.owner, 'purple') >= 2,
      run: async (g, c, pi) => {
        const t = await g.pickOne(pi, "Biohazard: defeat up to 1 of your opponent's Dinosaurs", theirs(g, pi), true, c);
        if (t) await g.defeat(t, 'effect');
        const p = g.players[pi];
        const n = p.hand.length;
        for (const h of p.hand.slice()) g.move(h, 'trash');
        g.noteDiscard(pi, n);
        g.log(p.name + ' discards their entire hand.');
      },
    },
  };

  // BS01-088 The Five Deaths (Event)
  // {Main Phase} Up to 1 of your opponent's Dinosaurs gets -1 {counter} during this turn.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['BS01-088'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => oppMod(g, c, pi, 'counter', -1) },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // BS01-089 Crashed Private Jet (Continuous Event)
  // {Activate:Main} You may trash this Event: Defeat up to 1 of your opponent's Dinosaurs with 2 or less Cost.
  E['BS01-089'] = {
    keywords: ['Continuous'],
    activateMain: [{
      label: 'Crashed Private Jet: trash it to defeat an opposing Dinosaur with 2 or less Cost',
      canUse: (g, c) => oppCostAtMost(g, c.owner, 2).length > 0,
      cost: (g, c) => trashSelf(g, c),
      run: (g, c) => defeatOppWithCostAtMost(g, c, c.owner, 2),
    }],
  };

  // BS01-095 Dennis Nedry (Character)
  // {Activate:Main} Play up to 1 Dinosaur with <Venom> and 3 or less Cost from your hand. Then, trash this Character.
  const venomInHand = (g, pi) => g.players[pi].hand.filter((d) => d.def.type === 'dinosaur' && (d.def.traits || []).includes('Venom') && (d.def.cost || 0) <= 3);
  E['BS01-095'] = {
    keywords: [],
    activateMain: [{
      label: 'Dennis Nedry: play a <Venom> Dinosaur (3 or less Cost) from hand, then trash him',
      canUse: (g, c) => venomInHand(g, c.owner).length > 0, // only offered when there's something to play (user ruling)
      run: async (g, c) => {
        const d = await g.pickOne(c.owner, 'Play up to 1 <Venom> Dinosaur with 3 or less Cost from your hand (free)', venomInHand(g, c.owner), true, c);
        if (d) await g.enterField(c.owner, d, 'with Dennis Nedry');
        if (c.zone === 'character') { g.move(c, 'trash'); g.log('Dennis Nedry is trashed.'); }
      },
    }],
  };

  // =================== BLUE ===================
  // User ruling (BS01 blue, before scripting): Tropeognathus may return itself as its cost.
  const drawThenDiscard = async (g, c, pi, n, d) => {
    await g.draw(pi, n);
    await g.discard(pi, d, g.name(c) + ': discard ' + d + ' card(s)', c);
  };

  // BS01-060 Pteranodon
  // {Aerial}
  // {When Attacking} Trash up to 1 of your face-up damage cards.
  E['BS01-060'] = { keywords: ['Aerial'], whenAttacking: (g, c) => trashFaceUpDamage(g, c, c.owner, 1) };

  // BS01-061 Cearadactylus
  // {Aerial}
  // Excavate: You may discard 1 card: If you have 2 or more BLUE Areas, play this Dinosaur.
  E['BS01-061'] = { keywords: ['Aerial', 'Excavate'], excavate: excavatePlay(1, 'blue', 2) };

  // BS01-062 Coelurus
  // {On Play} If you have a Dinosaur with 5 or more Cost on your field, draw 1 card.
  E['BS01-062'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (yours(g, c.owner, (d) => g.costOf(d) >= 5).length) await g.draw(c.owner, 1);
      else g.log('Coelurus: no Dinosaur with 5 or more Cost, no draw.');
    },
  };

  // BS01-063 Othnielia
  // {When Defeated} Look at the top 2 cards of your deck and place all of them on the top or bottom of the deck in any order.
  E['BS01-063'] = { keywords: [], whenDefeated: (g, c) => lookTopPlace(g, c, c.owner, 2) };

  // BS01-064 Tanystropheus — {Aquatic}
  E['BS01-064'] = { keywords: ['Aquatic'] };
  // BS01-065 Rhamphorhynchus — {Aerial}
  E['BS01-065'] = { keywords: ['Aerial'] };
  // BS01-066 Pterodaustro — {Aerial}
  E['BS01-066'] = { keywords: ['Aerial'] };

  // BS01-067 Tropeognathus
  // {Aerial}
  // {On Play} You may return 1 of your Dinosaurs to your hand: Return up to 1 of your opponent's Dinosaurs with 2 or less Cost to its owner's hand.
  E['BS01-067'] = {
    keywords: ['Aerial'],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (!theirs(g, pi, (d) => g.costOf(d) <= 2).length) return;
      const mine = await g.pickOne(pi, 'Tropeognathus: return 1 of your Dinosaurs to your hand (it may be Tropeognathus) to return an opposing Dinosaur with 2 or less Cost? (choose one, or skip)', yours(g, pi), true, c);
      if (!mine) return;
      await g.bounce(mine);
      await bounceOppWithCostAtMost(g, c, pi, 2);
    },
  };

  // BS01-068 Deinosuchus
  // {Aquatic}
  // {On Play} You may discard 1 card: Up to 1 of your opponent's Dinosaurs with {Aquatic} gets -2 {counter} during this turn.
  E['BS01-068'] = {
    keywords: ['Aquatic'],
    onPlay: async (g, c) => {
      const pi = c.owner, aq = (d) => g.hasKeyword(d, 'Aquatic');
      if (await mayDiscard(g, c, pi, 1, theirs(g, pi, aq).length > 0, 'Deinosuchus: discard 1 card to give an opposing Aquatic Dinosaur -2 Counter?'))
        await oppMod(g, c, pi, 'counter', -2, aq, "Choose up to 1 of your opponent's Aquatic Dinosaurs to get -2 Counter this turn");
    },
  };

  // BS01-069 Plesiosaurus
  // {Aquatic}
  // {On Play} You may discard 1 card: Up to 1 of your opponent's Dinosaurs gets -2 {counter} during this turn.
  E['BS01-069'] = {
    keywords: ['Aquatic'],
    onPlay: async (g, c) => {
      const pi = c.owner;
      if (await mayDiscard(g, c, pi, 1, theirs(g, pi).length > 0, 'Plesiosaurus: discard 1 card to give an opposing Dinosaur -2 Counter?'))
        await oppMod(g, c, pi, 'counter', -2);
    },
  };

  // BS01-070 Barasuchus
  // {Aquatic}
  // {When Defeated} You may discard 2 cards: Add this Dinosaur to its owner's hand.
  E['BS01-070'] = {
    keywords: ['Aquatic'],
    whenDefeated: async (g, c) => {
      if (await mayDiscard(g, c, c.owner, 2, c.zone === 'trash', 'Barasuchus: discard 2 cards to return it from the Trash to your hand?')) {
        if (c.zone === 'trash') { g.move(c, 'hand'); g.log('Barasuchus returns to ' + g.players[c.owner].name + "'s hand."); }
      }
    },
  };

  // BS01-071 Pterodactylus
  // {Aerial}
  // {On Play} Return up to 1 of your opponent's Dinosaurs with 1 or less Cost to its owner's hand.
  E['BS01-071'] = { keywords: ['Aerial'], onPlay: (g, c) => bounceOppWithCostAtMost(g, c, c.owner, 1) };

  // BS01-072 Cameroceras
  // {Aquatic}
  // {On Play} Draw 2 cards.
  E['BS01-072'] = { keywords: ['Aquatic'], onPlay: (g, c) => g.draw(c.owner, 2) };

  // BS01-073 Ichthyosaurus
  // {Aquatic}
  // {On Play} Draw 2 cards, then discard 1 card.
  E['BS01-073'] = { keywords: ['Aquatic'], onPlay: (g, c) => drawThenDiscard(g, c, c.owner, 2, 1) };

  // BS01-074 Kronosaurus
  // {Aquatic}
  // {On Play} You may discard 2 cards: Draw 2 cards.
  E['BS01-074'] = {
    keywords: ['Aquatic'],
    onPlay: async (g, c) => {
      if (await mayDiscard(g, c, c.owner, 2, true, 'Kronosaurus: discard 2 cards to draw 2 cards?')) await g.draw(c.owner, 2);
    },
  };

  // BS01-075 Elasmosaurus
  // {Aquatic}
  // {Activate:Main} You may discard 1 card: Return up to 1 of your opponent's Dinosaurs with 1 or less Cost to its owner's hand.
  E['BS01-075'] = {
    keywords: ['Aquatic'],
    activateMain: [{
      label: 'Elasmosaurus: discard 1 card to return an opposing Dinosaur with 1 or less Cost',
      canUse: (g, c) => g.players[c.owner].hand.length > 0 && theirs(g, c.owner, (d) => g.costOf(d) <= 1).length > 0,
      cost: async (g, c) => { await g.discard(c.owner, 1, 'Elasmosaurus: discard 1 card', c); return true; },
      run: (g, c) => bounceOppWithCostAtMost(g, c, c.owner, 1),
    }],
  };

  // BS01-076 Avimimus
  // {When Defeated} You may rest 1 of your Areas: Place this Dinosaur on top of its owner's deck.
  E['BS01-076'] = {
    keywords: [],
    whenDefeated: async (g, c) => {
      const pi = c.owner;
      if (c.zone !== 'trash' || !g.canRestAreas(pi, 1)) return;
      if (!(await g.yesNo(pi, 'Avimimus: rest 1 of your Areas to put it on top of your deck?', c))) return;
      await g.restAreas(pi, 1, 'Avimimus');
      g.move(c, 'deck', 'top');
      g.log('Avimimus is placed on top of ' + g.players[pi].name + "'s deck.");
    },
  };

  // BS01-077 Ornithomimus
  // {On Play} You may discard 2 cards: Draw 1 card.
  E['BS01-077'] = {
    keywords: [],
    onPlay: async (g, c) => {
      if (await mayDiscard(g, c, c.owner, 2, true, 'Ornithomimus: discard 2 cards to draw 1 card?')) await g.draw(c.owner, 1);
    },
  };

  // BS01-078 Dakosaurus — {Aquatic}
  E['BS01-078'] = { keywords: ['Aquatic'] };

  // BS01-079 Quetzalcoatlus
  // {Aerial}
  // Excavate: You may discard 2 cards: If you have 5 or more BLUE Areas, play this Dinosaur.
  E['BS01-079'] = { keywords: ['Aerial', 'Excavate'], excavate: excavatePlay(2, 'blue', 5) };

  // BS01-080 Shonisaurus
  // {Aquatic}
  // {When Attacking} If you have 2 or more Dinosaurs with {Aquatic}, draw 1 card. (Counts itself, as in earlier rulings.)
  E['BS01-080'] = {
    keywords: ['Aquatic'],
    whenAttacking: async (g, c) => {
      const n = yours(g, c.owner, (d) => g.hasKeyword(d, 'Aquatic')).length;
      if (n >= 2) await g.draw(c.owner, 1); else g.log('Shonisaurus: only ' + n + ' Aquatic Dinosaur, no draw.');
    },
  };

  // BS01-090 Excavation Work (Event)
  // {Main Phase} Draw 2 cards, then discard 1 card.
  // Excavate: If you have 2 or more BLUE Areas, trash up to 3 of your face-up damage cards. Then, discard 1 card.
  E['BS01-090'] = {
    keywords: ['Excavate'],
    mainPhase: { run: (g, c, pi) => drawThenDiscard(g, c, pi, 2, 1) },
    excavate: {
      canUse: (g, c) => g.areaCount(c.owner, 'blue') >= 2,
      run: async (g, c, pi) => {
        await trashFaceUpDamage(g, c, pi, 3); // may include Excavation Work itself (FAQ 18)
        await g.discard(pi, 1, 'Excavation Work: discard 1 card', c);
      },
    },
  };

  // BS01-091 Dr. Grant's Hat (Event)
  // {Main Phase} Look at the top 2 cards of your deck and place all of them on the top or bottom of the deck in any order. Then, draw 1 card.
  // Excavate: Up to 1 of your opponent's Dinosaurs gets -1 {attack} during this turn.
  E['BS01-091'] = {
    keywords: ['Excavate'],
    mainPhase: { run: async (g, c, pi) => { await lookTopPlace(g, c, pi, 2); await g.draw(pi, 1); } },
    excavate: { run: (g, c, pi) => oppMinusAttack(g, c, pi) },
  };

  // BS01-092 InGen Site B (Continuous Event)
  // {Activate:Main} You may trash this Event and place 1 Dinosaur on your field at the bottom of your deck: Draw 1 card.
  E['BS01-092'] = {
    keywords: ['Continuous'],
    activateMain: [{
      label: 'InGen Site B: trash it and put 1 of your Dinosaurs on the bottom of your deck to draw 1',
      canUse: (g, c) => yours(g, c.owner).length > 0,
      cost: async (g, c) => {
        const d = await g.pickOne(c.owner, 'InGen Site B: choose 1 of your Dinosaurs to place at the bottom of your deck', yours(g, c.owner), false, c);
        if (!d) return false;
        trashSelf(g, c);
        g.move(d, 'deck', 'bottom'); // not a defeat: no When Defeated
        g.log(g.name(d) + ' is placed at the bottom of the deck.');
        return true;
      },
      run: (g, c) => g.draw(c.owner, 1),
    }],
  };

  // BS01-096 John Raymond Arnold (Character)
  // {Activate:Main} You may trash this Character and return 1 of your BLUE Dinosaurs to your hand: Trash up to 1 of your face-up damage cards.
  E['BS01-096'] = {
    keywords: [],
    activateMain: [{
      label: 'John Raymond Arnold: trash him and return a BLUE Dinosaur to trash 1 face-up damage card',
      canUse: (g, c) => yours(g, c.owner, (d) => d.def.color === 'blue').length > 0 && g.players[c.owner].damageUp.length > 0,
      cost: async (g, c) => {
        const d = await g.pickOne(c.owner, 'Choose 1 of your BLUE Dinosaurs to return to your hand', yours(g, c.owner, (x) => x.def.color === 'blue'), false, c);
        if (!d) return false;
        trashSelf(g, c);
        await g.bounce(d);
        return true;
      },
      run: (g, c) => trashFaceUpDamage(g, c, c.owner, 1),
    }],
  };
})();
