/**
 * POKER JOKER — Google Apps Script backend (generated file, do not edit by hand).
 * Source: src/backend and src/engine in the poker-joker repository.
 * Build: npm run build:gas
 */
"use strict";
var PokerJoker = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/backend/gas-entry.ts
  var gas_entry_exports = {};
  __export(gas_entry_exports, {
    api: () => api,
    doGet: () => doGet,
    doPost: () => doPost,
    setup: () => setup
  });

  // src/engine/cards.ts
  var RANKS = "23456789TJQKA";
  var SUITS = "cdhs";
  function newDeck() {
    const deck = [];
    for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
    return deck;
  }
  function shuffle(deck, randInt) {
    const d = deck.slice();
    for (let i = d.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      if (j < 0 || j > i || !Number.isInteger(j)) throw new Error("Random source returned an out-of-range value");
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }
  function rankValue(c) {
    return RANKS.indexOf(c[0]) + 2;
  }
  function isValidCard(c) {
    return typeof c === "string" && c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1]);
  }

  // src/engine/evaluator.ts
  var HAND_NAMES = [
    "High card",
    "One pair",
    "Two pair",
    "Three of a kind",
    "Straight",
    "Flush",
    "Full house",
    "Four of a kind",
    "Straight flush",
    "Royal flush"
  ];
  var BASE = 15;
  function pack(category, kickers) {
    var _a;
    let s = category;
    for (let i = 0; i < 5; i++) s = s * BASE + ((_a = kickers[i]) != null ? _a : 0);
    return s;
  }
  function evaluate5(cards) {
    var _a;
    if (cards.length !== 5) throw new Error("evaluate5 needs 5 cards");
    const ranks = cards.map(rankValue).sort((a, b) => b - a);
    const suits = cards.map((c) => c[1]);
    const flush = suits.every((s) => s === suits[0]);
    const uniq = [...new Set(ranks)];
    let straightHigh = 0;
    if (uniq.length === 5) {
      if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
      else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5;
    }
    const counts = /* @__PURE__ */ new Map();
    for (const r of ranks) counts.set(r, ((_a = counts.get(r)) != null ? _a : 0) + 1);
    const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const ordered = groups.map((g) => g[0]);
    let category;
    let kickers;
    if (straightHigh && flush) {
      category = straightHigh === 14 ? 9 : 8;
      kickers = [straightHigh];
    } else if (groups[0][1] === 4) {
      category = 7;
      kickers = ordered;
    } else if (groups[0][1] === 3 && groups[1][1] === 2) {
      category = 6;
      kickers = ordered;
    } else if (flush) {
      category = 5;
      kickers = ranks;
    } else if (straightHigh) {
      category = 4;
      kickers = [straightHigh];
    } else if (groups[0][1] === 3) {
      category = 3;
      kickers = ordered;
    } else if (groups[0][1] === 2 && groups[1][1] === 2) {
      category = 2;
      kickers = ordered;
    } else if (groups[0][1] === 2) {
      category = 1;
      kickers = ordered;
    } else {
      category = 0;
      kickers = ranks;
    }
    return { score: pack(category, kickers), category, name: HAND_NAMES[category], best: cards.slice() };
  }
  function evaluate(cards) {
    if (cards.length < 5 || cards.length > 7) throw new Error("evaluate needs 5 to 7 cards");
    if (!cards.every(isValidCard)) throw new Error("Invalid card");
    if (new Set(cards).size !== cards.length) throw new Error("Duplicate card");
    let best = null;
    const n = cards.length;
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        for (let c = b + 1; c < n; c++)
          for (let d = c + 1; d < n; d++)
            for (let e = d + 1; e < n; e++) {
              const v = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
              if (!best || v.score > best.score) best = v;
            }
    return best;
  }

  // src/engine/types.ts
  var GameError = class extends Error {
    constructor(message, code = "invalid") {
      super(message);
      __publicField(this, "code", code);
    }
  };

  // src/engine/game.ts
  function makeCtx(now, randInt) {
    return { now, randInt, ledger: [], events: [] };
  }
  var MAX_EVENTS = 60;
  var MAX_HISTORY = 40;
  function validateConfig(c) {
    const int = (v) => Number.isInteger(v) && v > 0;
    if (!c.name || c.name.trim().length === 0 || c.name.length > 40) throw new GameError("Table name must be 1–40 characters.");
    if (!Number.isInteger(c.maxPlayers) || c.maxPlayers < 2 || c.maxPlayers > 8) throw new GameError("Maximum players must be between 2 and 8.");
    if (!int(c.startingChips) || c.startingChips > 1e9) throw new GameError("Starting chips must be a positive whole number.");
    if (!int(c.smallBlind) || !int(c.bigBlind)) throw new GameError("Blinds must be positive whole numbers.");
    if (c.smallBlind > c.bigBlind) throw new GameError("Small blind cannot be bigger than the big blind.");
    if (c.bigBlind > c.startingChips) throw new GameError("Big blind cannot be more than the starting chips.");
    if (!Number.isInteger(c.graceSeconds) || c.graceSeconds < 30 || c.graceSeconds > 3600) throw new GameError("Grace period must be 30–3600 seconds.");
    if (c.cardMode !== "digital" && c.cardMode !== "physical") throw new GameError("Unknown card mode.");
  }
  function createTableState(code, config, now) {
    validateConfig(config);
    return {
      code,
      version: 0,
      createdAt: now,
      updatedAt: now,
      config,
      phase: "lobby",
      paused: null,
      players: [],
      hand: null,
      handCount: 0,
      lastDealerId: null,
      chipsIssued: 0,
      proposals: [],
      history: [],
      stats: { totalPotted: 0, largestPot: 0, largestPotHand: 0 },
      events: []
    };
  }
  function player(state, id) {
    const p = state.players.find((x) => x.id === id);
    if (!p) throw new GameError("Player not found at this table.", "not_found");
    return p;
  }
  function nameOf(state, id) {
    var _a, _b;
    return (_b = (_a = state.players.find((x) => x.id === id)) == null ? void 0 : _a.name) != null ? _b : "Unknown";
  }
  function logEvent(state, ctx, type, text, playerId) {
    var _a;
    const ev = { type, text, playerId, hand: (_a = state.hand) == null ? void 0 : _a.no, at: ctx.now };
    state.events.push(ev);
    if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
    ctx.events.push(ev);
  }
  function ledger(state, ctx, type, p, amount, note) {
    var _a, _b;
    ctx.ledger.push({ type, playerId: p.id, amount, balanceAfter: p.stack, hand: (_b = (_a = state.hand) == null ? void 0 : _a.no) != null ? _b : state.handCount, note, at: ctx.now });
  }
  function seatedPlayers(state) {
    return state.players.filter((p) => !p.left);
  }
  function addPlayer(state, info, ctx) {
    if (state.phase === "ended") throw new GameError("This session has ended.");
    const name = info.name.trim();
    if (name.length < 1 || name.length > 20) throw new GameError("Nickname must be 1–20 characters.");
    const seated = seatedPlayers(state);
    if (seated.length >= state.config.maxPlayers) throw new GameError("This table is full.", "full");
    if (state.players.some((p2) => p2.name.toLowerCase() === name.toLowerCase()))
      throw new GameError("That nickname is already taken at this table.", "name_taken");
    const taken = new Set(seated.map((p2) => p2.seat));
    let seat = info.seat;
    if (seat !== void 0) {
      if (!Number.isInteger(seat) || seat < 0 || seat >= state.config.maxPlayers) throw new GameError("Invalid seat.");
      if (taken.has(seat)) throw new GameError("That seat is taken.", "seat_taken");
    } else {
      seat = 0;
      while (taken.has(seat)) seat++;
    }
    const p = {
      id: info.id,
      name,
      seat,
      stack: state.config.startingChips,
      profileId: info.profileId,
      joinedAt: ctx.now,
      left: false,
      sittingOut: false,
      buyIn: state.config.startingChips,
      won: 0,
      lost: 0,
      handsPlayed: 0
    };
    state.players.push(p);
    state.chipsIssued += p.stack;
    ledger(state, ctx, "initial_allocation", p, p.stack, "Starting chips");
    logEvent(state, ctx, "join", `${p.name} sat down with ${p.stack}.`, p.id);
    return p;
  }
  function eligibleForHand(state, presence, now) {
    const graceMs = state.config.graceSeconds * 1e3;
    return seatedPlayers(state).filter((p) => p.stack > 0 && !p.sittingOut).filter((p) => {
      const seen = presence[p.id];
      return seen === void 0 ? true : now - seen <= graceMs;
    }).sort((a, b) => a.seat - b.seat);
  }
  function nextBySeat(players, afterSeat) {
    var _a;
    const sorted = players.slice().sort((a, b) => a.seat - b.seat);
    return (_a = sorted.find((p) => p.seat > afterSeat)) != null ? _a : sorted[0];
  }
  function startHand(state, ctx, presence = {}) {
    var _a, _b;
    if (state.phase === "ended") throw new GameError("This session has ended.");
    if (state.paused) throw new GameError("The game is paused.");
    if (state.hand && !state.hand.result) throw new GameError("A hand is already in progress.", "conflict");
    const players = eligibleForHand(state, presence, ctx.now);
    if (players.length < 2) throw new GameError("At least two players with chips are needed to deal.");
    let dealer;
    const prev = state.lastDealerId ? state.players.find((p) => p.id === state.lastDealerId) : null;
    if (!prev) {
      dealer = players[ctx.randInt(players.length)];
    } else {
      dealer = nextBySeat(players, prev.seat);
    }
    const order = [];
    let cur = dealer;
    for (let i = 0; i < players.length; i++) {
      cur = nextBySeat(players, cur.seat);
      order.push(cur.id);
    }
    const headsUp = order.length === 2;
    const sbId = headsUp ? dealer.id : order[0];
    const bbId = headsUp ? order[0] : order[1];
    const deck = shuffle(newDeck(), ctx.randInt);
    const hand = {
      no: state.handCount + 1,
      dealerId: dealer.id,
      sbId,
      bbId,
      order,
      deck,
      hole: {},
      board: [],
      street: "preflop",
      currentBet: 0,
      minRaise: state.config.bigBlind,
      toAct: null,
      streetBet: {},
      total: {},
      folded: {},
      allIn: {},
      acted: {},
      betAtAction: {},
      actions: [],
      turnStartedAt: ctx.now
    };
    for (const id of order) {
      hand.streetBet[id] = 0;
      hand.total[id] = 0;
      hand.folded[id] = false;
      hand.allIn[id] = false;
      hand.acted[id] = false;
    }
    state.hand = hand;
    state.handCount = hand.no;
    state.lastDealerId = dealer.id;
    state.phase = "playing";
    state.proposals = state.proposals.filter((p) => p.type !== "end_session");
    for (let r = 0; r < 2; r++)
      for (const id of order) {
        ((_b = (_a = hand.hole)[id]) != null ? _b : _a[id] = []).push(hand.deck.pop());
      }
    logEvent(state, ctx, "hand_start", `Hand #${hand.no}. ${nameOf(state, dealer.id)} has the dealer button.`);
    postBlind(state, ctx, sbId, state.config.smallBlind, "small blind");
    postBlind(state, ctx, bbId, state.config.bigBlind, "big blind");
    hand.currentBet = state.config.bigBlind;
    hand.minRaise = state.config.bigBlind;
    const bbIdx = order.indexOf(bbId);
    hand.toAct = order[(bbIdx + 1) % order.length];
    hand.turnStartedAt = ctx.now;
    advanceIfNeeded(state, ctx);
    assertReconciled(state);
    return hand;
  }
  function commit(state, ctx, id, chips, type, note) {
    const hand = state.hand;
    const p = player(state, id);
    if (chips < 0 || !Number.isInteger(chips)) throw new GameError("Invalid chip amount.");
    if (chips > p.stack) throw new GameError("Not enough chips.");
    p.stack -= chips;
    hand.streetBet[id] += chips;
    hand.total[id] += chips;
    if (p.stack === 0) hand.allIn[id] = true;
    ledger(state, ctx, type, p, -chips, note);
  }
  function postBlind(state, ctx, id, amount, label) {
    const p = player(state, id);
    const chips = Math.min(amount, p.stack);
    commit(state, ctx, id, chips, "blind", label);
    logEvent(state, ctx, "blind", `${p.name} posts the ${label} (${chips}${p.stack === 0 ? ", all-in" : ""}).`, id);
  }
  function legalActions(state, id) {
    var _a, _b;
    const none = {
      isTurn: false,
      canFold: false,
      canCheck: false,
      canCall: false,
      callAmount: 0,
      callIsAllIn: false,
      canBet: false,
      canRaise: false,
      minTo: 0,
      maxTo: 0,
      canAllIn: false,
      stack: 0,
      streetBet: 0,
      currentBet: 0
    };
    const hand = state.hand;
    const p = state.players.find((x) => x.id === id);
    if (!hand || !p || hand.result || hand.toAct !== id || state.paused || hand.street === "showdown") return { ...none, stack: (_a = p == null ? void 0 : p.stack) != null ? _a : 0 };
    const streetBet = hand.streetBet[id];
    const toCall = Math.max(0, hand.currentBet - streetBet);
    const maxTo = streetBet + p.stack;
    const reopened = !hand.acted[id] || hand.currentBet - ((_b = hand.betAtAction[id]) != null ? _b : 0) >= hand.minRaise;
    const othersCanAct = hand.order.some((o) => o !== id && !hand.folded[o] && !hand.allIn[o]);
    const canBet = hand.currentBet === 0 && p.stack > 0 && othersCanAct;
    const canRaise = hand.currentBet > 0 && p.stack > toCall && reopened && othersCanAct;
    const minTo = canBet ? Math.min(state.config.bigBlind, maxTo) : canRaise ? Math.min(hand.currentBet + hand.minRaise, maxTo) : 0;
    return {
      isTurn: true,
      canFold: true,
      canCheck: toCall === 0,
      canCall: toCall > 0,
      callAmount: Math.min(toCall, p.stack),
      callIsAllIn: toCall > 0 && p.stack <= toCall,
      canBet,
      canRaise,
      minTo,
      maxTo: canBet || canRaise ? maxTo : 0,
      canAllIn: p.stack > 0 && (canBet || canRaise || toCall >= p.stack),
      stack: p.stack,
      streetBet,
      currentBet: hand.currentBet
    };
  }
  function applyMove(state, id, move, ctx) {
    if (state.phase === "ended") throw new GameError("This session has ended.");
    const hand = state.hand;
    if (!hand || hand.result || state.phase !== "playing") throw new GameError("There is no hand in progress.");
    if (state.paused) throw new GameError("The game is paused.");
    if (hand.toAct !== id) throw new GameError("It's not your turn.", "not_your_turn");
    const legal = legalActions(state, id);
    const p = player(state, id);
    const prevBet = hand.currentBet;
    switch (move.type) {
      case "fold": {
        hand.folded[id] = true;
        hand.acted[id] = true;
        ctx.ledger.push({
          type: "fold",
          playerId: id,
          amount: 0,
          balanceAfter: p.stack,
          hand: hand.no,
          note: `Folded; ${hand.total[id]} already in the pot is forfeited`,
          at: ctx.now
        });
        logEvent(state, ctx, "fold", `${p.name} folds.`, id);
        break;
      }
      case "check": {
        if (!legal.canCheck) throw new GameError("You cannot check: there is a bet to call.");
        hand.acted[id] = true;
        hand.betAtAction[id] = hand.currentBet;
        logEvent(state, ctx, "check", `${p.name} checks.`, id);
        break;
      }
      case "call": {
        if (!legal.canCall) throw new GameError("There is nothing to call.");
        const chips = legal.callAmount;
        commit(state, ctx, id, chips, hand.allIn[id] || chips === p.stack ? "all_in" : "call", "Call");
        hand.acted[id] = true;
        hand.betAtAction[id] = hand.currentBet;
        logEvent(state, ctx, "call", `${p.name} calls ${chips}${hand.allIn[id] ? " and is all-in" : ""}.`, id);
        break;
      }
      case "bet":
      case "raise":
      case "allin": {
        let to;
        if (move.type === "allin") {
          if (!legal.canAllIn) throw new GameError("You cannot go all-in right now; you may only call or fold.");
          to = legal.streetBet + p.stack;
          if (to <= hand.currentBet) {
            commit(state, ctx, id, p.stack, "all_in", "All-in call");
            hand.acted[id] = true;
            hand.betAtAction[id] = hand.currentBet;
            logEvent(state, ctx, "allin", `${p.name} calls all-in for ${to}.`, id);
            break;
          }
        } else {
          to = Number(move.amount);
          if (!Number.isInteger(to)) throw new GameError("Enter a whole number of chips.");
          if (move.type === "bet" && !legal.canBet) throw new GameError(hand.currentBet > 0 ? "There is already a bet; raise instead." : "You cannot bet now.");
          if (move.type === "raise" && !legal.canRaise) throw new GameError(hand.currentBet === 0 ? "There is no bet to raise; bet instead." : "Betting has not been re-opened to you; you may only call or fold.");
          if (to > legal.maxTo) throw new GameError(`You only have enough for ${legal.maxTo}.`);
          if (to < legal.minTo) throw new GameError(`The minimum is ${legal.minTo}.`);
        }
        const chips = to - hand.streetBet[id];
        const isAllIn = chips === p.stack;
        const label = isAllIn ? "all_in" : prevBet === 0 ? "bet" : "raise";
        commit(state, ctx, id, chips, label, prevBet === 0 ? `Bet to ${to}` : `Raise to ${to}`);
        const increment = to - prevBet;
        if (increment >= hand.minRaise) hand.minRaise = increment;
        hand.currentBet = to;
        hand.acted[id] = true;
        hand.betAtAction[id] = to;
        const verb = prevBet === 0 ? "bets" : "raises to";
        const short = increment < hand.minRaise && isAllIn ? " (not a full raise)" : "";
        logEvent(state, ctx, label, `${p.name} ${isAllIn ? "goes all-in, " : ""}${verb} ${to}${short}.`, id);
        break;
      }
      default:
        throw new GameError("Unknown action.");
    }
    hand.actions.push({ playerId: id, type: move.type, amount: hand.streetBet[id], street: hand.street, at: ctx.now });
    hand.toAct = nextToAct(hand, id);
    hand.turnStartedAt = ctx.now;
    advanceIfNeeded(state, ctx);
    assertReconciled(state);
  }
  function live(hand) {
    return hand.order.filter((id) => !hand.folded[id]);
  }
  function needsToAct(hand, id) {
    if (hand.folded[id] || hand.allIn[id]) return false;
    const others = hand.order.filter((o) => o !== id && !hand.folded[o] && !hand.allIn[o]);
    if (others.length === 0 && hand.streetBet[id] >= hand.currentBet) return false;
    return !hand.acted[id] || hand.streetBet[id] < hand.currentBet;
  }
  function nextToAct(hand, afterId) {
    const n = hand.order.length;
    const start = hand.order.indexOf(afterId);
    for (let i = 1; i <= n; i++) {
      const id = hand.order[(start + i) % n];
      if (needsToAct(hand, id)) return id;
    }
    return null;
  }
  function advanceIfNeeded(state, ctx) {
    var _a;
    const hand = state.hand;
    if (hand.toAct && !needsToAct(hand, hand.toAct)) hand.toAct = nextToAct(hand, hand.toAct);
    while (true) {
      const remaining = live(hand);
      if (remaining.length === 1) {
        returnUncalled(state, ctx);
        awardUncontested(state, ctx, remaining[0]);
        return;
      }
      if (hand.toAct) return;
      returnUncalled(state, ctx);
      if (hand.street === "river") {
        goToShowdown(state, ctx);
        return;
      }
      dealNextStreet(state, ctx);
      const canAct = remaining.filter((id) => !hand.allIn[id]);
      if (canAct.length >= 2) {
        hand.toAct = (_a = hand.order.find((id) => needsToAct(hand, id))) != null ? _a : null;
        hand.turnStartedAt = ctx.now;
      } else {
        hand.toAct = null;
      }
    }
  }
  function returnUncalled(state, ctx) {
    const hand = state.hand;
    const bets = hand.order.map((id) => ({ id, amt: hand.total[id] })).sort((a, b) => b.amt - a.amt);
    if (bets.length < 2) return;
    const top = bets[0];
    const excess = top.amt - bets[1].amt;
    if (excess <= 0) return;
    const p = player(state, top.id);
    p.stack += excess;
    hand.total[top.id] -= excess;
    hand.streetBet[top.id] = Math.max(0, hand.streetBet[top.id] - excess);
    if (p.stack > 0) hand.allIn[top.id] = false;
    ledger(state, ctx, "uncalled_refund", p, excess, "Uncalled bet returned");
    logEvent(state, ctx, "refund", `${excess} uncalled returned to ${p.name}.`, p.id);
  }
  function dealNextStreet(state, ctx) {
    const hand = state.hand;
    const next = hand.street === "preflop" ? "flop" : hand.street === "flop" ? "turn" : "river";
    hand.deck.pop();
    const count = next === "flop" ? 3 : 1;
    for (let i = 0; i < count; i++) hand.board.push(hand.deck.pop());
    hand.street = next;
    hand.currentBet = 0;
    hand.minRaise = state.config.bigBlind;
    for (const id of hand.order) {
      hand.streetBet[id] = 0;
      hand.acted[id] = false;
      hand.betAtAction[id] = 0;
    }
    const label = next === "flop" ? "The flop" : next === "turn" ? "The turn" : "The river";
    const shown = state.config.cardMode === "digital" ? `: ${hand.board.slice(-count).join(" ")}` : "";
    logEvent(state, ctx, next, `${label}${shown}.`);
  }
  function buildPots(hand) {
    const contrib = { ...hand.total };
    const pots = [];
    while (true) {
      const liveWithChips = hand.order.filter((id) => !hand.folded[id] && contrib[id] > 0);
      const anyChips = hand.order.some((id) => contrib[id] > 0);
      if (!anyChips) break;
      if (liveWithChips.length === 0) {
        const rest = hand.order.reduce((s, id) => s + contrib[id], 0);
        if (pots.length) pots[pots.length - 1].amount += rest;
        break;
      }
      const level = Math.min(...liveWithChips.map((id) => contrib[id]));
      let amount = 0;
      for (const id of hand.order) {
        const take = Math.min(contrib[id], level);
        amount += take;
        contrib[id] -= take;
      }
      const eligible = liveWithChips.slice();
      const last = pots[pots.length - 1];
      if (last && last.eligible.length === eligible.length && last.eligible.every((e) => eligible.includes(e))) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    return pots;
  }
  function potTotal(hand) {
    return hand.order.reduce((s, id) => s + hand.total[id], 0);
  }
  function awardUncontested(state, ctx, winnerId) {
    const hand = state.hand;
    const pot = potTotal(hand);
    const p = player(state, winnerId);
    const pots = [{ amount: pot, eligible: [winnerId], winners: [winnerId], shares: { [winnerId]: pot } }];
    p.stack += pot;
    ledger(state, ctx, "pot_win", p, pot, "Won uncontested");
    logEvent(state, ctx, "win", `${p.name} wins ${pot}.`, winnerId);
    finishHand(state, ctx, pots, {}, {}, true, `${p.name} wins ${pot} (everyone else folded).`);
  }
  function goToShowdown(state, ctx) {
    const hand = state.hand;
    hand.street = "showdown";
    hand.toAct = null;
    const pots = buildPots(hand);
    if (state.config.cardMode === "physical") {
      hand.pendingPots = pots;
      logEvent(state, ctx, "showdown", "Showdown! Reveal your cards and choose the winner.");
      return;
    }
    const contenders = live(hand);
    const values = {};
    for (const id of contenders) values[id] = evaluate([...hand.hole[id], ...hand.board]);
    const winners = pots.map((pot) => {
      const best = Math.max(...pot.eligible.map((id) => values[id].score));
      return pot.eligible.filter((id) => values[id].score === best);
    });
    const shown = {};
    const names = {};
    for (const id of contenders) {
      shown[id] = hand.hole[id].slice();
      names[id] = values[id].name;
    }
    distribute(state, ctx, pots, winners, shown, names);
  }
  function distribute(state, ctx, pots, winners, shown, names) {
    const hand = state.hand;
    const parts = [];
    pots.forEach((pot, i) => {
      const w = hand.order.filter((id) => winners[i].includes(id));
      const share = Math.floor(pot.amount / w.length);
      let odd = pot.amount - share * w.length;
      pot.winners = w;
      pot.shares = {};
      for (const id of w) {
        const amt = share + (odd > 0 ? 1 : 0);
        if (odd > 0) odd--;
        pot.shares[id] = amt;
        const p = player(state, id);
        p.stack += amt;
        ledger(state, ctx, i === 0 ? "pot_win" : "side_pot_win", p, amt, `${i === 0 ? "Main pot" : `Side pot ${i}`}${w.length > 1 ? " (split)" : ""}`);
      }
      const label = i === 0 ? "main pot" : `side pot ${i}`;
      const who = w.map((id) => nameOf(state, id)).join(" & ");
      const hn = w.length && names[w[0]] ? ` with ${names[w[0]].toLowerCase()}` : "";
      parts.push(`${who} ${w.length > 1 ? "split" : "wins"} the ${label} (${pot.amount})${hn}`);
    });
    for (const line of parts) logEvent(state, ctx, "win", line + ".");
    finishHand(state, ctx, pots, shown, names, false, parts.join("; ") + ".");
  }
  function finishHand(state, ctx, pots, shown, names, uncontested, summary) {
    const hand = state.hand;
    const potSize = pots.reduce((s, p) => s + p.amount, 0);
    const net = {};
    for (const id of hand.order) {
      const won = pots.reduce((s, p2) => {
        var _a, _b;
        return s + ((_b = (_a = p2.shares) == null ? void 0 : _a[id]) != null ? _b : 0);
      }, 0);
      net[id] = won - hand.total[id];
      const p = player(state, id);
      p.handsPlayed++;
      if (net[id] > 0) p.won += net[id];
      else p.lost += -net[id];
    }
    for (const id of hand.order) hand.total[id] = 0;
    for (const id of hand.order) hand.streetBet[id] = 0;
    hand.toAct = null;
    hand.pendingPots = void 0;
    hand.winnerProposal = void 0;
    const result = { pots, shown, handNames: names, net, wonWithoutShowdown: uncontested, summary };
    hand.result = result;
    state.phase = "between";
    state.stats.totalPotted += potSize;
    if (potSize > state.stats.largestPot) {
      state.stats.largestPot = potSize;
      state.stats.largestPotHand = hand.no;
    }
    state.history.push({
      no: hand.no,
      board: state.config.cardMode === "digital" ? hand.board.slice() : [],
      pot: potSize,
      winners: [...new Set(pots.flatMap((p) => {
        var _a;
        return (_a = p.winners) != null ? _a : [];
      }))],
      summary,
      at: ctx.now
    });
    if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
    for (const p of seatedPlayers(state)) {
      if (p.stack === 0 && hand.order.includes(p.id)) logEvent(state, ctx, "bust", `${p.name} is out of chips.`, p.id);
    }
  }
  function proposeWinners(state, byId, winners, ctx) {
    const hand = state.hand;
    if (!hand || !hand.pendingPots) throw new GameError("There is no showdown waiting for a winner.");
    player(state, byId);
    if (winners.length !== hand.pendingPots.length) throw new GameError("Choose a winner for every pot.");
    hand.pendingPots.forEach((pot, i) => {
      const w = winners[i];
      if (!Array.isArray(w) || w.length === 0) throw new GameError("Every pot needs at least one winner.");
      if (!w.every((id) => pot.eligible.includes(id))) throw new GameError("A chosen winner is not eligible for that pot.");
      if (new Set(w).size !== w.length) throw new GameError("Duplicate winner.");
    });
    hand.winnerProposal = { by: byId, winners, at: ctx.now };
    logEvent(state, ctx, "winner_proposed", `${nameOf(state, byId)} proposed the winner. Another player must confirm.`, byId);
  }
  function confirmWinners(state, byId, ctx) {
    const hand = state.hand;
    if (!hand || !hand.pendingPots || !hand.winnerProposal) throw new GameError("There is no winner proposal to confirm.");
    if (hand.winnerProposal.by === byId) throw new GameError("Another player has to confirm your choice.");
    player(state, byId);
    const winners = hand.winnerProposal.winners;
    const pots = hand.pendingPots;
    logEvent(state, ctx, "winner_confirmed", `${nameOf(state, byId)} confirmed the result.`, byId);
    distribute(state, ctx, pots, winners, {}, {});
  }
  function rejectWinners(state, byId, ctx) {
    const hand = state.hand;
    if (!hand || !hand.winnerProposal) throw new GameError("There is no winner proposal.");
    hand.winnerProposal = void 0;
    logEvent(state, ctx, "winner_rejected", `${nameOf(state, byId)} rejected the proposed result.`, byId);
  }
  function actForAway(state, byId, ctx, presence) {
    var _a;
    const hand = state.hand;
    if (!hand || !hand.toAct || hand.result) throw new GameError("Nobody needs to act.");
    const target = hand.toAct;
    if (target === byId) throw new GameError("It's your turn; just act.");
    player(state, byId);
    const seen = (_a = presence[target]) != null ? _a : 0;
    const waited = ctx.now - Math.max(seen, hand.turnStartedAt);
    if (ctx.now - seen < state.config.graceSeconds * 1e3 || waited < state.config.graceSeconds * 1e3)
      throw new GameError("That player is still within their grace period.");
    const legal = legalActions(state, target);
    const p = player(state, target);
    p.sittingOut = true;
    logEvent(state, ctx, "away", `${p.name} is away; ${nameOf(state, byId)} ${legal.canCheck ? "checked" : "folded"} for them.`, target);
    applyMove(state, target, { type: legal.canCheck ? "check" : "fold" }, ctx);
  }
  function chipsInPlay(state) {
    const stacks = state.players.reduce((s, p) => s + p.stack, 0);
    const inPot = state.hand ? state.hand.order.reduce((s, id) => s + state.hand.total[id], 0) : 0;
    return stacks + inPot;
  }
  function assertReconciled(state) {
    for (const p of state.players) if (p.stack < 0 || !Number.isInteger(p.stack)) throw new GameError("Integrity check failed: negative balance.", "integrity");
    const inPlay = chipsInPlay(state);
    if (inPlay !== state.chipsIssued)
      throw new GameError(`Integrity check failed: ${inPlay} chips in play but ${state.chipsIssued} issued.`, "integrity");
    if (state.hand && !state.hand.result) {
      const all = [...state.hand.deck, ...state.hand.board, ...Object.values(state.hand.hole).flat()];
      if (new Set(all).size !== all.length) throw new GameError("Integrity check failed: duplicate card.", "integrity");
    }
  }

  // src/engine/view.ts
  var CONNECTED_WINDOW_MS = 2e4;
  function toPublic(state, viewerId, presence, now) {
    var _a, _b, _c, _d;
    const hand = state.hand;
    const players = state.players.map((p) => {
      const seen = presence[p.id];
      const connected = seen !== void 0 && now - seen < CONNECTED_WINDOW_MS;
      const inHand = !!hand && !hand.result && hand.order.includes(p.id);
      let status;
      if (p.left) status = "left";
      else if (!connected) status = "disconnected";
      else if (inHand && hand.folded[p.id]) status = "folded";
      else if (inHand && hand.allIn[p.id]) status = "all-in";
      else if (inHand) status = "active";
      else if (p.stack === 0 && state.phase !== "lobby") status = "out";
      else if (p.sittingOut) status = "waiting";
      else status = "ready";
      return {
        id: p.id,
        name: p.name,
        seat: p.seat,
        stack: p.stack,
        status,
        connected,
        lastSeenSec: seen === void 0 ? null : Math.max(0, Math.round((now - seen) / 1e3)),
        sittingOut: p.sittingOut,
        left: p.left,
        buyIn: p.buyIn,
        won: p.won,
        lost: p.lost,
        net: p.stack - p.buyIn,
        handsPlayed: p.handsPlayed,
        inHand,
        streetBet: hand && hand.order.includes(p.id) ? hand.streetBet[p.id] : 0,
        handTotal: hand && hand.order.includes(p.id) ? hand.total[p.id] : 0,
        profileId: p.profileId
      };
    });
    let pub = null;
    if (hand) {
      const digital = state.config.cardMode === "digital";
      pub = {
        no: hand.no,
        dealerId: hand.dealerId,
        sbId: hand.sbId,
        bbId: hand.bbId,
        order: hand.order,
        board: digital ? hand.board : [],
        street: hand.street,
        currentBet: hand.currentBet,
        minRaise: hand.minRaise,
        toAct: hand.toAct,
        pot: hand.order.reduce((s, id) => s + hand.total[id], 0),
        turnStartedAt: hand.turnStartedAt,
        // Private: only the viewer's own hole cards, never the deck.
        myCards: digital && viewerId && hand.hole[viewerId] ? hand.hole[viewerId] : [],
        result: (_a = hand.result) != null ? _a : null,
        pendingPots: (_b = hand.pendingPots) != null ? _b : null,
        winnerProposal: (_c = hand.winnerProposal) != null ? _c : null,
        lastActions: hand.actions.slice(-12).map((a) => ({ playerId: a.playerId, type: a.type, amount: a.amount, street: a.street }))
      };
    }
    return {
      code: state.code,
      version: state.version,
      config: state.config,
      phase: state.phase,
      paused: state.paused,
      players,
      hand: pub,
      handCount: state.handCount,
      chipsIssued: state.chipsIssued,
      proposals: state.proposals,
      history: state.history,
      stats: state.stats,
      events: state.events.slice(-30),
      createdAt: state.createdAt,
      endedAt: (_d = state.endedAt) != null ? _d : null,
      serverNow: now,
      me: viewerId ? { id: viewerId, legal: legalActions(state, viewerId) } : null
    };
  }

  // src/engine/loans.ts
  var LoanError = class extends Error {
  };
  function simpleInterest(principalMinor, rateBp) {
    return Math.floor((principalMinor * rateBp + 5e3) / 1e4);
  }
  function figures(loan) {
    const interest = simpleInterest(loan.principal, loan.rateBp);
    const totalDue = loan.principal + interest;
    const repaid = loan.repayments.filter((r) => r.confirmed).reduce((s, r) => s + r.amount, 0);
    const pending = loan.repayments.filter((r) => !r.confirmed).reduce((s, r) => s + r.amount, 0);
    const outstanding = Math.max(0, totalDue - repaid);
    const status = outstanding === 0 ? "repaid" : !loan.lenderAck || !loan.borrowerAck ? "awaiting_acknowledgement" : "active";
    return { principal: loan.principal, interest, totalDue, repaid, pending, outstanding, status };
  }
  function percentToBp(pct) {
    if (!Number.isFinite(pct) || pct < 0 || pct > 1e3) throw new LoanError("Interest must be between 0% and 1000%.");
    const bp = Math.round(pct * 100);
    if (Math.abs(bp - pct * 100) > 1e-6) throw new LoanError("Interest can have at most two decimal places.");
    return bp;
  }
  function toMinor(amount) {
    if (!Number.isFinite(amount) || amount <= 0) throw new LoanError("Amount must be more than zero.");
    const m = Math.round(amount * 100);
    if (Math.abs(m - amount * 100) > 1e-6) throw new LoanError("Amounts can have at most two decimal places.");
    if (m > 1e10) throw new LoanError("Amount is too large.");
    return m;
  }
  function formatMoney(minor, currency) {
    const sign = minor < 0 ? "-" : "";
    const abs = Math.abs(minor);
    const major = Math.floor(abs / 100).toLocaleString("en-GB");
    const cents = String(abs % 100).padStart(2, "0");
    return `${sign}${currency}${major}.${cents}`;
  }
  function createLoan(input) {
    if (input.lenderId === input.borrowerId) throw new LoanError("Lender and borrower must be different people.");
    if (!Number.isInteger(input.principal) || input.principal <= 0) throw new LoanError("Principal must be more than zero.");
    if (!Number.isInteger(input.rateBp) || input.rateBp < 0) throw new LoanError("Invalid interest rate.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.loanDate)) throw new LoanError("Loan date must be a valid date.");
    if (input.createdBy !== input.lenderId && input.createdBy !== input.borrowerId) throw new LoanError("You must be the lender or the borrower.");
    const loan = {
      id: input.id,
      lenderId: input.lenderId,
      lenderName: input.lenderName,
      borrowerId: input.borrowerId,
      borrowerName: input.borrowerName,
      principal: input.principal,
      rateBp: input.rateBp,
      currency: input.currency || "£",
      loanDate: input.loanDate,
      notes: (input.notes || "").slice(0, 500),
      createdBy: input.createdBy,
      createdAt: input.now,
      lenderAck: input.createdBy === input.lenderId,
      borrowerAck: input.createdBy === input.borrowerId,
      repayments: [],
      events: []
    };
    const f = figures(loan);
    const who = input.createdBy === input.lenderId ? input.lenderName : input.borrowerName;
    loan.events.push({
      at: input.now,
      by: input.createdBy,
      type: "created",
      amount: loan.principal,
      text: `${who} recorded a loan of ${formatMoney(loan.principal, loan.currency)} from ${loan.lenderName} to ${loan.borrowerName} at ${loan.rateBp / 100}% simple interest (${formatMoney(f.interest, loan.currency)}). Total due ${formatMoney(f.totalDue, loan.currency)}.`
    });
    return loan;
  }
  function role(loan, profileId) {
    if (profileId === loan.lenderId) return "lender";
    if (profileId === loan.borrowerId) return "borrower";
    throw new LoanError("You are not part of this loan.");
  }
  function nameFor(loan, profileId) {
    return profileId === loan.lenderId ? loan.lenderName : loan.borrowerName;
  }
  function acknowledgeLoan(loan, by, now) {
    const r = role(loan, by);
    if (r === "lender") {
      if (loan.lenderAck) throw new LoanError("Already acknowledged.");
      loan.lenderAck = true;
    } else {
      if (loan.borrowerAck) throw new LoanError("Already acknowledged.");
      loan.borrowerAck = true;
    }
    const ev = { at: now, by, type: "acknowledged", text: `${nameFor(loan, by)} acknowledged the loan.` };
    loan.events.push(ev);
    return ev;
  }
  function recordRepayment(loan, by, input, now) {
    var _a;
    const r = role(loan, by);
    const f = figures(loan);
    if (!Number.isInteger(input.amount) || input.amount <= 0) throw new LoanError("Repayment must be more than zero.");
    if (input.amount > f.outstanding - f.pending)
      throw new LoanError(`That is more than the ${formatMoney(f.outstanding - f.pending, loan.currency)} still owed.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new LoanError("Repayment date must be a valid date.");
    const rep = {
      id: input.id,
      amount: input.amount,
      date: input.date,
      recordedBy: by,
      confirmed: r === "lender",
      borrowerAck: r === "borrower",
      note: ((_a = input.note) != null ? _a : "").slice(0, 200),
      at: now
    };
    loan.repayments.push(rep);
    const ev = {
      at: now,
      by,
      type: "repayment",
      amount: input.amount,
      text: r === "lender" ? `${loan.lenderName} recorded receiving ${formatMoney(input.amount, loan.currency)} from ${loan.borrowerName}.` : `${loan.borrowerName} recorded paying ${formatMoney(input.amount, loan.currency)}. Waiting for ${loan.lenderName} to confirm.`
    };
    loan.events.push(ev);
    return ev;
  }
  function confirmRepayment(loan, by, repaymentId, now) {
    const r = role(loan, by);
    const rep = loan.repayments.find((x) => x.id === repaymentId);
    if (!rep) throw new LoanError("Repayment not found.");
    let text;
    if (r === "lender") {
      if (rep.confirmed) throw new LoanError("Already confirmed.");
      rep.confirmed = true;
      text = `${loan.lenderName} confirmed receiving ${formatMoney(rep.amount, loan.currency)}.`;
    } else {
      if (rep.borrowerAck) throw new LoanError("Already acknowledged.");
      rep.borrowerAck = true;
      text = `${loan.borrowerName} acknowledged the repayment of ${formatMoney(rep.amount, loan.currency)}.`;
    }
    const ev = { at: now, by, type: "repayment_confirmed", amount: rep.amount, text };
    loan.events.push(ev);
    return ev;
  }
  function rejectRepayment(loan, by, repaymentId, now) {
    if (role(loan, by) !== "lender") throw new LoanError("Only the lender can reject a repayment.");
    const idx = loan.repayments.findIndex((x) => x.id === repaymentId);
    if (idx < 0) throw new LoanError("Repayment not found.");
    const rep = loan.repayments[idx];
    if (rep.confirmed) throw new LoanError("A confirmed repayment cannot be rejected.");
    loan.repayments.splice(idx, 1);
    const ev = { at: now, by, type: "repayment_rejected", amount: rep.amount, text: `${loan.lenderName} did not confirm the ${formatMoney(rep.amount, loan.currency)} repayment.` };
    loan.events.push(ev);
    return ev;
  }

  // src/backend/api.ts
  var CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var TOKEN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  function randomString(env2, alphabet, len) {
    let s = "";
    for (let i = 0; i < len; i++) s += alphabet[env2.randInt(alphabet.length)];
    return s;
  }
  function fail(message, code = "invalid") {
    throw new GameError(message, code);
  }
  function str(v, field, max = 200) {
    if (typeof v !== "string") fail(`Missing ${field}.`);
    if (v.length > max) fail(`${field} is too long.`);
    return v;
  }
  function normCode(v) {
    const c = str(v, "table code", 10).trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) fail("Table codes are six letters or numbers.");
    return c;
  }
  function handle(req, store, env2) {
    try {
      const fn = ACTIONS[req == null ? void 0 : req.action];
      if (!fn) fail("Unknown request.");
      return { ok: true, ...fn(req, store, env2) };
    } catch (e) {
      if (e instanceof GameError) return { ok: false, error: e.message, code: e.code };
      if (e instanceof LoanError) return { ok: false, error: e.message, code: "invalid" };
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: "Something went wrong on the server. Please try again.", detail: msg, code: "server" };
    }
  }
  function authProfile(req, store, env2, create = true) {
    const id = str(req.profileId, "profile", 40);
    const secret = str(req.secret, "profile secret", 80);
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(id) || secret.length < 16) fail("Invalid device identity.", "auth");
    const key = `profile:${id}`;
    let p = store.get(key);
    if (!p) {
      if (!create) fail("Unknown device.", "auth");
      p = { id, secret, name: "", createdAt: env2.now(), tables: [], loans: [] };
      store.put(key, p);
    } else if (p.secret !== secret) {
      fail("This device identity is not valid.", "auth");
    }
    return p;
  }
  function loadTable(store, code) {
    const rec = store.get(`table:${code}`);
    if (!rec) fail("No table with that code. Check the code and try again.", "not_found");
    return rec;
  }
  function saveTable(store, rec, ctx) {
    assertReconciled(rec.state);
    rec.state.version++;
    rec.state.updatedAt = ctx.now;
    store.put(`table:${rec.state.code}`, rec);
    const code = rec.state.code;
    if (ctx.ledger.length)
      store.append(
        "Ledger",
        ctx.ledger.map((l) => {
          var _a;
          return [code, new Date(l.at).toISOString(), l.hand, l.playerId, nameOf(rec.state, l.playerId), l.type, l.amount, l.balanceAfter, (_a = l.note) != null ? _a : ""];
        })
      );
    if (ctx.events.length)
      store.append(
        "Events",
        ctx.events.map((e) => {
          var _a, _b;
          return [code, new Date(e.at).toISOString(), (_a = e.hand) != null ? _a : "", e.type, (_b = e.playerId) != null ? _b : "", e.text];
        })
      );
  }
  function playerFromToken(rec, token) {
    const t = typeof token === "string" ? token : "";
    const pid = rec.tokens[t];
    if (!pid) fail("You are not seated at this table on this device. Join the table first.", "auth");
    return pid;
  }
  function view(store, rec, pid, now) {
    const presence = store.presence(rec.state.code, rec.state.players.map((p) => p.id));
    return toPublic(rec.state, pid, presence, now);
  }
  function mutateTable(req, store, env2, fn, opts = {}) {
    const code = normCode(req.code);
    return store.withLock(() => {
      const now = env2.now();
      const rec = loadTable(store, code);
      const pid = playerFromToken(rec, req.token);
      store.touch(code, pid, now);
      const actionId = typeof req.actionId === "string" ? req.actionId.slice(0, 64) : "";
      if (actionId && rec.recent.includes(actionId)) {
        return { duplicate: true, state: view(store, rec, pid, now) };
      }
      if (opts.checkVersion && typeof req.v === "number" && req.v !== rec.state.version) {
        fail("The table changed just before your tap arrived. Please look again and retry.", "stale");
      }
      const ctx = makeCtx(now, env2.randInt);
      const presence = store.presence(code, rec.state.players.map((p) => p.id));
      fn(rec, pid, ctx, presence);
      if (actionId) {
        rec.recent.push(actionId);
        if (rec.recent.length > 200) rec.recent.splice(0, rec.recent.length - 200);
      }
      saveTable(store, rec, ctx);
      return { state: view(store, rec, pid, now) };
    });
  }
  function parseConfig(c) {
    var _a, _b;
    const n = (v, d) => v === void 0 || v === null || v === "" ? d : Number(v);
    return {
      name: String((_a = c == null ? void 0 : c.name) != null ? _a : "").trim().slice(0, 40) || "Poker Night",
      maxPlayers: n(c == null ? void 0 : c.maxPlayers, 8),
      startingChips: n(c == null ? void 0 : c.startingChips, 1e3),
      smallBlind: n(c == null ? void 0 : c.smallBlind, 10),
      bigBlind: n(c == null ? void 0 : c.bigBlind, 20),
      currency: String((_b = c == null ? void 0 : c.currency) != null ? _b : "chips").slice(0, 12) || "chips",
      graceSeconds: n(c == null ? void 0 : c.graceSeconds, 300),
      cardMode: (c == null ? void 0 : c.cardMode) === "physical" ? "physical" : "digital",
      hasPin: !!(c == null ? void 0 : c.pin)
    };
  }
  function issueSeat(rec, env2, pid) {
    const token = randomString(env2, TOKEN_ALPHABET, 32);
    rec.tokens[token] = pid;
    if (!rec.seatPins[pid]) rec.seatPins[pid] = String(1e3 + env2.randInt(9e3));
    return { token, seatPin: rec.seatPins[pid] };
  }
  function rememberTable(store, profile, code, name) {
    if (name) profile.name = name;
    profile.tables = [code, ...profile.tables.filter((c) => c !== code)].slice(0, 30);
    store.put(`profile:${profile.id}`, profile);
  }
  function majority(n) {
    return Math.floor(n / 2) + 1;
  }
  function proposalNeeds(state, p) {
    const seated = seatedPlayers(state).map((x) => x.id);
    if (p.type === "adjustment") {
      const voters = seated.filter((id) => id !== p.targetId);
      return { voters, needed: Math.max(1, majority(voters.length)) };
    }
    return { voters: seated, needed: majority(seated.length) };
  }
  function resolveProposals(rec, ctx) {
    var _a;
    const s = rec.state;
    for (const p of s.proposals.slice()) {
      const { voters, needed } = proposalNeeds(s, p);
      const yes = p.approvals.filter((id) => voters.includes(id)).length;
      const no = p.rejections.filter((id) => voters.includes(id)).length;
      if (no > voters.length - needed) {
        s.proposals = s.proposals.filter((x) => x.id !== p.id);
        logEvent(s, ctx, "proposal_rejected", p.type === "end_session" ? "The vote to end the session did not pass." : `The chip adjustment for ${nameOf(s, p.targetId)} was rejected.`);
        continue;
      }
      if (yes < needed) continue;
      if (p.type === "end_session") {
        if (s.phase === "playing") continue;
        s.proposals = [];
        s.phase = "ended";
        s.endedAt = ctx.now;
        logEvent(s, ctx, "session_ended", "The session has ended. Final balances are locked.");
      } else {
        const target = player(s, p.targetId);
        if (s.phase === "playing" && ((_a = s.hand) == null ? void 0 : _a.order.includes(target.id))) continue;
        const amount = p.amount;
        if (target.stack + amount < 0) {
          s.proposals = s.proposals.filter((x) => x.id !== p.id);
          logEvent(s, ctx, "proposal_rejected", `Adjustment cancelled: ${target.name} does not have enough chips.`);
          continue;
        }
        target.stack += amount;
        target.buyIn += amount;
        s.chipsIssued += amount;
        if (amount > 0) target.sittingOut = false;
        ctx.ledger.push({ type: "adjustment", playerId: target.id, amount, balanceAfter: target.stack, hand: s.handCount, note: p.reason || "Approved adjustment", at: ctx.now });
        s.proposals = s.proposals.filter((x) => x.id !== p.id);
        logEvent(s, ctx, "adjustment", `Approved: ${target.name} ${amount > 0 ? "receives" : "returns"} ${Math.abs(amount)} chips.`, target.id);
      }
    }
  }
  var ACTIONS = {
    ping: (_req, _store, env2) => ({ pong: true, now: env2.now() }),
    createTable(req, store, env2) {
      return store.withLock(() => {
        var _a;
        const profile = authProfile(req, store, env2);
        const now = env2.now();
        const config = parseConfig(req.config);
        const pin = ((_a = req.config) == null ? void 0 : _a.pin) ? String(req.config.pin).trim() : "";
        if (pin && !/^\d{4,8}$/.test(pin)) fail("The table PIN must be 4–8 digits.");
        let code = "";
        for (let i = 0; i < 20 && (!code || store.get(`table:${code}`)); i++) code = randomString(env2, CODE_ALPHABET, 6);
        if (store.get(`table:${code}`)) fail("Could not create a table code. Please try again.");
        const state = createTableState(code, config, now);
        const rec = { state, tokens: {}, seatPins: {}, tablePin: pin || null, recent: [] };
        const ctx = makeCtx(now, env2.randInt);
        logEvent(state, ctx, "created", `Table "${config.name}" created.`);
        const pid = randomString(env2, TOKEN_ALPHABET, 12);
        addPlayer(state, { id: pid, name: str(req.name, "nickname", 20), profileId: profile.id }, ctx);
        const seat = issueSeat(rec, env2, pid);
        store.touch(code, pid, now);
        saveTable(store, rec, ctx);
        rememberTable(store, profile, code, req.name);
        return { code, playerId: pid, ...seat, state: view(store, rec, pid, now) };
      });
    },
    tableInfo(req, store, env2) {
      const code = normCode(req.code);
      const rec = loadTable(store, code);
      const s = rec.state;
      const presence = store.presence(code, s.players.map((p) => p.id));
      const now = env2.now();
      return {
        code,
        name: s.config.name,
        config: s.config,
        phase: s.phase,
        hasPin: !!rec.tablePin,
        seats: Array.from({ length: s.config.maxPlayers }, (_, i) => {
          const p = seatedPlayers(s).find((x) => x.seat === i);
          return p ? { seat: i, name: p.name, connected: presence[p.id] !== void 0 && now - presence[p.id] < 2e4 } : { seat: i, name: null, connected: false };
        }),
        leftPlayers: s.players.filter((p) => p.left).map((p) => p.name)
      };
    },
    joinTable(req, store, env2) {
      const code = normCode(req.code);
      return store.withLock(() => {
        var _a;
        const profile = authProfile(req, store, env2);
        const now = env2.now();
        const rec = loadTable(store, code);
        const s = rec.state;
        if (s.phase === "ended") fail("This session has ended. You can view its summary instead.", "ended");
        if (rec.tablePin && String((_a = req.pin) != null ? _a : "").trim() !== rec.tablePin) fail("Wrong table PIN.", "pin");
        const ctx = makeCtx(now, env2.randInt);
        let existing = s.players.find((p) => p.profileId === profile.id);
        if (existing) {
          if (existing.left) {
            const seated = seatedPlayers(s);
            if (seated.length >= s.config.maxPlayers) fail("This table is full.", "full");
            if (seated.some((p) => p.seat === existing.seat)) {
              let seat3 = 0;
              while (seated.some((p) => p.seat === seat3)) seat3++;
              existing.seat = seat3;
            }
            existing.left = false;
            existing.sittingOut = false;
            logEvent(s, ctx, "rejoin", `${existing.name} is back at the table with ${existing.stack}.`, existing.id);
          }
          const seat2 = issueSeat(rec, env2, existing.id);
          store.touch(code, existing.id, now);
          saveTable(store, rec, ctx);
          rememberTable(store, profile, code, existing.name);
          return { code, playerId: existing.id, ...seat2, reconnected: true, state: view(store, rec, existing.id, now) };
        }
        const pid = randomString(env2, TOKEN_ALPHABET, 12);
        const seatReq = req.seat === void 0 || req.seat === null ? void 0 : Number(req.seat);
        addPlayer(s, { id: pid, name: str(req.name, "nickname", 20), profileId: profile.id, seat: seatReq }, ctx);
        const seat = issueSeat(rec, env2, pid);
        store.touch(code, pid, now);
        saveTable(store, rec, ctx);
        rememberTable(store, profile, code, req.name);
        return { code, playerId: pid, ...seat, state: view(store, rec, pid, now) };
      });
    },
    /** Move your seat to a new phone using your nickname and personal seat PIN. */
    reclaimSeat(req, store, env2) {
      const code = normCode(req.code);
      return store.withLock(() => {
        var _a;
        const profile = authProfile(req, store, env2);
        const now = env2.now();
        const rec = loadTable(store, code);
        const s = rec.state;
        const name = str(req.name, "nickname", 20).trim().toLowerCase();
        const p = s.players.find((x) => x.name.toLowerCase() === name);
        if (!p || rec.seatPins[p.id] !== String((_a = req.seatPin) != null ? _a : "").trim()) fail("Nickname or seat PIN is not right.", "auth");
        const ctx = makeCtx(now, env2.randInt);
        for (const [t, id] of Object.entries(rec.tokens)) if (id === p.id) delete rec.tokens[t];
        if (p.left) {
          const seated = seatedPlayers(s);
          if (seated.length >= s.config.maxPlayers) fail("This table is full.", "full");
          p.left = false;
        }
        p.sittingOut = false;
        logEvent(s, ctx, "reconnect", `${p.name} moved to a new device.`, p.id);
        const seat = issueSeat(rec, env2, p.id);
        store.touch(code, p.id, now);
        saveTable(store, rec, ctx);
        rememberTable(store, profile, code, p.name);
        return { code, playerId: p.id, ...seat, state: view(store, rec, p.id, now) };
      });
    },
    /** Polled by every device. Cheap when nothing changed. Also records that this device is online. */
    state(req, store, env2) {
      var _a;
      const code = normCode(req.code);
      const now = env2.now();
      const rec = loadTable(store, code);
      let pid = null;
      if (req.token) {
        pid = (_a = rec.tokens[req.token]) != null ? _a : null;
        if (pid) store.touch(code, pid, now);
      }
      const presence = store.presence(code, rec.state.players.map((p) => p.id));
      if (typeof req.v === "number" && req.v === rec.state.version) {
        const seen = {};
        for (const p of rec.state.players) seen[p.id] = presence[p.id] === void 0 ? null : Math.round((now - presence[p.id]) / 1e3);
        return { same: true, version: rec.state.version, seen, serverNow: now, me: pid };
      }
      return { state: toPublic(rec.state, pid, presence, now), me: pid };
    },
    act: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const m = req.move;
      if (!m || typeof m.type !== "string") fail("Missing action.");
      applyMove(rec.state, pid, { type: m.type, amount: m.amount === void 0 ? void 0 : Number(m.amount) }, ctx);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),
    start: (req, store, env2) => mutateTable(req, store, env2, (rec, _pid, ctx, presence) => {
      startHand(rec.state, ctx, presence);
    }, { checkVersion: true }),
    pause: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const s = rec.state;
      if (s.phase === "ended") fail("This session has ended.");
      if (s.paused) fail("The game is already paused.");
      s.paused = { by: pid, at: ctx.now };
      logEvent(s, ctx, "pause", `${nameOf(s, pid)} paused the game.`, pid);
    }),
    resume: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const s = rec.state;
      if (!s.paused) fail("The game is not paused.");
      s.paused = null;
      if (s.hand && !s.hand.result) s.hand.turnStartedAt = ctx.now;
      logEvent(s, ctx, "resume", `${nameOf(s, pid)} resumed the game.`, pid);
    }),
    sitOut: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const p = player(rec.state, pid);
      p.sittingOut = !!req.value;
      logEvent(rec.state, ctx, "sit", p.sittingOut ? `${p.name} will sit out the next hands.` : `${p.name} is back in the game.`, pid);
    }),
    leave: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const s = rec.state;
      const h = s.hand;
      if (h && !h.result && h.order.includes(pid) && !h.folded[pid])
        fail("Finish or fold this hand before leaving the table.");
      const p = player(s, pid);
      p.left = true;
      p.sittingOut = true;
      s.proposals = s.proposals.filter((x) => x.targetId !== pid);
      logEvent(s, ctx, "leave", `${p.name} left the table with ${p.stack}. Their chips are kept for them.`, pid);
      resolveProposals(rec, ctx);
    }),
    propose: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      var _a;
      const s = rec.state;
      if (s.phase === "ended") fail("This session has ended.");
      const type = req.type === "adjustment" ? "adjustment" : req.type === "end_session" ? "end_session" : fail("Unknown proposal.");
      if (s.proposals.some((p) => p.type === type && (type === "end_session" || p.targetId === req.targetId)))
        fail("There is already a vote open for that.");
      const prop = { id: randomString(env2, TOKEN_ALPHABET, 10), type, by: pid, approvals: [], rejections: [], createdAt: ctx.now };
      if (type === "adjustment") {
        const target = player(s, str(req.targetId, "player", 20));
        const amount = Number(req.amount);
        if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1e9) fail("Enter a whole number of chips (not zero).");
        if (target.stack + amount < 0) fail(`${target.name} only has ${target.stack} chips.`);
        prop.targetId = target.id;
        prop.amount = amount;
        prop.reason = String((_a = req.reason) != null ? _a : "").slice(0, 100);
        if (pid !== target.id) prop.approvals.push(pid);
        logEvent(s, ctx, "proposal", `${nameOf(s, pid)} asked to ${amount > 0 ? "give" : "take"} ${Math.abs(amount)} chips ${amount > 0 ? "to" : "from"} ${target.name}. Other players must approve.`, pid);
      } else {
        if (s.phase === "playing") fail("Finish the current hand before ending the session.");
        prop.approvals.push(pid);
        logEvent(s, ctx, "proposal", `${nameOf(s, pid)} wants to end the session. A majority must agree.`, pid);
      }
      s.proposals.push(prop);
      resolveProposals(rec, ctx);
    }),
    vote: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      const s = rec.state;
      const prop = s.proposals.find((p) => p.id === req.proposalId);
      if (!prop) fail("That vote has already closed.");
      if (prop.type === "adjustment" && prop.targetId === pid) fail("You cannot vote on your own chip adjustment.");
      prop.approvals = prop.approvals.filter((x) => x !== pid);
      prop.rejections = prop.rejections.filter((x) => x !== pid);
      if (req.approve) prop.approvals.push(pid);
      else prop.rejections.push(pid);
      logEvent(s, ctx, "vote", `${nameOf(s, pid)} voted ${req.approve ? "yes" : "no"}.`, pid);
      resolveProposals(rec, ctx);
    }),
    awayAct: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx, presence) => {
      actForAway(rec.state, pid, ctx, presence);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),
    declareWinners: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      proposeWinners(rec.state, pid, req.winners, ctx);
    }, { checkVersion: true }),
    confirmWinners: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      confirmWinners(rec.state, pid, ctx);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),
    rejectWinners: (req, store, env2) => mutateTable(req, store, env2, (rec, pid, ctx) => {
      rejectWinners(rec.state, pid, ctx);
    }),
    /** Full chip ledger for the table. Balances are public to everyone at the table. */
    ledger(req, store) {
      const code = normCode(req.code);
      const rec = loadTable(store, code);
      playerFromToken(rec, req.token);
      const rows = store.query("Ledger", code).map((r) => {
        var _a;
        return {
          time: String(r[1]),
          hand: Number(r[2]) || 0,
          playerId: String(r[3]),
          player: String(r[4]),
          type: String(r[5]),
          amount: Number(r[6]),
          balanceAfter: Number(r[7]),
          note: String((_a = r[8]) != null ? _a : "")
        };
      });
      return { rows };
    },
    /** Read-only summary of a table (works after the session has ended). */
    summary(req, store, env2) {
      var _a;
      const code = normCode(req.code);
      const rec = loadTable(store, code);
      const pid = req.token ? (_a = rec.tokens[req.token]) != null ? _a : null : null;
      return { state: view(store, rec, pid, env2.now()) };
    },
    myTables(req, store, env2) {
      const profile = authProfile(req, store, env2);
      const tables = profile.tables.map((code) => store.get(`table:${code}`)).filter((r) => !!r).map((r) => {
        var _a;
        const me = r.state.players.find((p) => p.profileId === profile.id);
        return {
          code: r.state.code,
          name: r.state.config.name,
          phase: r.state.phase,
          players: seatedPlayers(r.state).length,
          myStack: (_a = me == null ? void 0 : me.stack) != null ? _a : null,
          myNet: me ? me.stack - me.buyIn : null,
          currency: r.state.config.currency,
          updatedAt: r.state.updatedAt
        };
      });
      return { tables };
    },
    // ---------------------------- Loans ------------------------------------
    loans(req, store, env2) {
      const profile = authProfile(req, store, env2);
      const loans = profile.loans.map((id) => store.get(`loan:${id}`)).filter((l) => !!l).map((l) => ({ ...l, figures: figures(l), myRole: l.lenderId === profile.id ? "lender" : "borrower" }));
      return { loans };
    },
    /** People this device has sat at a table with (for choosing a loan counterparty). */
    contacts(req, store, env2) {
      const profile = authProfile(req, store, env2);
      const seen = /* @__PURE__ */ new Map();
      for (const code of profile.tables) {
        const r = store.get(`table:${code}`);
        if (!r) continue;
        for (const p of r.state.players) {
          if (p.profileId !== profile.id && !seen.has(p.profileId)) seen.set(p.profileId, { profileId: p.profileId, name: p.name, table: r.state.config.name });
        }
      }
      return { contacts: [...seen.values()] };
    },
    loanCreate(req, store, env2) {
      return store.withLock(() => {
        var _a, _b, _c, _d, _e;
        const me = authProfile(req, store, env2);
        const now = env2.now();
        const otherId = str(req.counterpartyId, "other person", 40);
        const other = store.get(`profile:${otherId}`);
        if (!other) fail("That person could not be found.");
        const shared = me.tables.some((code) => {
          const r = store.get(`table:${code}`);
          return !!r && r.state.players.some((p) => p.profileId === otherId);
        });
        if (!shared) fail("You can only record loans with people you have played with.");
        const myName = str((_b = (_a = req.myName) != null ? _a : me.name) != null ? _b : "Me", "your name", 20) || me.name || "Me";
        const otherName = str((_c = req.counterpartyName) != null ? _c : other.name, "their name", 20) || other.name || "Player";
        const iLent = req.direction !== "borrowed";
        const loan = createLoan({
          id: randomString(env2, TOKEN_ALPHABET, 12),
          lenderId: iLent ? me.id : other.id,
          lenderName: iLent ? myName : otherName,
          borrowerId: iLent ? other.id : me.id,
          borrowerName: iLent ? otherName : myName,
          principal: toMinor(Number(req.principal)),
          rateBp: percentToBp(Number(req.ratePct)),
          currency: String((_d = req.currency) != null ? _d : "£").slice(0, 4),
          loanDate: str(req.loanDate, "loan date", 10),
          notes: String((_e = req.notes) != null ? _e : ""),
          createdBy: me.id,
          now
        });
        store.put(`loan:${loan.id}`, loan);
        for (const pid of [me.id, other.id]) {
          const p = pid === me.id ? me : other;
          p.loans = [loan.id, ...p.loans.filter((x) => x !== loan.id)];
          store.put(`profile:${p.id}`, p);
        }
        appendLoanEvent(store, loan.id, loan.events[0]);
        return { loan: { ...loan, figures: figures(loan), myRole: iLent ? "lender" : "borrower" } };
      });
    },
    loanAck: (req, store, env2) => mutateLoan(req, store, env2, (loan, me, now) => acknowledgeLoan(loan, me, now)),
    loanRepay: (req, store, env2) => mutateLoan(
      req,
      store,
      env2,
      (loan, me, now) => recordRepayment(loan, me, { id: randomString(env2, TOKEN_ALPHABET, 10), amount: toMinor(Number(req.amount)), date: str(req.date, "date", 10), note: req.note }, now)
    ),
    loanConfirmRepayment: (req, store, env2) => mutateLoan(req, store, env2, (loan, me, now) => confirmRepayment(loan, me, str(req.repaymentId, "repayment", 20), now)),
    loanRejectRepayment: (req, store, env2) => mutateLoan(req, store, env2, (loan, me, now) => rejectRepayment(loan, me, str(req.repaymentId, "repayment", 20), now))
  };
  function appendLoanEvent(store, loanId, ev) {
    var _a;
    store.append("LoanEvents", [[loanId, new Date(ev.at).toISOString(), ev.by, ev.type, (_a = ev.amount) != null ? _a : "", ev.text]]);
  }
  function mutateLoan(req, store, env2, fn) {
    return store.withLock(() => {
      const me = authProfile(req, store, env2);
      const loan = store.get(`loan:${str(req.loanId, "loan", 20)}`);
      if (!loan || loan.lenderId !== me.id && loan.borrowerId !== me.id) fail("Loan not found.", "not_found");
      const ev = fn(loan, me.id, env2.now());
      store.put(`loan:${loan.id}`, loan);
      appendLoanEvent(store, loan.id, ev);
      return { loan: { ...loan, figures: figures(loan), myRole: loan.lenderId === me.id ? "lender" : "borrower" } };
    });
  }

  // src/backend/store.ts
  var LOG_HEADERS = {
    Ledger: ["table", "time", "hand", "player_id", "player", "type", "amount", "balance_after", "note"],
    Events: ["table", "time", "hand", "type", "player_id", "text"],
    LoanEvents: ["loan_id", "time", "by", "type", "amount", "text"]
  };

  // src/backend/gas-entry.ts
  var DATA = "Data";
  var CHUNK = 45e3;
  var MAX_CHUNKS = 20;
  function spreadsheet() {
    const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
    return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  }
  function sheet(name, headers) {
    const ss = spreadsheet();
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
      sh.setFrozenRows(1);
    }
    return sh;
  }
  var dataHeaders = ["key", "updated", "chunks", ...Array.from({ length: MAX_CHUNKS }, (_, i) => `json_${i + 1}`)];
  function findRow(sh, key) {
    const cache = CacheService.getScriptCache();
    const cached = cache.get("row:" + key);
    if (cached) {
      const r = Number(cached);
      if (r <= sh.getLastRow() && sh.getRange(r, 1).getValue() === key) return r;
    }
    const found = sh.getRange("A:A").createTextFinder(key).matchEntireCell(true).findNext();
    if (!found) return 0;
    const row = found.getRow();
    cache.put("row:" + key, String(row), 21600);
    return row;
  }
  function secureRandInt(n) {
    if (!Number.isInteger(n) || n <= 0 || n > 4294967295) throw new Error("bad range");
    const limit = Math.floor(4294967296 / n) * n;
    while (true) {
      const x = parseInt(Utilities.getUuid().replace(/-/g, "").slice(0, 8), 16);
      if (x < limit) return x % n;
    }
  }
  var SheetStore = class {
    constructor() {
      __publicField(this, "cache", CacheService.getScriptCache());
      __publicField(this, "memo", /* @__PURE__ */ new Map());
    }
    withLock(fn) {
      const lock = LockService.getScriptLock();
      lock.waitLock(25e3);
      try {
        const out = fn();
        SpreadsheetApp.flush();
        return out;
      } finally {
        lock.releaseLock();
      }
    }
    get(key) {
      if (this.memo.has(key)) return JSON.parse(this.memo.get(key));
      const hot = this.cache.get("kv:" + key);
      if (hot) {
        this.memo.set(key, hot);
        return JSON.parse(hot);
      }
      const sh = sheet(DATA, dataHeaders);
      const row = findRow(sh, key);
      if (!row) return null;
      const values = sh.getRange(row, 1, 1, 3 + MAX_CHUNKS).getValues()[0];
      const n = Number(values[2]) || 1;
      const json = values.slice(3, 3 + n).join("");
      if (!json) return null;
      this.memo.set(key, json);
      this.cacheJson(key, json);
      return JSON.parse(json);
    }
    put(key, value) {
      const json = JSON.stringify(value);
      const chunks = [];
      for (let i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
      if (chunks.length > MAX_CHUNKS) throw new Error("Record too large");
      const sh = sheet(DATA, dataHeaders);
      const row = findRow(sh, key) || sh.getLastRow() + 1;
      const rowValues = [key, /* @__PURE__ */ new Date(), chunks.length, ...Array.from({ length: MAX_CHUNKS }, (_, i) => {
        var _a;
        return (_a = chunks[i]) != null ? _a : "";
      })];
      sh.getRange(row, 1, 1, rowValues.length).setNumberFormat("@").setValues([rowValues]);
      this.cache.put("row:" + key, String(row), 21600);
      this.memo.set(key, json);
      this.cacheJson(key, json);
    }
    cacheJson(key, json) {
      try {
        if (json.length < 95e3) this.cache.put("kv:" + key, json, 21600);
        else this.cache.remove("kv:" + key);
      } catch (e) {
        this.cache.remove("kv:" + key);
      }
    }
    append(name, rows) {
      if (!rows.length) return;
      const sh = sheet(name, LOG_HEADERS[name]);
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    }
    query(name, key) {
      const sh = sheet(name, LOG_HEADERS[name]);
      const cells = sh.getRange("A:A").createTextFinder(key).matchEntireCell(true).findAll();
      const width = LOG_HEADERS[name].length;
      return cells.map((c) => sh.getRange(c.getRow(), 1, 1, width).getValues()[0]);
    }
    touch(code, playerId, now) {
      this.cache.put(`seen:${code}:${playerId}`, String(now), 21600);
    }
    presence(code, ids) {
      const keys = ids.map((id) => `seen:${code}:${id}`);
      const got = keys.length ? this.cache.getAll(keys) : {};
      const out = {};
      ids.forEach((id, i) => {
        if (got[keys[i]]) out[id] = Number(got[keys[i]]);
      });
      return out;
    }
  };
  var env = { now: () => Date.now(), randInt: secureRandInt };
  function respond(body) {
    return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  }
  function page(e) {
    var _a, _b;
    let url = "";
    try {
      url = ScriptApp.getService().getUrl() || "";
    } catch (err) {
      url = "";
    }
    const join = String((_b = (_a = e == null ? void 0 : e.parameter) == null ? void 0 : _a.join) != null ? _b : "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const html = HtmlService.createHtmlOutputFromFile("Index").getContent().replace("__PJ_EXEC_URL__", url.replace(/["<>\\]/g, "")).replace("__PJ_JOIN__", join);
    return HtmlService.createHtmlOutput(html).setTitle("Poker Joker").addMetaTag("viewport", "width=device-width, initial-scale=1, viewport-fit=cover").setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  function api(json) {
    let req;
    try {
      req = JSON.parse(json);
    } catch (err) {
      return JSON.stringify({ ok: false, error: "Bad request." });
    }
    return JSON.stringify(handle(req, new SheetStore(), env));
  }
  function doGet(e) {
    var _a, _b;
    const q = (_a = e == null ? void 0 : e.parameter) == null ? void 0 : _a.q;
    if ((_b = e == null ? void 0 : e.parameter) == null ? void 0 : _b.health) return respond({ ok: true, service: "Poker Joker API", version: 1 });
    if (!q) return page(e);
    let req;
    try {
      req = JSON.parse(q);
    } catch (err) {
      return respond({ ok: false, error: "Bad request." });
    }
    return respond(handle(req, new SheetStore(), env));
  }
  function doPost(e) {
    let req;
    try {
      req = JSON.parse(e.postData.contents);
    } catch (err) {
      return respond({ ok: false, error: "Bad request." });
    }
    return respond(handle(req, new SheetStore(), env));
  }
  function setup() {
    sheet(DATA, dataHeaders);
    for (const name of Object.keys(LOG_HEADERS)) sheet(name, LOG_HEADERS[name]);
    return "Poker Joker sheets are ready.";
  }
  return __toCommonJS(gas_entry_exports);
})();

function doGet(e) { return PokerJoker.doGet(e); }
function doPost(e) { return PokerJoker.doPost(e); }
function setup() { return PokerJoker.setup(); }
function api(json) { return PokerJoker.api(json); }
