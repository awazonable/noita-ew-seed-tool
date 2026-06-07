'use strict';
const assert = require('assert').strict;
const calc = require('../perk-calculator.js');
const {
  getConditionCandidateSlots, bipartiteMatch,
  checkAllConditionsWithMatchingAndPlayerMode,
} = require('../search-engine.js');

(async () => {
  await calc.initWasm();

  const { sx, sy } = calc.getEwSeed('76561198208852417');
  const deck1 = calc.generatePerkDeck(3280915446, sx, sy);
  // HM1: [INVISIBILITY, NO_WAND_EDITING, TELEPORTITIS_DODGE]
  const deck2 = calc.generatePerkDeck(11111111, sx, sy);
  // HM1: [STAINLESS_ARMOUR, PROTECTION_EXPLOSION, EXTRA_SHOP_ITEM]
  const deck3 = calc.generatePerkDeck(12345678, sx, sy);
  // HM1: [REVENGE_EXPLOSION, NO_MORE_SHUFFLE, NO_WAND_EDITING]

  // ---- getConditionCandidateSlots ----

  {
    // Non-stackable perk at HM1 → only 'hm1'
    const slots = getConditionCandidateSlots(deck1, { perk: 'INVISIBILITY', mountain: 1, mode: 'exact' });
    assert.deepEqual(slots, ['hm1'], 'INVISIBILITY exact HM1 → [hm1]');
    console.log('PASS: getConditionCandidateSlots exact HM1');
  }

  {
    // Non-stackable perk not in HM1
    const slots = getConditionCandidateSlots(deck1, { perk: 'STAINLESS_ARMOUR', mountain: 1, mode: 'exact' });
    assert.deepEqual(slots, [], 'STAINLESS_ARMOUR not in HM1 → []');
    console.log('PASS: getConditionCandidateSlots exact HM1 perk absent');
  }

  {
    // 'within' mode: check HM1 through HM3
    // INVISIBILITY is non-stackable and only in HM1 → candidates = ['hm1']
    const slots = getConditionCandidateSlots(deck1, { perk: 'INVISIBILITY', mountain: 3, mode: 'within' });
    assert.deepEqual(slots, ['hm1'], 'INVISIBILITY within HM3 → [hm1] (only in HM1)');
    console.log('PASS: getConditionCandidateSlots within HM3 non-stackable');
  }

  {
    // HM2 perk not in HM1 range for within-HM1
    const hm2perk = deck1[3];
    const slots = getConditionCandidateSlots(deck1, { perk: hm2perk, mountain: 1, mode: 'within' });
    assert.deepEqual(slots, [], 'HM2 perk within HM1 → [] (perk not in HM1)');
    console.log('PASS: getConditionCandidateSlots within HM1 HM2-perk absent');
  }

  {
    // HM2 perk in within-HM2
    const hm2perk = deck1[3];
    const slots = getConditionCandidateSlots(deck1, { perk: hm2perk, mountain: 2, mode: 'within' });
    assert(slots.includes('hm2'), 'HM2 perk within HM2 → includes hm2');
    console.log('PASS: getConditionCandidateSlots within HM2 HM2-perk found');
  }

  {
    // mountain='any' → perk found at its actual HM
    const slots = getConditionCandidateSlots(deck1, { perk: 'INVISIBILITY', mountain: 'any', mode: 'exact' });
    assert(slots.includes('hm1'), 'INVISIBILITY any → includes hm1');
    assert(!slots.includes('hm2'), 'INVISIBILITY any → not hm2 (non-stackable, only one occurrence)');
    console.log('PASS: getConditionCandidateSlots any mountain');
  }

  {
    // Reroll slot 1
    const r1perk = deck1[deck1.length - 1];
    const slots = getConditionCandidateSlots(deck1, { perk: r1perk, mountain: 'any', mode: 'exact', rerolls: 1 });
    assert(slots.includes('reroll1'), 'reroll slot 1 perk found with rerolls:1');
    console.log('PASS: getConditionCandidateSlots reroll slot');
  }

  {
    // Reroll slot 1 perk NOT found without rerolls enabled
    const r1perk = deck1[deck1.length - 1];
    const initialSet = new Set(deck1.slice(0, 21));
    if (!initialSet.has(r1perk)) {
      const slots = getConditionCandidateSlots(deck1, { perk: r1perk, mountain: 'any', mode: 'exact', rerolls: 0 });
      assert(!slots.includes('reroll1'), 'reroll-only perk not found when rerolls:0');
      console.log('PASS: getConditionCandidateSlots rerolls:0 excludes reroll slots');
    } else {
      console.log('SKIP: reroll slot 1 perk also in initial offers, skip this test');
    }
  }

  // ---- bipartiteMatch ----

  {
    assert(bipartiteMatch([]), 'no tasks → true');
    console.log('PASS: bipartiteMatch empty');
  }

  {
    assert(bipartiteMatch([['hm1']]), 'one task one slot → true');
    assert(!bipartiteMatch([[  ]]), 'one task no slots → false');
    console.log('PASS: bipartiteMatch single task');
  }

  {
    assert(bipartiteMatch([['hm1'], ['hm2']]), 'two tasks different slots → true');
    assert(!bipartiteMatch([['hm1'], ['hm1']]), 'two tasks same slot → false');
    console.log('PASS: bipartiteMatch conflict detection');
  }

  {
    // Augmenting path: C0 has [hm1,hm2], C1 has [hm1]
    // Greedy would assign C0→hm1, then fail for C1. Augmenting path: C0→hm2, C1→hm1 → success
    assert(bipartiteMatch([['hm1', 'hm2'], ['hm1']]), 'augmenting path resolves conflict');
    console.log('PASS: bipartiteMatch augmenting path');
  }

  {
    // Three tasks, three distinct slots
    assert(bipartiteMatch([['hm1'], ['hm2'], ['hm3']]), 'three tasks three slots → true');
    // Three tasks competing for two slots → false
    assert(!bipartiteMatch([['hm1', 'hm2'], ['hm1', 'hm2'], ['hm1', 'hm2']]), '3 tasks 2 slots → false');
    console.log('PASS: bipartiteMatch larger cases');
  }

  // ---- checkAllConditionsWithMatchingAndPlayerMode: basic ----

  {
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], []),
      'empty conditions → true');
    assert(!checkAllConditionsWithMatchingAndPlayerMode([], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'any' },
    ]), 'no decks + conditions → false');
    assert(checkAllConditionsWithMatchingAndPlayerMode([], []),
      'no decks no conditions → true');
    console.log('PASS: checkAllConditionsWithMatchingAndPlayerMode edge cases');
  }

  {
    // Single condition satisfied
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'any' },
    ]), 'single satisfied condition → true');
    // Single condition not satisfied
    assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'STAINLESS_ARMOUR', mountain: 1, mode: 'exact', players: 'any' },
    ]), 'single unsatisfied condition → false');
    console.log('PASS: checkAllConditionsWithMatchingAndPlayerMode single condition');
  }

  {
    // Two conditions, different HMs → valid matching
    const hm1perk = deck1[0]; // INVISIBILITY at HM1
    const hm2perk = deck1[3]; // first perk of HM2
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: hm1perk, mountain: 1, mode: 'exact',  players: 'any' },
      { perk: hm2perk, mountain: 2, mode: 'within', players: 'any' },
    ]), 'two conditions different HMs → valid matching');
    console.log('PASS: checkAllConditionsWithMatchingAndPlayerMode two conditions different HMs');
  }

  // ---- Regression: issue #58 false positive ----
  // Both INVISIBILITY and NO_WAND_EDITING are non-stackable and only appear in HM1 of deck1.
  // Old checkAllConditionsWithPlayerMode would return true (false positive).
  // New function must return false: HM1 can only satisfy ONE condition.
  {
    // Verify both perks are in HM1
    assert(deck1[0] === 'INVISIBILITY' || deck1[1] === 'INVISIBILITY' || deck1[2] === 'INVISIBILITY',
      'INVISIBILITY is in HM1 of deck1');
    assert(deck1[0] === 'NO_WAND_EDITING' || deck1[1] === 'NO_WAND_EDITING' || deck1[2] === 'NO_WAND_EDITING',
      'NO_WAND_EDITING is in HM1 of deck1');

    // Both are non-stackable → only appear once → only in HM1
    assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY',    mountain: 1, mode: 'exact',  players: 'any' },
      { perk: 'NO_WAND_EDITING', mountain: 3, mode: 'within', players: 'any' },
    ]), 'issue #58 regression: both perks only at HM1, HM1 can satisfy at most one → false');
    console.log('PASS: regression #58 — false positive eliminated');
  }

  {
    // Counter-example: INVISIBILITY at HM1 + a perk that genuinely appears in HM2+
    // HM2 perk with 'within HM3' condition can be matched to HM2 → valid
    const hm2perk = deck1[3];
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact',  players: 'any' },
      { perk: hm2perk,         mountain: 3, mode: 'within', players: 'any' },
    ]), 'C1→HM1, C2→HM2 is a valid matching (HM2 perk within HM3)');
    console.log('PASS: regression #58 — valid case still matches');
  }

  // ---- Three conditions, game-verified HM1 deck ----
  // All three HM1 perks in same deck → only ONE can be picked at HM1 → false
  {
    assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY',      mountain: 1, mode: 'exact', players: 'any' },
      { perk: 'NO_WAND_EDITING',   mountain: 1, mode: 'exact', players: 'any' },
      { perk: 'TELEPORTITIS_DODGE', mountain: 1, mode: 'exact', players: 'any' },
    ]), 'three HM1-only perks at same mountain → no valid matching');
    console.log('PASS: three HM1 conditions → false (only one pick per HM)');
  }

  // ---- players:'all' mode ----
  {
    // Both players have the perk in HM1 → each independently matched to their own hm1 slot
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1, deck3], [
      { perk: 'NO_WAND_EDITING', mountain: 1, mode: 'exact', players: 'all' },
    ]), 'all: both deck1 and deck3 have NO_WAND_EDITING in HM1');
    console.log('PASS: players:all single condition both players satisfy');
  }

  {
    // One player lacks the perk
    assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1, deck2], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'all' },
    ]), 'all: deck2 lacks INVISIBILITY in HM1 → false');
    console.log('PASS: players:all one player fails → false');
  }

  {
    // Two 'all' conditions, different HMs per player
    // deck1: HM1=[INVISIBILITY,NO_WAND_EDITING,TELEPORTITIS_DODGE], deck3: HM1=[REVENGE_EXPLOSION,NO_MORE_SHUFFLE,NO_WAND_EDITING]
    // C1(all): NO_WAND_EDITING at HM1 → both players have it at HM1
    // C2(all): INVISIBILITY any → deck1 has it somewhere, deck3 may or may not
    const deckInvisSlots1 = getConditionCandidateSlots(deck1, { perk: 'INVISIBILITY', mountain: 'any', mode: 'exact' });
    const deckInvisSlots3 = getConditionCandidateSlots(deck3, { perk: 'INVISIBILITY', mountain: 'any', mode: 'exact' });
    if (deckInvisSlots1.length > 0 && deckInvisSlots3.length > 0) {
      assert(checkAllConditionsWithMatchingAndPlayerMode([deck1, deck3], [
        { perk: 'NO_WAND_EDITING', mountain: 1, mode: 'exact', players: 'all' },
        { perk: 'INVISIBILITY',    mountain: 'any', mode: 'exact', players: 'all' },
      ]), 'all: both players have NO_WAND_EDITING@HM1 and INVISIBILITY somewhere');
      console.log('PASS: players:all two conditions both players satisfy');
    } else {
      console.log('SKIP: INVISIBILITY not present in both decks for all-players test');
    }
  }

  // ---- mixed players:'any' and players:'all' ----
  {
    // C1(any): INVISIBILITY@HM1 deck1 satisfies
    // C2(all): NO_WAND_EDITING@HM1 both deck1 and deck3 satisfy
    // deck1 HM1 has both INVISIBILITY and NO_WAND_EDITING
    // Tasks: (C1,any)=[p0:hm1], (C2,all,p0)=[p0:hm1], (C2,all,p1)=[p1:hm1]
    // p0:hm1 is needed by both C1-any and C2-all-p0 → conflict!
    assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1, deck3], [
      { perk: 'INVISIBILITY',    mountain: 1, mode: 'exact', players: 'any' },
      { perk: 'NO_WAND_EDITING', mountain: 1, mode: 'exact', players: 'all' },
    ]), 'mixed: C1(any) and C2(all) both need deck1:HM1 → conflict → false');
    console.log('PASS: mixed any+all conflict at same player slot → false');
  }

  {
    // Single-player: C1(any) at HM1, C2(all) at HM2 → different slots, no conflict
    // deck1: INVISIBILITY at HM1, deck1[3] at HM2
    const hm2perk0 = deck1[3];
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'any' },
      { perk: hm2perk0,        mountain: 2, mode: 'exact', players: 'all' },
    ]), 'single player: C1(any)→HM1, C2(all)→HM2 → no slot conflict');
    console.log('PASS: mixed any+all no conflict (single player, different HMs) → true');
  }

  // ---- Reroll slots ----
  {
    // Two conditions: one in initial offer (HM2), one only in reroll slot 1
    const hm2perk = deck1[3];
    const r1Set = new Set(deck1.slice(deck1.length - 3));
    const initialSet = new Set(deck1.slice(0, 21));
    const reroll1Only = Array.from(r1Set).find(function(p) { return !initialSet.has(p); });

    if (reroll1Only) {
      assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
        { perk: hm2perk,      mountain: 2, mode: 'exact',  players: 'any' },
        { perk: reroll1Only,  mountain: 'any', mode: 'exact', players: 'any', rerolls: 1 },
      ]), 'two conditions: one HM2, one reroll1 → different slots → valid');
      console.log('PASS: two conditions different slots (HM vs reroll) → true');
    } else {
      console.log('SKIP: no reroll-only perk found for reroll conflict test');
    }
  }

  {
    // Two conditions both needing reroll slot 1 → conflict
    const r1Perks = deck1.slice(deck1.length - 3);
    const initialSet = new Set(deck1.slice(0, 21));
    const reroll1Exclusives = r1Perks.filter(function(p) { return !initialSet.has(p); });

    if (reroll1Exclusives.length >= 2) {
      assert(!checkAllConditionsWithMatchingAndPlayerMode([deck1], [
        { perk: reroll1Exclusives[0], mountain: 'any', mode: 'exact', players: 'any', rerolls: 1 },
        { perk: reroll1Exclusives[1], mountain: 'any', mode: 'exact', players: 'any', rerolls: 1 },
      ]), 'two conditions both only in reroll1 → conflict → false');
      console.log('PASS: two reroll1-only conditions → false');
    } else {
      console.log('SKIP: not enough reroll-only perks for reroll conflict test');
    }
  }

  // ---- players mode defaults to 'any' when omitted ----
  {
    assert(checkAllConditionsWithMatchingAndPlayerMode([deck1], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact' }, // no players field
    ]), 'players omitted → defaults to any');
    console.log('PASS: players field defaults to any');
  }

  // ---- empty decks edge cases ----
  {
    assert(!checkAllConditionsWithMatchingAndPlayerMode([], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'any' },
    ]), 'empty decks + any condition → false');
    assert(!checkAllConditionsWithMatchingAndPlayerMode([], [
      { perk: 'INVISIBILITY', mountain: 1, mode: 'exact', players: 'all' },
    ]), 'empty decks + all condition → false');
    console.log('PASS: empty decks → false for non-empty conditions');
  }

  console.log('\nAll search-engine-matching tests passed!');
})().catch(err => { console.error(err); process.exit(1); });
