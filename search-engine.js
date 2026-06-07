// Seed search condition matching — pure functions, no WASM dependency
// Condition: { perk: string, mountain: number|'any', mode: 'exact'|'within' }
//
// mode 'exact':  perk appears in the specific mountain's 3 slots
//                positions: (mountain-1)*3 .. mountain*3-1
// mode 'within': perk appears at least once in HM1 through HMmountain
//                positions: 0 .. mountain*3-1
// mountain 'any': perk appears anywhere in HM1-7 (positions 0-20)

// checkCondition: returns true if deck satisfies one condition.
// condition.rerolls (default 0): also check the last rerolls*3 positions of the deck.
function checkCondition(deck, condition) {
  var perkId  = condition.perk;
  var mountain = condition.mountain;
  var rerolls = condition.rerolls || 0;
  var i, start, end;

  if (mountain === 'any') {
    var limit = Math.min(21, deck.length);
    for (i = 0; i < limit; i++) {
      if (deck[i] === perkId) return true;
    }
  } else {
    var m = mountain; // 1-indexed
    if (condition.mode === 'exact') {
      start = (m - 1) * 3;
      end = m * 3;
    } else {
      // 'within'
      start = 0;
      end = m * 3;
    }
    for (i = start; i < end && i < deck.length; i++) {
      if (deck[i] === perkId) return true;
    }
  }

  if (rerolls > 0) {
    start = Math.max(0, deck.length - rerolls * 3);
    for (i = start; i < deck.length; i++) {
      if (deck[i] === perkId) return true;
    }
  }

  return false;
}

// checkAllConditions: returns true only if all conditions are satisfied (AND)
function checkAllConditions(deck, conditions) {
  for (var i = 0; i < conditions.length; i++) {
    if (!checkCondition(deck, conditions[i])) return false;
  }
  return true;
}

// checkConditionMultiPlayer: condition is satisfied if ANY deck satisfies it
function checkConditionMultiPlayer(decks, condition) {
  for (var i = 0; i < decks.length; i++) {
    if (checkCondition(decks[i], condition)) return true;
  }
  return false;
}

// checkAllConditionsMultiPlayer: all conditions must be satisfied (AND),
// each condition independently satisfied by any player (OR across players)
function checkAllConditionsMultiPlayer(decks, conditions) {
  for (var i = 0; i < conditions.length; i++) {
    if (!checkConditionMultiPlayer(decks, conditions[i])) return false;
  }
  return true;
}

// checkAllConditionsAllPlayers: every player must satisfy all conditions (AND across all)
function checkAllConditionsAllPlayers(decks, conditions) {
  if (conditions.length === 0) return true;
  for (var i = 0; i < decks.length; i++) {
    if (!checkAllConditions(decks[i], conditions)) return false;
  }
  return decks.length > 0;
}

// checkAllConditionsWithPlayerMode: each condition carries its own players mode
// condition.players === 'all': every player must satisfy this condition
// condition.players === 'any' (default): at least one player must satisfy it
function checkAllConditionsWithPlayerMode(decks, conditions) {
  for (var i = 0; i < conditions.length; i++) {
    var cond = conditions[i];
    if (cond.players === 'all') {
      if (decks.length === 0) return false;
      for (var j = 0; j < decks.length; j++) {
        if (!checkCondition(decks[j], cond)) return false;
      }
    } else {
      if (!checkConditionMultiPlayer(decks, cond)) return false;
    }
  }
  return true;
}

// getConditionCandidateSlots: returns array of slot keys where condition can be satisfied
// Slot keys: 'hmN' (HM 1-7 initial offer), 'rerollN' (reroll slot 1-based from deck tail)
function getConditionCandidateSlots(deck, condition) {
  var perkId = condition.perk;
  var mountain = condition.mountain;
  var mode = condition.mode;
  var rerolls = condition.rerolls || 0;
  var slots = [];

  var hmStart, hmEnd;
  if (mountain === 'any') {
    hmStart = 1;
    hmEnd = 7;
  } else if (mode === 'exact') {
    hmStart = mountain;
    hmEnd = mountain;
  } else {
    hmStart = 1;
    hmEnd = mountain;
  }

  for (var hm = hmStart; hm <= hmEnd; hm++) {
    var start = (hm - 1) * 3;
    var end = Math.min(hm * 3, deck.length);
    for (var i = start; i < end; i++) {
      if (deck[i] === perkId) { slots.push('hm' + hm); break; }
    }
  }

  for (var r = 1; r <= rerolls; r++) {
    var rEnd = deck.length - (r - 1) * 3;
    var rStart = Math.max(0, deck.length - r * 3);
    for (var i = rStart; i < rEnd; i++) {
      if (deck[i] === perkId) { slots.push('reroll' + r); break; }
    }
  }

  return slots;
}

// bipartiteMatch: returns true if every task can be assigned a unique slot
// candidateLists[i] = array of slot-id strings for task i
function bipartiteMatch(candidateLists) {
  var n = candidateLists.length;
  if (n === 0) return true;
  var matchSlot = {};

  function dfs(taskIdx, visited) {
    var cands = candidateLists[taskIdx];
    for (var k = 0; k < cands.length; k++) {
      var slot = cands[k];
      if (visited[slot]) continue;
      visited[slot] = true;
      if (matchSlot[slot] === undefined || dfs(matchSlot[slot], visited)) {
        matchSlot[slot] = taskIdx;
        return true;
      }
    }
    return false;
  }

  for (var i = 0; i < n; i++) {
    if (!dfs(i, {})) return false;
  }
  return true;
}

// checkAllConditionsWithMatchingAndPlayerMode: like checkAllConditionsWithPlayerMode
// but uses bipartite matching to ensure no two conditions share the same HM/reroll slot.
// Each HM slot (per player) can satisfy at most one condition.
//   players:'all'  → one task per player (each restricted to that player's slots)
//   players:'any'  → one task with slots pooled across all players
function checkAllConditionsWithMatchingAndPlayerMode(decks, conditions) {
  if (conditions.length === 0) return true;
  if (decks.length === 0) return false;

  var taskCandidates = [];

  for (var i = 0; i < conditions.length; i++) {
    var cond = conditions[i];
    if ((cond.players || 'any') === 'all') {
      for (var p = 0; p < decks.length; p++) {
        var rawSlots = getConditionCandidateSlots(decks[p], cond);
        taskCandidates.push(rawSlots.map(function(s) { return 'p' + p + ':' + s; }));
      }
    } else {
      var pooled = [];
      for (var p = 0; p < decks.length; p++) {
        var rawSlots = getConditionCandidateSlots(decks[p], cond);
        for (var s = 0; s < rawSlots.length; s++) {
          pooled.push('p' + p + ':' + rawSlots[s]);
        }
      }
      taskCandidates.push(pooled);
    }
  }

  return bipartiteMatch(taskCandidates);
}

if (typeof module !== 'undefined') {
  module.exports = {
    checkCondition, checkAllConditions,
    checkConditionMultiPlayer, checkAllConditionsMultiPlayer,
    checkAllConditionsAllPlayers, checkAllConditionsWithPlayerMode,
    getConditionCandidateSlots, bipartiteMatch,
    checkAllConditionsWithMatchingAndPlayerMode,
  };
}
