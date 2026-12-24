(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // client/js/audio/audio.js
  var AudioEngine = class {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.volume = 0.7;
      this.last = {};
    }
    /** O navegador só libera áudio após um gesto do usuário. */
    unlock() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {
        });
        return;
      }
      try {
        const Ctx = window.AudioContext || /** @type {any} */
        window.webkitAudioContext;
        this.ctx = new Ctx();
      } catch {
        return;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume * 0.9;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 6;
      this.master.connect(limiter).connect(ctx.destination);
      const room = ctx.createConvolver();
      const length = Math.floor(ctx.sampleRate * 0.45);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
      }
      room.buffer = impulse;
      this.wet = ctx.createGain();
      this.wet.gain.value = 0.13;
      this.wet.connect(room).connect(this.master);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    }
    /** @param {{ sound: boolean, volume: number }} settings */
    configure({ sound, volume }) {
      this.enabled = sound;
      this.volume = volume;
      if (this.master) this.master.gain.setTargetAtTime(volume * 0.9, this.ctx.currentTime, 0.02);
    }
    /** @param {string} name @param {number} [param] intensidade ou quantidade */
    play(name, param = 1) {
      if (!this.enabled || !this.ctx || this.volume <= 0 || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      if (now - (this.last[name] ?? -1) < 0.025) return;
      this.last[name] = now;
      SOUNDS[name](this, now + 4e-3, param);
    }
    // ------------------------------------------------ blocos de síntese
    out(gain, pan = 0) {
      const g = this.ctx.createGain();
      g.gain.value = gain;
      let node = g;
      if (pan && this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p);
        node = /** @type {any} */
        p;
      }
      node.connect(this.master);
      node.connect(this.wet);
      return g;
    }
    /** Rajada de ruído filtrado. */
    hiss(t, { from, to = from, q = 1, attack = 4e-3, decay = 0.08, gain = 0.3, type = "bandpass", pan = 0 }) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = /** @type {BiquadFilterType} */
      type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, t);
      filter.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(1e-4, t);
      env.gain.exponentialRampToValueAtTime(1, t + attack);
      env.gain.exponentialRampToValueAtTime(1e-4, t + attack + decay);
      src.connect(filter).connect(env).connect(this.out(gain, pan));
      src.start(t, Math.random() * 0.8, attack + decay + 0.05);
    }
    /** Tom com decaimento, usado para corpos ressonantes. */
    tone(t, freq, { to = freq, decay = 0.1, gain = 0.2, type = "sine", attack = 1e-3, pan = 0 }) {
      const osc = this.ctx.createOscillator();
      osc.type = /** @type {OscillatorType} */
      type;
      osc.frequency.setValueAtTime(freq, t);
      if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + decay * 0.7);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(1e-4, t);
      env.gain.exponentialRampToValueAtTime(1, t + attack);
      env.gain.exponentialRampToValueAtTime(1e-4, t + attack + decay);
      osc.connect(env).connect(this.out(gain, pan));
      osc.start(t);
      osc.stop(t + attack + decay + 0.03);
    }
    /** Duas fichas de argila se tocando: modos inarmônicos muito curtos. */
    chip(t, gain = 0.2, pan = 0) {
      const k2 = 0.93 + Math.random() * 0.14;
      this.tone(t, 2480 * k2, { decay: 0.038, gain: gain * 0.5, pan });
      this.tone(t, 3970 * k2, { decay: 0.026, gain: gain * 0.42, pan });
      this.tone(t, 5630 * k2, { decay: 0.017, gain: gain * 0.3, pan });
      this.tone(t, 860 * k2, { decay: 0.02, gain: gain * 0.35, pan });
      this.hiss(t, { from: 5200, q: 0.7, attack: 1e-3, decay: 0.012, gain: gain * 0.6, pan });
    }
    /** Nota de vibrafone suave para avisos. */
    bell(t, freq, gain = 0.12, decay = 0.7) {
      this.tone(t, freq, { decay, gain, attack: 4e-3 });
      this.tone(t, freq * 3.98, { decay: decay * 0.18, gain: gain * 0.25 });
      this.tone(t, freq * 2, { decay: decay * 0.4, gain: gain * 0.12 });
    }
  };
  var SOUNDS = {
    shuffle(a, t) {
      for (let i = 0; i < 22; i++) {
        const at2 = t + i * 0.017 + Math.random() * 6e-3;
        a.hiss(at2, { from: 2600 + Math.random() * 1600, q: 1.6, attack: 1e-3, decay: 0.016, gain: 0.1 + 0.07 * Math.sin(i / 22 * Math.PI) });
      }
      a.hiss(t + 0.44, { from: 1500, to: 3600, q: 0.8, attack: 0.05, decay: 0.12, gain: 0.1 });
      a.tone(t + 0.6, 170, { to: 110, decay: 0.05, gain: 0.12 });
    },
    deal(a, t, pan = 0) {
      a.hiss(t, { from: 1900, to: 5200, q: 0.9, attack: 0.014, decay: 0.075, gain: 0.2, pan });
      a.hiss(t + 0.075, { from: 900, q: 0.8, attack: 1e-3, decay: 0.025, gain: 0.13, pan });
    },
    flip(a, t) {
      a.hiss(t, { from: 3200, to: 6400, q: 0.8, attack: 0.02, decay: 0.05, gain: 0.17 });
      a.hiss(t + 0.075, { from: 1250, q: 0.9, attack: 1e-3, decay: 0.03, gain: 0.28 });
      a.tone(t + 0.075, 210, { to: 130, decay: 0.045, gain: 0.13 });
    },
    chips(a, t, count = 3) {
      const n = Math.max(2, Math.min(8, Math.round(count)));
      let at2 = t;
      for (let i = 0; i < n; i++) {
        a.chip(at2, 0.26 * (0.65 + Math.random() * 0.5), (Math.random() - 0.5) * 0.3);
        at2 += 0.022 + Math.random() * 0.045;
      }
      a.tone(t, 190, { to: 120, decay: 0.06, gain: 0.09 });
    },
    pot(a, t) {
      a.hiss(t, { from: 700, to: 1700, q: 0.6, attack: 0.08, decay: 0.26, gain: 0.07 });
      for (let i = 0; i < 12; i++) a.chip(t + 0.03 + Math.random() * 0.34, 0.09 + Math.random() * 0.12, (Math.random() - 0.5) * 0.7);
    },
    check(a, t) {
      for (const [d, g] of [[0, 0.5], [0.115, 0.38]]) {
        a.tone(t + d, 168, { to: 92, decay: 0.075, gain: g });
        a.hiss(t + d, { from: 420, q: 0.8, attack: 1e-3, decay: 0.03, gain: g * 0.6, type: "lowpass" });
      }
    },
    fold(a, t) {
      a.hiss(t, { from: 2600, to: 900, q: 0.8, attack: 0.02, decay: 0.13, gain: 0.13 });
    },
    allin(a, t) {
      SOUNDS.chips(a, t, 8);
      a.hiss(t + 0.03, { from: 500, to: 1500, q: 0.6, attack: 0.1, decay: 0.25, gain: 0.09 });
      a.tone(t + 0.05, 98, { to: 62, decay: 0.5, gain: 0.26 });
    },
    turn(a, t) {
      a.bell(t, 659.3, 0.11, 0.5);
      a.bell(t + 0.11, 987.8, 0.09, 0.7);
    },
    tick(a, t) {
      a.tone(t, 1250, { decay: 0.03, gain: 0.13, type: "triangle" });
      a.tone(t, 620, { decay: 0.045, gain: 0.1 });
    },
    win(a, t) {
      [523.3, 659.3, 784, 1046.5].forEach((f, i) => a.bell(t + i * 0.085, f, 0.12, 0.9));
    },
    lose(a, t) {
      a.bell(t, 311.1, 0.1, 0.7);
      a.bell(t + 0.17, 233.1, 0.1, 1);
    },
    triumph(a, t) {
      [392, 523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => a.bell(t + i * 0.11, f, 0.13, 1.4));
      [523.3, 659.3, 784].forEach((f) => a.bell(t + 0.8, f, 0.1, 2));
    },
    level(a, t) {
      a.bell(t, 440, 0.1, 0.6);
      a.bell(t + 0.16, 440, 0.08, 0.9);
    },
    tap(a, t) {
      a.tone(t, 1750, { to: 1200, decay: 0.018, gain: 0.07, type: "triangle" });
      a.hiss(t, { from: 3e3, q: 1, attack: 1e-3, decay: 0.01, gain: 0.05 });
    },
    toggle(a, t) {
      a.chip(t, 0.11);
    }
  };

  // shared/core/cards.js
  var RANK_CHARS = "23456789TJQKA";
  var SUIT_CHARS = "cdhs";
  var SUIT_SYMBOLS = ["♣", "♦", "♥", "♠"];
  var SUIT_NAMES = ["paus", "ouros", "copas", "espadas"];
  var DECK_SIZE = 52;
  var RANK_SINGULAR = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "Valete", "Dama", "Rei", "Ás"];
  var RANK_PLURAL = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "Valetes", "Damas", "Reis", "Ases"];
  var makeCard = (rank, suit) => rank * 4 + suit;
  var rankOf = (card) => card >> 2;
  var suitOf = (card) => card & 3;
  var rankName = (rank) => RANK_SINGULAR[rank];
  var rankPlural = (rank) => RANK_PLURAL[rank];
  var rankLabel = (card) => rankOf(card) === 8 ? "10" : RANK_CHARS[rankOf(card)];
  var cardText = (card) => rankLabel(card) + SUIT_SYMBOLS[suitOf(card)];
  var cardSpoken = (card) => `${rankName(rankOf(card))} de ${SUIT_NAMES[suitOf(card)]}`;
  function parseCard(code) {
    const rank = RANK_CHARS.indexOf(code[0].toUpperCase());
    const suit = SUIT_CHARS.indexOf(code[1].toLowerCase());
    if (code.length !== 2 || rank < 0 || suit < 0) throw new Error(`Carta inválida: "${code}"`);
    return makeCard(rank, suit);
  }
  var parseCards = (text2) => text2.trim().split(/\s+/).filter(Boolean).map(parseCard);
  var freshDeck = () => Array.from({ length: DECK_SIZE }, (_, i) => i);
  function handClass(a, b) {
    const hi = Math.max(rankOf(a), rankOf(b));
    const lo = Math.min(rankOf(a), rankOf(b));
    const pair = RANK_CHARS[hi] + RANK_CHARS[lo];
    if (hi === lo) return pair;
    return pair + (suitOf(a) === suitOf(b) ? "s" : "o");
  }
  function classIndex(a, b) {
    const hi = Math.max(rankOf(a), rankOf(b));
    const lo = Math.min(rankOf(a), rankOf(b));
    return suitOf(a) === suitOf(b) || hi === lo ? hi * 13 + lo : lo * 13 + hi;
  }

  // shared/core/evaluator.js
  var CATEGORY = Object.freeze({
    HIGH_CARD: 0,
    PAIR: 1,
    TWO_PAIR: 2,
    TRIPS: 3,
    STRAIGHT: 4,
    FLUSH: 5,
    FULL_HOUSE: 6,
    QUADS: 7,
    STRAIGHT_FLUSH: 8
  });
  var CATEGORY_NAMES = [
    "Carta alta",
    "Um par",
    "Dois pares",
    "Trinca",
    "Sequência",
    "Flush",
    "Full house",
    "Quadra",
    "Straight flush"
  ];
  var SIZE = 1 << 13;
  var HIGHEST = new Uint8Array(SIZE);
  var BITS = new Uint8Array(SIZE);
  var STRAIGHT_TOP = new Uint8Array(SIZE);
  var TOP_FIVE = new Int32Array(SIZE);
  for (let mask = 1; mask < SIZE; mask++) {
    HIGHEST[mask] = 31 - Math.clz32(mask);
    BITS[mask] = BITS[mask >> 1] + (mask & 1);
    for (let top = 12; top >= 4; top--) {
      if ((mask >> top - 4 & 31) === 31) {
        STRAIGHT_TOP[mask] = top + 1;
        break;
      }
    }
    if (!STRAIGHT_TOP[mask] && (mask & 4111) === 4111) STRAIGHT_TOP[mask] = 4;
    let packed = 0, taken = 0;
    for (let r = 12; r >= 0 && taken < 5; r--) {
      if (mask & 1 << r) {
        packed |= r << 16 - 4 * taken;
        taken++;
      }
    }
    TOP_FIVE[mask] = packed;
  }
  function evaluateMasks(a, b, c, d) {
    const all = a | b | c | d;
    const flush = BITS[a] >= 5 ? a : BITS[b] >= 5 ? b : BITS[c] >= 5 ? c : BITS[d] >= 5 ? d : 0;
    if (flush && STRAIGHT_TOP[flush]) return 8 << 20 | STRAIGHT_TOP[flush] - 1 << 16;
    const quads = a & b & c & d;
    if (quads) {
      const q = HIGHEST[quads];
      return 7 << 20 | q << 16 | HIGHEST[all & ~(1 << q)] << 12;
    }
    const trips = a & b & (c | d) | c & d & (a | b);
    const pairs = (a | b) & (c | d) | a & b | c & d;
    if (trips) {
      const t = HIGHEST[trips];
      const rest = pairs & ~(1 << t);
      if (rest) return 6 << 20 | t << 16 | HIGHEST[rest] << 12;
    }
    if (flush) return 5 << 20 | TOP_FIVE[flush];
    if (STRAIGHT_TOP[all]) return 4 << 20 | STRAIGHT_TOP[all] - 1 << 16;
    if (trips) {
      const t = HIGHEST[trips];
      return 3 << 20 | t << 16 | (TOP_FIVE[all & ~(1 << t)] & 1044480) >> 4;
    }
    if (pairs) {
      const p = HIGHEST[pairs];
      const rest = pairs & ~(1 << p);
      if (rest) {
        const q = HIGHEST[rest];
        return 2 << 20 | p << 16 | q << 12 | HIGHEST[all & ~(1 << p) & ~(1 << q)] << 8;
      }
      return 1 << 20 | p << 16 | (TOP_FIVE[all & ~(1 << p)] & 1048320) >> 4;
    }
    return TOP_FIVE[all];
  }
  function evaluate(cards) {
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = 0; i < cards.length; i++) {
      const bit = 1 << (cards[i] >> 2);
      switch (cards[i] & 3) {
        case 0:
          a |= bit;
          break;
        case 1:
          b |= bit;
          break;
        case 2:
          c |= bit;
          break;
        default:
          d |= bit;
      }
    }
    return evaluateMasks(a, b, c, d);
  }
  var categoryOf = (score2) => score2 >> 20;
  var nibble = (score2, i) => score2 >> 16 - 4 * i & 15;
  function bestFive(cards) {
    const target = evaluate(cards);
    const pick2 = [];
    const search = (start) => {
      if (pick2.length === 5) return evaluate(pick2) === target ? pick2.slice() : null;
      for (let i = start; i <= cards.length - (5 - pick2.length); i++) {
        pick2.push(cards[i]);
        const found = search(i + 1);
        if (found) return found;
        pick2.pop();
      }
      return null;
    };
    const five = search(0);
    if (!five) throw new Error("bestFive exige de 5 a 7 cartas");
    return orderFive(five, target);
  }
  function orderFive(five, score2) {
    const count = new Array(13).fill(0);
    for (const card of five) count[rankOf(card)]++;
    const wheel = (categoryOf(score2) === 4 || categoryOf(score2) === 8) && nibble(score2, 0) === 3;
    const weight = (r) => wheel && r === 12 ? -1 : r;
    return five.sort((x, y) => {
      const rx = rankOf(x), ry = rankOf(y);
      return count[ry] - count[rx] || weight(ry) - weight(rx) || y - x;
    });
  }
  function describe(score2) {
    const hi = nibble(score2, 0), second = nibble(score2, 1);
    switch (categoryOf(score2)) {
      case 8:
        return hi === 12 ? "Royal flush" : `Straight flush até ${rankName(hi)}`;
      case 7:
        return `Quadra de ${rankPlural(hi)}`;
      case 6:
        return `Full house: ${rankPlural(hi)} e ${rankPlural(second)}`;
      case 5:
        return `Flush, ${rankName(hi)} alto`;
      case 4:
        return `Sequência até ${rankName(hi)}`;
      case 3:
        return `Trinca de ${rankPlural(hi)}`;
      case 2:
        return `Dois pares: ${rankPlural(hi)} e ${rankPlural(second)}`;
      case 1:
        return `Par de ${rankPlural(hi)}`;
      default:
        return `Carta alta: ${rankName(hi)}`;
    }
  }
  function describeHolding(hole, board) {
    if (board.length >= 3) return describe(evaluate([...hole, ...board]));
    const [x, y] = hole;
    if (rankOf(x) === rankOf(y)) return `Par de ${rankPlural(rankOf(x))}`;
    const hi = Math.max(rankOf(x), rankOf(y)), lo = Math.min(rankOf(x), rankOf(y));
    return `${rankName(hi)} e ${rankName(lo)} ${(x & 3) === (y & 3) ? "do mesmo naipe" : "de naipes diferentes"}`;
  }

  // shared/core/pots.js
  function buildPots(players) {
    const levels = [...new Set(players.filter((p) => !p.folded && p.committed > 0).map((p) => p.committed))].sort((x, y) => x - y);
    if (!levels.length) levels.push(0);
    const highest = Math.max(...players.map((p) => p.committed), 0);
    const pots = [];
    let floor = 0;
    levels.forEach((level, i) => {
      const cap = i === levels.length - 1 ? highest : level;
      const pot = { amount: 0, eligible: [], contributions: {} };
      for (const p of players) {
        let part = Math.max(0, Math.min(p.committed, cap) - floor);
        if (i === 0) part += p.dead || 0;
        if (part > 0) {
          pot.amount += part;
          pot.contributions[p.seat] = part;
        }
        if (!p.folded && p.committed >= level) pot.eligible.push(p.seat);
      }
      floor = cap;
      const last = pots[pots.length - 1];
      if (last && last.eligible.length === pot.eligible.length) {
        last.amount += pot.amount;
        for (const seat in pot.contributions) {
          last.contributions[seat] = (last.contributions[seat] || 0) + pot.contributions[seat];
        }
      } else if (pot.amount > 0) pots.push(pot);
    });
    return pots;
  }
  function splitPot(amount, winners, order) {
    const share = Math.floor(amount / winners.length);
    let odd = amount - share * winners.length;
    const out = {};
    for (const seat of order) {
      if (!winners.includes(seat)) continue;
      out[seat] = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
    }
    return out;
  }

  // shared/core/positions.js
  function nextSeat(from, seats) {
    const sorted = [...seats].sort((a, b) => a - b);
    return sorted.find((s2) => s2 > from) ?? sorted[0];
  }
  function seatsAfter(from, seats) {
    const sorted = [...seats].sort((a, b) => a - b);
    return [...sorted.filter((s2) => s2 > from), ...sorted.filter((s2) => s2 <= from)];
  }
  function firstBlinds(button2, active) {
    if (active.length < 2) throw new Error("São necessários ao menos dois jogadores");
    if (active.length === 2) {
      return { button: button2, sb: button2, bb: nextSeat(button2, active), sbMark: button2 };
    }
    const sb = nextSeat(button2, active);
    return { button: button2, sb, bb: nextSeat(sb, active), sbMark: sb };
  }
  var moveButton = (prev, active) => firstBlinds(nextSeat(prev.button, active), active);
  function deadButton(prev, active) {
    const bb = nextSeat(prev.bb, active);
    if (active.length === 2) {
      const other = active.find((s2) => s2 !== bb);
      return { button: other, sb: other, bb, sbMark: other };
    }
    return { button: prev.sbMark, sb: active.includes(prev.bb) ? prev.bb : null, bb, sbMark: prev.bb };
  }
  var EARLY_NAMES = {
    0: [],
    1: ["CO"],
    2: ["UTG", "CO"],
    3: ["UTG", "HJ", "CO"],
    4: ["UTG", "MP", "HJ", "CO"],
    5: ["UTG", "UTG+1", "MP", "HJ", "CO"],
    6: ["UTG", "UTG+1", "MP", "LJ", "HJ", "CO"],
    7: ["UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO"]
  };
  var POSITION_LONG = {
    BTN: "Botão (dealer)",
    SB: "Small blind",
    BB: "Big blind",
    UTG: "Primeiro a agir (UTG)",
    "UTG+1": "Segundo a agir",
    "UTG+2": "Terceiro a agir",
    MP: "Posição intermediária",
    LJ: "Lojack",
    HJ: "Hijack",
    CO: "Cutoff"
  };
  function positionNames(seats, blinds) {
    const names = {};
    if (seats.includes(blinds.button)) names[blinds.button] = "BTN";
    if (blinds.sb !== null && blinds.sb !== blinds.button) names[blinds.sb] = "SB";
    names[blinds.bb] = "BB";
    const others = seatsAfter(blinds.bb, seats).filter((s2) => !names[s2]);
    others.forEach((seat, i) => {
      names[seat] = EARLY_NAMES[others.length]?.[i] ?? "CO";
    });
    return names;
  }

  // shared/core/rules.js
  var IllegalActionError = class extends Error {
    /** @param {string} code @param {string} message */
    constructor(code, message) {
      super(message);
      this.name = "IllegalActionError";
      this.code = code;
    }
  };
  var potTotal = (hand) => hand.players.reduce((sum, p) => sum + p.committed + p.dead, 0);
  var playerAt = (hand, seat) => hand.players.find((p) => p.seat === seat);
  function raiseIsOpen(hand, player) {
    if (player.actedAt === null) return true;
    return hand.currentBet - player.actedAt >= hand.minRaise;
  }
  function legalActions(hand) {
    if (hand.toAct === null) return null;
    const me2 = playerAt(hand, hand.toAct);
    const toCall = Math.max(0, hand.currentBet - me2.bet);
    const maxTo = me2.bet + me2.stack;
    const opponentsWithChips = hand.players.some((p) => p !== me2 && !p.folded && !p.allIn);
    const canIncrease = me2.stack > toCall && opponentsWithChips && raiseIsOpen(hand, me2);
    const minTo = Math.min(hand.currentBet + hand.minRaise, maxTo);
    return {
      seat: me2.seat,
      toCall,
      callAmount: Math.min(toCall, me2.stack),
      pot: potTotal(hand),
      canCheck: toCall === 0,
      canCall: toCall > 0,
      canBet: canIncrease && hand.currentBet === 0,
      canRaise: canIncrease && hand.currentBet > 0,
      minTo,
      maxTo,
      callIsAllIn: toCall >= me2.stack
    };
  }
  function validateAction(hand, seat, action) {
    const fail = (code, message) => {
      throw new IllegalActionError(code, message);
    };
    if (hand.toAct === null) fail("HAND_OVER", "Não há ação pendente nesta mão.");
    if (seat !== hand.toAct) fail("OUT_OF_TURN", "Ainda não é a vez deste jogador.");
    const legal = legalActions(hand);
    let { type, amount } = action;
    if (type === "allin") {
      if (legal.callIsAllIn) type = "call";
      else if (legal.canBet) {
        type = "bet";
        amount = legal.maxTo;
      } else if (legal.canRaise) {
        type = "raise";
        amount = legal.maxTo;
      } else fail("RAISE_CLOSED", "A ação não foi reaberta: só é possível pagar ou desistir.");
    }
    switch (type) {
      case "fold":
        return { type, amount: 0 };
      case "check":
        if (!legal.canCheck) fail("CANNOT_CHECK", `Há uma aposta de ${legal.toCall} a pagar.`);
        return { type, amount: 0 };
      case "call":
        if (!legal.canCall) fail("NOTHING_TO_CALL", "Não há aposta a pagar.");
        return { type, amount: legal.callAmount };
      case "bet":
      case "raise": {
        if (type === "bet" && hand.currentBet > 0) fail("MUST_RAISE", "Já existe uma aposta: use raise.");
        if (type === "raise" && hand.currentBet === 0) fail("MUST_BET", "Ainda não há aposta: use bet.");
        if (!(legal.canBet || legal.canRaise)) {
          fail("RAISE_CLOSED", "Não é possível aumentar nesta situação.");
        }
        if (!Number.isSafeInteger(amount)) fail("INVALID_AMOUNT", "O valor da aposta deve ser inteiro.");
        if (amount > legal.maxTo) fail("OVER_STACK", "A aposta excede as fichas disponíveis.");
        if (amount < legal.minTo) fail("BELOW_MINIMUM", `A aposta mínima é ${legal.minTo}.`);
        return { type, amount };
      }
      default:
        return fail("UNKNOWN_ACTION", `Ação desconhecida: ${type}`);
    }
  }

  // shared/core/hand.js
  var NEXT_PHASE = { preflop: "flop", flop: "turn", turn: "river" };
  var STREET_CARDS = { flop: 3, turn: 1, river: 1 };
  function createHand({ handNo = 1, sb, bb, ante = 0, blinds, players, deck }) {
    if (players.length < 2) throw new Error("Uma mão exige ao menos dois jogadores.");
    if (players.some((p) => !(p.stack > 0))) throw new Error("Todos os jogadores precisam de fichas.");
    if (new Set(deck).size !== 52) throw new Error("O baralho deve ter 52 cartas distintas.");
    const hand = {
      handNo,
      sb,
      bb,
      ante,
      blinds,
      players: players.map((p) => ({
        seat: p.seat,
        id: p.id,
        startStack: p.stack,
        stack: p.stack,
        hole: [],
        folded: false,
        allIn: false,
        bet: 0,
        committed: 0,
        dead: 0,
        actedAt: null
      })).sort((x, y) => x.seat - y.seat),
      deck: deck.slice(),
      deckPos: 0,
      board: [],
      phase: "preflop",
      currentBet: bb,
      minRaise: bb,
      raises: 0,
      toAct: null,
      aggressor: null,
      revealed: false,
      actions: [],
      result: null
    };
    const events = [{ t: "hand-start", handNo }];
    if (blinds.sb !== null) postBlind(hand, blinds.sb, "sb", sb, events);
    postBlind(hand, blinds.bb, "bb", bb, events);
    if (ante > 0) postBlind(hand, blinds.bb, "ante", ante, events);
    const order = seatsAfter(blinds.button, hand.players.map((p) => p.seat));
    for (let round = 0; round < 2; round++) {
      for (const seat of order) at(hand, seat).hole.push(draw(hand));
    }
    events.push({ t: "deal", order });
    advance(hand, blinds.bb, events);
    return { hand, events };
  }
  function applyAction(hand, seat, action) {
    const { type, amount } = validateAction(hand, seat, action);
    const me2 = at(hand, seat);
    const toCall = Math.max(0, hand.currentBet - me2.bet);
    const potBefore = potTotal(hand);
    let paid = 0;
    if (type === "fold") me2.folded = true;
    else if (type === "call") paid = put(me2, amount);
    else if (type === "bet" || type === "raise") {
      paid = put(me2, amount - me2.bet);
      const increase = me2.bet - hand.currentBet;
      if (increase >= hand.minRaise) hand.minRaise = increase;
      hand.currentBet = me2.bet;
      hand.raises++;
      hand.aggressor = seat;
    }
    me2.actedAt = hand.currentBet;
    const entry = {
      street: hand.phase,
      seat,
      type,
      amount: paid,
      to: me2.bet,
      toCall,
      pot: potBefore,
      raises: hand.raises,
      allIn: me2.allIn
    };
    hand.actions.push(entry);
    const events = [{ t: "action", ...entry, stack: me2.stack }];
    advance(hand, seat, events);
    return events;
  }
  var at = (hand, seat) => hand.players.find((p) => p.seat === seat);
  var draw = (hand) => hand.deck[hand.deckPos++];
  function put(player, amount) {
    const paid = Math.min(amount, player.stack);
    player.stack -= paid;
    player.bet += paid;
    player.committed += paid;
    if (player.stack === 0) player.allIn = true;
    return paid;
  }
  function postBlind(hand, seat, kind, size, events) {
    const player = at(hand, seat);
    let paid;
    if (kind === "ante") {
      paid = Math.min(size, player.stack);
      if (!paid) return;
      player.stack -= paid;
      player.dead += paid;
      if (player.stack === 0) player.allIn = true;
    } else paid = put(player, size);
    events.push({ t: "post", seat, kind, amount: paid, stack: player.stack, allIn: player.allIn });
  }
  function advance(hand, from, events) {
    const alive = hand.players.filter((p) => !p.folded);
    if (alive.length === 1) return finishUncontested(hand, alive[0], events);
    const canAct = alive.filter((p) => !p.allIn);
    const pending = canAct.filter((p) => p.actedAt === null || p.bet < hand.currentBet);
    const lone = canAct.length === 1 && canAct[0].bet >= Math.max(...alive.map((p) => p.bet));
    if (pending.length && !lone) {
      hand.toAct = seatsAfter(from, pending.map((p) => p.seat))[0];
      events.push({ t: "turn", seat: hand.toAct });
      return;
    }
    hand.toAct = null;
    closeRound(hand, events);
  }
  function closeRound(hand, events) {
    returnUncalled(hand, events);
    collect(hand, events);
    const alive = hand.players.filter((p) => !p.folded);
    const noMoreBetting = alive.filter((p) => !p.allIn).length <= 1;
    if (noMoreBetting && !hand.revealed) {
      hand.revealed = true;
      if (hand.phase !== "river") {
        events.push({ t: "reveal", hands: alive.map((p) => ({ seat: p.seat, cards: p.hole })) });
      }
    }
    if (hand.phase === "river") return showdown(hand, events);
    hand.phase = NEXT_PHASE[hand.phase];
    hand.deckPos++;
    const cards = [];
    for (let i = 0; i < STREET_CARDS[hand.phase]; i++) cards.push(draw(hand));
    hand.board.push(...cards);
    hand.currentBet = 0;
    hand.minRaise = hand.bb;
    hand.raises = 0;
    hand.aggressor = null;
    for (const p of hand.players) p.actedAt = null;
    events.push({ t: "street", phase: hand.phase, cards, board: hand.board.slice() });
    if (noMoreBetting) closeRound(hand, events);
    else advance(hand, hand.blinds.button, events);
  }
  function returnUncalled(hand, events) {
    const [top, second] = [...hand.players].sort((x, y) => y.committed - x.committed);
    const excess = top.committed - second.committed;
    if (excess <= 0 || top.folded) return;
    top.committed -= excess;
    top.bet -= excess;
    top.stack += excess;
    top.allIn = false;
    events.push({ t: "uncalled", seat: top.seat, amount: excess, stack: top.stack });
  }
  function collect(hand, events) {
    const moved = hand.players.some((p) => p.bet > 0);
    for (const p of hand.players) p.bet = 0;
    if (moved || hand.phase === "preflop") {
      events.push({ t: "collect", pots: buildPots(hand.players).map((p) => ({ amount: p.amount, eligible: p.eligible })) });
    }
  }
  function finishUncontested(hand, winner, events) {
    hand.toAct = null;
    returnUncalled(hand, events);
    collect(hand, events);
    settle(hand, [], events);
  }
  function showdown(hand, events) {
    const alive = hand.players.filter((p) => !p.folded);
    const scores = new Map(alive.map((p) => [p.seat, evaluate([...p.hole, ...hand.board])]));
    const order = seatsAfter(hand.blinds.button, alive.map((p) => p.seat));
    if (hand.aggressor !== null) {
      while (order[0] !== hand.aggressor) order.push(order.shift());
    }
    const pots = buildPots(hand.players);
    const shownBest = /* @__PURE__ */ new Map();
    const entries = order.map((seat) => {
      const score2 = scores.get(seat);
      const canWin = pots.some((pot, i) => pot.eligible.includes(seat) && score2 >= (shownBest.get(i) ?? 0));
      const shown = hand.revealed || canWin;
      if (shown) {
        pots.forEach((pot, i) => {
          if (pot.eligible.includes(seat)) shownBest.set(i, Math.max(shownBest.get(i) ?? 0, score2));
        });
      }
      return { seat, score: score2, shown };
    });
    events.push({
      t: "showdown",
      hands: entries.map((e) => ({ ...e, cards: e.shown ? at(hand, e.seat).hole : null }))
    });
    settle(hand, entries, events);
  }
  function settle(hand, entries, events) {
    const order = seatsAfter(hand.blinds.button, hand.players.map((p) => p.seat));
    const scores = new Map(entries.map((e) => [e.seat, e.score]));
    const pots = buildPots(hand.players).map((pot) => {
      const best = entries.length ? Math.max(...pot.eligible.map((s2) => scores.get(s2))) : null;
      const winners = best === null ? pot.eligible : pot.eligible.filter((s2) => scores.get(s2) === best);
      return { ...pot, shares: splitPot(pot.amount, winners, order), score: best };
    });
    for (let i = pots.length - 1; i >= 0; i--) {
      for (const seat in pots[i].shares) at(hand, Number(seat)).stack += pots[i].shares[seat];
      events.push({
        t: "award",
        index: i,
        count: pots.length,
        amount: pots[i].amount,
        shares: pots[i].shares,
        score: pots[i].score,
        stacks: Object.fromEntries(Object.keys(pots[i].shares).map((s2) => [s2, at(hand, Number(s2)).stack]))
      });
    }
    const net = {};
    for (const p of hand.players) net[p.seat] = p.stack - p.startStack;
    hand.phase = "complete";
    hand.toAct = null;
    hand.result = { pots, showdown: entries, net };
    events.push({ t: "hand-end", net });
  }
  function settledPots(hand) {
    return buildPots(hand.players.map((p) => ({ ...p, committed: p.committed - p.bet }))).filter((p) => p.amount > 0);
  }

  // shared/core/rng.js
  function wrap(next) {
    return {
      next,
      int(n) {
        if (!(n > 0) || n > 4294967296) throw new RangeError("int(n) exige 0 < n <= 2^32");
        const limit = 4294967296 - 4294967296 % n;
        let x = next();
        while (x >= limit) x = next();
        return x % n;
      },
      float: () => next() / 4294967296
    };
  }
  function secureRng() {
    const buffer = new Uint32Array(256);
    let pos = buffer.length;
    return wrap(() => {
      if (pos >= buffer.length) {
        globalThis.crypto.getRandomValues(buffer);
        pos = 0;
      }
      return buffer[pos++];
    });
  }
  function shuffle(items, rng2) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = rng2.int(i + 1);
      const tmp2 = items[i];
      items[i] = items[j];
      items[j] = tmp2;
    }
    return items;
  }

  // shared/game/structure.js
  var STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 600, 800, 1e3];
  var PACES = {
    hyper: { label: "Hiper", hands: 4, hint: "Blinds sobem a cada 4 mãos" },
    turbo: { label: "Turbo", hands: 6, hint: "Blinds sobem a cada 6 mãos" },
    regular: { label: "Regular", hands: 10, hint: "Blinds sobem a cada 10 mãos" },
    deep: { label: "Profundo", hands: 16, hint: "Blinds sobem a cada 16 mãos" }
  };
  function neat(value2) {
    const unit = value2 >= 1e4 ? 500 : value2 >= 2e3 ? 100 : value2 >= 400 ? 50 : value2 >= 100 ? 10 : value2 >= 40 ? 5 : 1;
    return Math.max(1, Math.round(value2 / unit) * unit);
  }
  function blindLevel(baseBb, index2, withAnte) {
    const step = index2 < STEPS.length ? STEPS[index2] : STEPS[STEPS.length - 1] * 2 ** (index2 - STEPS.length + 1);
    const sb = neat(baseBb / 2 * step);
    const bb = sb * 2;
    return { index: index2, sb, bb, ante: withAnte && index2 >= 3 ? bb : 0 };
  }
  function payoutShares(entrants) {
    if (entrants <= 3) return [1];
    if (entrants <= 6) return [0.65, 0.35];
    return [0.5, 0.3, 0.2];
  }
  function payouts(pool, entrants) {
    const prizes = payoutShares(entrants).map((share) => Math.floor(pool * share));
    prizes[0] += pool - prizes.reduce((a, b) => a + b, 0);
    return prizes;
  }

  // shared/game/session.js
  var HUMAN_ID = "voce";
  var MAX_SEATS = 10;
  function createSession(config, players, rng2, now = Date.now()) {
    if (players.length < 2 || players.length > MAX_SEATS) throw new Error(`A mesa comporta de 2 a ${MAX_SEATS} jogadores.`);
    if (!(config.bb > 0) || !(config.sb > 0) || config.sb > config.bb) throw new Error("Blinds inválidos.");
    if (config.stack < config.bb * 2) throw new Error("O stack inicial precisa cobrir ao menos 2 big blinds.");
    return {
      version: 1,
      id: `${now.toString(36)}-${rng2.int(2147483647).toString(36)}`,
      mode: config.mode,
      config,
      seats: players.map((p, seat) => ({
        ...p,
        seat,
        stack: config.stack,
        status: "active",
        invested: config.buyIn,
        rebuys: 0,
        place: null,
        prize: 0
      })),
      blinds: null,
      handNo: 0,
      levelIndex: 0,
      handsAtLevel: 0,
      hand: null,
      status: "playing",
      startedAt: now,
      updatedAt: now,
      playedMs: 0,
      models: {},
      seed: rng2.int(2147483647),
      biggestPot: 0,
      humanWon: 0,
      decisions: [],
      endReason: null,
      settledHand: 0
    };
  }
  var isKnockout = (session) => session.mode === "tournament" || session.mode === "headsup";
  var human = (session) => session.seats.find((s2) => s2.kind === "human");
  var activeSeats = (session) => session.seats.filter((s2) => s2.status === "active");
  function currentLevel(session) {
    const { config } = session;
    if (session.mode === "tournament" || config.rising) {
      return blindLevel(config.bb, session.levelIndex, session.mode === "tournament" && config.antes);
    }
    return { index: 0, sb: config.sb, bb: config.bb, ante: config.ante || 0 };
  }
  function handsToNextLevel(session) {
    if (session.mode !== "tournament" && !session.config.rising) return null;
    return PACES[session.config.pace || "regular"].hands - session.handsAtLevel;
  }
  function startHand(session, rng2) {
    if (session.status !== "playing") throw new Error("A partida já terminou.");
    if (session.hand && session.hand.phase !== "complete") throw new Error("Ainda há uma mão em andamento.");
    const active = activeSeats(session);
    if (active.length < 2) throw new Error("Não há adversários suficientes.");
    const next = handsToNextLevel(session);
    let levelUp = false;
    if (next !== null && next <= 0) {
      session.levelIndex++;
      session.handsAtLevel = 0;
      levelUp = true;
    }
    const level = currentLevel(session);
    const seats = active.map((s2) => s2.seat);
    if (!session.blinds) session.blinds = firstBlinds(seats[rng2.int(seats.length)], seats);
    else session.blinds = isKnockout(session) ? deadButton(session.blinds, seats) : moveButton(session.blinds, seats);
    session.handNo++;
    session.handsAtLevel++;
    const { hand, events } = createHand({
      handNo: session.handNo,
      sb: level.sb,
      bb: level.bb,
      ante: level.ante,
      blinds: session.blinds,
      players: active.map((s2) => ({ seat: s2.seat, id: s2.id, stack: s2.stack })),
      deck: shuffle(freshDeck(), rng2)
    });
    session.hand = hand;
    if (levelUp) events.unshift({ t: "level", level });
    return events;
  }
  var act = (session, seat, action) => applyAction(session.hand, seat, action);
  function settleHand(session) {
    const { hand } = session;
    if (!hand || hand.phase !== "complete") throw new Error("A mão ainda não terminou.");
    for (const p of hand.players) {
      const seat = session.seats[p.seat];
      seat.stack = p.stack;
      seat.recentNet = Math.round((seat.recentNet || 0) * 0.7) + p.stack - p.startStack;
    }
    const me2 = session.online ? null : human(session);
    const mine = me2 && hand.players.find((p) => p.seat === me2.seat);
    const won = mine ? hand.result.pots.reduce((sum, pot) => sum + (pot.shares[me2.seat] || 0), 0) : 0;
    if (won > 0) {
      session.humanWon++;
      session.biggestPot = Math.max(session.biggestPot, won);
    }
    const busted = hand.players.filter((p) => p.stack === 0).map((p) => session.seats[p.seat]);
    const eliminated = [];
    const rebought = [];
    if (isKnockout(session)) {
      placeEliminated(session, busted, hand);
      eliminated.push(...busted);
    } else {
      for (const seat of busted) {
        if (seat.kind === "bot" && session.config.rebuys !== false) {
          rebuy(session, seat.seat, session.config.stack);
          rebought.push(seat);
        } else if (session.online) seat.status = "out";
      }
    }
    return { eliminated, rebought, finished: isKnockout(session) && finishIfDecided(session) };
  }
  function finishIfDecided(session) {
    const alive = activeSeats(session);
    if (alive.length === 1) alive[0].place = 1;
    else if (!alive.some((s2) => s2.kind === "human")) [...alive].sort((x, y) => y.stack - x.stack).forEach((s2, i) => {
      s2.place = i + 1;
    });
    else return false;
    finish(session, alive.length === 1 ? "completa" : "eliminado");
    return true;
  }
  function placeEliminated(session, busted, hand) {
    const start = (s2) => hand.players.find((p) => p.seat === s2.seat).startStack;
    const remaining = activeSeats(session).length - busted.length;
    [...busted].sort((x, y) => start(y) - start(x)).forEach((seat, i, list) => {
      seat.status = "out";
      const tiedWith = list.findIndex((other) => start(other) === start(seat));
      seat.place = remaining + 1 + tiedWith;
    });
  }
  function finish(session, reason) {
    session.status = "finished";
    session.endReason = reason;
    if (session.mode === "tournament") {
      const pool = session.config.buyIn * session.seats.length;
      const prizes = payouts(pool, session.seats.length);
      for (let place = 1; place <= session.seats.length; place++) {
        const tied = session.seats.filter((s2) => s2.place === place);
        if (!tied.length) continue;
        const total = tied.reduce((sum, _, i) => sum + (prizes[place - 1 + i] || 0), 0);
        tied.forEach((s2, i) => {
          s2.prize = Math.floor(total / tied.length) + (i < total % tied.length ? 1 : 0);
        });
      }
    } else {
      for (const s2 of session.seats) s2.prize = s2.stack;
    }
  }
  function rebuy(session, seatNo, amount) {
    const seat = session.seats[seatNo];
    if (isKnockout(session)) throw new Error("Este modo não permite recompra.");
    if (session.hand && session.hand.phase !== "complete") throw new Error("A recompra só ocorre entre mãos.");
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Valor de recompra inválido.");
    if (seat.stack + amount > maxStack(session)) throw new Error("A recompra excede o limite da mesa.");
    seat.stack += amount;
    seat.invested += amount;
    seat.rebuys++;
    seat.status = "active";
  }
  var maxStack = (session) => session.config.stack;
  function leave(session) {
    if (session.status === "finished") return;
    const me2 = human(session);
    forfeitHand(session);
    if (session.mode === "tournament") {
      const alive = activeSeats(session);
      me2.status = "out";
      me2.place = alive.length;
      alive.filter((s2) => s2 !== me2).sort((x, y) => y.stack - x.stack).forEach((s2, i) => {
        s2.place = i + 1;
      });
    } else if (session.mode === "headsup") {
      [...session.seats].sort((x, y) => y.stack - x.stack).forEach((s2, i) => {
        s2.place = i + 1;
      });
    }
    finish(session, "encerrada");
  }
  function forfeitHand(session) {
    const { hand } = session;
    if (!hand || hand.phase === "complete") return;
    const me2 = human(session);
    const pot = hand.players.reduce((sum, p) => sum + p.committed + p.dead, 0);
    for (const p of hand.players) session.seats[p.seat].stack = p.stack;
    const heir = hand.players.find((p) => p.seat !== me2.seat && !p.folded) ?? hand.players.find((p) => p.seat !== me2.seat);
    session.seats[heir.seat].stack += pot;
    session.hand = null;
  }
  function humanNet(session) {
    const me2 = human(session);
    return (session.status === "finished" ? me2.prize : me2.stack) - me2.invested;
  }

  // shared/online/protocol.js
  var CALL = {
    profile: "player:profile",
    ping: "player:ping",
    create: "room:create",
    peek: "room:peek",
    join: "room:join",
    leave: "room:leave",
    configure: "room:configure",
    password: "room:password",
    ready: "room:ready",
    kick: "room:kick",
    mute: "room:mute",
    host: "room:host",
    addBot: "room:bot-add",
    setBot: "room:bot-set",
    removeBot: "room:bot-remove",
    claim: "room:claim",
    answerClaim: "room:claim-answer",
    start: "game:start",
    stop: "game:stop",
    action: "game:action",
    rebuy: "game:rebuy",
    back: "game:back",
    sync: "game:sync",
    say: "chat:message"
  };
  var PUSH = {
    session: "player:session",
    replaced: "player:replaced",
    address: "server:address",
    room: "room:update",
    closed: "room:closed",
    latency: "room:latency",
    claim: "room:claim",
    state: "game:state",
    update: "game:update",
    finish: "game:finish",
    chat: "chat:message",
    error: "error:notification"
  };
  var LIMITS = { name: 16, room: 32, password: 40, message: 240, seats: MAX_SEATS, history: 80 };
  var PLAYER_AVATARS = ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8"];
  var OPTIONS = {
    mode: ["cash", "tournament", "headsup", "training"],
    clock: [10, 15, 20, 30, 45, 60, 90, 120],
    reserve: [60, 120, 300, 600, 900],
    speed: ["slow", "normal", "fast", "turbo"],
    pace: ["hyper", "turbo", "regular", "deep"],
    buyIn: [500, 1e3, 2500, 5e3, 1e4]
  };
  var RANGES = { seats: [2, MAX_SEATS], stackBb: [20, 300], sb: [1, 5e3], bb: [2, 1e4] };
  var DEFAULT_CONFIG = {
    mode: "cash",
    seats: 6,
    sb: 50,
    bb: 100,
    stackBb: 100,
    antes: false,
    rising: false,
    pace: "regular",
    buyIn: 2500,
    rebuys: true,
    clock: 30,
    reserve: 300,
    speed: "normal"
  };
  var minimumPlayers = (mode) => mode === "tournament" ? 3 : 2;

  // client/js/ui/art/avatars.js
  var INK = "#1a1614";
  var shade = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = (s2) => Math.max(0, Math.min(255, Math.round((n >> s2 & 255) * f)));
    return `#${(c(16) << 16 | c(8) << 8 | c(0)).toString(16).padStart(6, "0")}`;
  };
  var HAIR = {
    bob: (c) => [
      `<path d="M60 92c-6-44 18-62 40-62s46 18 40 62l3 34c-10 8-20 8-26 4H83c-6 4-16 4-26-4Z" fill="${c}"/>`,
      `<path d="M65 88c0-26 14-42 38-42 20 0 33 14 32 40-10-4-22-12-28-24-8 14-24 22-42 26Z" fill="${c}"/>`
    ],
    long: (c) => [
      `<path d="M58 96c-8-48 16-68 42-68s50 20 42 68c-2 26 8 42 14 58-14 12-34 12-44 4H88c-10 8-30 8-44-4 6-16 16-32 14-58Z" fill="${c}"/>`,
      `<path d="M65 92c-2-30 12-46 32-48 22-2 40 14 38 48-6-10-10-24-12-32-14 12-40 10-58 32Z" fill="${c}"/>`
    ],
    bun: (c) => [
      `<circle cx="100" cy="27" r="17" fill="${c}"/><path d="M62 94c-6-40 14-58 38-58s44 18 38 58Z" fill="${c}"/>`,
      `<path d="M65 86c-1-26 14-42 35-42s36 16 35 42c-4-14-14-26-35-26S69 72 65 86Z" fill="${c}"/>`
    ],
    short: (c) => ["", `<path d="M64 88c-6-30 8-50 38-50 26 0 40 18 34 50l-5-2c0-12-4-18-10-24-14 4-32 4-44-2-6 8-8 16-8 26Z" fill="${c}"/>`],
    slick: (c) => ["", `<path d="M64 88c-6-32 8-52 36-52s42 20 36 52l-4-2c1-16-6-28-18-31-14-3-32 0-40 10-4 6-6 14-6 21Z" fill="${c}"/><path d="M76 58c10-12 30-15 46-6M72 66c10-12 34-18 54-8" stroke="${shade(c, 1.5)}" stroke-width="1.500" fill="none" opacity=".6"/>`],
    curly: (c) => [
      `<g fill="${c}"><circle cx="66" cy="70" r="17"/><circle cx="134" cy="70" r="17"/><circle cx="60" cy="94" r="14"/><circle cx="140" cy="94" r="14"/><circle cx="76" cy="48" r="18"/><circle cx="124" cy="48" r="18"/><circle cx="100" cy="40" r="19"/></g>`,
      `<g fill="${c}"><circle cx="76" cy="60" r="12"/><circle cx="92" cy="54" r="13"/><circle cx="110" cy="54" r="13"/><circle cx="125" cy="61" r="12"/></g>`
    ],
    afro: (c) => [
      `<path d="M100 14c36 0 58 26 56 58-1 24-16 40-28 44H72c-12-4-27-20-28-44-2-32 20-58 56-58Z" fill="${c}"/>`,
      `<path d="M66 82c0-22 14-32 34-32s34 10 34 32c-6-12-16-18-34-18s-28 6-34 18Z" fill="${c}"/>`
    ],
    bald: () => ["", ""],
    fringe: (c) => ["", `<path d="M64 98c-6-14-4-26 2-32 2 8 3 18 2 32Zm72 0c6-14 4-26-2-32-2 8-3 18-2 32Z" fill="${c}"/>`],
    buzz: (c) => ["", `<path d="M65 80c-2-26 12-40 35-40s37 14 35 40c-6-14-16-20-35-20s-29 6-35 20Z" fill="${c}" opacity=".85"/>`],
    wavy: (c) => [
      `<path d="M56 100c-10-46 14-72 46-72s54 26 44 72c4 10 2 22-4 28-6-2-8-8-8-14H66c0 6-2 12-8 14-6-6-6-18-2-28Z" fill="${c}"/>`,
      `<path d="M65 88c-2-24 8-42 30-44 26-4 42 14 40 42-4-8-8-12-10-20-6 4-14 4-20-2-8 8-18 6-24 2-4 8-10 14-16 22Z" fill="${c}"/>`
    ],
    ponytail: (c) => [
      `<path d="M126 44c26-2 38 20 32 48-2 14 2 26 8 36-20 0-32-14-32-40Z" fill="${c}"/><path d="M63 88c-4-36 14-52 37-52s41 16 37 52Z" fill="${c}"/>`,
      `<path d="M65 84c0-24 14-40 35-40s35 16 35 40c-6-16-18-22-26-24-14 2-36 8-44 24Z" fill="${c}"/>`
    ],
    sidepart: (c) => ["", `<path d="M64 86c-8-34 12-52 36-50 26 0 42 18 36 50l-4-2c0-10-2-16-6-22-16 2-34-2-44-12-6 8-12 20-13 36Z" fill="${c}"/>`],
    surfer: (c) => [
      `<path d="M58 100c-8-48 14-68 42-68s50 20 42 68c2 14-2 24-10 28l-6-20H74l-6 20c-8-4-12-14-10-28Z" fill="${c}"/>`,
      `<path d="M65 92c-4-28 8-46 34-48 26 0 40 18 36 48-8-8-14-20-16-34-6 8-14 12-20 12 2-4 2-8 1-12-8 14-22 26-35 34Z" fill="${c}"/>`
    ]
  };
  var BEARD = {
    none: () => "",
    full: (c) => `<path d="M66 98c0 28 14 46 34 46s34-18 34-46c-4 10-10 14-16 14-6-6-30-6-36 0-6 0-12-4-16-14Z" fill="${c}"/><path d="M88 117c6 3 18 3 24 0-4 6-20 6-24 0Z" fill="#8c3b34"/>`,
    moustache: (c) => `<path d="M100 109c-6-5-18-3-24 5 10 2 18 1 24-2 6 3 14 4 24 2-6-8-18-10-24-5Z" fill="${c}"/>`,
    goatee: (c) => `<path d="M88 124c4-3 20-3 24 0 0 12-6 18-12 18s-12-6-12-18Z" fill="${c}"/><path d="M86 111c8-4 20-4 28 0l-2 3c-6-3-18-3-24 0Z" fill="${c}"/>`,
    stubble: (c) => `<path d="M68 104c2 24 14 36 32 36s30-12 32-36c-4 8-10 10-16 9-8-4-24-4-32 0-6 1-12-1-16-9Z" fill="${c}" opacity=".28"/>`,
    whiskers: (c) => `<path d="M65 88c0 22 6 34 14 38 0-12-4-22-8-38Zm70 0c0 22-6 34-14 38 0-12 4-22 8-38Z" fill="${c}"/><path d="M100 109c-6-4-16-3-21 4 8 2 15 1 21-1 6 2 13 3 21 1-5-7-15-8-21-4Z" fill="${c}"/>`
  };
  var GLASSES = {
    none: "",
    round: `<g fill="#fff" fill-opacity=".12" stroke="${INK}" stroke-width="2.600"><circle cx="85" cy="92" r="11.500"/><circle cx="115" cy="92" r="11.500"/></g><path d="M96.500 91c2-2 5-2 7 0M73.500 90l-9-3M126.500 90l9-3" stroke="${INK}" stroke-width="2.600" fill="none"/>`,
    square: `<g fill="#fff" fill-opacity=".1" stroke="#7d2f36" stroke-width="3"><rect x="72" y="83" width="24" height="17" rx="5"/><rect x="104" y="83" width="24" height="17" rx="5"/></g><path d="M96 89h8M72 88l-8-2M128 88l8-2" stroke="#7d2f36" stroke-width="3"/>`,
    shades: `<path d="M70 84h27l-1 9c-1 7-6 9-12 9s-12-3-13-10Zm60 0h-27l1 9c1 7 6 9 12 9s12-3 13-10Z" fill="#101413"/><path d="M64 85h72M75 87l8 0" stroke="#101413" stroke-width="3"/><path d="M76 88l9 0-6 8Z" fill="#fff" opacity=".22"/><path d="M109 88l9 0-6 8Z" fill="#fff" opacity=".22"/>`,
    gold: `<g fill="none" stroke="#c79a45" stroke-width="2"><path d="M73 86h23v7c0 6-5 9-11 9s-12-3-12-9ZM104 86h23v7c0 6-5 9-11 9s-12-3-12-9ZM96 88h8M73 88l-9-2M127 88l9-2"/></g>`
  };
  var OUTFIT = {
    suit: (c, a) => `<path d="M28 204c1-36 28-48 56-54l16 14 16-14c28 6 55 18 56 54Z" fill="${c}"/><path d="M84 150l16 14 16-14 6 6-22 48-22-48Z" fill="#f2ecde"/><path d="M95 164h10l3 40H92Z" fill="${a}"/><path d="m84 150-10 10 12 18-6 5 20 21-14-46Zm32 0 10 10-12 18 6 5-20 21 14-46Z" fill="${shade(c, 0.72)}"/>`,
    turtle: (c) => `<path d="M28 204c2-34 28-46 56-52h32c28 6 54 18 56 52Z" fill="${c}"/><path d="M82 140c10 8 26 8 36 0l3 16c-12 8-30 8-42 0Z" fill="${shade(c, 1.25)}"/>`,
    dress: (c, a) => `<path d="M34 204c4-30 24-42 46-48l20 22 20-22c22 6 42 18 46 48Z" fill="${c}"/><g fill="${a}"><circle cx="84" cy="158" r="2.600"/><circle cx="91" cy="164" r="2.800"/><circle cx="100" cy="167" r="3.600"/><circle cx="109" cy="164" r="2.800"/><circle cx="116" cy="158" r="2.600"/></g>`,
    hoodie: (c, a) => `<path d="M26 204c0-34 26-46 54-52h40c28 6 54 18 54 52Z" fill="${c}"/><path d="M72 150c6 16 50 16 56 0l8 6c-6 24-66 24-72 0Z" fill="${shade(c, 0.72)}"/><path d="M90 170v20M110 170v20" stroke="${a}" stroke-width="3" stroke-linecap="round"/>`,
    shirt: (c, a) => `<path d="M28 204c1-36 28-48 56-54h32c28 6 55 18 56 54Z" fill="${c}"/><path d="m84 148 16 20-14 12-12-26Zm32 0-16 20 14 12 12-26Z" fill="${shade(c, 1.18)}"/><path d="M100 168v36" stroke="${shade(c, 0.7)}" stroke-width="2"/><g fill="${a}"><path d="M44 184c6-8 14-8 16 0-6 6-12 6-16 0Zm92-8c8-6 14-4 15 3-6 4-12 3-15-3Zm-6 22c8-6 14-4 15 3-6 4-12 3-15-3Zm-66-26c6-5 11-4 12 2-5 4-9 3-12-2Z"/></g>`,
    vest: (c, a) => `<path d="M28 204c1-36 28-48 56-54h32c28 6 55 18 56 54Z" fill="#e9e2d0"/><path d="M58 204c0-22 6-38 22-50l20 40 20-40c16 12 22 28 22 50Z" fill="${c}"/><path d="m86 152 14 8 14-8v14l-14-6-14 6Z" fill="${a}"/>`
  };
  var HAT = {
    none: "",
    fedora: `<path d="M44 66c16-10 96-10 112 0 2 6-10 10-56 10S42 72 44 66Z" fill="#23282a"/><path d="M66 62c0-24 8-38 20-36 6 1 10 4 14 4s8-3 14-4c12-2 20 12 20 36-18 6-50 6-68 0Z" fill="#2d3436"/><path d="M66 60c20 6 48 6 68 0v-8c-20 6-48 6-68 0Z" fill="#8f2f38"/>`,
    tophat: `<path d="M48 62c16-8 88-8 104 0 1 6-12 9-52 9s-53-3-52-9Z" fill="#15191a"/><path d="M68 60 64 6c20-6 52-6 72 0l-4 54c-20 5-44 5-64 0Z" fill="#1f2527"/><path d="M67 48c20 6 46 6 66 0l-1 12c-20 5-44 5-64 0Z" fill="#5c3a78"/>`,
    cap: `<path d="M64 70c-2-26 14-38 36-38s38 12 36 38Z" fill="#157355"/><path d="M62 68c20-6 56-6 76 0 14 2 24 6 26 12-28-6-74-6-102-2Z" fill="#0c4f39"/>`
  };
  var RECIPES = {
    helena: { skin: "#f0cfae", hair: "bob", hairColor: "#3b2620", glasses: "square", outfit: "suit", cloth: "#31434a", accent: "#8f2f38", bg: "#c9b48a", lips: "#a8433f", mood: "stern", lashes: true },
    viktor: { skin: "#f3d9c2", hair: "slick", hairColor: "#b9b3a6", beard: "goatee", glasses: "gold", outfit: "vest", cloth: "#3d3027", accent: "#6b2229", bg: "#5f7f78", mood: "stern", aged: true },
    naomi: { skin: "#7a4a2f", hair: "bun", hairColor: "#1c1512", outfit: "turtle", cloth: "#0f5f49", accent: "#d9b566", bg: "#d8a24c", lips: "#7c2430", mood: "calm", earrings: "#ecd08c", lashes: true },
    dante: { skin: "#d9a878", hair: "short", hairColor: "#241a16", beard: "stubble", outfit: "hoodie", cloth: "#a5312f", accent: "#f1e8d6", bg: "#2d3b40", mood: "smirk" },
    ivy: { skin: "#f1d3b0", hair: "long", hairColor: "#17191f", outfit: "turtle", cloth: "#4b2f63", accent: "#d9b566", bg: "#8f4a5e", lips: "#b3333f", mood: "smirk", lashes: true },
    rafa: { skin: "#c99064", hair: "slick", hairColor: "#1b1512", beard: "moustache", outfit: "suit", cloth: "#16181a", accent: "#c79a45", bg: "#b5462f", mood: "smirk" },
    albuquerque: { skin: "#efcfb4", hair: "fringe", hairColor: "#cfcabd", beard: "whiskers", glasses: "round", outfit: "suit", cloth: "#4a4238", accent: "#2f4a42", bg: "#8d9a8c", mood: "stern", aged: true },
    greta: { skin: "#f7e0cd", hair: "bun", hairColor: "#d9c28d", glasses: "round", outfit: "turtle", cloth: "#7d8f8a", accent: "#e8e3d5", bg: "#355a63", lips: "#bb6a60", mood: "calm", lashes: true, aged: true },
    otavio: { skin: "#b97f56", hair: "sidepart", hairColor: "#7c7a74", beard: "moustache", outfit: "vest", cloth: "#2f4d55", accent: "#a37d33", bg: "#d1c2a0", mood: "calm", aged: true },
    beto: { skin: "#e3b088", hair: "bald", hairColor: "#3a2a20", beard: "moustache", outfit: "shirt", cloth: "#e0a63d", accent: "#a5312f", bg: "#287063", mood: "smile" },
    marlene: { skin: "#e6b48f", hair: "wavy", hairColor: "#8c2f27", outfit: "dress", cloth: "#16181a", accent: "#f3ecd9", bg: "#b98b3c", lips: "#c22f35", mood: "smile", earrings: "#f3ecd9", lashes: true, flower: "#d8494a" },
    kiko: { skin: "#d8a06d", hair: "surfer", hairColor: "#d1a34f", beard: "stubble", outfit: "shirt", cloth: "#1d6a86", accent: "#f1e1b4", bg: "#e2c48c", mood: "smile" },
    yara: { skin: "#9a5f3c", hair: "afro", hairColor: "#231813", glasses: "round", outfit: "suit", cloth: "#ddd5c2", accent: "#0f5f49", bg: "#3f6f64", lips: "#8c2f3a", mood: "calm", earrings: "#c79a45", lashes: true },
    elias: { skin: "#f0d2b6", hair: "curly", hairColor: "#5a4030", beard: "full", outfit: "turtle", cloth: "#22282b", accent: "#e8e3d5", bg: "#a9b7ae", mood: "calm" },
    sofia: { skin: "#eec7a2", hair: "ponytail", hairColor: "#4b2c1f", outfit: "suit", cloth: "#7a2433", accent: "#ecd08c", bg: "#cdb99a", lips: "#ab3a41", mood: "smirk", earrings: "#ecd08c", lashes: true },
    baltazar: { skin: "#ecc9a4", hair: "short", hairColor: "#15161a", beard: "goatee", hat: "tophat", outfit: "suit", cloth: "#1f1a2a", accent: "#c79a45", bg: "#5c3a78", mood: "smirk" },
    lola: { skin: "#c98d62", hair: "bun", hairColor: "#17110f", outfit: "dress", cloth: "#b3262e", accent: "#ecd08c", bg: "#22313a", lips: "#c22f35", mood: "smirk", earrings: "#ecd08c", lashes: true, flower: "#d8494a" },
    nico: { skin: "#dfae82", hair: "wavy", hairColor: "#6b5a48", beard: "stubble", hat: "fedora", glasses: "gold", outfit: "vest", cloth: "#4a3a5c", accent: "#8f2f38", bg: "#97a08a", mood: "calm" },
    // Retratos disponíveis para o jogador
    j1: { skin: "#e6b991", hair: "short", hairColor: "#2c201a", outfit: "suit", cloth: "#1f2b2e", accent: "#0f5f49", bg: "#c79a45", mood: "calm" },
    j2: { skin: "#f0cdae", hair: "long", hairColor: "#6a3b22", outfit: "suit", cloth: "#0f5f49", accent: "#ecd08c", bg: "#d8cdb4", lips: "#b24a48", mood: "smirk", lashes: true, earrings: "#ecd08c" },
    j3: { skin: "#8a5636", hair: "buzz", hairColor: "#17110f", beard: "goatee", outfit: "hoodie", cloth: "#2c3336", accent: "#d9b566", bg: "#157355", mood: "smirk" },
    j4: { skin: "#a5683f", hair: "curly", hairColor: "#2a1a14", outfit: "dress", cloth: "#d6ab52", accent: "#f3ecd9", bg: "#33474c", lips: "#a13038", mood: "smile", lashes: true, earrings: "#f3ecd9" },
    j5: { skin: "#f3d6bc", hair: "sidepart", hairColor: "#a5682f", beard: "full", outfit: "shirt", cloth: "#6b2a34", accent: "#d9b566", bg: "#7f938a", mood: "calm" },
    j6: { skin: "#efc9a0", hair: "bob", hairColor: "#15171c", glasses: "shades", outfit: "turtle", cloth: "#191d1f", accent: "#d9b566", bg: "#a8353b", lips: "#b3333f", mood: "stern" },
    j7: { skin: "#dba87c", hair: "slick", hairColor: "#d8d3c6", beard: "stubble", glasses: "shades", outfit: "suit", cloth: "#e6dfcd", accent: "#1d6a86", bg: "#274b56", mood: "smirk", aged: true },
    j8: { skin: "#c78a5c", hair: "buzz", hairColor: "#2a1c15", hat: "cap", outfit: "hoodie", cloth: "#d9d2bf", accent: "#0f5f49", bg: "#bf6230", mood: "smile" }
  };
  var MOUTH = {
    calm: (c) => `<path d="M90 121c6 2 14 2 20 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    smile: (c) => `<path d="M86 117c6 10 22 10 28 0-8 2-20 2-28 0Z" fill="#fff" stroke="${c}" stroke-width="2.600" stroke-linejoin="round"/>`,
    smirk: (c) => `<path d="M90 121c8 2 16 0 21-6" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    stern: (c) => `<path d="M90 121h20" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`
  };
  var clip = 0;
  function avatar(id) {
    const r = RECIPES[id] || RECIPES.j1;
    const dark = shade(r.skin, 0.8), line = shade(r.skin, 0.58);
    const [back, front] = HAIR[r.hair](r.hairColor);
    const key = `retrato-${clip++}`;
    const brow = r.brow || (r.hair === "bald" || r.aged ? shade(r.hairColor, 0.85) : shade(r.hairColor, 0.9));
    const stern = r.mood === "stern" ? 2 : 0;
    const lip = r.lips || shade(r.skin, 0.56);
    const eye = (x, d) => `<path d="M${x - 7} 93c3-5 11-5 14 0-3 4-11 4-14 0Z" fill="#fdfaf2"/><circle cx="${x + d * 0.5}" cy="92.500" r="3.400" fill="#2a1d17"/><circle cx="${x + d * 0.5 - 1}" cy="91.300" r="1" fill="#fff"/><path d="M${x - 8} 93c3-6 13-6 16 0" stroke="${INK}" stroke-width="${r.lashes ? 2.6 : 1.8}" fill="none" stroke-linecap="round"/>${r.lashes ? `<path d="M${x + d * 8} 92l${d * 3}-3" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` : ""}`;
    return `<svg class="retrato" viewBox="22 12 156 156" aria-hidden="true"><defs><clipPath id="${key}"><circle cx="100" cy="90" r="78"/></clipPath></defs><g clip-path="url(#${key})">
    <rect width="200" height="200" fill="${r.bg}"/><path d="M0 0h200L0 170Z" fill="#fff" opacity=".1"/><ellipse cx="118" cy="196" rx="92" ry="52" fill="#000" opacity=".14"/>
    ${back}
    <path d="M85 122h30v28c0 10-30 10-30 0Z" fill="${dark}"/>
    ${OUTFIT[r.outfit](r.cloth, r.accent)}
    ${r.outfit === "dress" ? `<path d="M80 156c6-3 7-8 5-14h30c-2 6-1 11 5 14l-20 22Z" fill="${r.skin}"/><path d="M85 142h30c-4 10-22 12-30 4Z" fill="${dark}"/><g fill="${r.accent}"><circle cx="85" cy="159" r="2.600"/><circle cx="92" cy="165" r="2.800"/><circle cx="100" cy="168" r="3.600"/><circle cx="108" cy="165" r="2.800"/><circle cx="115" cy="159" r="2.600"/></g>` : ""}
    <ellipse cx="65.500" cy="96" rx="6" ry="9" fill="${r.skin}"/><ellipse cx="134.500" cy="96" rx="6" ry="9" fill="${dark}"/>
    ${r.earrings ? `<circle cx="65" cy="109" r="3.600" fill="${r.earrings}"/><circle cx="135" cy="109" r="3.600" fill="${r.earrings}"/>` : ""}
    <path d="M66 86c0-26 14-40 34-40s34 14 34 40c0 32-14 56-34 56S66 118 66 86Z" fill="${r.skin}"/>
    <path d="M104 46c18 1 30 15 30 40 0 32-14 56-34 56 16-10 22-30 20-52-1-16-6-32-16-44Z" fill="${dark}" opacity=".5"/>
    ${r.aged ? `<path d="M78 72c10-3 34-3 44 0M82 65c10-2 26-2 36 0M76 106c1 5 3 9 6 12M124 106c-1 5-3 9-6 12" stroke="${line}" stroke-width="1.500" fill="none" opacity=".6" stroke-linecap="round"/>` : ""}
    ${r.lashes ? `<ellipse cx="80" cy="106" rx="7" ry="4" fill="#d4574e" opacity=".16"/><ellipse cx="121" cy="106" rx="7" ry="4" fill="#d4574e" opacity=".16"/>` : ""}
    ${eye(85, -1)}${eye(115, 1)}
    <path d="M75 ${82 - stern}c5-${4 - stern} 13-${4 - stern} 19 ${stern}M125 ${82 - stern}c-5-${4 - stern}-13-${4 - stern}-19 ${stern}" stroke="${brow}" stroke-width="${r.lashes ? 2.8 : 4.2}" fill="none" stroke-linecap="round"/>
    <path d="M100 94c-1 5-4 9-5 12 2 3 7 3 10 1" stroke="${line}" stroke-width="2.200" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${MOUTH[r.mood || "calm"](lip)}${r.lips && r.mood !== "smile" ? `<path d="M91 121c4-4 7-3 9-1 2-2 5-3 9 1-4 6-14 6-18 0Z" fill="${lip}"/>` : ""}
    ${BEARD[r.beard || "none"](r.hair === "bald" ? "#3a2a20" : r.hairColor)}
    ${front}
    ${GLASSES[r.glasses || "none"]}
    ${HAT[r.hat || "none"]}
    ${r.flower ? `<g transform="translate(134 58)" fill="${r.flower}"><circle r="7" cx="0" cy="-7"/><circle r="7" cx="7" cy="-1"/><circle r="7" cx="4" cy="7"/><circle r="7" cx="-5" cy="7"/><circle r="7" cx="-7" cy="-2"/><circle r="4" fill="#ecd08c"/></g>` : ""}
  </g></svg>`;
  }

  // client/js/ui/art/cards.js
  var SUIT_IDS = ["c", "d", "h", "s"];
  var SUIT_PATHS = {
    h: '<path d="M50 92C22 66 6 48 6 30 6 15 17 7 28 7c10 0 18 6 22 16C54 13 62 7 72 7c11 0 22 8 22 23 0 18-16 36-44 62Z"/>',
    d: '<path d="M50 3c8 17 22 34 38 47-16 13-30 30-38 47-8-17-22-34-38-47C28 37 42 20 50 3Z"/>',
    s: '<path d="M50 3c6 17 44 39 44 62 0 14-11 22-21 22-9 0-16-5-20-12 1 10 5 18 13 22H34c8-4 12-12 13-22-4 7-11 12-20 12C17 87 6 79 6 65 6 42 44 20 50 3Z"/>',
    c: '<path d="M50 4a21 21 0 0 1 17 33 21 21 0 1 1-13 38c1 10 4 18 12 22H34c8-4 11-12 12-22a21 21 0 1 1-13-38A21 21 0 0 1 50 4Z"/>'
  };
  var INK2 = "#15191b";
  var GOLD = "#c79a45";
  var GOLD_LIGHT = "#ecd08c";
  var IVORY = "#fbf7ec";
  var SKIN = "#f4dfc0";
  var EMERALD = "#0e5a45";
  var COURT = {
    K: `
    <path d="M35 175v-22c18-26 50-38 90-38s72 12 90 38v22Z" fill="currentColor"/>
    <path d="M35 175v-9c20-24 50-35 90-35s70 11 90 35v9Z" fill="${EMERALD}"/>
    <path d="M52 175 82 126M74 175l24-52M198 175l-30-49M176 175l-24-52" stroke="${GOLD}" stroke-width="4"/>
    <path d="M101 175V128h48v47Z" fill="${GOLD_LIGHT}" stroke="${INK2}" stroke-width="2.5"/>
    <path d="M113 175v-40M125 175v-40M137 175v-40" stroke="${INK2}" stroke-width="1.6"/>
    <path d="M78 122c8 24 86 24 94 0l-9-13H87Z" fill="${IVORY}" stroke="${INK2}" stroke-width="2.5"/>
    <path d="m92 121 2 6m12-1 1 6m12-5v6m13-6v6m13-7-1 6m13-10-2 6" stroke="${INK2}" stroke-width="3" stroke-linecap="round"/>
    <path d="M96 72c-15 3-18 24-11 42 9-1 14-10 14-24Zm58 0c15 3 18 24 11 42-9-1-14-10-14-24Z" fill="${INK2}"/>
    <rect x="97" y="62" width="56" height="60" rx="27" fill="${SKIN}" stroke="${INK2}" stroke-width="2.5"/>
    <path d="M125 62c18 0 28 12 28 28v6c0 14-10 26-28 26Z" fill="#000" opacity=".07"/>
    <path d="M97 92c0 26 12 44 28 46 16-2 28-20 28-46-8 9-18 11-28 8-10 3-20 1-28-8Z" fill="${INK2}"/>
    <path d="M125 100c-7-6-18-4-22 3 9 4 17 3 22-1 5 4 13 5 22 1-4-7-15-9-22-3Z" fill="${GOLD}"/>
    <path d="M119 109h12" stroke="#a33" stroke-width="3" stroke-linecap="round"/>
    <path d="M107 80c4-4 9-4 12-1M131 79c3-3 8-3 12 1" fill="none" stroke="${INK2}" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="113.5" cy="85.500" r="2.500" fill="${INK2}"/><circle cx="136.500" cy="85.500" r="2.500" fill="${INK2}"/>
    <path d="M125 84l-4 12h7" fill="none" stroke="${INK2}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M94 74 84 38l21 15 20-22 20 22 21-15-10 36Z" fill="${GOLD_LIGHT}" stroke="${INK2}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M94 74l-2.500-8h67L156 74Z" fill="currentColor" stroke="${INK2}" stroke-width="2"/>
    <circle cx="84" cy="37" r="4.500" fill="${IVORY}" stroke="${INK2}" stroke-width="2"/><circle cx="125" cy="31" r="5" fill="currentColor" stroke="${INK2}" stroke-width="2"/><circle cx="166" cy="37" r="4.500" fill="${IVORY}" stroke="${INK2}" stroke-width="2"/>
    <path d="M193 36l5 9v78h-10V45Z" fill="#dfe5e4" stroke="${INK2}" stroke-width="2.200"/><path d="M193 46v74" stroke="${INK2}" stroke-width="1.200"/>
    <path d="M178 121h30v7h-30Z" fill="${GOLD}" stroke="${INK2}" stroke-width="2.200"/><path d="M189 128h8v17h-8Z" fill="${INK2}"/>
    <circle cx="193" cy="136" r="9" fill="${SKIN}" stroke="${INK2}" stroke-width="2.200"/>`,
    Q: `
    <path d="M35 175v-16c20-26 52-40 90-40s70 14 90 40v16Z" fill="currentColor"/>
    <path d="M35 175v-5c12-16 28-28 48-35l24 40Zm180 0v-5c-12-16-28-28-48-35l-24 40Z" fill="${INK2}"/>
    <path d="M44 175c8-12 20-22 36-29M206 175c-8-12-20-22-36-29" stroke="${GOLD}" stroke-width="3.500" fill="none"/>
    <path d="M91 60c-22 8-26 34-22 54 2 14-6 20-10 28 20 4 38-6 42-22Zm68 0c22 8 26 34 22 54-2 14 6 20 10 28-20 4-38-6-42-22Z" fill="${GOLD}" stroke="${INK2}" stroke-width="2.500"/>
    <path d="M80 76c-6 14-4 30-2 42M170 76c6 14 4 30 2 42" stroke="${INK2}" stroke-width="1.600" fill="none"/>
    <path d="M114 112h22v16l14 10-25 37-25-37 14-10Z" fill="${SKIN}" stroke="${INK2}" stroke-width="2.200" stroke-linejoin="round"/>
    <path d="M100 138l25 37 25-37" fill="none" stroke="${GOLD_LIGHT}" stroke-width="5"/>
    <path d="M104 133c8 10 34 10 42 0" fill="none" stroke="${INK2}" stroke-width="1.500"/>
    <circle cx="112" cy="138.500" r="2.600" fill="${IVORY}" stroke="${INK2}"/><circle cx="125" cy="141.500" r="4" fill="currentColor" stroke="${INK2}" stroke-width="1.500"/><circle cx="138" cy="138.500" r="2.600" fill="${IVORY}" stroke="${INK2}"/>
    <path d="M98 78c0-20 11-30 27-30s27 10 27 30c0 22-12 42-27 42S98 100 98 78Z" fill="${SKIN}" stroke="${INK2}" stroke-width="2.500"/>
    <path d="M125 48c16 0 27 10 27 30 0 22-12 42-27 42Z" fill="#000" opacity=".06"/>
    <path d="M97 82c-2-26 12-37 28-37s30 11 28 37c-6-14-16-22-28-24-12 2-22 10-28 24Z" fill="${GOLD}" stroke="${INK2}" stroke-width="2.200"/>
    <path d="M106 80c4-4 9-4 12-2M132 78c3-2 8-2 12 2" fill="none" stroke="${INK2}" stroke-width="2" stroke-linecap="round"/>
    <path d="M107 86c4-3 8-3 11 0-3 2.500-8 2.500-11 0Zm25 0c3-3 7-3 11 0-3 2.500-8 2.500-11 0Z" fill="${INK2}"/>
    <path d="M125 86l-3 11h5" fill="none" stroke="${INK2}" stroke-width="1.600" stroke-linejoin="round"/>
    <path d="M118 104c3-3 5-3 7-1 2-2 4-2 7 1-3 5-11 5-14 0Z" fill="#b3262e"/>
    <path d="M97 58c-2-10-2-16 1-22l10 10 8-15 9 13 9-13 8 15 10-10c3 6 3 12 1 22-16-9-40-9-56 0Z" fill="${GOLD_LIGHT}" stroke="${INK2}" stroke-width="2.500" stroke-linejoin="round"/>
    <circle cx="116" cy="31" r="3.600" fill="${IVORY}" stroke="${INK2}" stroke-width="1.800"/><circle cx="134" cy="31" r="3.600" fill="${IVORY}" stroke="${INK2}" stroke-width="1.800"/><circle cx="125" cy="49" r="3.600" fill="currentColor" stroke="${INK2}" stroke-width="1.500"/>
    <path d="M194 156c2-26 0-44-3-62" fill="none" stroke="${EMERALD}" stroke-width="4"/><path d="M193 122c8-8 14-8 18-6-3 8-10 11-18 6Zm-1 14c-8-7-14-6-18-3 4 7 11 9 18 3Z" fill="${EMERALD}" stroke="${INK2}" stroke-width="1.500"/>
    <g fill="currentColor" stroke="${INK2}" stroke-width="1.800"><circle cx="190" cy="66" r="9"/><circle cx="178" cy="75" r="9"/><circle cx="202" cy="75" r="9"/><circle cx="183" cy="89" r="9"/><circle cx="198" cy="89" r="9"/></g><circle cx="190.500" cy="79" r="6.500" fill="${GOLD_LIGHT}" stroke="${INK2}" stroke-width="1.800"/>
    <circle cx="194" cy="149" r="8.500" fill="${SKIN}" stroke="${INK2}" stroke-width="2.200"/>`,
    J: `
    <path d="M35 175v-20c20-22 50-34 90-34s70 12 90 34v20Z" fill="${INK2}"/>
    <path d="M62 137h22v38H62Zm104 0h22v38h-22Z" fill="currentColor"/>
    <path d="M35 175v-14c4-5 9-10 15-14v28Zm180 0v-14c-4-5-9-10-15-14v28Z" fill="${GOLD}"/>
    <path d="M104 126h42l-6 49h-30Z" fill="${EMERALD}" stroke="${INK2}" stroke-width="2"/>
    <circle cx="125" cy="146" r="4" fill="${GOLD_LIGHT}"/><circle cx="125" cy="161" r="4" fill="${GOLD_LIGHT}"/>
    <path d="M82 124c4-10 12-12 18-6 5-8 15-8 19-1 3-5 9-5 12 0 4-7 14-7 19 1 6-6 14-4 18 6-12 12-74 12-86 0Z" fill="${IVORY}" stroke="${INK2}" stroke-width="2.300"/>
    <path d="M100 128v-8m17 11v-10m16 10v-10m17 7v-8" stroke="${INK2}" stroke-width="1.500"/>
    <path d="M94 68c-14 6-14 32-8 46 6 5 14 3 17-4V72Zm62 0c14 6 14 32 8 46-6 5-14 3-17-4V72Z" fill="${GOLD}" stroke="${INK2}" stroke-width="2.300"/>
    <path d="M99 76c0-16 11-24 26-24s26 8 26 24c0 24-12 42-26 42S99 100 99 76Z" fill="${SKIN}" stroke="${INK2}" stroke-width="2.500"/>
    <path d="M125 52c15 0 26 8 26 24 0 24-12 42-26 42Z" fill="#000" opacity=".06"/>
    <path d="M106 79c4-3 9-3 12-1M132 78c3-2 8-2 12 1" fill="none" stroke="${INK2}" stroke-width="2.600" stroke-linecap="round"/>
    <circle cx="113" cy="85" r="2.500" fill="${INK2}"/><circle cx="137" cy="85" r="2.500" fill="${INK2}"/>
    <path d="M125 83l-4 12h6" fill="none" stroke="${INK2}" stroke-width="1.700" stroke-linejoin="round"/>
    <path d="M117 104c5 3 11 3 16-1" fill="none" stroke="#a33" stroke-width="2.600" stroke-linecap="round"/>
    <path d="M88 66c-6-18 12-32 40-32 26 0 40 12 36 30-20-8-54-8-76 2Z" fill="currentColor" stroke="${INK2}" stroke-width="2.500"/>
    <path d="M88 70c18-12 56-13 76-4l-1 8c-20-8-54-7-73 4Z" fill="${GOLD_LIGHT}" stroke="${INK2}" stroke-width="2.200" stroke-linejoin="round"/>
    <path d="M150 42c10-14 30-16 44-6-10 0-14 4-18 8 6-1 10 0 14 3-14 2-28 6-38 4Z" fill="${IVORY}" stroke="${INK2}" stroke-width="2.200" stroke-linejoin="round"/><path d="M154 47c10-6 20-9 32-10" stroke="${INK2}" stroke-width="1.300" fill="none"/>
    <path d="M193 72v92" stroke="${INK2}" stroke-width="8"/><path d="M193 72v92" stroke="${GOLD}" stroke-width="4"/>
    <path d="m193 50 8 20-8 8-8-8Z" fill="#dfe5e4" stroke="${INK2}" stroke-width="2.200" stroke-linejoin="round"/><path d="M178 80c6 6 24 6 30 0v12c-8-4-22-4-30 0Z" fill="#dfe5e4" stroke="${INK2}" stroke-width="2.200"/>
    <circle cx="193" cy="140" r="9" fill="${SKIN}" stroke="${INK2}" stroke-width="2.200"/>`
  };
  var L = 78;
  var M = 125;
  var R = 172;
  var PIPS = {
    2: [[M, 74], [M, 276]],
    3: [[M, 74], [M, 175], [M, 276]],
    4: [[L, 74], [R, 74], [L, 276], [R, 276]],
    5: [[L, 74], [R, 74], [M, 175], [L, 276], [R, 276]],
    6: [[L, 74], [R, 74], [L, 175], [R, 175], [L, 276], [R, 276]],
    7: [[L, 74], [R, 74], [M, 124], [L, 175], [R, 175], [L, 276], [R, 276]],
    8: [[L, 74], [R, 74], [M, 124], [L, 175], [R, 175], [M, 226], [L, 276], [R, 276]],
    9: [[L, 74], [R, 74], [L, 141], [R, 141], [M, 175], [L, 209], [R, 209], [L, 276], [R, 276]],
    10: [[L, 74], [R, 74], [M, 107], [L, 141], [R, 141], [L, 209], [R, 209], [M, 243], [L, 276], [R, 276]]
  };
  var pip = (suit, x, y, size, flip = false) => `<use href="#naipe-${suit}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"${flip ? ` transform="rotate(180 ${x} ${y})"` : ""}/>`;
  var index = (label, suit) => `
  <text x="${label === "10" ? 24 : 25}" y="46" class="indice"${label === "10" ? ' textLength="36" lengthAdjust="spacingAndGlyphs"' : ""}>${label}</text>
  ${pip(suit, 25, 71, 28)}`;
  function cardSymbols() {
    const suits = SUIT_IDS.map((s2) => `<symbol id="naipe-${s2}" viewBox="0 0 100 100">${SUIT_PATHS[s2]}</symbol>`).join("");
    const courts = Object.entries(COURT).map(([k2, art]) => `<symbol id="figura-${k2}" viewBox="0 0 250 350"><g id="meia-${k2}">${art}</g><use href="#meia-${k2}" transform="rotate(180 125 175)"/><path d="M35 175h180" stroke="${INK2}" stroke-width="2"/></symbol>`).join("");
    return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    ${suits}${courts}
    <pattern id="trama" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M12 1.500 22.500 12 12 22.500 1.500 12Z" fill="none" stroke="var(--verso-trama)" stroke-width="1.300"/>
      <path d="M12 7l5 5-5 5-5-5Z" fill="var(--verso-trama)"/>
      <path d="M0 0h3L0 3ZM24 0v3l-3-3ZM0 24v-3l3 3ZM24 24h-3l3-3Z" fill="var(--verso-trama)"/>
    </pattern>
    <symbol id="verso" viewBox="0 0 250 350">
      <rect x="1" y="1" width="248" height="348" rx="17" class="verso-borda"/>
      <rect x="11" y="11" width="228" height="328" rx="10" class="verso-fundo"/>
      <g class="verso-trama"><rect x="19" y="19" width="212" height="312" rx="6" fill="url(#trama)"/></g>
      <rect x="19" y="19" width="212" height="312" rx="6" class="verso-filete"/>
      <path d="M125 103 187 175 125 247 63 175Z" class="verso-fundo"/>
      <path d="M125 103 187 175 125 247 63 175ZM125 115 177 175 125 235 73 175Z" class="verso-filete"/>
      <path d="M97 148h20l-1.500 3-4 1L126 187l13-35-5-1-1-3h20l-1 3-5 1-20 52h-5l-21-52-5-1Z" class="verso-letra"/>
    </symbol>
  </defs></svg>`;
  }
  function cardFace(card, design = "classic") {
    const suit = SUIT_IDS[suitOf(card)], label = rankLabel(card), rank = rankOf(card);
    let body;
    if (design === "mini" || design === "jumbo") {
      const mini = design === "mini";
      const size = mini ? 178 : 132;
      body = `<text x="${mini ? 125 : 22}" y="${mini ? 158 : 118}" class="indice" style="font-size:${size}px;text-anchor:${mini ? "middle" : "start"}"${label === "10" ? ` textLength="${mini ? 190 : 134}" lengthAdjust="spacingAndGlyphs"` : ""}>${label}</text>` + pip(suit, mini ? 125 : 158, mini ? 252 : 246, mini ? 138 : 158) + (mini ? "" : pip(suit, 210, 46, 44));
    } else {
      const corner = index(label, suit);
      if (rank >= 9 && rank <= 11) {
        body = `<rect x="44" y="24" width="162" height="302" rx="3" fill="#fffdf6" stroke="${GOLD}" stroke-width="1.800"/>
        <svg x="44" y="24" width="162" height="302" viewBox="35 28 180 294" preserveAspectRatio="xMidYMid slice"><use href="#figura-${label}" width="250" height="350"/></svg>
        ${pip(suit, 68, 50, 34)}${pip(suit, 182, 300, 34, true)}`;
      } else if (rank === 12) {
        const big = suit === "s" ? 150 : 104;
        body = `${suit === "s" ? "" : `<circle cx="125" cy="175" r="80" fill="none" stroke="${GOLD}" stroke-width="1.600"/><circle cx="125" cy="175" r="74" fill="none" stroke="${GOLD}" stroke-width=".8"/>`}
        ${pip(suit, 125, 175, big)}${suit === "s" ? `<g fill="none" stroke="${GOLD_LIGHT}" stroke-width="2.200"><path d="M125 124c4 14 40 34 40 56 0 9-7 14-14 14-12 0-20-10-26-26-6 16-14 26-26 26-7 0-14-5-14-14 0-22 36-42 40-56Z"/><path d="M125 142v50M113 160c4 4 8 6 12 6s8-2 12-6"/></g>` : ""}`;
      } else {
        body = PIPS[label].map(([x, y]) => pip(suit, x, y, label === "10" || rank === 7 ? 46 : 50, y > 176)).join("");
      }
      body += corner + `<g transform="rotate(180 125 175)">${corner}</g>`;
    }
    return `<svg class="carta-arte naipe-${suit}" viewBox="0 0 250 350" role="img" aria-label="${cardSpoken(card)}"><rect x="1" y="1" width="248" height="348" rx="17" class="carta-papel"/>${body}</svg>`;
  }
  var cardBack = () => '<svg class="carta-arte carta-verso" viewBox="0 0 250 350" aria-hidden="true"><use href="#verso"/></svg>';

  // shared/ai/profiles.js
  var TRAITS = {
    tag: { width: 0.78, raiseShare: 0.98, threeBet: 1.1, aggression: 0.03, calling: -0.02, bluff: 0.8, trap: 0.07, margin: 0.18 },
    lag: { width: 1.5, raiseShare: 0.92, threeBet: 1.9, aggression: 0.075, calling: 5e-3, bluff: 1.7, trap: 0.05, margin: -0.1 },
    tightPassive: { width: 0.68, raiseShare: 0.4, threeBet: 0.45, aggression: -0.06, calling: -0.035, bluff: 0.25, trap: 0.3, margin: 0.25 },
    loosePassive: { width: 2.1, raiseShare: 0.34, threeBet: 0.35, aggression: -0.09, calling: 0.09, bluff: 0.3, trap: 0.35, margin: -0.45 },
    balanced: { width: 1.05, raiseShare: 0.95, threeBet: 1.15, aggression: 0.02, calling: 0, bluff: 1, trap: 0.1, margin: 0 }
  };
  var STYLES = {
    tag: { label: "Tight-Aggressive", short: "TAG", summary: "Seletivo, disciplinado e agressivo", tip: "Respeite os aumentos e roube os blinds: este perfil desiste sem boas cartas." },
    lag: { label: "Loose-Aggressive", short: "LAG", summary: "Imprevisível, agressivo e hábil em blefes", tip: "Pague mais leve com mãos médias e deixe que ele aposte por você." },
    tightPassive: { label: "Tight-Passive", short: "T-P", summary: "Conservador e cauteloso", tip: "Se este perfil aumentar, acredite. Ataque os potes que ele não disputa." },
    loosePassive: { label: "Loose-Passive", short: "L-P", summary: "Entra em muitas mãos, raramente aumenta", tip: "Aposte por valor com firmeza e não blefe: este perfil paga." },
    balanced: { label: "Balanced", short: "BAL", summary: "Equilibrado, estratégico e adaptável", tip: "Varie seu jogo: este perfil ajusta a estratégia ao que você mostra." },
    unpredictable: { label: "Unpredictable", short: "UNP", summary: "Alterna estratégias conforme o contexto", tip: "Observe o momento: stack curto, revés recente ou liderança mudam o estilo dele." }
  };
  var LEVELS = {
    easy: {
      label: "Fácil",
      summary: "Joga pelas próprias cartas e erra com frequência",
      sims: 120,
      noise: 0.13,
      temperature: 0.11,
      rangeAware: 0.1,
      adapt: 0,
      position: 0,
      sizes: [0.5, 1],
      expression: 1,
      pushFold: 0,
      icm: false,
      implied: 0,
      foldEquity: 0.45
    },
    medium: {
      label: "Intermediário",
      summary: "Usa posição e pot odds, lê pouco os adversários",
      sims: 400,
      noise: 0.06,
      temperature: 0.05,
      rangeAware: 0.5,
      adapt: 0,
      position: 0.6,
      sizes: [0.5, 0.75],
      expression: 0.9,
      pushFold: 7,
      icm: false,
      implied: 0.5,
      foldEquity: 0.8
    },
    hard: {
      label: "Difícil",
      summary: "Estima ranges, simula resultados e semiblefa",
      sims: 1200,
      noise: 0.03,
      temperature: 0.045,
      rangeAware: 0.7,
      adapt: 0.35,
      position: 1,
      sizes: [0.33, 0.66, 1],
      expression: 0.75,
      pushFold: 11,
      icm: true,
      implied: 1,
      foldEquity: 1
    },
    expert: {
      label: "Especialista",
      summary: "Compara valor esperado e se adapta ao seu jogo",
      sims: 4e3,
      noise: 0,
      temperature: 0.012,
      rangeAware: 1,
      adapt: 1,
      position: 1,
      sizes: [0.33, 0.6, 0.9, 1.4],
      expression: 0.6,
      pushFold: 13,
      icm: true,
      implied: 1,
      foldEquity: 1,
      rollouts: 2e3,
      runouts: 80
    }
  };
  var mixTraits = (a, b, t) => {
    const out = {};
    for (const key in a) out[key] = a[key] + (b[key] - a[key]) * t;
    return (
      /** @type {Traits} */
      out
    );
  };
  function mood(view, seed) {
    const me2 = view.players.find((p) => p.seat === view.seat);
    const stacks = view.players.map((p) => p.startStack);
    const average = stacks.reduce((a, b) => a + b, 0) / stacks.length;
    if (me2.startStack < average * 0.4) return "tag";
    const recent = view.recentNet ?? 0;
    if (recent < -25 * view.bb) return "lag";
    let h2 = (seed ^ Math.imul(Math.floor(view.handNo / 4) + 1, 2654435761)) >>> 0;
    h2 = Math.imul(h2 ^ h2 >>> 15, 2246822507) >>> 0;
    if (me2.startStack > average * 1.8 && h2 % 3) return "lag";
    return ["lag", "tag", "loosePassive", "balanced", "lag", "tightPassive"][(h2 >>> 8) % 6];
  }
  function traitsFor(style, skill, view, seed) {
    const name = style === "unpredictable" ? mood(view, seed) : style;
    return mixTraits(TRAITS.balanced, TRAITS[name] || TRAITS.balanced, skill.expression);
  }
  var BOTS = [
    { id: "helena", name: "Helena Prado", style: "tag", bio: "Ex-auditora de Curitiba. Confere cada aposta como quem procura um erro no balanço." },
    { id: "viktor", name: "Viktor Adler", style: "tag", bio: "Relojoeiro vienense. Espera o ponteiro certo e ataca sem hesitar." },
    { id: "naomi", name: "Naomi Okafor", style: "tag", bio: "Cirurgiã. Poucos movimentos, todos precisos." },
    { id: "dante", name: "Dante Ferraz", style: "lag", bio: "Piloto de rali. Freia tarde e aumenta antes de você terminar de olhar as cartas." },
    { id: "ivy", name: "Ivy Chen", style: "lag", bio: "Compositora de trilhas. Transforma qualquer bordo em suspense." },
    { id: "rafa", name: "Rafa Montez", style: "lag", bio: "Toureiro aposentado. Vive de provocar quem tem mais fichas." },
    { id: "albuquerque", name: "Sr. Albuquerque", style: "tightPassive", bio: "Tabelião. Só assina embaixo quando tem certeza." },
    { id: "greta", name: "Greta Lindqvist", style: "tightPassive", bio: "Bibliotecária em Uppsala. Fala baixo, aposta menos ainda." },
    { id: "otavio", name: "Otávio Reis", style: "tightPassive", bio: "Colecionador de selos. Paciência é o que não lhe falta." },
    { id: "beto", name: "Tio Beto", style: "loosePassive", bio: "Dono de padaria. Paga para ver, sempre com um pão de queijo na mão." },
    { id: "marlene", name: "Marlene Duarte", style: "loosePassive", bio: "Cantora de rádio. Adora um flop e detesta desistir." },
    { id: "kiko", name: "Kiko Santana", style: "loosePassive", bio: "Surfista. Entra em toda onda, inclusive nas ruins." },
    { id: "yara", name: "Dra. Yara Nunes", style: "balanced", bio: "Matemática. Para ela, blefar é só uma questão de frequência." },
    { id: "elias", name: "Elias Stern", style: "balanced", bio: "Enxadrista. Já pensou na sua próxima jogada." },
    { id: "sofia", name: "Sofia Marchetti", style: "balanced", bio: "Diplomata. Dá exatamente a informação que quer que você tenha." },
    { id: "baltazar", name: "Baltazar", style: "unpredictable", bio: "Ilusionista. O truque muda, a plateia nunca percebe quando." },
    { id: "lola", name: "Lola Vega", style: "unpredictable", bio: "Dançarina de tango. Recua dois passos e avança cinco." },
    { id: "nico", name: "Nico Raposo", style: "unpredictable", bio: "Antiquário. Ninguém sabe o que é autêntico na mesa dele." }
  ];
  var botById = (id) => BOTS.find((b) => b.id === id);

  // client/js/ui/dom.js
  function h(tag, props, ...children) {
    const [name, ...classes] = tag.split(".");
    const el = document.createElement(name || "div");
    if (classes.length) el.className = classes.join(" ");
    if (props && (props instanceof Node || typeof props !== "object" || Array.isArray(props))) {
      children.unshift(props);
      props = null;
    }
    for (const [key, value2] of Object.entries(props || {})) {
      if (value2 === void 0 || value2 === null || value2 === false) continue;
      if (key.startsWith("on")) el.addEventListener(key.slice(2), value2);
      else if (key === "html") el.innerHTML = value2;
      else if (key === "class") el.className += (el.className ? " " : "") + value2;
      else if (key === "style" && typeof value2 === "object") for (const p in value2) el.style.setProperty(p, value2[p]);
      else if (key === "dataset") Object.assign(el.dataset, value2);
      else if (key === "value") el.value = value2;
      else if (key === "checked" || key === "disabled" || key === "selected") el[key] = value2;
      else el.setAttribute(key, value2 === true ? "" : String(value2));
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    for (const c of children.flat(3)) {
      if (c === null || c === void 0 || c === false) continue;
      el.append(c instanceof Node ? c : String(c));
    }
  }
  function fill(el, ...children) {
    el.textContent = "";
    append(el, children);
    return el;
  }
  function svg(markup) {
    const t = document.createElement("template");
    t.innerHTML = markup.trim();
    return t.content.firstElementChild;
  }
  var number = new Intl.NumberFormat("pt-BR");
  var chips = (v) => number.format(Math.round(v));
  var chipsShort = (v) => {
    const a = Math.abs(v);
    if (a >= 1e6) return `${trim(v / 1e6)} mi`;
    if (a >= 1e5) return `${trim(v / 1e3)} mil`;
    return number.format(Math.round(v));
  };
  var trim = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  var signed = (v) => v > 0 ? `+${chips(v)}` : v < 0 ? `−${chips(-v)}` : "0";
  var percent = (v, digits = 0) => v === null || Number.isNaN(v) ? "–" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
  var decimal = (v, digits = 1) => v === null || !Number.isFinite(v) ? "–" : v.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  var signedDecimal = (v, digits = 1) => v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${decimal(Math.abs(v), digits)}`;
  function duration(ms) {
    const minutes = Math.floor(ms / 6e4);
    if (minutes < 1) return `${Math.max(1, Math.round(ms / 1e3))} s`;
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
  }
  var dateTime = (t) => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  var plural = (n, one, many) => `${chips(n)} ${n === 1 ? one : many}`;
  var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // client/js/ui/icons.js
  var paths = {
    back: '<path d="M14.500 5 8 12l6.500 7M8.500 12H20"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.500v13l10.500-6.500Z"/>',
    sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5"/>',
    log: '<path d="M5 6.500h14M5 12h14M5 17.500h9"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>',
    chart: '<path d="M4 19.500h16M6 16l4-5 3.500 3L19 7"/>',
    history: '<path d="M4.500 12a7.500 7.500 0 1 0 2.300-5.400L4.500 9M4.500 4.500V9H9M12 8v4.500l3 2"/>',
    book: '<path d="M12 6.500C10 5 7 4.500 4 5v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.500-6 0-8 1.500ZM12 6.500v13"/>',
    crown: '<path d="M4 17.500 3 7.500l5 4 4-6.500 4 6.500 5-4-1 10ZM4.500 20.500h15"/>',
    bulb: '<path d="M9 17.500h6M10 20.500h4M12 3.500a6 6 0 0 0-3.500 10.800c.500.500.500 1.200.500 1.700h6c0-.500 0-1.200.500-1.700A6 6 0 0 0 12 3.500Z"/>',
    forward: '<path d="m5 6 7 6-7 6ZM13 6l7 6-7 6Z"/>',
    plus: '<path d="M12 5.500v13M5.500 12h13"/>',
    minus: '<path d="M5.500 12h13"/>',
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    exit: '<path d="M10 5H5v14h5M14 8l4 4-4 4M9 12h9"/>',
    copy: '<path d="M8.500 8.500h11v11h-11ZM15.500 8.500v-4h-11v11h4"/>',
    trash: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 12.500h8L17 7M10.500 10.500v5.500M13.500 10.500v5.500"/>',
    dice: '<path d="M5 5h14v14H5Z"/><path d="M9 9h.010M15 15h.010M12 12h.010M15 9h.010M9 15h.010" stroke-width="2.600"/>',
    chat: '<path d="M4.500 5.500h15v10.500h-8L7 20v-4H4.500ZM8 9.300h8M8 12.300h5"/>',
    send: '<path d="M4 12 20 4.500 15.500 20 11.500 13.500ZM11.500 13.500 20 4.500"/>',
    menu: '<path d="M4.500 7h15M4.500 12h15M4.500 17h15"/>',
    more: '<path d="M6 12h.010M12 12h.010M18 12h.010" stroke-width="3"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 .400l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.400l-3 3a4 4 0 0 0 5.700 5.700L12 17"/>',
    lock: '<path d="M6 11h12v8.500H6ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
    door: '<path d="M6 20.500V4h9l3 2v14.500M4 20.500h16M14 12.500h.010"/>',
    next: '<path d="m9.500 5 6.500 7-6.500 7"/>'
  };
  var icon = (name) => `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;

  // client/js/ui/components.js
  var uid = 0;
  var nextId = (prefix) => `${prefix}-${++uid}`;
  var portrait = (id) => h("span.moldura", { html: avatar(id) });
  function playingCard(card, { up = true, design = "classic", class: cls = "" } = {}) {
    const front = h("span.carta-frente", card === null ? {} : { html: cardFace(card, design) });
    const el = h(
      "span.carta",
      { class: `${up && card !== null ? "aberta" : ""} ${cls}` },
      h("span.carta-giro", front, h("span.carta-tras", { html: cardBack() }))
    );
    return Object.assign(el, { reveal(c, d = design) {
      front.innerHTML = cardFace(c, d);
      el.classList.add("aberta");
    } });
  }
  function button(label, { onclick, icon: name, kind = "", disabled = false, title, id } = {}) {
    return h(
      "button.botao",
      { type: "button", class: kind, onclick, disabled, title, id },
      name && h("span.botao-icone", { html: icon(name) }),
      label && h("span", label)
    );
  }
  var iconButton = (name, label, onclick, extra = {}) => h("button.botao-redondo", { type: "button", "aria-label": label, title: label, onclick, html: icon(name), ...extra });
  function segmented({ label, value: value2, options, onchange, hideLabel }) {
    const name = nextId("opcao");
    const hint = h("p.campo-dica");
    const show = (v) => {
      hint.textContent = options.find((o) => o.value === v)?.hint || "";
    };
    show(value2);
    return h(
      "fieldset.campo",
      { class: hideLabel ? "sem-rotulo" : "" },
      h("legend", label),
      h("div.segmentos", { class: options.length > 5 ? "soltos" : options.map((o) => o.label).join("").length > 26 ? "pares" : "" }, options.map((o, i) => h(
        "label.segmento",
        h("input", { type: "radio", name, id: `${name}-${i}`, checked: o.value === value2, onchange: () => {
          show(o.value);
          onchange(o.value);
        } }),
        h("span", o.label)
      ))),
      options.some((o) => o.hint) && hint
    );
  }
  function toggle({ label, hint, checked, onchange }) {
    const id = nextId("chave");
    return h(
      "label.chave",
      { for: id },
      h("span.chave-texto", h("span", label), hint && h("small", hint)),
      h("input", { type: "checkbox", id, role: "switch", checked, onchange: (e) => onchange(e.target.checked) }),
      h("span.chave-trilho")
    );
  }
  function range({ label, value: value2, min, max, step = 1, format = String, onchange }) {
    const id = nextId("faixa");
    const out = h("output", { for: id }, format(value2));
    const input = h("input.deslizante", { type: "range", id, min, max, step, value: value2 });
    const paint = () => input.style.setProperty("--p", `${(Number(input.value) - min) / Math.max(1e-9, max - min) * 100}%`);
    input.addEventListener("input", () => {
      out.textContent = format(Number(input.value));
      paint();
      onchange(Number(input.value));
    });
    paint();
    return h("div.campo", h("label.campo-linha", { for: id }, h("span", label), out), input);
  }
  function select({ label, value: value2, options, onchange, id = nextId("lista") }) {
    return h(
      "div.campo",
      h("label", { for: id }, label),
      h("span.lista", h(
        "select",
        { id, onchange: (e) => onchange(options[e.target.selectedIndex].value) },
        options.map((o) => h("option", { selected: o.value === value2 }, o.label))
      ))
    );
  }
  function numberField({ label, value: value2, min, max, onchange, suffix }) {
    const id = nextId("numero");
    const input = h("input", { type: "text", inputmode: "numeric", id, value: String(value2), autocomplete: "off" });
    const commit = () => {
      const n = Math.round(Number(input.value.replace(/\D/g, "")));
      const v = Math.min(max, Math.max(min, n || min));
      input.value = String(v);
      onchange(v);
    };
    input.addEventListener("change", commit);
    return h("div.campo", h("label", { for: id }, label), h("span.entrada", input, suffix && h("span", suffix)));
  }
  var styleTag = (style) => h("span.etiqueta", { title: STYLES[style].summary, dataset: { estilo: style } }, STYLES[style].label);
  function pageHeader(title, onback, ...extra) {
    return h("header.topo", iconButton("back", "Voltar", onback), h("h1", title), h("div.topo-extra", extra));
  }
  function dialog({ title, body, actions, dismiss = null, wide = false }) {
    return new Promise((resolve) => {
      const id = nextId("titulo");
      const el = h(
        "dialog.janela",
        { "aria-labelledby": id, class: wide ? "larga" : "" },
        h("h2", { id }, title),
        h("div.janela-corpo", body),
        h("div.janela-acoes", actions.map((a) => button(a.label, { kind: a.kind, onclick: () => close(a.value) })))
      );
      const close = (value2) => {
        if (!el.isConnected) return;
        el.close();
        el.remove();
        resolve(value2);
      };
      el.addEventListener("cancel", (e) => {
        e.preventDefault();
        close(dismiss);
      });
      el.addEventListener("click", (e) => {
        if (e.target === el) close(dismiss);
      });
      document.body.append(el);
      el.showModal();
      Object.assign(el, { finish: close });
    });
  }
  var closeDialogs = () => document.querySelectorAll("dialog.janela").forEach((d) => (
    /** @type {any} */
    d.finish?.(null)
  ));
  var toastTimer = 0;
  function toast(message) {
    let el = document.querySelector(".aviso");
    if (!el) document.body.append(el = h("div.aviso", { role: "status" }));
    (document.querySelector("dialog[open]") || document.body).append(el);
    el.textContent = message;
    el.classList.add("visivel");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove("visivel"), 3800);
  }
  var emptyState = (title, text2, action) => h("div.vazio", h("h2", title), h("p", text2), action);

  // node_modules/engine.io-parser/build/esm/commons.js
  var PACKET_TYPES = /* @__PURE__ */ Object.create(null);
  PACKET_TYPES["open"] = "0";
  PACKET_TYPES["close"] = "1";
  PACKET_TYPES["ping"] = "2";
  PACKET_TYPES["pong"] = "3";
  PACKET_TYPES["message"] = "4";
  PACKET_TYPES["upgrade"] = "5";
  PACKET_TYPES["noop"] = "6";
  var PACKET_TYPES_REVERSE = /* @__PURE__ */ Object.create(null);
  Object.keys(PACKET_TYPES).forEach((key) => {
    PACKET_TYPES_REVERSE[PACKET_TYPES[key]] = key;
  });
  var ERROR_PACKET = { type: "error", data: "parser error" };

  // node_modules/engine.io-parser/build/esm/encodePacket.browser.js
  var withNativeBlob = typeof Blob === "function" || typeof Blob !== "undefined" && Object.prototype.toString.call(Blob) === "[object BlobConstructor]";
  var withNativeArrayBuffer = typeof ArrayBuffer === "function";
  var isView = (obj) => {
    return typeof ArrayBuffer.isView === "function" ? ArrayBuffer.isView(obj) : obj && obj.buffer instanceof ArrayBuffer;
  };
  var encodePacket = ({ type, data }, supportsBinary, callback) => {
    if (withNativeBlob && data instanceof Blob) {
      if (supportsBinary) {
        return callback(data);
      } else {
        return encodeBlobAsBase64(data, callback);
      }
    } else if (withNativeArrayBuffer && (data instanceof ArrayBuffer || isView(data))) {
      if (supportsBinary) {
        return callback(data);
      } else {
        return encodeBlobAsBase64(new Blob([data]), callback);
      }
    }
    return callback(PACKET_TYPES[type] + (data || ""));
  };
  var encodeBlobAsBase64 = (data, callback) => {
    const fileReader = new FileReader();
    fileReader.onload = function() {
      const content = fileReader.result.split(",")[1];
      callback("b" + (content || ""));
    };
    return fileReader.readAsDataURL(data);
  };
  function toArray(data) {
    if (data instanceof Uint8Array) {
      return data;
    } else if (data instanceof ArrayBuffer) {
      return new Uint8Array(data);
    } else {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
  }
  var TEXT_ENCODER;
  function encodePacketToBinary(packet, callback) {
    if (withNativeBlob && packet.data instanceof Blob) {
      return packet.data.arrayBuffer().then(toArray).then(callback);
    } else if (withNativeArrayBuffer && (packet.data instanceof ArrayBuffer || isView(packet.data))) {
      return callback(toArray(packet.data));
    }
    encodePacket(packet, false, (encoded) => {
      if (!TEXT_ENCODER) {
        TEXT_ENCODER = new TextEncoder();
      }
      callback(TEXT_ENCODER.encode(encoded));
    });
  }

  // node_modules/engine.io-parser/build/esm/contrib/base64-arraybuffer.js
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var lookup = typeof Uint8Array === "undefined" ? [] : new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) {
    lookup[chars.charCodeAt(i)] = i;
  }
  var decode = (base64) => {
    let bufferLength = base64.length * 0.75, len = base64.length, i, p = 0, encoded1, encoded2, encoded3, encoded4;
    if (base64[base64.length - 1] === "=") {
      bufferLength--;
      if (base64[base64.length - 2] === "=") {
        bufferLength--;
      }
    }
    const arraybuffer = new ArrayBuffer(bufferLength), bytes = new Uint8Array(arraybuffer);
    for (i = 0; i < len; i += 4) {
      encoded1 = lookup[base64.charCodeAt(i)];
      encoded2 = lookup[base64.charCodeAt(i + 1)];
      encoded3 = lookup[base64.charCodeAt(i + 2)];
      encoded4 = lookup[base64.charCodeAt(i + 3)];
      bytes[p++] = encoded1 << 2 | encoded2 >> 4;
      bytes[p++] = (encoded2 & 15) << 4 | encoded3 >> 2;
      bytes[p++] = (encoded3 & 3) << 6 | encoded4 & 63;
    }
    return arraybuffer;
  };

  // node_modules/engine.io-parser/build/esm/decodePacket.browser.js
  var withNativeArrayBuffer2 = typeof ArrayBuffer === "function";
  var decodePacket = (encodedPacket, binaryType) => {
    if (typeof encodedPacket !== "string") {
      return {
        type: "message",
        data: mapBinary(encodedPacket, binaryType)
      };
    }
    const type = encodedPacket.charAt(0);
    if (type === "b") {
      return {
        type: "message",
        data: decodeBase64Packet(encodedPacket.substring(1), binaryType)
      };
    }
    const packetType = PACKET_TYPES_REVERSE[type];
    if (!packetType) {
      return ERROR_PACKET;
    }
    return encodedPacket.length > 1 ? {
      type: PACKET_TYPES_REVERSE[type],
      data: encodedPacket.substring(1)
    } : {
      type: PACKET_TYPES_REVERSE[type]
    };
  };
  var decodeBase64Packet = (data, binaryType) => {
    if (withNativeArrayBuffer2) {
      const decoded = decode(data);
      return mapBinary(decoded, binaryType);
    } else {
      return { base64: true, data };
    }
  };
  var mapBinary = (data, binaryType) => {
    switch (binaryType) {
      case "blob":
        if (data instanceof Blob) {
          return data;
        } else {
          return new Blob([data]);
        }
      case "arraybuffer":
      default:
        if (data instanceof ArrayBuffer) {
          return data;
        } else {
          return data.buffer;
        }
    }
  };

  // node_modules/engine.io-parser/build/esm/index.js
  var SEPARATOR = String.fromCharCode(30);
  var encodePayload = (packets, callback) => {
    const length = packets.length;
    const encodedPackets = new Array(length);
    let count = 0;
    packets.forEach((packet, i) => {
      encodePacket(packet, false, (encodedPacket) => {
        encodedPackets[i] = encodedPacket;
        if (++count === length) {
          callback(encodedPackets.join(SEPARATOR));
        }
      });
    });
  };
  var decodePayload = (encodedPayload, binaryType) => {
    const encodedPackets = encodedPayload.split(SEPARATOR);
    const packets = [];
    for (let i = 0; i < encodedPackets.length; i++) {
      const decodedPacket = decodePacket(encodedPackets[i], binaryType);
      packets.push(decodedPacket);
      if (decodedPacket.type === "error") {
        break;
      }
    }
    return packets;
  };
  function createPacketEncoderStream() {
    return new TransformStream({
      transform(packet, controller) {
        encodePacketToBinary(packet, (encodedPacket) => {
          const payloadLength = encodedPacket.length;
          let header;
          if (payloadLength < 126) {
            header = new Uint8Array(1);
            new DataView(header.buffer).setUint8(0, payloadLength);
          } else if (payloadLength < 65536) {
            header = new Uint8Array(3);
            const view = new DataView(header.buffer);
            view.setUint8(0, 126);
            view.setUint16(1, payloadLength);
          } else {
            header = new Uint8Array(9);
            const view = new DataView(header.buffer);
            view.setUint8(0, 127);
            view.setBigUint64(1, BigInt(payloadLength));
          }
          if (packet.data && typeof packet.data !== "string") {
            header[0] |= 128;
          }
          controller.enqueue(header);
          controller.enqueue(encodedPacket);
        });
      }
    });
  }
  var TEXT_DECODER;
  function totalLength(chunks) {
    return chunks.reduce((acc, chunk) => acc + chunk.length, 0);
  }
  function concatChunks(chunks, size) {
    if (chunks[0].length === size) {
      return chunks.shift();
    }
    const buffer = new Uint8Array(size);
    let j = 0;
    for (let i = 0; i < size; i++) {
      buffer[i] = chunks[0][j++];
      if (j === chunks[0].length) {
        chunks.shift();
        j = 0;
      }
    }
    if (chunks.length && j < chunks[0].length) {
      chunks[0] = chunks[0].slice(j);
    }
    return buffer;
  }
  function createPacketDecoderStream(maxPayload, binaryType) {
    if (!TEXT_DECODER) {
      TEXT_DECODER = new TextDecoder();
    }
    const chunks = [];
    let state = 0;
    let expectedLength = -1;
    let isBinary2 = false;
    return new TransformStream({
      transform(chunk, controller) {
        chunks.push(chunk);
        while (true) {
          if (state === 0) {
            if (totalLength(chunks) < 1) {
              break;
            }
            const header = concatChunks(chunks, 1);
            isBinary2 = (header[0] & 128) === 128;
            expectedLength = header[0] & 127;
            if (expectedLength < 126) {
              state = 3;
            } else if (expectedLength === 126) {
              state = 1;
            } else {
              state = 2;
            }
          } else if (state === 1) {
            if (totalLength(chunks) < 2) {
              break;
            }
            const headerArray = concatChunks(chunks, 2);
            expectedLength = new DataView(headerArray.buffer, headerArray.byteOffset, headerArray.length).getUint16(0);
            state = 3;
          } else if (state === 2) {
            if (totalLength(chunks) < 8) {
              break;
            }
            const headerArray = concatChunks(chunks, 8);
            const view = new DataView(headerArray.buffer, headerArray.byteOffset, headerArray.length);
            const n = view.getUint32(0);
            if (n > Math.pow(2, 53 - 32) - 1) {
              controller.enqueue(ERROR_PACKET);
              break;
            }
            expectedLength = n * Math.pow(2, 32) + view.getUint32(4);
            state = 3;
          } else {
            if (totalLength(chunks) < expectedLength) {
              break;
            }
            const data = concatChunks(chunks, expectedLength);
            controller.enqueue(decodePacket(isBinary2 ? data : TEXT_DECODER.decode(data), binaryType));
            state = 0;
          }
          if (expectedLength === 0 || expectedLength > maxPayload) {
            controller.enqueue(ERROR_PACKET);
            break;
          }
        }
      }
    });
  }
  var protocol = 4;

  // node_modules/@socket.io/component-emitter/lib/esm/index.js
  function Emitter(obj) {
    if (obj) return mixin(obj);
  }
  function mixin(obj) {
    for (var key in Emitter.prototype) {
      obj[key] = Emitter.prototype[key];
    }
    return obj;
  }
  Emitter.prototype.on = Emitter.prototype.addEventListener = function(event, fn) {
    this._callbacks = this._callbacks || {};
    (this._callbacks["$" + event] = this._callbacks["$" + event] || []).push(fn);
    return this;
  };
  Emitter.prototype.once = function(event, fn) {
    function on2() {
      this.off(event, on2);
      fn.apply(this, arguments);
    }
    on2.fn = fn;
    this.on(event, on2);
    return this;
  };
  Emitter.prototype.off = Emitter.prototype.removeListener = Emitter.prototype.removeAllListeners = Emitter.prototype.removeEventListener = function(event, fn) {
    this._callbacks = this._callbacks || {};
    if (0 == arguments.length) {
      this._callbacks = {};
      return this;
    }
    var callbacks = this._callbacks["$" + event];
    if (!callbacks) return this;
    if (1 == arguments.length) {
      delete this._callbacks["$" + event];
      return this;
    }
    var cb;
    for (var i = 0; i < callbacks.length; i++) {
      cb = callbacks[i];
      if (cb === fn || cb.fn === fn) {
        callbacks.splice(i, 1);
        break;
      }
    }
    if (callbacks.length === 0) {
      delete this._callbacks["$" + event];
    }
    return this;
  };
  Emitter.prototype.emit = function(event) {
    this._callbacks = this._callbacks || {};
    var args = new Array(arguments.length - 1), callbacks = this._callbacks["$" + event];
    for (var i = 1; i < arguments.length; i++) {
      args[i - 1] = arguments[i];
    }
    if (callbacks) {
      callbacks = callbacks.slice(0);
      for (var i = 0, len = callbacks.length; i < len; ++i) {
        callbacks[i].apply(this, args);
      }
    }
    return this;
  };
  Emitter.prototype.emitReserved = Emitter.prototype.emit;
  Emitter.prototype.listeners = function(event) {
    this._callbacks = this._callbacks || {};
    return this._callbacks["$" + event] || [];
  };
  Emitter.prototype.hasListeners = function(event) {
    return !!this.listeners(event).length;
  };

  // node_modules/engine.io-client/build/esm/globals.js
  var nextTick = (() => {
    const isPromiseAvailable = typeof Promise === "function" && typeof Promise.resolve === "function";
    if (isPromiseAvailable) {
      return (cb) => Promise.resolve().then(cb);
    } else {
      return (cb, setTimeoutFn) => setTimeoutFn(cb, 0);
    }
  })();
  var globalThisShim = (() => {
    if (typeof self !== "undefined") {
      return self;
    } else if (typeof window !== "undefined") {
      return window;
    } else {
      return Function("return this")();
    }
  })();
  var defaultBinaryType = "arraybuffer";
  function createCookieJar() {
  }

  // node_modules/engine.io-client/build/esm/util.js
  function pick(obj, ...attr) {
    return attr.reduce((acc, k2) => {
      if (obj.hasOwnProperty(k2)) {
        acc[k2] = obj[k2];
      }
      return acc;
    }, {});
  }
  var NATIVE_SET_TIMEOUT = globalThisShim.setTimeout;
  var NATIVE_CLEAR_TIMEOUT = globalThisShim.clearTimeout;
  function installTimerFunctions(obj, opts) {
    if (opts.useNativeTimers) {
      obj.setTimeoutFn = NATIVE_SET_TIMEOUT.bind(globalThisShim);
      obj.clearTimeoutFn = NATIVE_CLEAR_TIMEOUT.bind(globalThisShim);
    } else {
      obj.setTimeoutFn = globalThisShim.setTimeout.bind(globalThisShim);
      obj.clearTimeoutFn = globalThisShim.clearTimeout.bind(globalThisShim);
    }
  }
  function byteLength(obj) {
    var _a;
    if (typeof obj === "string") {
      return utf8Length(obj);
    }
    return Math.ceil(((_a = obj.byteLength) !== null && _a !== void 0 ? _a : obj.size) / 3) * 4;
  }
  function utf8Length(str) {
    let c = 0, length = 0;
    for (let i = 0, l = str.length; i < l; i++) {
      c = str.charCodeAt(i);
      if (c < 128) {
        length += 1;
      } else if (c < 2048) {
        length += 2;
      } else if (c < 55296 || c >= 57344) {
        length += 3;
      } else {
        i++;
        length += 4;
      }
    }
    return length;
  }
  function randomString() {
    return Date.now().toString(36).substring(3) + Math.random().toString(36).substring(2, 5);
  }

  // node_modules/engine.io-client/build/esm/contrib/parseqs.js
  function encode(obj) {
    let str = "";
    for (let i in obj) {
      if (obj.hasOwnProperty(i)) {
        if (str.length)
          str += "&";
        str += encodeURIComponent(i) + "=" + encodeURIComponent(obj[i]);
      }
    }
    return str;
  }
  function decode2(qs) {
    let qry = {};
    let pairs = qs.split("&");
    for (let i = 0, l = pairs.length; i < l; i++) {
      let pair = pairs[i].split("=");
      qry[decodeURIComponent(pair[0])] = decodeURIComponent(pair.slice(1).join("="));
    }
    return qry;
  }

  // node_modules/engine.io-client/build/esm/transport.js
  var TransportError = class extends Error {
    constructor(reason, description, context) {
      super(reason);
      this.description = description;
      this.context = context;
      this.type = "TransportError";
    }
  };
  var Transport = class extends Emitter {
    /**
     * Transport abstract constructor.
     *
     * @param {Object} opts - options
     * @protected
     */
    constructor(opts) {
      super();
      this.writable = false;
      installTimerFunctions(this, opts);
      this.opts = opts;
      this.query = opts.query;
      this.socket = opts.socket;
      this.supportsBinary = !opts.forceBase64;
    }
    /**
     * Emits an error.
     *
     * @param {String} reason
     * @param description
     * @param context - the error context
     * @return {Transport} for chaining
     * @protected
     */
    onError(reason, description, context) {
      super.emitReserved("error", new TransportError(reason, description, context));
      return this;
    }
    /**
     * Opens the transport.
     */
    open() {
      this.readyState = "opening";
      this.doOpen();
      return this;
    }
    /**
     * Closes the transport.
     */
    close() {
      if (this.readyState === "opening" || this.readyState === "open") {
        this.doClose();
        this.onClose();
      }
      return this;
    }
    /**
     * Sends multiple packets.
     *
     * @param {Array} packets
     */
    send(packets) {
      if (this.readyState === "open") {
        this.write(packets);
      } else {
      }
    }
    /**
     * Called upon open
     *
     * @protected
     */
    onOpen() {
      this.readyState = "open";
      this.writable = true;
      super.emitReserved("open");
    }
    /**
     * Called with data.
     *
     * @param {String} data
     * @protected
     */
    onData(data) {
      const packet = decodePacket(data, this.socket.binaryType);
      this.onPacket(packet);
    }
    /**
     * Called with a decoded packet.
     *
     * @protected
     */
    onPacket(packet) {
      super.emitReserved("packet", packet);
    }
    /**
     * Called upon close.
     *
     * @protected
     */
    onClose(details) {
      this.readyState = "closed";
      super.emitReserved("close", details);
    }
    /**
     * Pauses the transport, in order not to lose packets during an upgrade.
     *
     * @param onPause
     */
    pause(onPause) {
    }
    createUri(schema, query = {}) {
      return schema + "://" + this._hostname() + this._port() + this.opts.path + this._query(query);
    }
    _hostname() {
      const hostname = this.opts.hostname;
      return hostname.indexOf(":") === -1 ? hostname : "[" + hostname + "]";
    }
    _port() {
      if (this.opts.port && (this.opts.secure && Number(this.opts.port) !== 443 || !this.opts.secure && Number(this.opts.port) !== 80)) {
        return ":" + this.opts.port;
      } else {
        return "";
      }
    }
    _query(query) {
      const encodedQuery = encode(query);
      return encodedQuery.length ? "?" + encodedQuery : "";
    }
  };

  // node_modules/engine.io-client/build/esm/transports/polling.js
  var Polling = class extends Transport {
    constructor() {
      super(...arguments);
      this._polling = false;
    }
    get name() {
      return "polling";
    }
    /**
     * Opens the socket (triggers polling). We write a PING message to determine
     * when the transport is open.
     *
     * @protected
     */
    doOpen() {
      this._poll();
    }
    /**
     * Pauses polling.
     *
     * @param {Function} onPause - callback upon buffers are flushed and transport is paused
     * @package
     */
    pause(onPause) {
      this.readyState = "pausing";
      const pause = () => {
        this.readyState = "paused";
        onPause();
      };
      if (this._polling || !this.writable) {
        let total = 0;
        if (this._polling) {
          total++;
          this.once("pollComplete", function() {
            --total || pause();
          });
        }
        if (!this.writable) {
          total++;
          this.once("drain", function() {
            --total || pause();
          });
        }
      } else {
        pause();
      }
    }
    /**
     * Starts polling cycle.
     *
     * @private
     */
    _poll() {
      this._polling = true;
      this.doPoll();
      this.emitReserved("poll");
    }
    /**
     * Overloads onData to detect payloads.
     *
     * @protected
     */
    onData(data) {
      const callback = (packet) => {
        if ("opening" === this.readyState && packet.type === "open") {
          this.onOpen();
        }
        if ("close" === packet.type) {
          this.onClose({ description: "transport closed by the server" });
          return false;
        }
        this.onPacket(packet);
      };
      decodePayload(data, this.socket.binaryType).forEach(callback);
      if ("closed" !== this.readyState) {
        this._polling = false;
        this.emitReserved("pollComplete");
        if ("open" === this.readyState) {
          this._poll();
        } else {
        }
      }
    }
    /**
     * For polling, send a close packet.
     *
     * @protected
     */
    doClose() {
      if (this.readyState === "open") {
        this.write([{ type: "close" }]);
      }
    }
    /**
     * Writes a packets payload.
     *
     * @param {Array} packets - data packets
     * @protected
     */
    write(packets) {
      this.writable = false;
      encodePayload(packets, (data) => {
        this.doWrite(data, () => {
          this.writable = true;
          this.emitReserved("drain");
        });
      });
    }
    /**
     * Generates uri for connection.
     *
     * @private
     */
    uri() {
      const schema = this.opts.secure ? "https" : "http";
      const query = this.query || {};
      if (false !== this.opts.timestampRequests) {
        query[this.opts.timestampParam] = randomString();
      }
      if (!this.supportsBinary && !query.sid) {
        query.b64 = 1;
      }
      return this.createUri(schema, query);
    }
  };

  // node_modules/engine.io-client/build/esm/contrib/has-cors.js
  var value = false;
  try {
    value = typeof XMLHttpRequest !== "undefined" && "withCredentials" in new XMLHttpRequest();
  } catch (err) {
  }
  var hasCORS = value;

  // node_modules/engine.io-client/build/esm/transports/polling-xhr.js
  function empty() {
  }
  var BaseXHR = class extends Polling {
    /**
     * XHR Polling constructor.
     *
     * @param {Object} opts
     * @package
     */
    constructor(opts) {
      super(opts);
      if (typeof location !== "undefined") {
        const isSSL = "https:" === location.protocol;
        let port = location.port;
        if (!port) {
          port = isSSL ? "443" : "80";
        }
        this.xd = typeof location !== "undefined" && opts.hostname !== location.hostname || port !== opts.port;
      }
    }
    /**
     * Sends data.
     *
     * @param {String} data - data to send.
     * @param {Function} fn - called upon flush.
     * @private
     */
    doWrite(data, fn) {
      const req = this.request({
        method: "POST",
        data
      });
      req.on("success", fn);
      req.on("error", (xhrStatus, context) => {
        this.onError("xhr post error", xhrStatus, context);
      });
    }
    /**
     * Starts a poll cycle.
     *
     * @private
     */
    doPoll() {
      const req = this.request();
      req.on("data", this.onData.bind(this));
      req.on("error", (xhrStatus, context) => {
        this.onError("xhr poll error", xhrStatus, context);
      });
      this.pollXhr = req;
    }
  };
  var Request = class _Request extends Emitter {
    /**
     * Request constructor
     *
     * @param {Object} options
     * @package
     */
    constructor(createRequest, uri, opts) {
      super();
      this.createRequest = createRequest;
      installTimerFunctions(this, opts);
      this._opts = opts;
      this._method = opts.method || "GET";
      this._uri = uri;
      this._data = void 0 !== opts.data ? opts.data : null;
      this._create();
    }
    /**
     * Creates the XHR object and sends the request.
     *
     * @private
     */
    _create() {
      var _a;
      const opts = pick(this._opts, "agent", "pfx", "key", "passphrase", "cert", "ca", "ciphers", "rejectUnauthorized", "autoUnref");
      opts.xdomain = !!this._opts.xd;
      const xhr = this._xhr = this.createRequest(opts);
      try {
        xhr.open(this._method, this._uri, true);
        try {
          if (this._opts.extraHeaders) {
            xhr.setDisableHeaderCheck && xhr.setDisableHeaderCheck(true);
            for (let i in this._opts.extraHeaders) {
              if (this._opts.extraHeaders.hasOwnProperty(i)) {
                xhr.setRequestHeader(i, this._opts.extraHeaders[i]);
              }
            }
          }
        } catch (e) {
        }
        if ("POST" === this._method) {
          try {
            xhr.setRequestHeader("Content-type", "text/plain;charset=UTF-8");
          } catch (e) {
          }
        }
        try {
          xhr.setRequestHeader("Accept", "*/*");
        } catch (e) {
        }
        (_a = this._opts.cookieJar) === null || _a === void 0 ? void 0 : _a.addCookies(xhr);
        if ("withCredentials" in xhr) {
          xhr.withCredentials = this._opts.withCredentials;
        }
        if (this._opts.requestTimeout) {
          xhr.timeout = this._opts.requestTimeout;
        }
        xhr.onreadystatechange = () => {
          var _a2;
          if (xhr.readyState === 3) {
            (_a2 = this._opts.cookieJar) === null || _a2 === void 0 ? void 0 : _a2.parseCookies(
              // @ts-ignore
              xhr.getResponseHeader("set-cookie")
            );
          }
          if (4 !== xhr.readyState)
            return;
          if (200 === xhr.status || 1223 === xhr.status) {
            this._onLoad();
          } else {
            this.setTimeoutFn(() => {
              this._onError(typeof xhr.status === "number" ? xhr.status : 0);
            }, 0);
          }
        };
        xhr.send(this._data);
      } catch (e) {
        this.setTimeoutFn(() => {
          this._onError(e);
        }, 0);
        return;
      }
      if (typeof document !== "undefined") {
        this._index = _Request.requestsCount++;
        _Request.requests[this._index] = this;
      }
    }
    /**
     * Called upon error.
     *
     * @private
     */
    _onError(err) {
      this.emitReserved("error", err, this._xhr);
      this._cleanup(true);
    }
    /**
     * Cleans up house.
     *
     * @private
     */
    _cleanup(fromError) {
      if ("undefined" === typeof this._xhr || null === this._xhr) {
        return;
      }
      this._xhr.onreadystatechange = empty;
      if (fromError) {
        try {
          this._xhr.abort();
        } catch (e) {
        }
      }
      if (typeof document !== "undefined") {
        delete _Request.requests[this._index];
      }
      this._xhr = null;
    }
    /**
     * Called upon load.
     *
     * @private
     */
    _onLoad() {
      const data = this._xhr.responseText;
      if (data !== null) {
        this.emitReserved("data", data);
        this.emitReserved("success");
        this._cleanup();
      }
    }
    /**
     * Aborts the request.
     *
     * @package
     */
    abort() {
      this._cleanup();
    }
  };
  Request.requestsCount = 0;
  Request.requests = {};
  if (typeof document !== "undefined") {
    if (typeof attachEvent === "function") {
      attachEvent("onunload", unloadHandler);
    } else if (typeof addEventListener === "function") {
      const terminationEvent = "onpagehide" in globalThisShim ? "pagehide" : "unload";
      addEventListener(terminationEvent, unloadHandler, false);
    }
  }
  function unloadHandler() {
    for (let i in Request.requests) {
      if (Request.requests.hasOwnProperty(i)) {
        Request.requests[i].abort();
      }
    }
  }
  var hasXHR2 = (function() {
    const xhr = newRequest({
      xdomain: false
    });
    return xhr && xhr.responseType !== null;
  })();
  var XHR = class extends BaseXHR {
    constructor(opts) {
      super(opts);
      const forceBase64 = opts && opts.forceBase64;
      this.supportsBinary = hasXHR2 && !forceBase64;
    }
    request(opts = {}) {
      Object.assign(opts, { xd: this.xd }, this.opts);
      return new Request(newRequest, this.uri(), opts);
    }
  };
  function newRequest(opts) {
    const xdomain = opts.xdomain;
    try {
      if ("undefined" !== typeof XMLHttpRequest && (!xdomain || hasCORS)) {
        return new XMLHttpRequest();
      }
    } catch (e) {
    }
    if (!xdomain) {
      try {
        return new globalThisShim[["Active"].concat("Object").join("X")]("Microsoft.XMLHTTP");
      } catch (e) {
      }
    }
  }

  // node_modules/engine.io-client/build/esm/transports/websocket.js
  var isReactNative = typeof navigator !== "undefined" && typeof navigator.product === "string" && navigator.product.toLowerCase() === "reactnative";
  var BaseWS = class extends Transport {
    get name() {
      return "websocket";
    }
    doOpen() {
      const uri = this.uri();
      const protocols = this.opts.protocols;
      const opts = isReactNative ? {} : pick(this.opts, "agent", "perMessageDeflate", "pfx", "key", "passphrase", "cert", "ca", "ciphers", "rejectUnauthorized", "localAddress", "protocolVersion", "origin", "maxPayload", "family", "checkServerIdentity");
      if (this.opts.extraHeaders) {
        opts.headers = Object.assign({}, this.opts.extraHeaders);
      }
      try {
        this.ws = this.createSocket(uri, protocols, opts);
      } catch (err) {
        return this.emitReserved("error", err);
      }
      this.ws.binaryType = this.socket.binaryType;
      this.addEventListeners();
    }
    /**
     * Adds event listeners to the socket
     *
     * @private
     */
    addEventListeners() {
      this.ws.onopen = () => {
        if (this.opts.autoUnref) {
          this.ws._socket.unref();
        }
        this.onOpen();
      };
      this.ws.onclose = (closeEvent) => this.onClose({
        description: "websocket connection closed",
        context: closeEvent
      });
      this.ws.onmessage = (ev) => this.onData(ev.data);
      this.ws.onerror = (e) => this.onError("websocket error", e);
    }
    write(packets) {
      this.writable = false;
      for (let i = 0; i < packets.length; i++) {
        const packet = packets[i];
        const lastPacket = i === packets.length - 1;
        encodePacket(packet, this.supportsBinary, (data) => {
          try {
            this.doWrite(packet, data);
          } catch (e) {
          }
          if (lastPacket) {
            nextTick(() => {
              this.writable = true;
              this.emitReserved("drain");
            }, this.setTimeoutFn);
          }
        });
      }
    }
    doClose() {
      if (typeof this.ws !== "undefined") {
        this.ws.onerror = () => {
        };
        this.ws.close();
        this.ws = null;
      }
    }
    /**
     * Generates uri for connection.
     *
     * @private
     */
    uri() {
      const schema = this.opts.secure ? "wss" : "ws";
      const query = this.query || {};
      if (this.opts.timestampRequests) {
        query[this.opts.timestampParam] = randomString();
      }
      if (!this.supportsBinary) {
        query.b64 = 1;
      }
      return this.createUri(schema, query);
    }
  };
  var WebSocketCtor = globalThisShim.WebSocket || globalThisShim.MozWebSocket;
  var WS = class extends BaseWS {
    createSocket(uri, protocols, opts) {
      return !isReactNative ? protocols ? new WebSocketCtor(uri, protocols) : new WebSocketCtor(uri) : new WebSocketCtor(uri, protocols, opts);
    }
    doWrite(_packet, data) {
      this.ws.send(data);
    }
  };

  // node_modules/engine.io-client/build/esm/transports/webtransport.js
  var WT = class extends Transport {
    get name() {
      return "webtransport";
    }
    doOpen() {
      try {
        this._transport = new WebTransport(this.createUri("https"), this.opts.transportOptions[this.name]);
      } catch (err) {
        return this.emitReserved("error", err);
      }
      this._transport.closed.then(() => {
        this.onClose();
      }).catch((err) => {
        this.onError("webtransport error", err);
      });
      this._transport.ready.then(() => {
        this._transport.createBidirectionalStream().then((stream) => {
          const decoderStream = createPacketDecoderStream(Number.MAX_SAFE_INTEGER, this.socket.binaryType);
          const reader = stream.readable.pipeThrough(decoderStream).getReader();
          const encoderStream = createPacketEncoderStream();
          encoderStream.readable.pipeTo(stream.writable);
          this._writer = encoderStream.writable.getWriter();
          const read = () => {
            reader.read().then(({ done, value: value2 }) => {
              if (done) {
                return;
              }
              this.onPacket(value2);
              read();
            }).catch((err) => {
            });
          };
          read();
          const packet = { type: "open" };
          if (this.query.sid) {
            packet.data = `{"sid":"${this.query.sid}"}`;
          }
          this._writer.write(packet).then(() => this.onOpen());
        });
      });
    }
    write(packets) {
      this.writable = false;
      for (let i = 0; i < packets.length; i++) {
        const packet = packets[i];
        const lastPacket = i === packets.length - 1;
        this._writer.write(packet).then(() => {
          if (lastPacket) {
            nextTick(() => {
              this.writable = true;
              this.emitReserved("drain");
            }, this.setTimeoutFn);
          }
        });
      }
    }
    doClose() {
      var _a;
      (_a = this._transport) === null || _a === void 0 ? void 0 : _a.close();
    }
  };

  // node_modules/engine.io-client/build/esm/transports/index.js
  var transports = {
    websocket: WS,
    webtransport: WT,
    polling: XHR
  };

  // node_modules/engine.io-client/build/esm/contrib/parseuri.js
  var re = /^(?:(?![^:@\/?#]+:[^:@\/]*@)(http|https|ws|wss):\/\/)?((?:(([^:@\/?#]*)(?::([^:@\/?#]*))?)?@)?((?:[a-f0-9]{0,4}:){2,7}[a-f0-9]{0,4}|[^:\/?#]*)(?::(\d*))?)(((\/(?:[^?#](?![^?#\/]*\.[^?#\/.]+(?:[?#]|$)))*\/?)?([^?#\/]*))(?:\?([^#]*))?(?:#(.*))?)/;
  var parts = [
    "source",
    "protocol",
    "authority",
    "userInfo",
    "user",
    "password",
    "host",
    "port",
    "relative",
    "path",
    "directory",
    "file",
    "query",
    "anchor"
  ];
  function parse(str) {
    if (str.length > 8e3) {
      throw "URI too long";
    }
    const src = str, b = str.indexOf("["), e = str.indexOf("]");
    if (b != -1 && e != -1) {
      str = str.substring(0, b) + str.substring(b, e).replace(/:/g, ";") + str.substring(e, str.length);
    }
    let m = re.exec(str || ""), uri = {}, i = 14;
    while (i--) {
      uri[parts[i]] = m[i] || "";
    }
    if (b != -1 && e != -1) {
      uri.source = src;
      uri.host = uri.host.substring(1, uri.host.length - 1).replace(/;/g, ":");
      uri.authority = uri.authority.replace("[", "").replace("]", "").replace(/;/g, ":");
      uri.ipv6uri = true;
    }
    uri.pathNames = pathNames(uri, uri["path"]);
    uri.queryKey = queryKey(uri, uri["query"]);
    return uri;
  }
  function pathNames(obj, path) {
    const regx = /\/{2,9}/g, names = path.replace(regx, "/").split("/");
    if (path.slice(0, 1) == "/" || path.length === 0) {
      names.splice(0, 1);
    }
    if (path.slice(-1) == "/") {
      names.splice(names.length - 1, 1);
    }
    return names;
  }
  function queryKey(uri, query) {
    const data = {};
    query.replace(/(?:^|&)([^&=]*)=?([^&]*)/g, function($0, $1, $2) {
      if ($1) {
        data[$1] = $2;
      }
    });
    return data;
  }

  // node_modules/engine.io-client/build/esm/socket.js
  var withEventListeners = typeof addEventListener === "function" && typeof removeEventListener === "function";
  var OFFLINE_EVENT_LISTENERS = [];
  var MAX_TIMER_DELAY = 2147483647;
  if (withEventListeners) {
    addEventListener("offline", () => {
      OFFLINE_EVENT_LISTENERS.forEach((listener) => listener());
    }, false);
  }
  var Socket = class _Socket extends Emitter {
    constructor(uri, opts = {}) {
      var _a, _b;
      super();
      this.binaryType = defaultBinaryType;
      this.writeBuffer = [];
      this._prevBufferLen = 0;
      this._upgrades = [];
      this._pingInterval = -1;
      this._pingTimeout = -1;
      this._maxPayload = -1;
      this._pingTimeoutTime = Infinity;
      if (uri && "object" === typeof uri) {
        opts = uri;
        uri = null;
      }
      if (uri) {
        const parsedUri = parse(uri);
        opts.hostname = parsedUri.host;
        opts.secure = parsedUri.protocol === "https" || parsedUri.protocol === "wss";
        opts.port = parsedUri.port;
        if (parsedUri.query)
          opts.query = parsedUri.query;
      } else if (opts.host) {
        opts.hostname = parse(opts.host).host;
      }
      installTimerFunctions(this, opts);
      this.secure = null != opts.secure ? opts.secure : typeof location !== "undefined" && "https:" === location.protocol;
      if (opts.hostname && !opts.port) {
        opts.port = this.secure ? "443" : "80";
      }
      this.hostname = opts.hostname || (typeof location !== "undefined" ? location.hostname : "localhost");
      this.port = opts.port || (typeof location !== "undefined" && location.port ? location.port : this.secure ? "443" : "80");
      if (opts.transportImplementations && opts.transports) {
        throw new Error("specifying both 'transportImplementations' and 'transports' options is not supported");
      }
      if (opts.transportImplementations || ((_a = opts.transports) === null || _a === void 0 ? void 0 : _a.length) && typeof opts.transports[0] === "function") {
        this.transports = [];
        this._transportsByName = /* @__PURE__ */ Object.create(null);
        ((_b = opts.transportImplementations) !== null && _b !== void 0 ? _b : opts.transports).forEach((t) => {
          const transportName = t.prototype.name;
          this.transports.push(transportName);
          this._transportsByName[transportName] = t;
        });
      } else {
        this.transports = opts.transports ? [...opts.transports] : ["polling", "websocket", "webtransport"];
        this._transportsByName = transports;
      }
      this.opts = Object.assign({
        path: "/engine.io",
        agent: false,
        withCredentials: false,
        upgrade: true,
        timestampParam: "t",
        rememberUpgrade: false,
        addTrailingSlash: true,
        rejectUnauthorized: true,
        perMessageDeflate: {
          threshold: 1024
        },
        transportOptions: {},
        closeOnBeforeunload: false
      }, opts);
      this.opts.path = this.opts.path.replace(/\/$/, "") + (this.opts.addTrailingSlash ? "/" : "");
      if (typeof this.opts.query === "string") {
        this.opts.query = decode2(this.opts.query);
      }
      if (withEventListeners) {
        if (this.opts.closeOnBeforeunload) {
          this._beforeunloadEventListener = () => {
            if (this.transport) {
              this.transport.removeAllListeners();
              this.transport.close();
            }
          };
          addEventListener("beforeunload", this._beforeunloadEventListener, false);
        }
        if (this.hostname !== "localhost") {
          this._offlineEventListener = () => {
            this._onClose("transport close", {
              description: "network connection lost"
            });
          };
          OFFLINE_EVENT_LISTENERS.push(this._offlineEventListener);
        }
      }
      if (this.opts.withCredentials) {
        this._cookieJar = createCookieJar();
      }
      this._open();
    }
    /**
     * Creates transport of the given type.
     *
     * @param {String} name - transport name
     * @return {Transport}
     * @private
     */
    createTransport(name) {
      const query = Object.assign({}, this.opts.query);
      query.EIO = protocol;
      query.transport = name;
      if (this.id)
        query.sid = this.id;
      const opts = Object.assign({}, this.opts, {
        query,
        socket: this,
        hostname: this.hostname,
        secure: this.secure,
        port: this.port
      }, this.opts.transportOptions[name]);
      return new this._transportsByName[name](opts);
    }
    /**
     * Initializes transport to use and starts probe.
     *
     * @private
     */
    _open() {
      if (this.transports.length === 0) {
        this.setTimeoutFn(() => {
          this.emitReserved("error", "No transports available");
        }, 0);
        return;
      }
      const transportName = this.opts.rememberUpgrade && _Socket.priorWebsocketSuccess && this.transports.indexOf("websocket") !== -1 ? "websocket" : this.transports[0];
      this.readyState = "opening";
      const transport = this.createTransport(transportName);
      transport.open();
      this.setTransport(transport);
    }
    /**
     * Sets the current transport. Disables the existing one (if any).
     *
     * @private
     */
    setTransport(transport) {
      if (this.transport) {
        this.transport.removeAllListeners();
      }
      this.transport = transport;
      transport.on("drain", this._onDrain.bind(this)).on("packet", this._onPacket.bind(this)).on("error", this._onError.bind(this)).on("close", (reason) => this._onClose("transport close", reason));
    }
    /**
     * Probes a transport.
     *
     * @param {String} name - transport name
     * @private
     */
    _probe(name) {
      let transport = this.createTransport(name);
      let failed = false;
      _Socket.priorWebsocketSuccess = false;
      const onTransportOpen = () => {
        if (failed)
          return;
        transport.send([{ type: "ping", data: "probe" }]);
        transport.once("packet", (msg) => {
          if (failed)
            return;
          if ("pong" === msg.type && "probe" === msg.data) {
            this.upgrading = true;
            this.emitReserved("upgrading", transport);
            if (!transport)
              return;
            _Socket.priorWebsocketSuccess = "websocket" === transport.name;
            this.transport.pause(() => {
              if (failed)
                return;
              if ("closed" === this.readyState)
                return;
              cleanup();
              this.setTransport(transport);
              transport.send([{ type: "upgrade" }]);
              this.upgrading = false;
              this.emitReserved("upgrade", transport);
              transport = null;
              this.flush();
            });
          } else {
            const err = new Error("probe error");
            err.transport = transport.name;
            freezeTransport();
            this.emitReserved("upgradeError", err);
          }
        });
      };
      function freezeTransport() {
        if (failed)
          return;
        failed = true;
        cleanup();
        transport.close();
        transport = null;
      }
      const onerror = (err) => {
        const error = new Error("probe error: " + err);
        error.transport = transport.name;
        freezeTransport();
        this.emitReserved("upgradeError", error);
      };
      function onTransportClose() {
        onerror("transport closed");
      }
      function onclose() {
        onerror("socket closed");
      }
      function onupgrade(to) {
        if (transport && to.name !== transport.name) {
          freezeTransport();
        }
      }
      const cleanup = () => {
        transport.removeListener("open", onTransportOpen);
        transport.removeListener("error", onerror);
        transport.removeListener("close", onTransportClose);
        this.off("close", onclose);
        this.off("upgrading", onupgrade);
      };
      transport.once("open", onTransportOpen);
      transport.once("error", onerror);
      transport.once("close", onTransportClose);
      this.once("close", onclose);
      this.once("upgrading", onupgrade);
      if (this._upgrades.indexOf("webtransport") !== -1 && name !== "webtransport") {
        this.setTimeoutFn(() => {
          if (!failed) {
            transport.open();
          }
        }, 200);
      } else {
        transport.open();
      }
    }
    /**
     * Called when connection is deemed open.
     *
     * @private
     */
    onOpen() {
      if (this.readyState === "closing" && this.writeBuffer.length === 0) {
        return this._doClose();
      }
      this.readyState = "open";
      _Socket.priorWebsocketSuccess = "websocket" === this.transport.name;
      this.emitReserved("open");
      this.flush();
      if ("open" === this.readyState && this.opts.upgrade) {
        for (let i = 0; i < this._upgrades.length; i++) {
          this._probe(this._upgrades[i]);
        }
      }
    }
    /**
     * Handles a packet.
     *
     * @private
     */
    _onPacket(packet) {
      if ("opening" === this.readyState || "open" === this.readyState || "closing" === this.readyState) {
        this.emitReserved("packet", packet);
        this.emitReserved("heartbeat");
        switch (packet.type) {
          case "open":
            this.onHandshake(JSON.parse(packet.data));
            break;
          case "ping":
            this._sendPacket("pong");
            this.emitReserved("ping");
            this.emitReserved("pong");
            this._resetPingTimeout();
            break;
          case "error":
            const err = new Error("server error");
            err.code = packet.data;
            this._onError(err);
            break;
          case "message":
            this.emitReserved("data", packet.data);
            this.emitReserved("message", packet.data);
            break;
        }
      } else {
      }
    }
    /**
     * Called upon handshake completion.
     *
     * @param {Object} data - handshake obj
     * @private
     */
    onHandshake(data) {
      this.emitReserved("handshake", data);
      this.id = data.sid;
      this.transport.query.sid = data.sid;
      this._upgrades = this._filterUpgrades(data.upgrades);
      this._pingInterval = data.pingInterval;
      this._pingTimeout = data.pingTimeout;
      this._maxPayload = data.maxPayload;
      this.onOpen();
      if ("closed" === this.readyState)
        return;
      this._resetPingTimeout();
    }
    /**
     * Sets and resets ping timeout timer based on server pings.
     *
     * @private
     */
    _resetPingTimeout() {
      this.clearTimeoutFn(this._pingTimeoutTimer);
      const delay = Math.min(this._pingInterval + this._pingTimeout, MAX_TIMER_DELAY);
      this._pingTimeoutTime = Date.now() + delay;
      this._pingTimeoutTimer = this.setTimeoutFn(() => {
        this._onClose("ping timeout");
      }, delay);
      if (this.opts.autoUnref) {
        this._pingTimeoutTimer.unref();
      }
    }
    /**
     * Called on `drain` event
     *
     * @private
     */
    _onDrain() {
      this.writeBuffer.splice(0, this._prevBufferLen);
      this._prevBufferLen = 0;
      if (0 === this.writeBuffer.length) {
        this.emitReserved("drain");
      } else {
        this.flush();
      }
    }
    /**
     * Flush write buffers.
     *
     * @private
     */
    flush() {
      if ("closed" !== this.readyState && this.transport.writable && !this.upgrading && this.writeBuffer.length) {
        const packets = this._getWritablePackets();
        this.transport.send(packets);
        this._prevBufferLen = packets.length;
        this.emitReserved("flush");
      }
    }
    /**
     * Ensure the encoded size of the writeBuffer is below the maxPayload value sent by the server (only for HTTP
     * long-polling)
     *
     * @private
     */
    _getWritablePackets() {
      const shouldCheckPayloadSize = this._maxPayload && this.transport.name === "polling" && this.writeBuffer.length > 1;
      if (!shouldCheckPayloadSize) {
        return this.writeBuffer;
      }
      let payloadSize = 1;
      for (let i = 0; i < this.writeBuffer.length; i++) {
        const data = this.writeBuffer[i].data;
        if (data) {
          payloadSize += byteLength(data);
        }
        if (i > 0 && payloadSize > this._maxPayload) {
          return this.writeBuffer.slice(0, i);
        }
        payloadSize += 2;
      }
      return this.writeBuffer;
    }
    /**
     * Checks whether the heartbeat timer has expired but the socket has not yet been notified.
     *
     * Note: this method is private for now because it does not really fit the WebSocket API, but if we put it in the
     * `write()` method then the message would not be buffered by the Socket.IO client.
     *
     * @return {boolean}
     * @private
     */
    /* private */
    _hasPingExpired() {
      if (!this._pingTimeoutTime)
        return true;
      const hasExpired = Date.now() > this._pingTimeoutTime;
      if (hasExpired) {
        this._pingTimeoutTime = 0;
        nextTick(() => {
          this._onClose("ping timeout");
        }, this.setTimeoutFn);
      }
      return hasExpired;
    }
    write(msg, options, fn) {
      this._sendPacket("message", msg, options, fn);
      return this;
    }
    send(msg, options, fn) {
      this._sendPacket("message", msg, options, fn);
      return this;
    }
    /**
     * Sends a packet.
     *
     * @param {String} type - packet type.
     * @param {String} data.
     * @param {Object} options.
     * @param {Function} fn - callback function.
     * @private
     */
    _sendPacket(type, data, options, fn) {
      if ("function" === typeof data) {
        fn = data;
        data = void 0;
      }
      if ("function" === typeof options) {
        fn = options;
        options = {};
      }
      if ("closing" === this.readyState || "closed" === this.readyState) {
        return;
      }
      options = options || {};
      options.compress = false !== options.compress;
      const packet = {
        type,
        data,
        options
      };
      this.emitReserved("packetCreate", packet);
      this.writeBuffer.push(packet);
      if (fn)
        this.once("flush", fn);
      this.flush();
    }
    /**
     * Closes the connection.
     */
    close() {
      const cleanupAndClose = () => {
        this.off("upgrade", cleanupAndClose);
        this.off("upgradeError", cleanupAndClose);
        this._doClose();
      };
      const waitForUpgrade = () => {
        this.once("upgrade", cleanupAndClose);
        this.once("upgradeError", cleanupAndClose);
      };
      if ("opening" === this.readyState || "open" === this.readyState) {
        const wasOpening = this.readyState === "opening";
        this.readyState = "closing";
        if (this.writeBuffer.length) {
          this.once("drain", () => {
            if (this.upgrading) {
              waitForUpgrade();
            } else {
              this._doClose();
            }
          });
        } else if (this.upgrading) {
          waitForUpgrade();
        } else if (wasOpening) {
        } else {
          this._doClose();
        }
      }
      return this;
    }
    /**
     * Internal close logic - closes the transport and notifies listeners.
     *
     * @private
     */
    _doClose() {
      this._onClose("forced close");
    }
    /**
     * Called upon transport error
     *
     * @private
     */
    _onError(err) {
      _Socket.priorWebsocketSuccess = false;
      if (this.readyState === "closing") {
        return this._doClose();
      }
      if (this.opts.tryAllTransports && this.transports.length > 1 && this.readyState === "opening") {
        this.transports.shift();
        return this._open();
      }
      this.emitReserved("error", err);
      this._onClose("transport error", err);
    }
    /**
     * Called upon transport close.
     *
     * @private
     */
    _onClose(reason, description) {
      if ("opening" === this.readyState || "open" === this.readyState || "closing" === this.readyState) {
        this.clearTimeoutFn(this._pingTimeoutTimer);
        this.transport.removeAllListeners("close");
        this.transport.close();
        this.transport.removeAllListeners();
        if (withEventListeners) {
          if (this._beforeunloadEventListener) {
            removeEventListener("beforeunload", this._beforeunloadEventListener, false);
          }
          if (this._offlineEventListener) {
            const i = OFFLINE_EVENT_LISTENERS.indexOf(this._offlineEventListener);
            if (i !== -1) {
              OFFLINE_EVENT_LISTENERS.splice(i, 1);
            }
          }
        }
        this.readyState = "closed";
        this.id = null;
        this.emitReserved("close", reason, description);
        this.writeBuffer = [];
        this._prevBufferLen = 0;
      }
    }
    /**
     * Filters upgrades, returning only those matching client transports.
     *
     * @param {Array} upgrades - server upgrades
     * @private
     */
    _filterUpgrades(upgrades) {
      const filteredUpgrades = [];
      for (let i = 0; i < upgrades.length; i++) {
        if (~this.transports.indexOf(upgrades[i]))
          filteredUpgrades.push(upgrades[i]);
      }
      return filteredUpgrades;
    }
  };
  Socket.protocol = protocol;

  // node_modules/engine.io-client/build/esm/index.js
  var protocol2 = Socket.protocol;

  // node_modules/socket.io-client/build/esm/url.js
  function url(uri, path = "", loc) {
    let obj = uri;
    loc = loc || typeof location !== "undefined" && location;
    if (null == uri)
      uri = loc.protocol + "//" + loc.host;
    if (typeof uri === "string") {
      if ("/" === uri.charAt(0)) {
        if ("/" === uri.charAt(1)) {
          uri = loc.protocol + uri;
        } else {
          uri = loc.host + uri;
        }
      }
      if (!/^(https?|wss?):\/\//.test(uri)) {
        if ("undefined" !== typeof loc) {
          uri = loc.protocol + "//" + uri;
        } else {
          uri = "https://" + uri;
        }
      }
      obj = parse(uri);
    }
    if (!obj.port) {
      if (/^(http|ws)$/.test(obj.protocol)) {
        obj.port = "80";
      } else if (/^(http|ws)s$/.test(obj.protocol)) {
        obj.port = "443";
      }
    }
    obj.path = obj.path || "/";
    const ipv6 = obj.host.indexOf(":") !== -1;
    const host = ipv6 ? "[" + obj.host + "]" : obj.host;
    obj.id = obj.protocol + "://" + host + ":" + obj.port + path;
    obj.href = obj.protocol + "://" + host + (loc && loc.port === obj.port ? "" : ":" + obj.port);
    return obj;
  }

  // node_modules/socket.io-parser/build/esm/index.js
  var esm_exports = {};
  __export(esm_exports, {
    Decoder: () => Decoder,
    Encoder: () => Encoder,
    PacketType: () => PacketType,
    isPacketValid: () => isPacketValid,
    protocol: () => protocol3
  });

  // node_modules/socket.io-parser/build/esm/types.js
  var PacketType;
  (function(PacketType2) {
    PacketType2[PacketType2["CONNECT"] = 0] = "CONNECT";
    PacketType2[PacketType2["DISCONNECT"] = 1] = "DISCONNECT";
    PacketType2[PacketType2["EVENT"] = 2] = "EVENT";
    PacketType2[PacketType2["ACK"] = 3] = "ACK";
    PacketType2[PacketType2["CONNECT_ERROR"] = 4] = "CONNECT_ERROR";
    PacketType2[PacketType2["BINARY_EVENT"] = 5] = "BINARY_EVENT";
    PacketType2[PacketType2["BINARY_ACK"] = 6] = "BINARY_ACK";
  })(PacketType || (PacketType = {}));

  // node_modules/socket.io-parser/build/esm/is-binary.js
  var withNativeArrayBuffer3 = typeof ArrayBuffer === "function";
  var isView2 = (obj) => {
    return typeof ArrayBuffer.isView === "function" ? ArrayBuffer.isView(obj) : obj.buffer instanceof ArrayBuffer;
  };
  var toString = Object.prototype.toString;
  var withNativeBlob2 = typeof Blob === "function" || typeof Blob !== "undefined" && toString.call(Blob) === "[object BlobConstructor]";
  var withNativeFile = typeof File === "function" || typeof File !== "undefined" && toString.call(File) === "[object FileConstructor]";
  function isBinary(obj) {
    return withNativeArrayBuffer3 && (obj instanceof ArrayBuffer || isView2(obj)) || withNativeBlob2 && obj instanceof Blob || withNativeFile && obj instanceof File;
  }
  function hasBinary(obj, toJSON) {
    if (!obj || typeof obj !== "object") {
      return false;
    }
    if (Array.isArray(obj)) {
      for (let i = 0, l = obj.length; i < l; i++) {
        if (hasBinary(obj[i])) {
          return true;
        }
      }
      return false;
    }
    if (isBinary(obj)) {
      return true;
    }
    if (obj.toJSON && typeof obj.toJSON === "function" && !toJSON) {
      return hasBinary(obj.toJSON(), true);
    }
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key) && hasBinary(obj[key])) {
        return true;
      }
    }
    return false;
  }

  // node_modules/socket.io-parser/build/esm/binary.js
  function deconstructPacket(packet) {
    const buffers = [];
    const packetData = packet.data;
    const pack = packet;
    pack.data = _deconstructPacket(packetData, buffers);
    pack.attachments = buffers.length;
    return { packet: pack, buffers };
  }
  function _deconstructPacket(data, buffers, toJSON) {
    if (!data)
      return data;
    if (isBinary(data)) {
      const placeholder = { _placeholder: true, num: buffers.length };
      buffers.push(data);
      return placeholder;
    } else if (Array.isArray(data)) {
      const newData = new Array(data.length);
      for (let i = 0; i < data.length; i++) {
        newData[i] = _deconstructPacket(data[i], buffers);
      }
      return newData;
    } else if (typeof data === "object" && !(data instanceof Date)) {
      if (data.toJSON && typeof data.toJSON === "function" && !toJSON) {
        return _deconstructPacket(data.toJSON(), buffers, true);
      }
      const newData = {};
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          newData[key] = _deconstructPacket(data[key], buffers);
        }
      }
      return newData;
    }
    return data;
  }
  function reconstructPacket(packet, buffers, maxDepth) {
    packet.data = _reconstructPacket(packet.data, buffers, 0, maxDepth);
    delete packet.attachments;
    return packet;
  }
  function _reconstructPacket(data, buffers, depth, maxDepth) {
    if (!data)
      return data;
    if (depth > maxDepth) {
      throw new Error("Maximum nesting depth exceeded");
    }
    if (data && data._placeholder === true) {
      const isIndexValid = Number.isInteger(data.num) && data.num >= 0 && data.num < buffers.length;
      if (isIndexValid) {
        return buffers[data.num];
      } else {
        throw new Error("illegal attachments");
      }
    } else if (Array.isArray(data)) {
      for (let i = 0; i < data.length; i++) {
        data[i] = _reconstructPacket(data[i], buffers, depth + 1, maxDepth);
      }
    } else if (typeof data === "object") {
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          data[key] = _reconstructPacket(data[key], buffers, depth + 1, maxDepth);
        }
      }
    }
    return data;
  }

  // node_modules/socket.io-parser/build/esm/index.js
  var MAX_PAYLOAD_ELEMENTS = 100;
  var MAX_BINARY_DEPTH = 100;
  var RESERVED_EVENTS = [
    "connect",
    // used on the client side
    "connect_error",
    // used on the client side
    "disconnect",
    // used on both sides
    "disconnecting",
    // used on the server side
    "newListener",
    // used by the Node.js EventEmitter
    "removeListener"
    // used by the Node.js EventEmitter
  ];
  var protocol3 = 5;
  var Encoder = class {
    /**
     * Encoder constructor
     *
     * @param {function} replacer - custom replacer to pass down to JSON.stringify()
     */
    constructor(replacer) {
      this.replacer = replacer;
    }
    /**
     * Encode a packet as a single string if non-binary, or as a
     * buffer sequence, depending on packet type.
     *
     * @param {Object} obj - packet object
     */
    encode(obj) {
      if (obj.type === PacketType.EVENT || obj.type === PacketType.ACK) {
        if (hasBinary(obj)) {
          return this.encodeAsBinary({
            type: obj.type === PacketType.EVENT ? PacketType.BINARY_EVENT : PacketType.BINARY_ACK,
            nsp: obj.nsp,
            data: obj.data,
            id: obj.id
          });
        }
      }
      return [this.encodeAsString(obj)];
    }
    /**
     * Encode packet as string.
     */
    encodeAsString(obj) {
      let str = "" + obj.type;
      if (obj.type === PacketType.BINARY_EVENT || obj.type === PacketType.BINARY_ACK) {
        str += obj.attachments + "-";
      }
      if (obj.nsp && "/" !== obj.nsp) {
        str += obj.nsp + ",";
      }
      if (null != obj.id) {
        str += obj.id;
      }
      if (null != obj.data) {
        str += JSON.stringify(obj.data, this.replacer);
      }
      return str;
    }
    /**
     * Encode packet as 'buffer sequence' by removing blobs, and
     * deconstructing packet into object with placeholders and
     * a list of buffers.
     */
    encodeAsBinary(obj) {
      const deconstruction = deconstructPacket(obj);
      const pack = this.encodeAsString(deconstruction.packet);
      const buffers = deconstruction.buffers;
      buffers.unshift(pack);
      return buffers;
    }
  };
  var Decoder = class _Decoder extends Emitter {
    /**
     * Decoder constructor
     */
    constructor(opts) {
      super();
      this.reconstructor = null;
      this.opts = Object.assign({
        reviver: void 0,
        maxAttachments: 10,
        maxPayloadElements: MAX_PAYLOAD_ELEMENTS,
        maxBinaryDepth: MAX_BINARY_DEPTH
      }, typeof opts === "function" ? { reviver: opts } : opts);
    }
    /**
     * Decodes an encoded packet string into packet JSON.
     *
     * @param {String} obj - encoded packet
     */
    add(obj) {
      let packet;
      if (typeof obj === "string") {
        if (this.reconstructor) {
          throw new Error("got plaintext data when reconstructing a packet");
        }
        packet = this.decodeString(obj);
        const isBinaryEvent = packet.type === PacketType.BINARY_EVENT;
        if (isBinaryEvent || packet.type === PacketType.BINARY_ACK) {
          packet.type = isBinaryEvent ? PacketType.EVENT : PacketType.ACK;
          this.reconstructor = new BinaryReconstructor(packet, this.opts);
        } else {
          super.emitReserved("decoded", packet);
        }
      } else if (isBinary(obj) || obj.base64) {
        if (!this.reconstructor) {
          throw new Error("got binary data when not reconstructing a packet");
        } else {
          packet = this.reconstructor.takeBinaryData(obj);
          if (packet) {
            this.reconstructor = null;
            super.emitReserved("decoded", packet);
          }
        }
      } else {
        throw new Error("Unknown type: " + obj);
      }
    }
    /**
     * Decode a packet String (JSON data)
     *
     * @param {String} str
     * @return {Object} packet
     */
    decodeString(str) {
      let i = 0;
      const p = {
        type: Number(str.charAt(0))
      };
      if (PacketType[p.type] === void 0) {
        throw new Error("unknown packet type " + p.type);
      }
      if (p.type === PacketType.BINARY_EVENT || p.type === PacketType.BINARY_ACK) {
        const start = i + 1;
        while (str.charAt(++i) !== "-" && i != str.length) {
        }
        const buf = str.substring(start, i);
        if (buf != Number(buf) || str.charAt(i) !== "-") {
          throw new Error("Illegal attachments");
        }
        const n = Number(buf);
        if (!isInteger(n) || n < 1) {
          throw new Error("Illegal attachments");
        } else if (n > this.opts.maxAttachments) {
          throw new Error("too many attachments");
        }
        p.attachments = n;
      }
      if ("/" === str.charAt(i + 1)) {
        const start = i + 1;
        while (++i) {
          const c = str.charAt(i);
          if ("," === c)
            break;
          if (i === str.length)
            break;
        }
        p.nsp = str.substring(start, i);
      } else {
        p.nsp = "/";
      }
      const next = str.charAt(i + 1);
      if ("" !== next && Number(next) == next) {
        const start = i + 1;
        while (++i) {
          const c = str.charAt(i);
          if (null == c || Number(c) != c) {
            --i;
            break;
          }
          if (i === str.length)
            break;
        }
        p.id = Number(str.substring(start, i + 1));
      }
      if (++i < str.length) {
        p.data = this.tryParse(str.substring(i));
      }
      if (!_Decoder.isPayloadValid(p.type, p.data, this.opts.maxPayloadElements)) {
        throw new Error("invalid payload");
      }
      return p;
    }
    tryParse(str) {
      try {
        return JSON.parse(str, this.opts.reviver);
      } catch (e) {
        return void 0;
      }
    }
    static isPayloadValid(type, payload, maxPayloadElements = MAX_PAYLOAD_ELEMENTS) {
      switch (type) {
        case PacketType.CONNECT:
          return payload === void 0 || isObject(payload);
        case PacketType.DISCONNECT:
          return payload === void 0;
        case PacketType.CONNECT_ERROR:
          return typeof payload === "string" || isObject(payload);
        case PacketType.EVENT:
        case PacketType.BINARY_EVENT:
          return Array.isArray(payload) && (typeof payload[0] === "number" || typeof payload[0] === "string" && RESERVED_EVENTS.indexOf(payload[0]) === -1) && payload.length <= maxPayloadElements;
        case PacketType.ACK:
        case PacketType.BINARY_ACK:
          return Array.isArray(payload) && payload.length <= maxPayloadElements;
      }
    }
    /**
     * Deallocates a parser's resources
     */
    destroy() {
      if (this.reconstructor) {
        this.reconstructor.finishedReconstruction();
        this.reconstructor = null;
      }
    }
  };
  var BinaryReconstructor = class {
    constructor(packet, opts) {
      this.buffers = [];
      this.reconPack = packet;
      this.opts = opts;
    }
    /**
     * Method to be called when binary data received from connection
     * after a BINARY_EVENT packet.
     *
     * @param {Buffer | ArrayBuffer} binData - the raw binary data received
     * @return {null | Object} returns null if more binary data is expected or
     *   a reconstructed packet object if all buffers have been received.
     */
    takeBinaryData(binData) {
      this.buffers.push(binData);
      if (this.buffers.length === this.reconPack.attachments) {
        const packet = reconstructPacket(this.reconPack, this.buffers, this.opts.maxBinaryDepth);
        this.finishedReconstruction();
        return packet;
      }
      return null;
    }
    /**
     * Cleans up binary packet reconstruction variables.
     */
    finishedReconstruction() {
      this.reconPack = null;
      this.buffers = [];
    }
  };
  function isNamespaceValid(nsp) {
    return typeof nsp === "string";
  }
  var isInteger = Number.isInteger || function(value2) {
    return typeof value2 === "number" && isFinite(value2) && Math.floor(value2) === value2;
  };
  function isAckIdValid(id) {
    return id === void 0 || isInteger(id);
  }
  function isObject(value2) {
    return Object.prototype.toString.call(value2) === "[object Object]";
  }
  function isDataValid(type, payload) {
    switch (type) {
      case PacketType.CONNECT:
        return payload === void 0 || isObject(payload);
      case PacketType.DISCONNECT:
        return payload === void 0;
      case PacketType.EVENT:
        return Array.isArray(payload) && (typeof payload[0] === "number" || typeof payload[0] === "string" && RESERVED_EVENTS.indexOf(payload[0]) === -1) && payload.length <= MAX_PAYLOAD_ELEMENTS;
      case PacketType.ACK:
        return Array.isArray(payload) && payload.length <= MAX_PAYLOAD_ELEMENTS;
      case PacketType.CONNECT_ERROR:
        return typeof payload === "string" || isObject(payload);
      default:
        return false;
    }
  }
  function isPacketValid(packet) {
    return isNamespaceValid(packet.nsp) && isAckIdValid(packet.id) && isDataValid(packet.type, packet.data);
  }

  // node_modules/socket.io-client/build/esm/on.js
  function on(obj, ev, fn) {
    obj.on(ev, fn);
    return function subDestroy() {
      obj.off(ev, fn);
    };
  }

  // node_modules/socket.io-client/build/esm/socket.js
  var RESERVED_EVENTS2 = Object.freeze({
    connect: 1,
    connect_error: 1,
    disconnect: 1,
    disconnecting: 1,
    // EventEmitter reserved events: https://nodejs.org/api/events.html#events_event_newlistener
    newListener: 1,
    removeListener: 1
  });
  var Socket2 = class extends Emitter {
    /**
     * `Socket` constructor.
     */
    constructor(io, nsp, opts) {
      super();
      this.connected = false;
      this.recovered = false;
      this.receiveBuffer = [];
      this.sendBuffer = [];
      this._queue = [];
      this._queueSeq = 0;
      this.ids = 0;
      this.acks = {};
      this.flags = {};
      this.io = io;
      this.nsp = nsp;
      if (opts && opts.auth) {
        this.auth = opts.auth;
      }
      this._opts = Object.assign({}, opts);
      if (this.io._autoConnect)
        this.open();
    }
    /**
     * Whether the socket is currently disconnected
     *
     * @example
     * const socket = io();
     *
     * socket.on("connect", () => {
     *   console.log(socket.disconnected); // false
     * });
     *
     * socket.on("disconnect", () => {
     *   console.log(socket.disconnected); // true
     * });
     */
    get disconnected() {
      return !this.connected;
    }
    /**
     * Subscribe to open, close and packet events
     *
     * @private
     */
    subEvents() {
      if (this.subs)
        return;
      const io = this.io;
      this.subs = [
        on(io, "open", this.onopen.bind(this)),
        on(io, "packet", this.onpacket.bind(this)),
        on(io, "error", this.onerror.bind(this)),
        on(io, "close", this.onclose.bind(this))
      ];
    }
    /**
     * Whether the Socket will try to reconnect when its Manager connects or reconnects.
     *
     * @example
     * const socket = io();
     *
     * console.log(socket.active); // true
     *
     * socket.on("disconnect", (reason) => {
     *   if (reason === "io server disconnect") {
     *     // the disconnection was initiated by the server, you need to manually reconnect
     *     console.log(socket.active); // false
     *   }
     *   // else the socket will automatically try to reconnect
     *   console.log(socket.active); // true
     * });
     */
    get active() {
      return !!this.subs;
    }
    /**
     * "Opens" the socket.
     *
     * @example
     * const socket = io({
     *   autoConnect: false
     * });
     *
     * socket.connect();
     */
    connect() {
      if (this.connected)
        return this;
      this.subEvents();
      if (!this.io["_reconnecting"])
        this.io.open();
      if ("open" === this.io._readyState)
        this.onopen();
      return this;
    }
    /**
     * Alias for {@link connect()}.
     */
    open() {
      return this.connect();
    }
    /**
     * Sends a `message` event.
     *
     * This method mimics the WebSocket.send() method.
     *
     * @see https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/send
     *
     * @example
     * socket.send("hello");
     *
     * // this is equivalent to
     * socket.emit("message", "hello");
     *
     * @return self
     */
    send(...args) {
      args.unshift("message");
      this.emit.apply(this, args);
      return this;
    }
    /**
     * Override `emit`.
     * If the event is in `events`, it's emitted normally.
     *
     * @example
     * socket.emit("hello", "world");
     *
     * // all serializable datastructures are supported (no need to call JSON.stringify)
     * socket.emit("hello", 1, "2", { 3: ["4"], 5: Uint8Array.from([6]) });
     *
     * // with an acknowledgement from the server
     * socket.emit("hello", "world", (val) => {
     *   // ...
     * });
     *
     * @return self
     */
    emit(ev, ...args) {
      var _a, _b, _c;
      if (RESERVED_EVENTS2.hasOwnProperty(ev)) {
        throw new Error('"' + ev.toString() + '" is a reserved event name');
      }
      args.unshift(ev);
      if (this._opts.retries && !this.flags.fromQueue && !this.flags.volatile) {
        this._addToQueue(args);
        return this;
      }
      const packet = {
        type: PacketType.EVENT,
        data: args
      };
      packet.options = {};
      packet.options.compress = this.flags.compress !== false;
      if ("function" === typeof args[args.length - 1]) {
        const id = this.ids++;
        const ack = args.pop();
        this._registerAckCallback(id, ack);
        packet.id = id;
      }
      const isTransportWritable = (_b = (_a = this.io.engine) === null || _a === void 0 ? void 0 : _a.transport) === null || _b === void 0 ? void 0 : _b.writable;
      const isConnected = this.connected && !((_c = this.io.engine) === null || _c === void 0 ? void 0 : _c._hasPingExpired());
      const discardPacket = this.flags.volatile && !isTransportWritable;
      if (discardPacket) {
      } else if (isConnected) {
        this.notifyOutgoingListeners(packet);
        this.packet(packet);
      } else {
        this.sendBuffer.push(packet);
      }
      this.flags = {};
      return this;
    }
    /**
     * @private
     */
    _registerAckCallback(id, ack) {
      var _a;
      const timeout = (_a = this.flags.timeout) !== null && _a !== void 0 ? _a : this._opts.ackTimeout;
      if (timeout === void 0) {
        this.acks[id] = ack;
        return;
      }
      const timer = this.io.setTimeoutFn(() => {
        delete this.acks[id];
        for (let i = 0; i < this.sendBuffer.length; i++) {
          if (this.sendBuffer[i].id === id) {
            this.sendBuffer.splice(i, 1);
          }
        }
        ack.call(this, new Error("operation has timed out"));
      }, timeout);
      const fn = (...args) => {
        this.io.clearTimeoutFn(timer);
        ack.apply(this, args);
      };
      fn.withError = true;
      this.acks[id] = fn;
    }
    /**
     * Emits an event and waits for an acknowledgement
     *
     * @example
     * // without timeout
     * const response = await socket.emitWithAck("hello", "world");
     *
     * // with a specific timeout
     * try {
     *   const response = await socket.timeout(1000).emitWithAck("hello", "world");
     * } catch (err) {
     *   // the server did not acknowledge the event in the given delay
     * }
     *
     * @return a Promise that will be fulfilled when the server acknowledges the event
     */
    emitWithAck(ev, ...args) {
      return new Promise((resolve, reject) => {
        const fn = (arg1, arg2) => {
          return arg1 ? reject(arg1) : resolve(arg2);
        };
        fn.withError = true;
        args.push(fn);
        this.emit(ev, ...args);
      });
    }
    /**
     * Add the packet to the queue.
     * @param args
     * @private
     */
    _addToQueue(args) {
      let ack;
      if (typeof args[args.length - 1] === "function") {
        ack = args.pop();
      }
      const packet = {
        id: this._queueSeq++,
        tryCount: 0,
        pending: false,
        args,
        flags: Object.assign({ fromQueue: true }, this.flags)
      };
      args.push((err, ...responseArgs) => {
        if (packet !== this._queue[0]) {
        }
        const hasError = err !== null;
        if (hasError) {
          if (packet.tryCount > this._opts.retries) {
            this._queue.shift();
            if (ack) {
              ack(err);
            }
          }
        } else {
          this._queue.shift();
          if (ack) {
            ack(null, ...responseArgs);
          }
        }
        packet.pending = false;
        return this._drainQueue();
      });
      this._queue.push(packet);
      this._drainQueue();
    }
    /**
     * Send the first packet of the queue, and wait for an acknowledgement from the server.
     * @param force - whether to resend a packet that has not been acknowledged yet
     *
     * @private
     */
    _drainQueue(force = false) {
      if (!this.connected || this._queue.length === 0) {
        return;
      }
      const packet = this._queue[0];
      if (packet.pending && !force) {
        return;
      }
      packet.pending = true;
      packet.tryCount++;
      this.flags = packet.flags;
      this.emit.apply(this, packet.args);
    }
    /**
     * Sends a packet.
     *
     * @param packet
     * @private
     */
    packet(packet) {
      packet.nsp = this.nsp;
      this.io._packet(packet);
    }
    /**
     * Called upon engine `open`.
     *
     * @private
     */
    onopen() {
      if (typeof this.auth == "function") {
        this.auth((data) => {
          this._sendConnectPacket(data);
        });
      } else {
        this._sendConnectPacket(this.auth);
      }
    }
    /**
     * Sends a CONNECT packet to initiate the Socket.IO session.
     *
     * @param data
     * @private
     */
    _sendConnectPacket(data) {
      this.packet({
        type: PacketType.CONNECT,
        data: this._pid ? Object.assign({ pid: this._pid, offset: this._lastOffset }, data) : data
      });
    }
    /**
     * Called upon engine or manager `error`.
     *
     * @param err
     * @private
     */
    onerror(err) {
      if (!this.connected) {
        this.emitReserved("connect_error", err);
      }
    }
    /**
     * Called upon engine `close`.
     *
     * @param reason
     * @param description
     * @private
     */
    onclose(reason, description) {
      this.connected = false;
      delete this.id;
      this.emitReserved("disconnect", reason, description);
      this._clearAcks();
    }
    /**
     * Clears the acknowledgement handlers upon disconnection, since the client will never receive an acknowledgement from
     * the server.
     *
     * @private
     */
    _clearAcks() {
      Object.keys(this.acks).forEach((id) => {
        const isBuffered = this.sendBuffer.some((packet) => String(packet.id) === id);
        if (!isBuffered) {
          const ack = this.acks[id];
          delete this.acks[id];
          if (ack.withError) {
            ack.call(this, new Error("socket has been disconnected"));
          }
        }
      });
    }
    /**
     * Called with socket packet.
     *
     * @param packet
     * @private
     */
    onpacket(packet) {
      const sameNamespace = packet.nsp === this.nsp;
      if (!sameNamespace)
        return;
      switch (packet.type) {
        case PacketType.CONNECT:
          if (packet.data && packet.data.sid) {
            this.onconnect(packet.data.sid, packet.data.pid);
          } else {
            this.emitReserved("connect_error", new Error("It seems you are trying to reach a Socket.IO server in v2.x with a v3.x client, but they are not compatible (more information here: https://socket.io/docs/v3/migrating-from-2-x-to-3-0/)"));
          }
          break;
        case PacketType.EVENT:
        case PacketType.BINARY_EVENT:
          this.onevent(packet);
          break;
        case PacketType.ACK:
        case PacketType.BINARY_ACK:
          this.onack(packet);
          break;
        case PacketType.DISCONNECT:
          this.ondisconnect();
          break;
        case PacketType.CONNECT_ERROR:
          this.destroy();
          const err = new Error(packet.data.message);
          err.data = packet.data.data;
          this.emitReserved("connect_error", err);
          break;
      }
    }
    /**
     * Called upon a server event.
     *
     * @param packet
     * @private
     */
    onevent(packet) {
      const args = packet.data || [];
      if (null != packet.id) {
        args.push(this.ack(packet.id));
      }
      if (this.connected) {
        this.emitEvent(args);
      } else {
        this.receiveBuffer.push(Object.freeze(args));
      }
    }
    emitEvent(args) {
      if (this._anyListeners && this._anyListeners.length) {
        const listeners = this._anyListeners.slice();
        for (const listener of listeners) {
          listener.apply(this, args);
        }
      }
      super.emit.apply(this, args);
      if (this._pid && args.length && typeof args[args.length - 1] === "string") {
        this._lastOffset = args[args.length - 1];
      }
    }
    /**
     * Produces an ack callback to emit with an event.
     *
     * @private
     */
    ack(id) {
      const self2 = this;
      let sent = false;
      return function(...args) {
        if (sent)
          return;
        sent = true;
        self2.packet({
          type: PacketType.ACK,
          id,
          data: args
        });
      };
    }
    /**
     * Called upon a server acknowledgement.
     *
     * @param packet
     * @private
     */
    onack(packet) {
      const ack = this.acks[packet.id];
      if (typeof ack !== "function") {
        return;
      }
      delete this.acks[packet.id];
      if (ack.withError) {
        packet.data.unshift(null);
      }
      ack.apply(this, packet.data);
    }
    /**
     * Called upon server connect.
     *
     * @private
     */
    onconnect(id, pid) {
      this.id = id;
      this.recovered = pid && this._pid === pid;
      this._pid = pid;
      this.connected = true;
      this.emitBuffered();
      this._drainQueue(true);
      this.emitReserved("connect");
    }
    /**
     * Emit buffered events (received and emitted).
     *
     * @private
     */
    emitBuffered() {
      this.receiveBuffer.forEach((args) => this.emitEvent(args));
      this.receiveBuffer = [];
      this.sendBuffer.forEach((packet) => {
        this.notifyOutgoingListeners(packet);
        this.packet(packet);
      });
      this.sendBuffer = [];
    }
    /**
     * Called upon server disconnect.
     *
     * @private
     */
    ondisconnect() {
      this.destroy();
      this.onclose("io server disconnect");
    }
    /**
     * Called upon forced client/server side disconnections,
     * this method ensures the manager stops tracking us and
     * that reconnections don't get triggered for this.
     *
     * @private
     */
    destroy() {
      if (this.subs) {
        this.subs.forEach((subDestroy) => subDestroy());
        this.subs = void 0;
      }
      this.io["_destroy"](this);
    }
    /**
     * Disconnects the socket manually. In that case, the socket will not try to reconnect.
     *
     * If this is the last active Socket instance of the {@link Manager}, the low-level connection will be closed.
     *
     * @example
     * const socket = io();
     *
     * socket.on("disconnect", (reason) => {
     *   // console.log(reason); prints "io client disconnect"
     * });
     *
     * socket.disconnect();
     *
     * @return self
     */
    disconnect() {
      if (this.connected) {
        this.packet({ type: PacketType.DISCONNECT });
      }
      this.destroy();
      if (this.connected) {
        this.onclose("io client disconnect");
      }
      return this;
    }
    /**
     * Alias for {@link disconnect()}.
     *
     * @return self
     */
    close() {
      return this.disconnect();
    }
    /**
     * Sets the compress flag.
     *
     * @example
     * socket.compress(false).emit("hello");
     *
     * @param compress - if `true`, compresses the sending data
     * @return self
     */
    compress(compress) {
      this.flags.compress = compress;
      return this;
    }
    /**
     * Sets a modifier for a subsequent event emission that the event message will be dropped when this socket is not
     * ready to send messages.
     *
     * @example
     * socket.volatile.emit("hello"); // the server may or may not receive it
     *
     * @returns self
     */
    get volatile() {
      this.flags.volatile = true;
      return this;
    }
    /**
     * Sets a modifier for a subsequent event emission that the callback will be called with an error when the
     * given number of milliseconds have elapsed without an acknowledgement from the server:
     *
     * @example
     * socket.timeout(5000).emit("my-event", (err) => {
     *   if (err) {
     *     // the server did not acknowledge the event in the given delay
     *   }
     * });
     *
     * @returns self
     */
    timeout(timeout) {
      this.flags.timeout = timeout;
      return this;
    }
    /**
     * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
     * callback.
     *
     * @example
     * socket.onAny((event, ...args) => {
     *   console.log(`got ${event}`);
     * });
     *
     * @param listener
     */
    onAny(listener) {
      this._anyListeners = this._anyListeners || [];
      this._anyListeners.push(listener);
      return this;
    }
    /**
     * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
     * callback. The listener is added to the beginning of the listeners array.
     *
     * @example
     * socket.prependAny((event, ...args) => {
     *   console.log(`got event ${event}`);
     * });
     *
     * @param listener
     */
    prependAny(listener) {
      this._anyListeners = this._anyListeners || [];
      this._anyListeners.unshift(listener);
      return this;
    }
    /**
     * Removes the listener that will be fired when any event is emitted.
     *
     * @example
     * const catchAllListener = (event, ...args) => {
     *   console.log(`got event ${event}`);
     * }
     *
     * socket.onAny(catchAllListener);
     *
     * // remove a specific listener
     * socket.offAny(catchAllListener);
     *
     * // or remove all listeners
     * socket.offAny();
     *
     * @param listener
     */
    offAny(listener) {
      if (!this._anyListeners) {
        return this;
      }
      if (listener) {
        const listeners = this._anyListeners;
        for (let i = 0; i < listeners.length; i++) {
          if (listener === listeners[i]) {
            listeners.splice(i, 1);
            return this;
          }
        }
      } else {
        this._anyListeners = [];
      }
      return this;
    }
    /**
     * Returns an array of listeners that are listening for any event that is specified. This array can be manipulated,
     * e.g. to remove listeners.
     */
    listenersAny() {
      return this._anyListeners || [];
    }
    /**
     * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
     * callback.
     *
     * Note: acknowledgements sent to the server are not included.
     *
     * @example
     * socket.onAnyOutgoing((event, ...args) => {
     *   console.log(`sent event ${event}`);
     * });
     *
     * @param listener
     */
    onAnyOutgoing(listener) {
      this._anyOutgoingListeners = this._anyOutgoingListeners || [];
      this._anyOutgoingListeners.push(listener);
      return this;
    }
    /**
     * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
     * callback. The listener is added to the beginning of the listeners array.
     *
     * Note: acknowledgements sent to the server are not included.
     *
     * @example
     * socket.prependAnyOutgoing((event, ...args) => {
     *   console.log(`sent event ${event}`);
     * });
     *
     * @param listener
     */
    prependAnyOutgoing(listener) {
      this._anyOutgoingListeners = this._anyOutgoingListeners || [];
      this._anyOutgoingListeners.unshift(listener);
      return this;
    }
    /**
     * Removes the listener that will be fired when any event is emitted.
     *
     * @example
     * const catchAllListener = (event, ...args) => {
     *   console.log(`sent event ${event}`);
     * }
     *
     * socket.onAnyOutgoing(catchAllListener);
     *
     * // remove a specific listener
     * socket.offAnyOutgoing(catchAllListener);
     *
     * // or remove all listeners
     * socket.offAnyOutgoing();
     *
     * @param [listener] - the catch-all listener (optional)
     */
    offAnyOutgoing(listener) {
      if (!this._anyOutgoingListeners) {
        return this;
      }
      if (listener) {
        const listeners = this._anyOutgoingListeners;
        for (let i = 0; i < listeners.length; i++) {
          if (listener === listeners[i]) {
            listeners.splice(i, 1);
            return this;
          }
        }
      } else {
        this._anyOutgoingListeners = [];
      }
      return this;
    }
    /**
     * Returns an array of listeners that are listening for any event that is specified. This array can be manipulated,
     * e.g. to remove listeners.
     */
    listenersAnyOutgoing() {
      return this._anyOutgoingListeners || [];
    }
    /**
     * Notify the listeners for each packet sent
     *
     * @param packet
     *
     * @private
     */
    notifyOutgoingListeners(packet) {
      if (this._anyOutgoingListeners && this._anyOutgoingListeners.length) {
        const listeners = this._anyOutgoingListeners.slice();
        for (const listener of listeners) {
          listener.apply(this, packet.data);
        }
      }
    }
  };

  // node_modules/socket.io-client/build/esm/contrib/backo2.js
  function Backoff(opts) {
    opts = opts || {};
    this.ms = opts.min || 100;
    this.max = opts.max || 1e4;
    this.factor = opts.factor || 2;
    this.jitter = opts.jitter > 0 && opts.jitter <= 1 ? opts.jitter : 0;
    this.attempts = 0;
  }
  Backoff.prototype.duration = function() {
    var ms = this.ms * Math.pow(this.factor, this.attempts++);
    if (this.jitter) {
      var rand = Math.random();
      var deviation = Math.floor(rand * this.jitter * ms);
      ms = (Math.floor(rand * 10) & 1) == 0 ? ms - deviation : ms + deviation;
    }
    return Math.min(ms, this.max) | 0;
  };
  Backoff.prototype.reset = function() {
    this.attempts = 0;
  };
  Backoff.prototype.setMin = function(min) {
    this.ms = min;
  };
  Backoff.prototype.setMax = function(max) {
    this.max = max;
  };
  Backoff.prototype.setJitter = function(jitter) {
    this.jitter = jitter;
  };

  // node_modules/socket.io-client/build/esm/manager.js
  var Manager = class extends Emitter {
    constructor(uri, opts) {
      var _a;
      super();
      this.nsps = {};
      this.subs = [];
      if (uri && "object" === typeof uri) {
        opts = uri;
        uri = void 0;
      }
      opts = opts || {};
      opts.path = opts.path || "/socket.io";
      this.opts = opts;
      installTimerFunctions(this, opts);
      this.reconnection(opts.reconnection !== false);
      this.reconnectionAttempts(opts.reconnectionAttempts || Infinity);
      this.reconnectionDelay(opts.reconnectionDelay || 1e3);
      this.reconnectionDelayMax(opts.reconnectionDelayMax || 5e3);
      this.randomizationFactor((_a = opts.randomizationFactor) !== null && _a !== void 0 ? _a : 0.5);
      this.backoff = new Backoff({
        min: this.reconnectionDelay(),
        max: this.reconnectionDelayMax(),
        jitter: this.randomizationFactor()
      });
      this.timeout(null == opts.timeout ? 2e4 : opts.timeout);
      this._readyState = "closed";
      this.uri = uri;
      const _parser = opts.parser || esm_exports;
      this.encoder = new _parser.Encoder();
      this.decoder = new _parser.Decoder();
      this._autoConnect = opts.autoConnect !== false;
      if (this._autoConnect)
        this.open();
    }
    reconnection(v) {
      if (!arguments.length)
        return this._reconnection;
      this._reconnection = !!v;
      if (!v) {
        this.skipReconnect = true;
      }
      return this;
    }
    reconnectionAttempts(v) {
      if (v === void 0)
        return this._reconnectionAttempts;
      this._reconnectionAttempts = v;
      return this;
    }
    reconnectionDelay(v) {
      var _a;
      if (v === void 0)
        return this._reconnectionDelay;
      this._reconnectionDelay = v;
      (_a = this.backoff) === null || _a === void 0 ? void 0 : _a.setMin(v);
      return this;
    }
    randomizationFactor(v) {
      var _a;
      if (v === void 0)
        return this._randomizationFactor;
      this._randomizationFactor = v;
      (_a = this.backoff) === null || _a === void 0 ? void 0 : _a.setJitter(v);
      return this;
    }
    reconnectionDelayMax(v) {
      var _a;
      if (v === void 0)
        return this._reconnectionDelayMax;
      this._reconnectionDelayMax = v;
      (_a = this.backoff) === null || _a === void 0 ? void 0 : _a.setMax(v);
      return this;
    }
    timeout(v) {
      if (!arguments.length)
        return this._timeout;
      this._timeout = v;
      return this;
    }
    /**
     * Starts trying to reconnect if reconnection is enabled and we have not
     * started reconnecting yet
     *
     * @private
     */
    maybeReconnectOnOpen() {
      if (!this._reconnecting && this._reconnection && this.backoff.attempts === 0) {
        this.reconnect();
      }
    }
    /**
     * Sets the current transport `socket`.
     *
     * @param {Function} fn - optional, callback
     * @return self
     * @public
     */
    open(fn) {
      if (~this._readyState.indexOf("open"))
        return this;
      this.engine = new Socket(this.uri, this.opts);
      const socket = this.engine;
      const self2 = this;
      this._readyState = "opening";
      this.skipReconnect = false;
      const openSubDestroy = on(socket, "open", function() {
        self2.onopen();
        fn && fn();
      });
      const onError = (err) => {
        this.cleanup();
        this._readyState = "closed";
        this.emitReserved("error", err);
        if (fn) {
          fn(err);
        } else {
          this.maybeReconnectOnOpen();
        }
      };
      const errorSub = on(socket, "error", onError);
      if (false !== this._timeout) {
        const timeout = this._timeout;
        const timer = this.setTimeoutFn(() => {
          openSubDestroy();
          onError(new Error("timeout"));
          socket.close();
        }, timeout);
        if (this.opts.autoUnref) {
          timer.unref();
        }
        this.subs.push(() => {
          this.clearTimeoutFn(timer);
        });
      }
      this.subs.push(openSubDestroy);
      this.subs.push(errorSub);
      return this;
    }
    /**
     * Alias for open()
     *
     * @return self
     * @public
     */
    connect(fn) {
      return this.open(fn);
    }
    /**
     * Called upon transport open.
     *
     * @private
     */
    onopen() {
      this.cleanup();
      this._readyState = "open";
      this.emitReserved("open");
      const socket = this.engine;
      this.subs.push(
        on(socket, "ping", this.onping.bind(this)),
        on(socket, "data", this.ondata.bind(this)),
        on(socket, "error", this.onerror.bind(this)),
        on(socket, "close", this.onclose.bind(this)),
        // @ts-ignore
        on(this.decoder, "decoded", this.ondecoded.bind(this))
      );
    }
    /**
     * Called upon a ping.
     *
     * @private
     */
    onping() {
      this.emitReserved("ping");
    }
    /**
     * Called with data.
     *
     * @private
     */
    ondata(data) {
      try {
        this.decoder.add(data);
      } catch (e) {
        this.onclose("parse error", e);
      }
    }
    /**
     * Called when parser fully decodes a packet.
     *
     * @private
     */
    ondecoded(packet) {
      nextTick(() => {
        this.emitReserved("packet", packet);
      }, this.setTimeoutFn);
    }
    /**
     * Called upon socket error.
     *
     * @private
     */
    onerror(err) {
      this.emitReserved("error", err);
    }
    /**
     * Creates a new socket for the given `nsp`.
     *
     * @return {Socket}
     * @public
     */
    socket(nsp, opts) {
      let socket = this.nsps[nsp];
      if (!socket) {
        socket = new Socket2(this, nsp, opts);
        this.nsps[nsp] = socket;
      } else if (this._autoConnect && !socket.active) {
        socket.connect();
      }
      return socket;
    }
    /**
     * Called upon a socket close.
     *
     * @param socket
     * @private
     */
    _destroy(socket) {
      const nsps = Object.keys(this.nsps);
      for (const nsp of nsps) {
        const socket2 = this.nsps[nsp];
        if (socket2.active) {
          return;
        }
      }
      this._close();
    }
    /**
     * Writes a packet.
     *
     * @param packet
     * @private
     */
    _packet(packet) {
      const encodedPackets = this.encoder.encode(packet);
      for (let i = 0; i < encodedPackets.length; i++) {
        this.engine.write(encodedPackets[i], packet.options);
      }
    }
    /**
     * Clean up transport subscriptions and packet buffer.
     *
     * @private
     */
    cleanup() {
      this.subs.forEach((subDestroy) => subDestroy());
      this.subs.length = 0;
      this.decoder.destroy();
    }
    /**
     * Close the current socket.
     *
     * @private
     */
    _close() {
      this.skipReconnect = true;
      this._reconnecting = false;
      this.onclose("forced close");
    }
    /**
     * Alias for close()
     *
     * @private
     */
    disconnect() {
      return this._close();
    }
    /**
     * Called when:
     *
     * - the low-level engine is closed
     * - the parser encountered a badly formatted packet
     * - all sockets are disconnected
     *
     * @private
     */
    onclose(reason, description) {
      var _a;
      this.cleanup();
      (_a = this.engine) === null || _a === void 0 ? void 0 : _a.close();
      this.backoff.reset();
      this._readyState = "closed";
      this.emitReserved("close", reason, description);
      if (this._reconnection && !this.skipReconnect) {
        this.reconnect();
      }
    }
    /**
     * Attempt a reconnection.
     *
     * @private
     */
    reconnect() {
      if (this._reconnecting || this.skipReconnect)
        return this;
      const self2 = this;
      if (this.backoff.attempts >= this._reconnectionAttempts) {
        this.backoff.reset();
        this.emitReserved("reconnect_failed");
        this._reconnecting = false;
      } else {
        const delay = this.backoff.duration();
        this._reconnecting = true;
        const timer = this.setTimeoutFn(() => {
          if (self2.skipReconnect)
            return;
          this.emitReserved("reconnect_attempt", self2.backoff.attempts);
          if (self2.skipReconnect)
            return;
          self2.open((err) => {
            if (err) {
              self2._reconnecting = false;
              self2.reconnect();
              this.emitReserved("reconnect_error", err);
            } else {
              self2.onreconnect();
            }
          });
        }, delay);
        if (this.opts.autoUnref) {
          timer.unref();
        }
        this.subs.push(() => {
          this.clearTimeoutFn(timer);
        });
      }
    }
    /**
     * Called upon successful reconnect.
     *
     * @private
     */
    onreconnect() {
      const attempt2 = this.backoff.attempts;
      this._reconnecting = false;
      this.backoff.reset();
      this.emitReserved("reconnect", attempt2);
    }
  };

  // node_modules/socket.io-client/build/esm/index.js
  var cache = {};
  function lookup2(uri, opts) {
    if (typeof uri === "object") {
      opts = uri;
      uri = void 0;
    }
    opts = opts || {};
    const parsed = url(uri, opts.path || "/socket.io");
    const source = parsed.source;
    const id = parsed.id;
    const path = parsed.path;
    const sameNamespace = cache[id] && path in cache[id]["nsps"];
    const newConnection = opts.forceNew || opts["force new connection"] || false === opts.multiplex || sameNamespace;
    let io;
    if (newConnection) {
      io = new Manager(source, opts);
    } else {
      if (!cache[id]) {
        cache[id] = new Manager(source, opts);
      }
      io = cache[id];
    }
    if (parsed.query && !opts.query) {
      opts.query = parsed.queryKey;
    }
    return io.socket(parsed.path, opts);
  }
  Object.assign(lookup2, {
    Manager,
    Socket: Socket2,
    io: lookup2,
    connect: lookup2
  });

  // client/js/online/connection.js
  var OnlineError = class extends Error {
    /** @param {string} code @param {string} message @param {any} [extra] */
    constructor(code, message, extra) {
      super(message);
      this.code = code;
      this.extra = extra;
    }
  };
  var PING_EVERY = 4e3;
  var Online = class {
    /** @param {import('../state/app.js').App} app */
    constructor(app) {
      this.app = app;
      this.saved = { token: null, code: null, ...app.storage.get("online", {}) };
      this.status = "idle";
      this.player = { id: "", name: "", avatar: "" };
      this.room = null;
      this.chat = [];
      this.unread = 0;
      this.chatOpen = false;
      this.game = null;
      this.record = null;
      this.address = { url: null, lan: [] };
      this.latency = null;
      this.hushed = /* @__PURE__ */ new Set();
      this.lostAt = 0;
      this.listeners = /* @__PURE__ */ new Map();
      this.socket = null;
    }
    /** @param {string} event @param {Function} fn */
    on(event, fn) {
      if (!this.listeners.has(event)) this.listeners.set(event, /* @__PURE__ */ new Set());
      this.listeners.get(event).add(fn);
      return () => this.listeners.get(event).delete(fn);
    }
    emit(event, payload) {
      for (const fn of [...this.listeners.get(event) || []]) fn(payload);
    }
    save(patch) {
      Object.assign(this.saved, patch);
      this.app.storage.set("online", this.saved);
    }
    get isHost() {
      return Boolean(this.room) && this.room.hostId === this.player.id;
    }
    /** Estava em uma sala quando a página foi fechada ou recarregada. */
    get wasInRoom() {
      return Boolean(this.saved.token && this.saved.code);
    }
    /** @param {Status} status */
    setStatus(status) {
      if (this.status === status) return;
      if (status === "offline") this.lostAt = Date.now();
      this.status = status;
      this.emit("status", status);
    }
    // ------------------------------------------------ conexão
    /** Conecta ao servidor que entregou esta página, seja qual for o endereço do momento. */
    open() {
      if (this.socket) {
        if (this.status === "replaced" || !this.socket.active) this.socket.connect();
        if (this.status === "replaced") this.setStatus("connecting");
        return;
      }
      this.setStatus("connecting");
      const socket = this.socket = lookup2({
        transports: ["websocket", "polling"],
        tryAllTransports: true,
        auth: (done) => done({ token: this.saved.token }),
        reconnectionDelay: 600,
        reconnectionDelayMax: 4e3,
        timeout: 9e3
      });
      socket.on("disconnect", (reason) => {
        this.latency = null;
        if (this.status === "replaced") return;
        this.setStatus("offline");
        if (reason === "io server disconnect") this.retryLater();
      });
      socket.on("connect_error", () => {
        if (this.status !== "replaced") this.setStatus("offline");
        if (!socket.active) this.retryLater();
      });
      socket.on(PUSH.replaced, () => this.setStatus("replaced"));
      socket.on(PUSH.session, (data) => this.greet(data));
      socket.on(PUSH.address, ({ url: url2 }) => {
        this.address.url = url2;
        this.emit("address");
      });
      socket.on(PUSH.room, (room) => this.setRoom(room));
      socket.on(PUSH.latency, (all) => {
        for (const m of this.room?.members ?? []) if (m.id in all) m.latency = all[m.id];
        this.emit("latency");
      });
      socket.on(PUSH.closed, (info) => {
        this.forgetRoom();
        this.emit("closed", info);
      });
      socket.on(PUSH.update, (update) => this.setGame(update));
      socket.on(PUSH.finish, (record) => {
        this.record = record;
        this.game = null;
        this.emit("finish", record);
      });
      socket.on(PUSH.chat, (message) => this.hear(message));
      socket.on(PUSH.claim, (claim) => this.emit("claim", claim));
      socket.on(PUSH.error, (problem) => this.emit("problem", problem));
      this.pinger = setInterval(() => this.measure(), PING_EVERY);
    }
    retryLater() {
      clearTimeout(this.retry);
      this.retry = setTimeout(() => {
        if (this.status === "offline") this.socket.connect();
      }, 2500);
    }
    /** Tenta agora, sem esperar o próximo intervalo. */
    retryNow() {
      if (!this.socket || this.socket.connected) return;
      this.socket.disconnect().connect();
    }
    greet(data) {
      if (data.token) this.save({ token: data.token });
      this.player = data.player;
      this.address = data.address;
      this.chat = data.chat;
      const had = this.room ?? this.wasInRoom;
      this.game = data.game ? { ...data.game, at: performance.now() } : null;
      if (data.room) this.setRoom(data.room);
      else this.forgetRoom();
      this.setStatus("online");
      this.emit("session", { lostRoom: Boolean(had) && !data.room });
      if (this.game) this.emit("game", this.game);
      this.emit("chat");
      this.measure();
    }
    setRoom(room) {
      const now = performance.now();
      for (const m of room.members) m.until = m.reserveLeft === null ? null : now + m.reserveLeft;
      this.room = room;
      if (this.saved.code !== room.code) this.save({ code: room.code });
      this.emit("room", room);
    }
    forgetRoom() {
      this.room = null;
      this.game = null;
      this.chat = [];
      this.unread = 0;
      this.hushed.clear();
      if (this.saved.code) this.save({ code: null });
    }
    setGame(update) {
      update.at = performance.now();
      this.game = { ...update, events: void 0 };
      this.emit("game", update);
    }
    hear(message) {
      this.chat.push(message);
      if (this.chat.length > 200) this.chat.shift();
      if (message.kind === "person" && message.from !== this.player.id && !this.chatOpen && !this.hushed.has(message.from)) this.unread++;
      this.emit("chat", message);
    }
    async measure() {
      if (!this.socket?.connected) return;
      const start = performance.now();
      try {
        await this.request(CALL.ping, { last: this.latency }, { timeout: 6e3 });
      } catch {
        return;
      }
      this.latency = Math.round(performance.now() - start);
      this.emit("latency");
    }
    /**
     * Envia um pedido e espera a resposta. Com `tries` maior que 1, repete quando a resposta se perde;
     * só para pedidos que o servidor reconhece como repetidos.
     * @param {string} event @param {object} [payload] @param {{ tries?: number, timeout?: number }} [o] @returns {Promise<any>}
     */
    async request(event, payload = {}, { tries = 1, timeout = 8e3 } = {}) {
      for (let i = 1; ; i++) {
        if (!this.socket?.connected) throw new OnlineError("OFFLINE", "Sem conexão com o servidor. Aguarde a reconexão.");
        let reply;
        try {
          reply = await this.socket.timeout(timeout).emitWithAck(event, payload);
        } catch {
          if (i < tries) continue;
          throw new OnlineError("TIMEOUT", "O servidor demorou a responder. Tente de novo.");
        }
        if (reply.ok) return reply.data;
        throw new OnlineError(reply.code, reply.message, reply.extra);
      }
    }
    // ------------------------------------------------ pedidos compostos
    /** @param {{ name: string, avatar: string }} profile */
    async identify({ name, avatar: avatar2 }) {
      if (this.player.name === name && this.player.avatar === avatar2) return;
      this.player = await this.request(CALL.profile, { name, avatar: avatar2 });
    }
    enter({ room, chat, game }) {
      this.chat = chat;
      this.unread = 0;
      this.record = null;
      if (game && !this.game) this.game = { ...game, at: performance.now() };
      this.setRoom(room);
      this.emit("chat");
    }
    async create(options) {
      this.enter(await this.request(CALL.create, options));
    }
    async join(code, password) {
      this.enter(await this.request(CALL.join, { code, password }));
    }
    async leave() {
      await this.request(CALL.leave);
      this.forgetRoom();
      this.emit("left");
    }
    // ------------------------------------------------ convite
    /** O navegador está no computador do servidor ou na mesma rede, e não no endereço público. */
    get isLocal() {
      return /^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
    }
    /** Endereço que os amigos conseguem abrir. */
    get inviteBase() {
      return this.isLocal ? this.address.url || this.address.lan[0] || location.origin : location.origin;
    }
    get inviteUrl() {
      return `${this.inviteBase}/?sala=${this.room?.code ?? ""}`;
    }
    /** Alcance do convite: internet, mesma rede ou só este computador. */
    get reach() {
      return !this.isLocal || this.address.url ? "internet" : this.address.lan.length || location.hostname !== "localhost" ? "rede" : "aqui";
    }
  };

  // client/js/storage/storage.js
  var PREFIX = "veludo.";
  var FORMAT = 1;
  var PRIVATE = ["online"];
  var LocalStorage = class {
    /** @param {Storage|null} [backend] */
    constructor(backend = detect()) {
      this.backend = backend;
      this.memory = /* @__PURE__ */ new Map();
      this.persistent = backend !== null;
      this.onProblem = () => {
      };
      this.onQuota = () => false;
    }
    /** @template T @param {string} key @param {T} fallback @returns {T} */
    get(key, fallback) {
      let text2 = null;
      try {
        text2 = this.backend ? this.backend.getItem(PREFIX + key) : this.memory.get(key) ?? null;
      } catch {
        this.degrade();
      }
      if (text2 === null) return fallback;
      try {
        const parsed = JSON.parse(text2);
        if (parsed?.format !== FORMAT) throw new Error("formato desconhecido");
        return parsed.data;
      } catch {
        this.write(`${key}.corrompido`, text2);
        this.onProblem("Um registro salvo estava danificado e foi reiniciado. Uma cópia foi preservada.");
        return fallback;
      }
    }
    /** @param {string} key @param {unknown} data */
    set(key, data) {
      return this.write(key, JSON.stringify({ format: FORMAT, data }));
    }
    /** @param {string} key @param {string} text */
    write(key, text2) {
      if (!this.backend) {
        this.memory.set(key, text2);
        return false;
      }
      try {
        this.backend.setItem(PREFIX + key, text2);
        return true;
      } catch (error) {
        const full = error instanceof DOMException && /quota/i.test(error.name + error.message);
        if (full && this.onQuota()) {
          try {
            this.backend.setItem(PREFIX + key, text2);
            return true;
          } catch {
          }
        }
        if (full) this.onProblem("O espaço de armazenamento acabou. Exporte seus dados e limpe o histórico.");
        else {
          this.degrade();
          this.memory.set(key, text2);
        }
        return false;
      }
    }
    /** @param {string} key */
    remove(key) {
      this.memory.delete(key);
      try {
        this.backend?.removeItem(PREFIX + key);
      } catch {
        this.degrade();
      }
    }
    keys() {
      if (!this.backend) return [...this.memory.keys()];
      const out = [];
      for (let i = 0; i < this.backend.length; i++) {
        const k2 = this.backend.key(i);
        if (k2?.startsWith(PREFIX)) out.push(k2.slice(PREFIX.length));
      }
      return out;
    }
    degrade() {
      if (!this.backend) return;
      this.backend = null;
      this.persistent = false;
      this.onProblem("O navegador bloqueou o armazenamento. O progresso vale só até fechar esta página.");
    }
    /** Cópia de segurança em texto. */
    exportAll() {
      const data = {};
      for (const key of this.keys()) if (!key.endsWith(".corrompido") && !PRIVATE.includes(key)) data[key] = this.get(key, null);
      return JSON.stringify({ app: "veludo-poker", format: FORMAT, data });
    }
    /** @param {string} text */
    importAll(text2) {
      let parsed;
      try {
        parsed = JSON.parse(text2);
      } catch {
        throw new Error("O texto não é uma cópia válida do Veludo.");
      }
      if (parsed?.app !== "veludo-poker" || parsed.format !== FORMAT || !parsed.data || typeof parsed.data !== "object") {
        throw new Error("O texto não é uma cópia válida do Veludo.");
      }
      for (const key of this.keys()) if (!PRIVATE.includes(key)) this.remove(key);
      for (const [key, value2] of Object.entries(parsed.data)) if (!PRIVATE.includes(key)) this.set(key, value2);
    }
    clear() {
      for (const key of this.keys()) this.remove(key);
    }
  };
  function detect() {
    try {
      const s2 = globalThis.localStorage;
      if (!s2) return null;
      s2.setItem(`${PREFIX}teste`, "1");
      s2.removeItem(`${PREFIX}teste`);
      return s2;
    } catch {
      return null;
    }
  }

  // shared/ai/preflopTable.js
  var PREFLOP_PERCENTILE = Float32Array.from([
    0.3341,
    0.9955,
    0.9683,
    0.9593,
    0.9774,
    0.9864,
    0.9502,
    0.9231,
    0.8688,
    0.8145,
    0.721,
    0.5943,
    0.356,
    0.7783,
    0.2511,
    0.914,
    0.8869,
    0.905,
    0.9321,
    0.9412,
    0.8959,
    0.8416,
    0.7722,
    0.6878,
    0.552,
    0.3122,
    0.7451,
    0.6576,
    0.1742,
    0.7964,
    0.8326,
    0.8597,
    0.8507,
    0.8778,
    0.8235,
    0.73,
    0.6275,
    0.5098,
    0.2941,
    0.7149,
    0.6184,
    0.4947,
    0.1244,
    0.7391,
    0.7511,
    0.7632,
    0.7873,
    0.8054,
    0.7059,
    0.6094,
    0.4706,
    0.2443,
    0.7572,
    0.6516,
    0.5189,
    0.4434,
    0.0867,
    0.6365,
    0.6697,
    0.6787,
    0.6968,
    0.6456,
    0.5611,
    0.4314,
    0.276,
    0.7813,
    0.6606,
    0.5882,
    0.4766,
    0.3922,
    0.0671,
    0.5339,
    0.5822,
    0.5732,
    0.543,
    0.5249,
    0.4042,
    0.2172,
    0.7119,
    0.6637,
    0.6003,
    0.4917,
    0.4133,
    0.3243,
    0.0475,
    0.4827,
    0.4615,
    0.4525,
    0.4223,
    0.3831,
    0.184,
    0.6546,
    0.6214,
    0.6154,
    0.4977,
    0.4103,
    0.3303,
    0.2549,
    0.0279,
    0.3741,
    0.365,
    0.3439,
    0.2851,
    0.1523,
    0.6033,
    0.5671,
    0.5038,
    0.5008,
    0.4163,
    0.3213,
    0.2579,
    0.2081,
    0.0204,
    0.264,
    0.2293,
    0.1674,
    0.0965,
    0.5158,
    0.4887,
    0.4465,
    0.4374,
    0.3982,
    0.3273,
    0.2383,
    0.1931,
    0.1433,
    0.0158,
    0.1991,
    0.1373,
    0.0739,
    0.4404,
    0.3952,
    0.3891,
    0.3499,
    0.3183,
    0.3032,
    0.2353,
    0.178,
    0.1207,
    0.1056,
    0.0113,
    0.1116,
    0.0573,
    0.3379,
    0.3062,
    0.3002,
    0.27,
    0.2232,
    0.2112,
    0.2051,
    0.1463,
    0.0905,
    0.0799,
    0.0633,
    68e-4,
    0.0407,
    0.19,
    0.1614,
    0.1584,
    0.1282,
    0.1312,
    0.1176,
    0.1026,
    0.083,
    0.0513,
    0.0347,
    0.0317,
    0.0241,
    23e-4
  ]);
  var PREFLOP_EQUITY = Float32Array.from([
    0.5021,
    0.3191,
    0.3365,
    0.3426,
    0.345,
    0.3444,
    0.3703,
    0.3914,
    0.4219,
    0.4434,
    0.4762,
    0.5057,
    0.5446,
    0.3558,
    0.5341,
    0.3508,
    0.365,
    0.3665,
    0.3687,
    0.3753,
    0.3974,
    0.4209,
    0.4513,
    0.4801,
    0.5165,
    0.5558,
    0.3675,
    0.3854,
    0.575,
    0.3815,
    0.3811,
    0.3821,
    0.3989,
    0.4064,
    0.435,
    0.4626,
    0.49,
    0.5212,
    0.5687,
    0.3798,
    0.3997,
    0.4136,
    0.6021,
    0.398,
    0.4089,
    0.4154,
    0.4263,
    0.4455,
    0.4696,
    0.4976,
    0.5364,
    0.5749,
    0.3775,
    0.3934,
    0.4171,
    0.4335,
    0.6373,
    0.4237,
    0.4327,
    0.4417,
    0.4654,
    0.4802,
    0.5101,
    0.5434,
    0.5784,
    0.3832,
    0.3991,
    0.4197,
    0.439,
    0.4568,
    0.6623,
    0.4544,
    0.4622,
    0.4764,
    0.4995,
    0.5209,
    0.5526,
    0.5875,
    0.4037,
    0.411,
    0.4272,
    0.4462,
    0.4634,
    0.4777,
    0.6953,
    0.4796,
    0.4983,
    0.5133,
    0.533,
    0.5598,
    0.6032,
    0.4237,
    0.4273,
    0.4361,
    0.4618,
    0.4754,
    0.4904,
    0.5029,
    0.72,
    0.5161,
    0.5308,
    0.5542,
    0.5783,
    0.6035,
    0.4504,
    0.457,
    0.4666,
    0.4701,
    0.4884,
    0.5045,
    0.522,
    0.5395,
    0.7537,
    0.5491,
    0.5734,
    0.5971,
    0.6285,
    0.4693,
    0.4823,
    0.4909,
    0.4989,
    0.5067,
    0.5256,
    0.5349,
    0.5587,
    0.5703,
    0.7705,
    0.5804,
    0.6033,
    0.6381,
    0.4996,
    0.5112,
    0.5162,
    0.5279,
    0.5376,
    0.5424,
    0.5592,
    0.5782,
    0.5946,
    0.6042,
    0.8013,
    0.6166,
    0.6443,
    0.531,
    0.5381,
    0.5474,
    0.5625,
    0.5661,
    0.5727,
    0.586,
    0.6002,
    0.618,
    0.6257,
    0.6377,
    0.8236,
    0.6511,
    0.5737,
    0.5802,
    0.5889,
    0.5987,
    0.5995,
    0.6108,
    0.6197,
    0.6274,
    0.6431,
    0.6559,
    0.6632,
    0.6674,
    0.8497
  ]);

  // shared/ai/combos.js
  var COMBOS = 1326;
  var FIRST = new Uint8Array(COMBOS);
  var SECOND = new Uint8Array(COMBOS);
  var PERCENTILE = new Float32Array(COMBOS);
  var k = 0;
  for (let a = 0; a < 52; a++) {
    for (let b = a + 1; b < 52; b++, k++) {
      FIRST[k] = a;
      SECOND[k] = b;
      PERCENTILE[k] = PREFLOP_PERCENTILE[classIndex(a, b)];
    }
  }
  function comboIndex(a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return lo * (103 - lo) / 2 + (hi - lo - 1);
  }
  function suitMasks(cards) {
    const m = [0, 0, 0, 0];
    for (let i = 0; i < cards.length; i++) m[cards[i] & 3] |= 1 << (cards[i] >> 2);
    return m;
  }
  function straightOuts(all, board) {
    let outs = 0;
    for (let r = 0; r < 13; r++) {
      const bit = 1 << r;
      if (all & bit) continue;
      if (hasStraight(all | bit) && !hasStraight(board | bit)) outs++;
    }
    return outs;
  }
  function hasStraight(mask) {
    const low = mask << 1 | mask >> 12;
    return (low & low >> 1 & low >> 2 & low >> 3 & low >> 4) !== 0;
  }
  function drawInfo(hole, board) {
    if (board.length < 3 || board.length > 4) return { flush: false, straight: 0, outs: 0 };
    const h2 = suitMasks(hole), b = suitMasks(board);
    const count = (x) => {
      let n = 0;
      while (x) {
        x &= x - 1;
        n++;
      }
      return n;
    };
    let flush = false, made = false;
    for (let s2 = 0; s2 < 4; s2++) {
      const total = count(h2[s2]) + count(b[s2]);
      if (total === 4 && h2[s2]) flush = true;
      if (total >= 5) made = true;
    }
    const allH = h2[0] | h2[1] | h2[2] | h2[3], allB = b[0] | b[1] | b[2] | b[3];
    const straight = made || hasStraight(allH | allB) ? 0 : straightOuts(allH | allB, allB);
    return { flush, straight, outs: (flush ? 9 : 0) + (straight ? straight * (flush ? 3 : 4) : 0) };
  }
  var cache2 = /* @__PURE__ */ new Map();
  function boardStrength(board) {
    const key = board.join();
    let strength = cache2.get(key);
    if (!strength) {
      strength = computeStrength(board);
      if (cache2.size > 24) cache2.delete(cache2.keys().next().value);
      cache2.set(key, strength);
    }
    return strength;
  }
  var sortKeys = new Float64Array(COMBOS);
  var rankPairOuts = new Uint8Array(169);
  function computeStrength(board) {
    const m = suitMasks(board);
    const dead = new Uint8Array(52);
    for (const c of board) dead[c] = 1;
    let n = 0;
    for (let i = 0; i < COMBOS; i++) {
      const a = FIRST[i], b = SECOND[i];
      if (dead[a] || dead[b]) continue;
      let m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
      const x = 1 << (a >> 2), y = 1 << (b >> 2);
      switch (a & 3) {
        case 0:
          m0 |= x;
          break;
        case 1:
          m1 |= x;
          break;
        case 2:
          m2 |= x;
          break;
        default:
          m3 |= x;
      }
      switch (b & 3) {
        case 0:
          m0 |= y;
          break;
        case 1:
          m1 |= y;
          break;
        case 2:
          m2 |= y;
          break;
        default:
          m3 |= y;
      }
      sortKeys[n++] = evaluateMasks(m0, m1, m2, m3) * 2048 + i;
    }
    const sorted = sortKeys.subarray(0, n).sort();
    const strength = new Float32Array(COMBOS).fill(-1);
    for (let i = 0; i < n; ) {
      const score2 = Math.floor(sorted[i] / 2048);
      let j = i;
      while (j < n && Math.floor(sorted[j] / 2048) === score2) j++;
      const p = (i + j - 1) / 2 / (n - 1);
      for (let q = i; q < j; q++) strength[sorted[q] - score2 * 2048] = p;
      i = j;
    }
    if (board.length < 5) addDraws(strength, m, dead, board.length === 3 ? 1 : 0.5);
    return strength;
  }
  function addDraws(strength, m, dead, street) {
    const all = m[0] | m[1] | m[2] | m[3];
    for (let r = 0; r < 13; r++) for (let q = r; q < 13; q++) {
      const mask = all | 1 << r | 1 << q;
      rankPairOuts[r * 13 + q] = hasStraight(mask) ? 0 : straightOuts(mask, all);
    }
    const count = m.map((x) => {
      let c = 0;
      while (x) {
        x &= x - 1;
        c++;
      }
      return c;
    });
    for (let i = 0; i < COMBOS; i++) {
      if (strength[i] < 0) continue;
      const a = FIRST[i], b = SECOND[i], sa = a & 3, sb = b & 3;
      const ca = count[sa] + (sa === sb ? 2 : 1), cb = count[sb] + (sa === sb ? 2 : 1);
      if (ca >= 5 || cb >= 5) continue;
      const flush = ca === 4 || cb === 4;
      const lo = Math.min(a >> 2, b >> 2), hi = Math.max(a >> 2, b >> 2);
      const straight = rankPairOuts[lo * 13 + hi];
      const outs = (flush ? 9 : 0) + straight * (flush ? 3 : 4);
      if (outs) strength[i] += (1 - strength[i]) * Math.min(0.62, outs * 0.04) * street;
    }
  }

  // shared/ai/opponentModel.js
  var emptyModel = () => ({
    hands: 0,
    vpip: 0,
    pfr: 0,
    expVpip: 0,
    expPfr: 0,
    threeBetChance: 0,
    threeBet: 0,
    aggressive: 0,
    passive: 0,
    facedBet: 0,
    foldedToBet: 0,
    betChance: 0,
    betMade: 0,
    raisedBet: 0,
    facedRaisePre: 0,
    foldedPre: 0,
    sawFlop: 0,
    showdowns: 0,
    reachedShowdown: 0,
    riverShown: 0,
    riverBluffs: 0
  });
  var VPIP_BY_SIZE = [0, 0, 0.66, 0.42, 0.35, 0.31, 0.28, 0.26, 0.24, 0.23, 0.22];
  var PFR_BY_SIZE = [0, 0, 0.42, 0.29, 0.245, 0.215, 0.19, 0.17, 0.155, 0.145, 0.138];
  var typicalVpip = (players) => VPIP_BY_SIZE[players];
  var typicalPfr = (players) => PFR_BY_SIZE[players];
  function observeHand(models, hand, tableSize = hand.players.length) {
    for (const p of hand.players) {
      const m = models[p.id] ??= emptyModel();
      const mine = hand.actions.filter((a) => a.seat === p.seat);
      const pre = mine.filter((a) => a.street === "preflop");
      const post = mine.filter((a) => a.street !== "preflop");
      m.hands++;
      m.expVpip += typicalVpip(tableSize);
      m.expPfr += typicalPfr(tableSize);
      if (pre.some((a) => a.type === "call" || a.type === "raise")) m.vpip++;
      if (pre.some((a) => a.type === "raise")) m.pfr++;
      const before = (a) => a.raises - (a.type === "raise" || a.type === "bet" ? 1 : 0);
      const facingOpen = pre.find((a) => before(a) === 1);
      if (facingOpen) {
        m.threeBetChance++;
        if (facingOpen.type === "raise") m.threeBet++;
      }
      for (const a of pre) {
        if (before(a) >= 1) {
          m.facedRaisePre++;
          if (a.type === "fold") m.foldedPre++;
        }
      }
      for (const a of post) {
        if (a.type === "bet" || a.type === "raise") m.aggressive++;
        if (a.type === "call") m.passive++;
        if (a.toCall > 0) {
          m.facedBet++;
          if (a.type === "fold") m.foldedToBet++;
          if (a.type === "raise") m.raisedBet++;
        } else {
          m.betChance++;
          if (a.type === "bet") m.betMade++;
        }
      }
      const foldedPre = pre.some((a) => a.type === "fold");
      if (!foldedPre && hand.board.length >= 3) m.sawFlop++;
      const atShowdown = hand.result.showdown.find((s2) => s2.seat === p.seat);
      if (atShowdown) m.reachedShowdown++;
      const shown = atShowdown?.shown;
      if (shown) {
        m.showdowns++;
        const river = post.filter((a) => a.street === "river" && (a.type === "bet" || a.type === "raise"));
        if (river.length) {
          m.riverShown++;
          if (boardStrength(hand.board)[comboIndex(p.hole[0], p.hole[1])] < 0.45) m.riverBluffs++;
        }
      }
    }
  }
  var PRIOR = { threeBet: 0.07, betFreq: 0.44, raiseFreq: 0.1, foldToBet: 0.42, foldPre: 0.6, riverBluff: 0.28 };
  function tendencies(m, trust = 1) {
    const x = m || emptyModel();
    const mix = (hits, tries, prior, weight) => {
      const est = (hits + prior * weight) / (tries + weight);
      return prior + (est - prior) * trust;
    };
    return {
      hands: x.hands,
      // Quanto ele joga e aumenta em relação ao típico das mesas em que foi observado (1 = médio).
      looseness: mix(x.vpip, x.expVpip, 1, 4.5),
      raising: mix(x.pfr, x.expPfr, 1, 3.5),
      threeBet: mix(x.threeBet, x.threeBetChance, PRIOR.threeBet, 24),
      betFreq: mix(x.betMade, x.betChance, PRIOR.betFreq, 16),
      raiseFreq: mix(x.raisedBet, x.facedBet, PRIOR.raiseFreq, 24),
      foldToBet: mix(x.foldedToBet, x.facedBet, PRIOR.foldToBet, 14),
      foldPre: mix(x.foldedPre, x.facedRaisePre, PRIOR.foldPre, 16),
      riverBluff: mix(x.riverBluffs, x.riverShown, PRIOR.riverBluff, 8)
    };
  }

  // client/js/stats/stats.js
  var MODES = ["cash", "tournament", "headsup", "training"];
  var CURVE_LIMIT = 600;
  var emptyTotals = () => ({
    model: emptyModel(),
    won: 0,
    folded: 0,
    showdownsWon: 0,
    biggestPot: 0,
    netBb: 0,
    allIns: 0,
    styles: {},
    positions: {}
  });
  var emptyStats = () => ({
    modes: Object.fromEntries(MODES.map((m) => [m, emptyTotals()])),
    sessions: Object.fromEntries(MODES.map((m) => [m, { played: 0, won: 0, profit: 0 }])),
    curve: []
  });
  function recordHand(stats, session) {
    const hand = session.hand;
    const me2 = hand.players.find((p) => p.id === HUMAN_ID);
    if (!me2) return;
    const t = stats.modes[session.mode];
    const { result } = hand;
    observeHand({ [HUMAN_ID]: t.model }, { ...hand, players: [me2] }, hand.players.length);
    const won = result.pots.reduce((sum, pot) => sum + (pot.shares[me2.seat] || 0), 0);
    const net = result.net[me2.seat] / hand.bb;
    if (won > 0) {
      t.won++;
      t.biggestPot = Math.max(t.biggestPot, won);
    }
    if (me2.folded) t.folded++;
    if (me2.allIn || me2.stack === 0) t.allIns++;
    if (won > 0 && result.showdown.some((s2) => s2.seat === me2.seat)) t.showdownsWon++;
    t.netBb += net;
    const position = positionNames(hand.players.map((p) => p.seat), hand.blinds)[me2.seat];
    const place = t.positions[position] ??= { hands: 0, netBb: 0 };
    place.hands++;
    place.netBb += net;
    const flow = chipFlow(hand, me2.seat);
    const seen = /* @__PURE__ */ new Set();
    for (const p of hand.players) {
      if (p === me2) continue;
      const style = session.seats[p.seat].style;
      const s2 = t.styles[style] ??= { hands: 0, netBb: 0, won: 0, lost: 0 };
      if (!seen.has(style)) s2.hands++;
      seen.add(style);
      const amount = (flow[p.seat] || 0) / hand.bb;
      s2.netBb += amount;
      if (amount > 0) s2.won++;
      else if (amount < 0) s2.lost++;
    }
  }
  function chipFlow(hand, seat) {
    const flow = {};
    for (const pot of hand.result.pots) {
      const mine = pot.contributions[seat] || 0;
      const myShare = (pot.shares[seat] || 0) / pot.amount;
      for (const p of hand.players) {
        if (p.seat === seat) continue;
        const theirs = pot.contributions[p.seat] || 0;
        const theirShare = (pot.shares[p.seat] || 0) / pot.amount;
        flow[p.seat] = (flow[p.seat] || 0) + theirs * myShare - mine * theirShare;
      }
    }
    return flow;
  }
  function recordSession(stats, session, net) {
    const s2 = stats.sessions[session.mode];
    s2.played++;
    s2.profit += net;
    if (net > 0) s2.won++;
  }
  function pushBalance(stats, value2, kind, now = Date.now()) {
    stats.curve.push({ t: now, v: value2, k: kind });
    if (stats.curve.length > CURVE_LIMIT) {
      const half = stats.curve.length >> 1;
      stats.curve = stats.curve.filter((p, i) => i >= half || i % 2 === 0 || p.k === "refill" || p.k === "start");
    }
  }
  function combine(stats, modes) {
    const out = emptyTotals();
    for (const mode of modes) {
      const t = stats.modes[mode];
      for (const k2 in t.model) out.model[k2] = (out.model[k2] || 0) + t.model[k2];
      for (const k2 of ["won", "folded", "showdownsWon", "netBb", "allIns"]) out[k2] += t[k2];
      out.biggestPot = Math.max(out.biggestPot, t.biggestPot);
      for (const group of ["styles", "positions"]) {
        for (const key in t[group]) {
          const into = out[group][key] ??= Object.fromEntries(Object.keys(t[group][key]).map((k2) => [k2, 0]));
          for (const k2 in t[group][key]) into[k2] += t[group][key][k2];
        }
      }
    }
    return out;
  }
  var ratio = (a, b) => b > 0 ? a / b : null;
  function indicators(t) {
    const m = t.model;
    return {
      hands: m.hands,
      winRate: ratio(t.won, m.hands),
      vpip: ratio(m.vpip, m.hands),
      pfr: ratio(m.pfr, m.hands),
      threeBet: ratio(m.threeBet, m.threeBetChance),
      aggression: ratio(m.aggressive, m.passive),
      fold: ratio(t.folded, m.hands),
      foldToBet: ratio(m.foldedToBet, m.facedBet),
      showdownWin: ratio(t.showdownsWon, m.reachedShowdown ?? 0),
      showdownRate: ratio(m.reachedShowdown ?? 0, m.sawFlop),
      bbPer100: m.hands ? t.netBb / m.hands * 100 : null
    };
  }

  // client/js/stats/history.js
  var HAND_LIMIT = 300;
  var SESSION_LIMIT = 200;
  function handRecord(session, now = Date.now()) {
    const { hand } = session;
    const me2 = hand.players.find((p) => p.id === HUMAN_ID);
    if (!me2) return null;
    return {
      id: `${session.id}#${hand.handNo}`,
      session: session.id,
      no: hand.handNo,
      t: now,
      mode: session.mode,
      sb: hand.sb,
      bb: hand.bb,
      ante: hand.ante,
      button: hand.blinds.button,
      sbSeat: hand.blinds.sb,
      bbSeat: hand.blinds.bb,
      me: me2.seat,
      net: hand.result.net[me2.seat],
      pot: hand.result.pots.reduce((sum, p) => sum + p.amount, 0),
      players: hand.players.map((p) => ({
        seat: p.seat,
        name: session.seats[p.seat].name,
        avatar: session.seats[p.seat].avatar,
        start: p.startStack,
        end: p.stack,
        hole: p === me2 || !p.folded && (hand.revealed || hand.result.showdown.some((s2) => s2.seat === p.seat && s2.shown)) ? p.hole.slice() : null
      })),
      actions: hand.actions.map((a) => [a.street, a.seat, a.type, a.amount, a.to, a.allIn ? 1 : 0]),
      board: hand.board.slice(),
      pots: hand.result.pots.map((p) => ({ amount: p.amount, shares: p.shares, score: p.score })),
      review: session.decisions.filter((d) => d.handNo === hand.handNo)
    };
  }
  function sessionRecord(session, now = Date.now()) {
    const me2 = human(session);
    const graded = session.decisions.filter((d) => d.grade);
    return {
      id: session.id,
      mode: session.mode,
      startedAt: session.startedAt,
      endedAt: now,
      playedMs: session.playedMs,
      hands: session.handNo,
      handsWon: session.humanWon,
      invested: me2.invested,
      returned: me2.prize,
      net: humanNet(session),
      biggestPot: session.biggestPot,
      place: me2.place,
      entrants: session.seats.length,
      blinds: `${session.config.sb}/${session.config.bb}`,
      opponents: session.seats.filter((s2) => s2 !== me2).map((s2) => ({ name: s2.name, avatar: s2.avatar, style: s2.style, level: s2.level, place: s2.place })),
      standings: [...session.seats].sort((x, y) => (x.place ?? 99) - (y.place ?? 99) || y.stack - x.stack).map((s2) => ({ name: s2.name, avatar: s2.avatar, me: s2 === me2, place: s2.place, prize: s2.prize, stack: s2.stack })),
      reason: session.endReason,
      accuracy: graded.length ? graded.filter((d) => d.grade === "best" || d.grade === "good").length / graded.length : null
    };
  }

  // client/js/state/app.js
  var STARTING_BANKROLL = 5e4;
  var MAX_SAVES = 6;
  var DEFAULT_SETTINGS = {
    // Padrões de nova partida
    opponents: 5,
    difficulty: "medium",
    bb: 100,
    stackBb: 100,
    clock: 30,
    // Ritmo e apresentação
    speed: "normal",
    animations: true,
    felt: "esmeralda",
    rail: "couro",
    cardFace: "classic",
    cardBack: "esmeralda",
    fourColor: false,
    // Áudio
    sound: true,
    volume: 0.7,
    // Informações estratégicas fora do treino
    hints: false
  };
  var SPEEDS = {
    slow: { label: "Lenta", factor: 1.6 },
    normal: { label: "Normal", factor: 1 },
    fast: { label: "Rápida", factor: 0.55 },
    turbo: { label: "Turbo", factor: 0.25 }
  };
  var App = class {
    /** @param {LocalStorage} [storage] */
    constructor(storage = new LocalStorage()) {
      this.storage = storage;
      this.listeners = /* @__PURE__ */ new Map();
      this.pendingProblems = [];
      storage.onProblem = (message) => {
        if (this.listeners.has("problem")) this.emit("problem", message);
        else this.pendingProblems.push(message);
      };
      storage.onQuota = () => {
        if (!this.hands?.length) return false;
        this.hands = this.hands.slice(Math.ceil(this.hands.length / 2));
        return true;
      };
      this.load();
    }
    load() {
      const s2 = this.storage;
      this.settings = { ...DEFAULT_SETTINGS, ...s2.get("settings", {}) };
      this.profile = { name: "Você", avatar: "j1", bankroll: STARTING_BANKROLL, refills: 0, lessons: [], welcomed: false, setups: {}, ...s2.get("profile", {}) };
      this.stats = { ...emptyStats(), ...s2.get("stats", {}) };
      this.hands = s2.get("hands", []);
      this.sessions = s2.get("sessions", []);
      this.saves = s2.get("saves", {});
      if (!this.stats.curve.length) pushBalance(this.stats, this.balance(), "start");
    }
    on(event, fn) {
      if (!this.listeners.has(event)) this.listeners.set(event, /* @__PURE__ */ new Set());
      this.listeners.get(event).add(fn);
      return () => this.listeners.get(event).delete(fn);
    }
    emit(event, payload) {
      for (const fn of this.listeners.get(event) || []) fn(payload);
    }
    // ------------------------------------------------ configurações e perfil
    /** @param {Partial<typeof DEFAULT_SETTINGS>} patch */
    configure(patch) {
      Object.assign(this.settings, patch);
      this.storage.set("settings", this.settings);
      this.emit("settings", this.settings);
    }
    updateProfile(patch) {
      Object.assign(this.profile, patch);
      this.storage.set("profile", this.profile);
      this.emit("profile", this.profile);
    }
    completeLesson(id) {
      if (!this.profile.lessons.includes(id)) this.updateProfile({ lessons: [...this.profile.lessons, id] });
    }
    /** Saldo total: banca mais as fichas que estão em mesas de cash e duelos em andamento. */
    balance() {
      const table = Object.values(this.saves).filter((s2) => s2.mode === "cash" || s2.mode === "headsup").reduce((sum, s2) => sum + (s2.status === "playing" ? liveStack(s2) : 0), 0);
      return this.profile.bankroll + table;
    }
    /** Recarga gratuita de fichas virtuais até o valor inicial. */
    refill() {
      const missing = STARTING_BANKROLL - this.balance();
      if (missing <= 0) return 0;
      this.updateProfile({ bankroll: this.profile.bankroll + missing, refills: this.profile.refills + 1 });
      pushBalance(this.stats, this.balance(), "refill");
      this.storage.set("stats", this.stats);
      return missing;
    }
    /** @param {number} amount */
    spend(amount) {
      if (amount > this.profile.bankroll) throw new Error("Saldo de fichas insuficiente.");
      this.updateProfile({ bankroll: this.profile.bankroll - amount });
    }
    // ------------------------------------------------ partidas
    /** Começa a acompanhar uma partida nova e cobra a entrada. @param {import('../../../shared/game/session.js').Session} session */
    openSession(session) {
      if (Object.keys(this.saves).length >= MAX_SAVES) throw new Error("Limite de partidas em andamento atingido.");
      if (session.mode !== "training") this.spend(human(session).invested);
      this.save(session);
    }
    /** @param {import('../../../shared/game/session.js').Session} session */
    save(session) {
      session.updatedAt = Date.now();
      this.saves[session.id] = session;
      this.storage.set("saves", this.saves);
    }
    /** Partidas em andamento, da mais recente para a mais antiga. */
    openSessions() {
      return Object.values(this.saves).filter((s2) => s2.status === "playing").sort((a, b) => b.updatedAt - a.updatedAt);
    }
    /** Registra a mão no histórico e nas estatísticas. @param {import('../../../shared/game/session.js').Session} session */
    finishHand(session) {
      recordHand(this.stats, session);
      if (session.mode === "cash" || session.mode === "headsup") pushBalance(this.stats, this.balance(), "hand");
      const record = handRecord(session);
      if (record) {
        this.hands.push(record);
        if (this.hands.length > HAND_LIMIT) this.hands.splice(0, this.hands.length - HAND_LIMIT);
        this.storage.set("hands", this.hands);
      }
      this.storage.set("stats", this.stats);
      this.save(session);
    }
    /** Encerra a partida, devolve as fichas e arquiva o resultado. @param {import('../../../shared/game/session.js').Session} session */
    closeSession(session) {
      const me2 = human(session);
      const net = humanNet(session);
      if (session.mode !== "training") this.updateProfile({ bankroll: this.profile.bankroll + me2.prize });
      delete this.saves[session.id];
      this.storage.set("saves", this.saves);
      const record = sessionRecord(session);
      if (session.handNo > 0) {
        this.sessions.push(record);
        if (this.sessions.length > SESSION_LIMIT) this.sessions.shift();
        this.storage.set("sessions", this.sessions);
        recordSession(this.stats, session, net);
        if (session.mode === "tournament") pushBalance(this.stats, this.balance(), "tournament");
        else if (this.stats.curve.at(-1)?.v !== this.balance()) pushBalance(this.stats, this.balance(), "leave");
        this.storage.set("stats", this.stats);
      }
      return record;
    }
    /** Encerra uma partida salva sem voltar à mesa. @param {import('../../../shared/game/session.js').Session} session */
    abandon(session) {
      if (session.hand?.phase === "complete" && session.settledHand !== session.hand.handNo) {
        settleHand(session);
        session.settledHand = session.hand.handNo;
        this.finishHand(session);
      }
      leave(session);
      return this.closeSession(session);
    }
    clearHistory() {
      this.hands = [];
      this.sessions = [];
      this.storage.set("hands", []);
      this.storage.set("sessions", []);
    }
    resetStats() {
      this.stats = emptyStats();
      pushBalance(this.stats, this.balance(), "start");
      this.storage.set("stats", this.stats);
    }
    resetAll() {
      this.storage.clear();
      this.load();
      this.emit("settings", this.settings);
      this.emit("profile", this.profile);
    }
    importBackup(text2) {
      this.storage.importAll(text2);
      this.load();
      this.emit("settings", this.settings);
      this.emit("profile", this.profile);
    }
  };
  function liveStack(session) {
    const me2 = human(session);
    const inHand = session.hand && session.hand.phase !== "complete" && session.hand.players.find((p) => p.seat === me2.seat);
    return inHand ? inHand.stack + inHand.committed + inHand.dead : me2.stack;
  }

  // client/js/ui/screens/settings.js
  var CLOCKS = [{ value: 0, label: "Livre" }, { value: 15, label: "15 s" }, { value: 30, label: "30 s" }, { value: 60, label: "60 s" }];
  var levelOptions = () => Object.entries(LEVELS).map(([value2, l]) => ({ value: value2, label: l.label, hint: `${l.summary}.` }));
  var FELTS = [["esmeralda", "Esmeralda"], ["onix", "Ônix"], ["petroleo", "Petróleo"], ["bordo", "Bordô"]];
  var RAILS = [["couro", "Couro preto"], ["nogueira", "Nogueira"], ["grafite", "Grafite"]];
  var BACKS = [["esmeralda", "Esmeralda"], ["onix", "Ônix"], ["bordo", "Bordô"], ["petroleo", "Petróleo"]];
  var FACES = [["classic", "Clássica"], ["jumbo", "Índice grande"]];
  function profileForm(value2, onchange, label = "Seu nome") {
    const id = nextId("nome"), group = nextId("retrato");
    return h(
      "div.perfil-forma",
      h(
        "div.campo",
        h("label", { for: id }, label),
        h("span.entrada", h("input", { type: "text", id, maxlength: 16, value: value2.name, placeholder: "Você", autocomplete: "off", oninput: (e) => onchange({ name: e.target.value }) }))
      ),
      h("fieldset.campo", h("legend", "Retrato"), h("div.retratos", PLAYER_AVATARS.map((a, i) => h(
        "label.retrato-opcao",
        h("input", { type: "radio", name: group, checked: a === value2.avatar, "aria-label": `Retrato ${i + 1}`, onchange: () => onchange({ avatar: a }) }),
        portrait(a)
      ))))
    );
  }
  function swatches(label, options, value2, onchange, content) {
    const group = nextId("amostra");
    return h("fieldset.campo", h("legend", label), h("div.amostras", options.map(([id, name]) => h(
      "label.amostra",
      h("input", { type: "radio", name: group, checked: id === value2, onchange: () => onchange(id) }),
      content(id),
      h("span", name)
    ))));
  }
  function settingsScreen(app, nav, { audio }) {
    const s2 = app.settings;
    const set = (key) => (value2) => app.configure({ [key]: value2 });
    const section = (title, ...children) => h("section.bloco", h("h2", title), children);
    const preview = h("div.previa-mesa", h("div.mesa", h("div.mesa-filete", h("div.mesa-feltro"))), h("div.previa-cartas"));
    const drawPreview = () => {
      preview.lastChild.replaceChildren(...parseCards("Ah Kd Qc 9s").map((c) => playingCard(c, { design: app.settings.cardFace })), playingCard(null, { up: false }));
    };
    drawPreview();
    const look = (key) => (value2) => {
      app.configure({ [key]: value2 });
      drawPreview();
    };
    const el = h(
      "main.tela",
      pageHeader("Configurações", () => nav.back()),
      h(
        "div.pagina.blocos",
        section(
          "Perfil",
          profileForm(app.profile, (patch) => app.updateProfile("name" in patch ? { name: patch.name.trim() || "Você" } : patch)),
          h("div.linha-dado", h("span", "Saldo de fichas virtuais"), h("strong", chips(app.profile.bankroll))),
          button(`Completar saldo até ${chips(STARTING_BANKROLL)}`, { kind: "contorno", disabled: app.balance() >= STARTING_BANKROLL, onclick: () => {
            toast(`Você recebeu ${chips(app.refill())} fichas virtuais`);
            nav.go("settings");
          } })
        ),
        section(
          "Mesa e cartas",
          preview,
          swatches("Feltro", FELTS, s2.felt, look("felt"), (id) => h("i.cor", { dataset: { feltro: id } })),
          swatches("Borda", RAILS, s2.rail, look("rail"), (id) => h("i.cor", { dataset: { borda: id } })),
          swatches("Verso das cartas", BACKS, s2.cardBack, look("cardBack"), (id) => h("i.cor", { dataset: { verso: id } })),
          segmented({ label: "Face das cartas", value: s2.cardFace, options: FACES.map(([value2, label]) => ({ value: value2, label })), onchange: look("cardFace") }),
          toggle({ label: "Baralho de quatro cores", hint: "Ouros em azul e paus em verde, para distinguir naipes de relance", checked: s2.fourColor, onchange: look("fourColor") })
        ),
        section(
          "Partida",
          range({ label: "Adversários", value: s2.opponents, min: 1, max: 8, onchange: set("opponents") }),
          segmented({ label: "Dificuldade", value: s2.difficulty, options: levelOptions(), onchange: set("difficulty") }),
          segmented({ label: "Big blind", value: s2.bb, options: [20, 50, 100, 200, 500].map((value2) => ({ value: value2, label: chips(value2) })), onchange: set("bb") }),
          range({ label: "Stack inicial", value: s2.stackBb, min: 20, max: 250, step: 10, format: (v) => `${v} big blinds`, onchange: set("stackBb") }),
          segmented({ label: "Tempo de decisão", value: s2.clock, options: CLOCKS, onchange: set("clock") }),
          h("p.campo-dica", "Valem como ponto de partida para cada nova mesa. Você pode mudar tudo antes de sentar.")
        ),
        section(
          "Ritmo e som",
          segmented({ label: "Velocidade da partida", value: s2.speed, options: Object.entries(SPEEDS).map(([value2, x]) => ({ value: value2, label: x.label })), onchange: set("speed") }),
          toggle({ label: "Animações", hint: "Movimento de cartas e fichas", checked: s2.animations, onchange: set("animations") }),
          toggle({ label: "Som", checked: s2.sound, onchange: (v) => {
            app.configure({ sound: v });
            audio.play("chips", 3);
          } }),
          range({ label: "Volume", value: Math.round(s2.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => {
            app.configure({ volume: v / 100 });
            audio.play("chips", 2);
          } }),
          toggle({ label: "Informações estratégicas", hint: "Mostra equidade, pot odds e sugestões também fora do treinamento", checked: s2.hints, onchange: set("hints") })
        ),
        section(
          "Dados neste aparelho",
          !app.storage.persistent && h("p.alerta", "Este navegador bloqueou o armazenamento local. O jogo funciona, mas nada será guardado ao fechar."),
          h("p.campo-dica", `Perfil, saldo, estatísticas, histórico e até ${MAX_SAVES} partidas em andamento ficam só neste navegador. Guarde uma cópia para levar a outro aparelho.`),
          h(
            "div.botoes",
            button("Criar cópia", { icon: "copy", kind: "contorno", onclick: () => exportData(app) }),
            button("Restaurar cópia", { kind: "contorno", onclick: () => importData(app, nav) })
          ),
          h(
            "div.botoes",
            button("Zerar estatísticas", { kind: "perigo", onclick: () => confirmReset(app, nav, "Zerar estatísticas?", "Indicadores, desempenho e curva de saldo recomeçam do zero. O histórico permanece.", () => app.resetStats()) }),
            button("Apagar histórico", { kind: "perigo", onclick: () => confirmReset(app, nav, "Apagar histórico?", "As mãos e sessões registradas serão removidas. As estatísticas permanecem.", () => app.clearHistory()) }),
            button("Apagar tudo", { kind: "perigo", onclick: () => confirmReset(app, nav, "Apagar todos os dados?", "Perfil, saldo, estatísticas, histórico e partidas em andamento serão removidos. Não há como desfazer.", () => app.resetAll()) })
          )
        )
      )
    );
    return { el };
  }
  async function confirmReset(app, nav, title, text2, run) {
    if (await dialog({ title, body: h("p", text2), actions: [{ label: "Apagar", value: true, kind: "perigo" }, { label: "Cancelar", value: false }], dismiss: false })) {
      run();
      toast("Pronto, dados apagados");
      nav.go("settings");
    }
  }
  function exportData(app) {
    const text2 = app.storage.exportAll();
    const area = h("textarea.copia", { readonly: true, rows: 6, "aria-label": "Cópia de segurança" });
    area.value = text2;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(text2);
        toast("Cópia na área de transferência");
      } catch {
        area.select();
        toast("Selecione e copie o texto");
      }
    };
    const download = () => {
      const link = h("a", { href: URL.createObjectURL(new Blob([text2], { type: "application/json" })), download: `veludo-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5e3);
    };
    const canDownload = location.protocol === "file:" || window.top === window;
    dialog({
      title: "Cópia de segurança",
      wide: true,
      body: h(
        "div",
        h("p", "Guarde este texto em um lugar seguro. Para restaurar, cole-o em “Restaurar cópia”."),
        area,
        h("div.botoes", button("Copiar texto", { icon: "copy", kind: "ouro", onclick: copy }), canDownload && button("Salvar arquivo", { kind: "contorno", onclick: download }))
      ),
      actions: [{ label: "Fechar", value: null }]
    });
  }
  async function importData(app, nav) {
    const area = h("textarea.copia", { rows: 6, "aria-label": "Texto da cópia", placeholder: "Cole aqui o texto da cópia" });
    const file = h("input", { type: "file", accept: ".json,application/json,text/plain", id: "arquivo-copia", onchange: async (e) => {
      if (e.target.files[0]) area.value = await e.target.files[0].text();
    } });
    const ok = await dialog({
      title: "Restaurar cópia",
      wide: true,
      body: h("div", h("p", "Os dados atuais serão substituídos pelos da cópia."), area, h("div.campo", h("label", { for: "arquivo-copia" }, "Ou escolha um arquivo"), file)),
      actions: [{ label: "Restaurar", value: true, kind: "ouro" }, { label: "Cancelar", value: false }],
      dismiss: false
    });
    if (!ok) return;
    try {
      app.importBackup(area.value);
      toast("Cópia restaurada");
      nav.go("settings");
    } catch (error) {
      toast(
        /** @type {Error} */
        error.message
      );
    }
  }

  // shared/ai/equity.js
  var RangeSampler = class {
    /**
     * @param {Float32Array} weights @param {Uint8Array} dead cartas conhecidas
     * @param {ArrayLike<number>} [order] ordem das combinações, para amostragem estratificada
     */
    constructor(weights, dead, order) {
      this.index = new Uint16Array(COMBOS);
      this.cumulative = new Float64Array(COMBOS);
      let n = 0, total = 0;
      for (let k2 = 0; k2 < COMBOS; k2++) {
        const i = order ? order[k2] : k2;
        if (weights[i] <= 5e-4 || dead[FIRST[i]] || dead[SECOND[i]]) continue;
        total += weights[i];
        this.index[n] = i;
        this.cumulative[n++] = total;
      }
      this.size = n;
      this.total = total;
    }
    /** @param {{ float: () => number }} rng */
    sample(rng2) {
      return this.at(rng2.float());
    }
    /** Combinação na posição `u` (0 a 1) da distribuição. @param {number} u */
    at(u) {
      const target = u * this.total;
      let lo = 0, hi = this.size - 1;
      while (lo < hi) {
        const mid = lo + hi >> 1;
        if (this.cumulative[mid] > target) hi = mid;
        else lo = mid + 1;
      }
      return this.index[lo];
    }
  };
  function fastRng(seed) {
    let x = seed | 0 || 19088743;
    const next = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return x >>> 0;
    };
    return { next, float: () => next() / 4294967296, int: (n) => Math.floor(next() / 4294967296 * n) };
  }
  function simulate(hole, board, ranges, sims, rng2, visit) {
    const dead = new Uint8Array(52);
    for (const c of hole) dead[c] = 1;
    for (const c of board) dead[c] = 1;
    const samplers = ranges.map((r) => new RangeSampler(r, dead));
    const full = new Float32Array(COMBOS).fill(1);
    samplers.forEach((s2, i) => {
      if (!s2.size) samplers[i] = new RangeSampler(full, dead);
    });
    const n = ranges.length;
    const missing = 5 - board.length;
    const used = new Uint8Array(52);
    const combos = new Int32Array(n), scores = new Int32Array(n);
    const base = suitMasks(board), hero = suitMasks(hole);
    const m = [0, 0, 0, 0];
    let valid = 0;
    for (let t = 0; t < sims; t++) {
      used.set(dead);
      let ok = true;
      for (let o = 0; o < n && ok; o++) {
        let tries = 0, pick2;
        do {
          pick2 = samplers[o].sample(rng2);
          tries++;
        } while ((used[FIRST[pick2]] || used[SECOND[pick2]]) && tries < 30);
        if (used[FIRST[pick2]] || used[SECOND[pick2]]) ok = false;
        else {
          used[FIRST[pick2]] = used[SECOND[pick2]] = 1;
          combos[o] = pick2;
        }
      }
      if (!ok) continue;
      m[0] = base[0];
      m[1] = base[1];
      m[2] = base[2];
      m[3] = base[3];
      for (let i = 0; i < missing; i++) {
        let c;
        do
          c = rng2.int(52);
        while (used[c]);
        used[c] = 1;
        m[c & 3] |= 1 << (c >> 2);
      }
      for (let o = 0; o < n; o++) scores[o] = withCombo(m, combos[o]);
      visit(combos, scores, evaluateMasks(m[0] | hero[0], m[1] | hero[1], m[2] | hero[2], m[3] | hero[3]));
      valid++;
    }
    return valid;
  }
  var tmp = [0, 0, 0, 0];
  function withCombo(m, combo) {
    tmp[0] = m[0];
    tmp[1] = m[1];
    tmp[2] = m[2];
    tmp[3] = m[3];
    const a = FIRST[combo], b = SECOND[combo];
    tmp[a & 3] |= 1 << (a >> 2);
    tmp[b & 3] |= 1 << (b >> 2);
    return evaluateMasks(tmp[0], tmp[1], tmp[2], tmp[3]);
  }
  function shareOf(hero, scores) {
    let ties = 1;
    for (let i = 0; i < scores.length; i++) {
      if (scores[i] > hero) return 0;
      if (scores[i] === hero) ties++;
    }
    return 1 / ties;
  }
  function equity(hole, board, ranges, sims, rng2) {
    let win = 0, tie = 0, share = 0;
    const finals = new Array(9).fill(0);
    const n = simulate(hole, board, ranges, sims, rng2, (_, scores, hero) => {
      const s2 = shareOf(hero, scores);
      share += s2;
      if (s2 === 1) win++;
      else if (s2 > 0) tie++;
      finals[hero >> 20]++;
    });
    if (!n) return { equity: 1 / (ranges.length + 1), win: 0, tie: 0, finals };
    return { equity: share / n, win: win / n, tie: tie / n, finals: finals.map((f) => f / n) };
  }
  function openOdds(hands, board, rng2) {
    const known = new Uint8Array(52);
    for (const c of [...hands.flat(), ...board]) known[c] = 1;
    const deck = [];
    for (let c = 0; c < 52; c++) if (!known[c]) deck.push(c);
    const masks = hands.map((h2) => suitMasks([...h2, ...board]));
    const share = hands.map(() => 0);
    let runs = 0;
    const score2 = (extra) => {
      let best = -1, tied = 0;
      const s2 = masks.map((m) => {
        const x = [m[0], m[1], m[2], m[3]];
        for (const c of extra) x[c & 3] |= 1 << (c >> 2);
        const v = evaluateMasks(x[0], x[1], x[2], x[3]);
        if (v > best) {
          best = v;
          tied = 1;
        } else if (v === best) tied++;
        return v;
      });
      s2.forEach((v, i) => {
        if (v === best) share[i] += 1 / tied;
      });
      runs++;
    };
    const missing = 5 - board.length;
    if (missing === 0) score2([]);
    else if (missing === 1) for (const c of deck) score2([c]);
    else if (missing === 2) {
      for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) score2([deck[i], deck[j]]);
    } else {
      for (let t = 0; t < 6e3; t++) {
        const pick2 = /* @__PURE__ */ new Set();
        while (pick2.size < missing) pick2.add(deck[rng2.int(deck.length)]);
        score2([...pick2]);
      }
    }
    return share.map((s2) => s2 / runs);
  }

  // shared/ai/icm.js
  function icm(stacks, prizes) {
    const value2 = new Array(stacks.length).fill(0);
    const used = new Array(stacks.length).fill(false);
    const walk = (place, prob, remaining) => {
      if (place >= prizes.length || remaining <= 0) return;
      for (let i = 0; i < stacks.length; i++) {
        if (used[i] || stacks[i] <= 0) continue;
        const p = prob * stacks[i] / remaining;
        value2[i] += p * prizes[place];
        used[i] = true;
        walk(place + 1, p, remaining - stacks[i]);
        used[i] = false;
      }
    };
    walk(0, 1, stacks.reduce((a, b) => a + b, 0));
    return value2;
  }
  function bubbleFactor(stacks, prizes, me2, rival, risk) {
    const stake = Math.min(risk, stacks[me2], stacks[rival]);
    if (stake <= 0) return 1;
    const now = icm(stacks, prizes)[me2];
    const win = stacks.slice(), lose = stacks.slice();
    win[me2] += stake;
    win[rival] -= stake;
    lose[me2] -= stake;
    lose[rival] += stake;
    const gain = icm(win, prizes)[me2] - now;
    const loss = now - icm(lose, prizes)[me2];
    return gain > 0 ? Math.min(3, Math.max(1, loss / gain)) : 1;
  }

  // shared/ai/rollout.js
  var BINS = 64;
  var PLANS = [{ calling: 0.95, bluffs: false }, { calling: 1.55, bluffs: false }, { calling: 1.05, bluffs: true }];
  function cumulative(weights, strength) {
    const cdf = new Float32Array(BINS + 1);
    let total = 0;
    for (let i = 0; i < COMBOS; i++) {
      if (strength[i] < 0 || weights[i] <= 0) continue;
      cdf[strength[i] * (BINS - 1e-3) | 0] += weights[i];
      total += weights[i];
    }
    let sum = 0;
    for (let b = 0; b <= BINS; b++) {
      const w = cdf[b];
      cdf[b] = total ? (sum + w / 2) / total : 0.5;
      sum += w;
    }
    return cdf;
  }
  function rollout({ view, ranges, heroRange, tendencies: tendencies2, actions, runouts, samples, rng: rng2 }) {
    const order = seatsAfter(view.blinds.button, view.players.map((p) => p.seat));
    const players = order.map((seat) => view.players.find((p) => p.seat === seat));
    const n = players.length;
    const H2 = players.findIndex((p) => p.seat === view.seat);
    const street0 = view.board.length;
    const lastStreet = 5 - street0;
    const range2 = players.map((p, i) => i === H2 ? heroRange : ranges.get(p.seat) || null);
    const betFreq = players.map((p, i) => i === H2 ? 0.44 : Math.min(0.9, Math.max(0.05, tendencies2.get(p.seat)?.betFreq ?? 0.44)));
    const raiseFreq = players.map((p, i) => i === H2 ? 0.1 : Math.min(0.4, Math.max(0.02, tendencies2.get(p.seat)?.raiseFreq ?? 0.1)));
    const foldShift = players.map((p, i) => i === H2 ? 0 : ((tendencies2.get(p.seat)?.foldToBet ?? 0.42) - 0.42) * 1.15);
    const heroCombo = comboIndex(view.hole[0], view.hole[1]);
    const dead = new Uint8Array(52);
    for (const c2 of [...view.hole, ...view.board]) dead[c2] = 1;
    const full = new Float32Array(COMBOS).fill(1);
    const now = boardStrength(view.board);
    const byStrength = Array.from({ length: COMBOS }, (_, i) => i).sort((a, b) => now[a] - now[b]);
    const samplers = players.map((p, i) => {
      if (i === H2 || p.folded) return null;
      const s2 = new RangeSampler(range2[i], dead, byStrength);
      return s2.size ? s2 : new RangeSampler(full, dead, byStrength);
    });
    const live = players.map((p, i) => i).filter((i) => !players[i].folded);
    const committed0 = players.map((p) => p.committed);
    const antes = players.reduce((s2, p) => s2 + p.dead, 0);
    const evs = PLANS.map(() => actions.map(() => 0)), folds = actions.map(() => 0);
    const finals = new Array(9).fill(0);
    let count = 0, wins = 0, ties = 0, share = 0, own = 0;
    const stack = new Float64Array(n), bet = new Float64Array(n), put2 = new Float64Array(n);
    const alive = new Uint8Array(n), acted = new Uint8Array(n);
    const combo = new Int32Array(n), score2 = new Int32Array(n);
    const used = new Uint8Array(52);
    const flopCdf = players.map((_, i) => range2[i] && !players[i].folded ? cumulative(range2[i], boardStrength(view.board)) : null);
    for (let r = 0; r < runouts; r++) {
      used.set(dead);
      const board = view.board.slice();
      const force = [boardStrength(view.board)];
      const cdf = [flopCdf];
      for (let s2 = 0; s2 < lastStreet; s2++) {
        let c2;
        do
          c2 = rng2.int(52);
        while (used[c2]);
        used[c2] = 1;
        board.push(c2);
        const f = computeStrength(board);
        force.push(f);
        cdf.push(players.map((_, i) => range2[i] && !players[i].folded ? cumulative(range2[i], f) : null));
      }
      const masks = suitMasks(board);
      const runoutUsed = used.slice();
      const strides = players.map(() => coprime(samples, rng2));
      for (let k2 = 0; k2 < samples; k2++) {
        used.set(runoutUsed);
        let ok = true;
        for (const i of live) {
          if (i === H2) {
            combo[i] = heroCombo;
            continue;
          }
          let tries = 0, pick2 = samplers[i].at((k2 * strides[i] % samples + rng2.float()) / samples);
          while ((used[FIRST[pick2]] || used[SECOND[pick2]]) && ++tries < 24) pick2 = samplers[i].sample(rng2);
          if (used[FIRST[pick2]] || used[SECOND[pick2]]) {
            ok = false;
            break;
          }
          used[FIRST[pick2]] = used[SECOND[pick2]] = 1;
          combo[i] = pick2;
        }
        if (!ok) continue;
        for (const i of live) {
          const a = FIRST[combo[i]], b = SECOND[combo[i]];
          const m0 = [masks[0], masks[1], masks[2], masks[3]];
          m0[a & 3] |= 1 << (a >> 2);
          m0[b & 3] |= 1 << (b >> 2);
          score2[i] = evaluateMasks(m0[0], m0[1], m0[2], m0[3]);
        }
        let tied = 1, lost = false;
        for (const i of live) if (i !== H2) {
          if (score2[i] > score2[H2]) lost = true;
          else if (score2[i] === score2[H2]) tied++;
        }
        if (!lost) {
          share += 1 / tied;
          if (tied === 1) wins++;
          else ties++;
        }
        finals[score2[H2] >> 20]++;
        count++;
        for (let a = 0; a < actions.length; a++) {
          for (let p = 0; p < PLANS.length; p++) {
            const won = playOut(actions[a], force, cdf, PLANS[p]);
            evs[p][a] += won.gain;
            folds[a] += won.uncontested / PLANS.length;
          }
        }
      }
    }
    const c = Math.max(1, count);
    return {
      ev: actions.map((_, a) => Math.max(...evs.map((e) => e[a])) / c),
      foldChance: folds.map((x) => x / c),
      equity: count ? share / c : 1 / live.length,
      win: wins / c,
      tie: ties / c,
      finals: finals.map((f) => f / c)
    };
    function standing(i, street, force, cdf) {
      const b = Math.max(0, force[street][combo[i]]) * (BINS - 1e-3) | 0;
      own = cdf[street][i][b];
      let q = 1;
      for (let j = 0; j < n; j++) if (j !== i && alive[j]) q *= cdf[street][j][b];
      return i === H2 ? q : (q + own) / 2;
    }
    function pay(i, amount) {
      const x = Math.min(amount, stack[i]);
      stack[i] -= x;
      bet[i] += x;
      put2[i] += x;
    }
    function playOut(first, force, cdf, plan) {
      let pot = antes, current = view.currentBet, minRaise = view.minRaise, raises = view.raises;
      let left = 0;
      for (let i = 0; i < n; i++) {
        const p = players[i];
        stack[i] = p.stack;
        bet[i] = p.bet;
        put2[i] = committed0[i];
        alive[i] = p.folded ? 0 : 1;
        acted[i] = p.acted ? 1 : 0;
        pot += p.committed;
        left += alive[i];
      }
      const start = put2[H2];
      let uncontested = 0;
      let turn = H2, forced = first;
      for (let street = 0; street <= lastStreet; street++) {
        if (street > 0) {
          current = 0;
          minRaise = view.bb;
          raises = 0;
          turn = 0;
          let able = 0;
          for (let i = 0; i < n; i++) {
            bet[i] = 0;
            acted[i] = 0;
            if (alive[i] && stack[i] > 0) able++;
          }
          if (able < 2) break;
        }
        for (let guard = 0; guard < 40; guard++) {
          let actor = -1;
          for (let step = 0; step < n; step++) {
            const i = (turn + step) % n;
            if (alive[i] && stack[i] > 0 && (!acted[i] || bet[i] < current)) {
              actor = i;
              break;
            }
          }
          if (actor < 0) break;
          turn = (actor + 1) % n;
          acted[actor] = 1;
          const owed = current - bet[actor];
          let type, to = 0;
          if (forced) {
            type = forced.type;
            to = forced.amount || 0;
            forced = null;
          } else {
            const q = standing(actor, street, force, cdf);
            const river = street === lastStreet;
            const crowd = left === 2 ? 1 : 2 / left;
            if (owed > 0) {
              const f = Math.min(owed, stack[actor]) / Math.max(1, pot - owed);
              const cut = Math.min(0.9, Math.max(0.03, f / (1 + f) * (actor === H2 ? plan.calling : 0.95) + foldShift[actor])) ** (left - 1);
              if (q > 1 - raiseFreq[actor] * 0.95 && raises < 3 && stack[actor] > owed && rng2.float() < 0.7) {
                type = "raise";
                to = current + Math.max(minRaise, 0.75 * (pot + owed));
              } else if (q > cut || !river && q > cut * 0.8 && rng2.float() < 0.3) type = "call";
              else if (raises < 2 && (actor !== H2 || plan.bluffs) && rng2.float() < 0.6 * raiseFreq[actor] && stack[actor] > owed * 3) {
                type = "raise";
                to = current + Math.max(minRaise, 0.75 * (pot + owed));
              } else type = "fold";
            } else {
              const F = betFreq[actor] * crowd;
              const place = actor === H2 ? q : own;
              const chance = place > 1 - F * 0.8 ? 0.82 : actor === H2 && !plan.bluffs ? 0 : place < 0.36 ? F * 0.72 : F * 0.18;
              if (rng2.float() < chance) {
                type = "bet";
                to = Math.max(minRaise, 0.6 * pot);
              } else type = "check";
            }
          }
          if (type === "fold") {
            if (actor === H2) return { gain: start - put2[H2], uncontested: 0 };
            alive[actor] = 0;
            if (--left === 1) {
              if (street === 0) uncontested = 1;
              break;
            }
          } else if (type === "call") {
            const x = Math.min(owed, stack[actor]);
            pay(actor, x);
            pot += x;
          } else if (type === "bet" || type === "raise") {
            const x = Math.min(to - bet[actor], stack[actor]);
            pay(actor, x);
            pot += x;
            if (bet[actor] > current) {
              minRaise = Math.max(minRaise, bet[actor] - current);
              current = bet[actor];
              raises++;
            }
          }
        }
        if (left === 1) break;
      }
      return { gain: payout() - (put2[H2] - start), uncontested };
    }
    function payout() {
      let floor = 0, total = 0, extra = antes;
      while (floor < put2[H2] || extra) {
        let level = put2[H2];
        for (let i = 0; i < n; i++) if (alive[i] && put2[i] > floor && put2[i] < level) level = put2[i];
        let layer = extra, best = -1, tied = 0;
        extra = 0;
        for (let i = 0; i < n; i++) {
          layer += Math.min(put2[i], level) - Math.min(put2[i], floor);
          if (alive[i] && put2[i] >= level) {
            if (score2[i] > best) {
              best = score2[i];
              tied = 1;
            } else if (score2[i] === best) tied++;
          }
        }
        if (score2[H2] === best) total += layer / tied;
        if (level <= floor) break;
        floor = level;
      }
      return total;
    }
  }
  function coprime(n, rng2) {
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    for (let tries = 0; tries < 20; tries++) {
      const s2 = 1 + rng2.int(Math.max(1, n - 1));
      if (gcd(s2, n) === 1) return s2;
    }
    return 1;
  }

  // shared/ai/ranges.js
  var below = (x, limit, soft) => 1 / (1 + Math.exp((x - limit) / soft));
  var above = (x, limit, soft) => 1 - below(x, limit, soft);
  var clamp2 = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  var OPEN_WIDTH = [1, 0.5, 0.44, 0.3, 0.235, 0.195, 0.165, 0.145, 0.125];
  var openWidth = (behind, players) => players === 2 ? 0.8 : OPEN_WIDTH[clamp2(behind, 0, OPEN_WIDTH.length - 1)];
  function jamWidth(bigBlinds, behind) {
    const at10 = [1, 0.58, 0.37, 0.27, 0.21, 0.17, 0.14, 0.12, 0.105][clamp2(behind, 0, 8)];
    return clamp2(at10 * (10 / Math.max(2, bigBlinds)) ** 0.55, 0.05, 1);
  }
  function playersBehind(view, seat) {
    const order = seatsAfter(view.blinds.bb, view.players.map((p) => p.seat));
    return order.length - 1 - order.indexOf(seat);
  }
  function strengthCut(weights, strength, top) {
    const bins = new Float64Array(101);
    let total = 0;
    for (let i = 0; i < COMBOS; i++) {
      if (strength[i] < 0 || weights[i] <= 0) continue;
      bins[Math.round(strength[i] * 100)] += weights[i];
      total += weights[i];
    }
    let mass = 0;
    for (let b = 100; b > 0; b--) {
      mass += bins[b];
      if (mass >= total * top) return b / 100;
    }
    return 0;
  }
  function rangeWidth(weights) {
    let sum = 0, max = 0;
    for (let i = 0; i < COMBOS; i++) {
      sum += weights[i];
      if (weights[i] > max) max = weights[i];
    }
    return max ? sum / max / COMBOS : 0;
  }
  function estimateRange(view, seat, skill) {
    const player = view.players.find((p) => p.seat === seat);
    const t = tendencies(view.models[player.id], skill.adapt);
    const w = new Float32Array(COMBOS).fill(1);
    const mine = view.actions.filter((a) => a.seat === seat);
    const behind = playersBehind(view, seat);
    const n = view.players.length;
    for (const a of mine.filter((x) => x.street === "preflop")) preflopFilter(w, a, { view, player, t, behind, n });
    for (const [street, size] of [["flop", 3], ["turn", 4], ["river", 5]]) {
      const acts = mine.filter((x) => x.street === street);
      if (!acts.length) continue;
      const strength = boardStrength(view.board.slice(0, Number(size)));
      for (const a of acts) postflopFilter(w, a, strength, t);
    }
    if (skill.rangeAware < 1) for (let i = 0; i < COMBOS; i++) w[i] = w[i] ** skill.rangeAware;
    const dead = /* @__PURE__ */ new Set([...view.hole, ...view.board]);
    for (let i = 0; i < COMBOS; i++) if (dead.has(FIRST[i]) || dead.has(SECOND[i])) w[i] = 0;
    return w;
  }
  function preflopFilter(w, a, { view, player, t, behind, n }) {
    const raised = a.type === "raise" || a.type === "bet";
    const before = a.raises - (raised ? 1 : 0);
    const pfr = clamp2(openWidth(behind, n) * t.raising, 0.03, 0.97);
    const vpip = clamp2(Math.max(openWidth(behind, n) * 1.35, 0.2) * t.looseness, 0.06, 1);
    const stackBb = (player.startStack || 1) / view.bb;
    let keep;
    if (raised && before === 0) {
      let top = pfr;
      if (a.allIn && stackBb < 16) top = Math.max(pfr * 0.8, jamWidth(stackBb, behind));
      keep = (p) => below(p, top, 0.015 + top * 0.12);
    } else if (raised && before === 1) {
      const top = clamp2(t.threeBet * (a.allIn && stackBb < 16 ? 2.2 : 1.1), 0.02, 0.6);
      keep = (p) => below(p, top, 0.012 + top * 0.15) + 0.06 * below(p, 0.35, 0.05);
    } else if (raised) {
      const top = clamp2(t.threeBet * 0.42, 0.012, 0.2);
      keep = (p) => below(p, top, 8e-3 + top * 0.2) + 0.02 * below(p, 0.25, 0.05);
    } else if (a.type === "call") {
      if (before === 0) keep = (p) => below(p, vpip, 0.04 + vpip * 0.1) * (1 - 0.7 * below(p, pfr * 0.6, 0.03));
      else if (before === 1) {
        const price = a.toCall / (a.pot + a.toCall);
        const usual = (behind === 0 ? n === 2 ? 0.62 : 0.4 : 0.17) + 0.9 * (0.3 - price);
        const top = clamp2(usual * t.looseness, 0.05, 1);
        const trap = clamp2(t.threeBet * 0.6, 0.01, 0.2);
        keep = (p) => below(p, top, 0.03 + top * 0.12) * (a.allIn ? 1 : 1 - 0.65 * below(p, trap, 0.015));
      } else keep = (p) => below(p, clamp2((n === 2 ? 0.3 : 0.1) * t.looseness, 0.04, 0.5), 0.03) * (a.allIn ? 1 : 1 - 0.4 * below(p, 0.012, 6e-3));
    } else if (a.type === "check") keep = (p) => 1 - 0.7 * below(p, clamp2(pfr * 0.7, 0.05, 0.3), 0.03);
    else return;
    for (let i = 0; i < COMBOS; i++) w[i] *= keep(PERCENTILE[i]);
  }
  function postflopFilter(w, a, strength, t) {
    let keep;
    if (a.type === "bet" || a.type === "raise") {
      const before = a.raises - 1;
      const size = (a.amount - a.toCall) / Math.max(1, a.pot + a.toCall);
      let freq = before === 0 ? t.betFreq : before === 1 ? t.raiseFreq : t.raiseFreq * 0.45;
      if (before === 0) freq *= 1.15 - 0.25 * Math.min(1.6, size);
      freq = clamp2(freq, 0.02, 0.92);
      const bluffShare = clamp2((size / (1 + 2 * size) + (a.street === "river" ? 0 : 0.14)) * (0.55 + 0.45 * t.riverBluff / 0.28), 0.08, 0.6);
      const value2 = freq * (1 - bluffShare);
      const bluff = freq * bluffShare / (1 - value2);
      const cut = strengthCut(w, strength, value2);
      keep = (s2) => bluff + (1 - bluff) * above(s2, cut, 0.035);
    } else if (a.type === "call") {
      const size = a.toCall / Math.max(1, a.pot - a.toCall);
      const folds = clamp2(size / (1 + size) + (t.foldToBet - 0.42) * 0.9, 0.05, 0.85);
      const cut = strengthCut(w, strength, 1 - folds);
      const top = strengthCut(w, strength, clamp2(t.raiseFreq * 0.7, 0.02, 0.3));
      keep = (s2) => above(s2, cut, 0.045) * (a.allIn ? 1 : 1 - 0.45 * above(s2, top, 0.02));
    } else if (a.type === "check") {
      const value2 = clamp2(t.betFreq * 0.72, 0.05, 0.8);
      const cut = strengthCut(w, strength, value2);
      keep = (s2) => 1 - 0.72 * above(s2, cut, 0.04) - 0.2 * clamp2(t.betFreq, 0, 0.9);
    } else return;
    for (let i = 0; i < COMBOS; i++) if (strength[i] >= 0) w[i] *= Math.max(0.01, keep(strength[i]));
  }
  function responseCurve(weights, strength, size, t, foldEquity) {
    const alpha = size / (1 + size);
    const folds = clamp2((alpha * 0.95 + (t.foldToBet - 0.42) * 1.1) * foldEquity, 0.02, 0.88);
    const cut = strengthCut(weights, strength, 1 - folds);
    const top = strengthCut(weights, strength, clamp2(t.raiseFreq * 0.9, 0.02, 0.3));
    return {
      call: (s2) => above(s2, cut, 0.04),
      raise: (s2) => 0.55 * above(s2, top, 0.015)
    };
  }

  // shared/ai/bot.js
  function decide(view, bot, entropy) {
    const skill = LEVELS[bot.level] || LEVELS.medium;
    const traits = traitsFor(bot.style, skill, view, bot.seed || 0);
    const rng2 = fastRng(entropy.next());
    const { options } = analyze(view, traits, skill, rng2);
    const pick2 = choose(options, view, traits, skill, rng2);
    return legalize(view, pick2, rng2);
  }
  function analyze(view, traits, skill, rng2, extra) {
    if (!view.board.length) return preflop(view, traits, skill, rng2);
    return skill.rollouts ? deepPostflop(view, traits, skill, rng2, extra) : postflop(view, traits, skill, rng2);
  }
  var me = (view) => view.players.find((p) => p.seat === view.seat);
  var rivals = (view) => view.players.filter((p) => p.seat !== view.seat && !p.folded);
  var gaussian = (rng2) => Math.sqrt(-2 * Math.log(rng2.float() + 1e-9)) * Math.cos(6.2831853 * rng2.float());
  function hasPosition(view) {
    const alive = view.players.filter((p) => !p.folded && (!p.allIn || p.seat === view.seat));
    const order = seatsAfter(view.blinds.button, alive.map((p) => p.seat));
    return order[order.length - 1] === view.seat;
  }
  function riskFactor(view, skill, risk) {
    if (!skill.icm || !view.prizes || view.players.length < 3) return 1;
    const stacks = view.players.map((p) => p.stack + p.committed);
    const mine = view.players.findIndex((p) => p.seat === view.seat);
    let factor = 1;
    view.players.forEach((p, i) => {
      if (i !== mine && !p.folded) factor = Math.max(factor, bubbleFactor(stacks, view.prizes, mine, i, risk));
    });
    const exposure = Math.min(1, risk / Math.max(1, stacks[mine]));
    return 1 + (factor - 1) * exposure;
  }
  function readRanges(view, skill) {
    const ranges = /* @__PURE__ */ new Map();
    for (const p of rivals(view)) ranges.set(p.seat, estimateRange(view, p.seat, skill));
    return ranges;
  }
  function preflop(view, traits, skill, rng2) {
    const { legal, bb, hole } = view;
    const hero = me(view);
    const others = rivals(view);
    const pot = legal.pot;
    const call = legal.callAmount;
    const behind = playersBehind(view, view.seat);
    const ip = behind <= 2 && view.blinds.sb !== view.seat && view.blinds.bb !== view.seat;
    const truePct = PREFLOP_PERCENTILE[classIndex(hole[0], hole[1])];
    const pct = clamp2(truePct + gaussian(rng2) * skill.noise * 0.6, 0, 1);
    const calls = view.actions.filter((a) => a.type === "call").length;
    const deepest = Math.max(...others.map((p) => p.stack + p.bet));
    const effective = Math.min(hero.stack + hero.bet, deepest);
    const stackBb = effective / bb;
    const ranges = readRanges(view, skill);
    const { equity: equity2, win, tie, finals } = equity(hole, [], [...ranges.values()], Math.max(60, skill.sims / 2), rng2);
    const seen = clamp2(equity2 + gaussian(rng2) * skill.noise, 0, 1);
    const potOdds = call > 0 ? call / (pot + call) : 0;
    const options = [];
    const add = (type, ev, score2, amount, foldChance) => options.push({ type, ev, score: score2, amount, foldChance });
    const canRaise = legal.canBet || legal.canRaise;
    const suited = suitOf(hole[0]) === suitOf(hole[1]);
    const gap = Math.abs(rankOf(hole[0]) - rankOf(hole[1]));
    let width = openWidth(behind, view.players.length);
    if (skill.position < 1) width = width * skill.position + 0.27 * (1 - skill.position);
    let target = clamp2(width * traits.width, 0.04, 0.97);
    let raiserWidth = null;
    if (view.raises === 0) {
      const jam = stackBb <= skill.pushFold;
      if (jam) target = clamp2(jamWidth(stackBb, behind) * (0.75 + 0.25 * traits.width) / riskFactor(view, skill, effective) ** 1.5, 0.03, 1);
      const isolate = calls ? target * 0.6 : target;
      const raiseEv = (isolate - pct) / Math.max(0.06, isolate) * 0.9;
      const free = legal.canCheck;
      if (canRaise) {
        const open = jam ? legal.maxTo : openSize(view, traits, skill, calls, ip, rng2, pct);
        add("raise", raiseEv * bb, (raiseEv + 0.12) * bb * traits.raiseShare - (1 - traits.raiseShare) * 0.35 * bb, open);
      }
      if (free) add("check", 0.05 * bb, 0.05 * bb);
      else {
        const smallBlind = view.blinds.sb === view.seat;
        const limpWidth = clamp2(target * (calls ? 1.45 : 1.05) + (smallBlind ? 0.22 : 0) + (calls && (suited || gap === 0) ? 0.12 : 0), 0, 1);
        const limpEv = (limpWidth - pct) / Math.max(0.1, limpWidth) * 0.45;
        const taste = calls || smallBlind ? 0.06 : 0.4 * (1 - traits.raiseShare) - 0.3 * traits.raiseShare;
        if (jam) add("call", -0.3 * bb, -0.6 * bb);
        else add("call", limpEv * bb * 0.8, (limpEv + taste) * bb);
        add("fold", 0, 0);
      }
      return result();
    }
    const raiserSeat = [...view.actions].reverse().find((a) => a.type === "raise" || a.type === "bet").seat;
    const raiser = view.players.find((p) => p.seat === raiserSeat);
    raiserWidth = ranges.has(raiserSeat) ? clamp2(rangeWidth(ranges.get(raiserSeat)), 0.015, 1) : 0.2;
    const threat = tendencies(view.models[raiser.id], skill.adapt);
    const commits = legal.callIsAllIn || call >= 0.35 * hero.stack || raiser.allIn;
    let realization = 1;
    if (!commits) {
      realization = (ip ? 0.97 : 0.82) + (suited ? 0.05 : 0) + (gap <= 2 ? 0.03 : 0);
      if (gap === 0) realization += clamp2((stackBb - 15) / 200, 0, 0.12);
      if (!suited && gap > 3 && rankOf(hole[0]) < 11 && rankOf(hole[1]) < 11) realization -= 0.08;
      if (behind > 0 && view.seat !== view.blinds.bb) realization -= 0.02 * Math.min(4, behind);
    }
    const risk = riskFactor(view, skill, call);
    const callEv = seen * realization * (pot + call) - call - (risk - 1) * call * (1 - seen);
    const loose = clamp2(raiserWidth * (view.raises === 1 ? 1.5 : 0.85) * (0.55 + 0.45 * traits.width) + (view.seat === view.blinds.bb && view.raises === 1 ? 0.18 : 0), 0.03, 1);
    target = loose;
    const discipline = commits ? 0 : clamp2((pct - loose) / Math.max(0.05, loose), 0, 1.5) * 0.9 * bb * view.raises;
    if (legal.canCall) add("call", callEv - discipline, callEv - discipline - traits.margin * bb + traits.calling * pot);
    if (canRaise) {
      const valueShare = view.raises === 1 ? 0.24 : view.raises === 2 ? 0.3 : 0.4;
      const valueTop = Math.max(view.raises === 1 ? 0.026 : 0.012, raiserWidth * valueShare) * (0.6 + 0.4 * traits.threeBet);
      const continueTop = Math.max(0.03, raiserWidth * (view.raises === 1 ? 0.42 : 0.5)) * (1 + (0.6 - threat.foldPre) * 0.8);
      const foldChance = clamp2(1 - continueTop / Math.max(raiserWidth, continueTop), 0, 0.85) * skill.foldEquity * Math.max(0.35, 1 - 0.12 * behind);
      let to = view.currentBet * (view.raises === 1 ? ip ? 3 : 3.8 : 2.25) + calls * bb;
      const shove = to > 0.38 * (hero.stack + hero.bet) || stackBb <= 22 && view.raises >= 1;
      to = shove ? legal.maxTo : Math.round(to);
      const put2 = Math.min(to, effective) - hero.bet;
      const against = clamp2(seen - 0.14 * (1 - continueTop / Math.max(raiserWidth, continueTop)) - (pct > valueTop ? 0.05 : 0), 0.05, 0.95);
      const raiseEv = foldChance * pot + (1 - foldChance) * (against * (pot + put2 * 2 - (raiser.bet - hero.bet)) * (shove ? 1 : 0.95) - put2) - (riskFactor(view, skill, put2) - 1) * put2 * (1 - against) * (1 - foldChance);
      const candidate = suited && (rankOf(Math.max(hole[0], hole[1])) === 12 || gap <= 2);
      const bluffing = pct > valueTop;
      const keen = bluffing ? candidate && rng2.float() < 0.3 * traits.bluff && !commits ? 0 : -1.4 * bb * view.raises : 0.6 * bb;
      const push = shove && !bluffing ? 0.2 * bb : 0;
      add("raise", raiseEv + (bluffing ? -0.4 * bb : 0), raiseEv * 0.5 + keen + push + traits.aggression * pot * 1.5, to, foldChance);
    }
    if (legal.canCheck) add("check", 0, 0);
    else add("fold", 0, 0);
    return result();
    function result() {
      return {
        options,
        equity: equity2,
        win,
        tie,
        finals,
        potOdds,
        percentile: truePct,
        target,
        raiserWidth,
        inPosition: hasPosition(view),
        draw: { flush: false, straight: 0, outs: 0 },
        ranges
      };
    }
  }
  function openSize(view, traits, skill, limpers, ip, rng2, pct) {
    let size;
    if (skill.position === 0) size = 2 + rng2.float() * 1.5 + (pct < 0.06 ? 1.5 : 0);
    else if (skill.position < 1) size = 3;
    else size = view.prizes ? 2.2 : 2.4 + (traits.width > 1.2 ? 0.3 : 0);
    if (!ip && skill.position > 0) size += 0.3;
    return Math.round((size + limpers) * view.bb);
  }
  function deepPostflop(view, traits, skill, rng2, extra) {
    const { legal } = view;
    const hero = me(view);
    const pot = legal.pot, call = legal.callAmount;
    const ranges = readRanges(view, skill);
    const heroRange = estimateRange({ ...view, hole: [] }, view.seat, skill);
    const people = new Map([...ranges.keys()].map((s2) => [s2, tendencies(view.models[view.players.find((p) => p.seat === s2).id], skill.adapt)]));
    const actions = legal.canCheck ? [{ type: "check" }] : [{ type: "call" }];
    if (legal.canBet || legal.canRaise) {
      const sizes = new Set(candidateSizes(view, skill, pot, call));
      if (extra) sizes.add(clamp2(extra, legal.minTo, legal.maxTo));
      for (const amount of sizes) actions.push({ type: legal.canBet ? "bet" : "raise", amount });
    }
    const river = view.board.length === 5;
    const runouts = river ? 1 : skill.runouts;
    const out = rollout({
      view,
      ranges,
      heroRange,
      tendencies: people,
      actions,
      runouts,
      samples: Math.ceil(skill.rollouts / runouts / Math.sqrt(ranges.size)),
      rng: rng2
    });
    const options = legal.canCheck ? [] : [{ type: "fold", ev: 0, score: 0 }];
    actions.forEach((a, i) => {
      let ev = out.ev[i];
      const put2 = a.type === "check" ? 0 : a.type === "call" ? call : a.amount - hero.bet;
      const lose = a.type === "call" ? 1 - out.equity : (1 - out.foldChance[i]) * (1 - out.equity);
      if (put2) ev -= (riskFactor(view, skill, put2) - 1) * put2 * lose;
      let score2 = ev;
      if (a.type === "call") score2 += traits.calling * pot - traits.margin * view.bb * 0.5;
      if (a.type === "bet" || a.type === "raise") {
        score2 += (traits.aggression + (skill.initiative || 0)) * pot;
        if (out.equity < 0.42) score2 += (traits.bluff - 1) * 0.045 * pot;
      }
      options.push({ ...a, ev, score: score2, foldChance: put2 && a.type !== "call" ? out.foldChance[i] : void 0 });
    });
    const passive = options.find((o) => o.type === "check" || o.type === "call");
    if (!river && out.equity > 0.86 && rng2.float() < traits.trap && passive) passive.score += 0.4 * pot;
    return {
      options,
      equity: out.equity,
      win: out.win,
      tie: out.tie,
      finals: out.finals,
      potOdds: call > 0 ? call / (pot + call) : 0,
      percentile: null,
      target: null,
      raiserWidth: null,
      inPosition: hasPosition(view),
      draw: drawInfo(view.hole, view.board),
      ranges
    };
  }
  function postflop(view, traits, skill, rng2) {
    const { legal, board, hole, bb } = view;
    const hero = me(view);
    const others = rivals(view);
    const pot = legal.pot;
    const call = legal.callAmount;
    const river = board.length === 5;
    const ip = hasPosition(view);
    const ranges = readRanges(view, skill);
    const seats = [...ranges.keys()];
    const strength = boardStrength(board);
    const n = seats.length;
    const sims = Math.max(60, Math.round(skill.sims / Math.sqrt(n)));
    const force = new Float32Array(sims * n), final = new Int32Array(sims * n);
    const mine = new Int32Array(sims), share = new Float32Array(sims);
    let count = 0, total = 0, wins = 0, ties = 0;
    const finals = new Array(9).fill(0);
    simulate(hole, board, [...ranges.values()], sims, rng2, (combos, scores, heroScore) => {
      for (let o = 0; o < n; o++) {
        force[count * n + o] = strength[combos[o]];
        final[count * n + o] = scores[o];
      }
      mine[count] = heroScore;
      const s2 = shareOf(heroScore, scores);
      share[count] = s2;
      total += s2;
      if (s2 === 1) wins++;
      else if (s2 > 0) ties++;
      finals[heroScore >> 20]++;
      count++;
    });
    count = Math.max(1, count);
    const equity2 = total / count;
    const bias = gaussian(rng2) * skill.noise;
    const seen = clamp2(equity2 + bias, 0.01, 0.99);
    const draw2 = drawInfo(hole, board);
    const behindStack = Math.min(hero.stack - call, Math.max(0, ...others.map((p) => p.stack)));
    const potOdds = call > 0 ? call / (pot + call) : 0;
    const options = [];
    const realize = river ? 1 : clamp2(0.93 + (ip ? 0.05 : -0.05) + (seen - 0.5) * 0.18 - 0.015 * (n - 1), 0.75, 1.08);
    const implied = river || !draw2.outs ? 0 : skill.implied * (draw2.outs / 46) * 0.38 * Math.min(behindStack, 1.3 * (pot + call));
    if (legal.canCheck) {
      const ev = seen * realize * pot * (river && !ip ? 0.94 : 1);
      options.push({ type: "check", ev, score: ev });
    } else {
      options.push({ type: "fold", ev: 0, score: 0 });
      const risk = riskFactor(view, skill, call);
      const ev = seen * realize * (pot + call) - call + implied - (risk - 1) * call * (1 - seen);
      options.push({ type: "call", ev, score: ev + traits.calling * pot - traits.margin * bb * 0.5 });
    }
    if (legal.canBet || legal.canRaise) {
      const t = seats.map((s2) => tendencies(view.models[view.players.find((p) => p.seat === s2).id], skill.adapt));
      for (const to of candidateSizes(view, skill, pot, call)) {
        const put2 = to - hero.bet;
        const extra = to - Math.max(hero.bet, view.currentBet);
        const ratio2 = extra / (pot + call);
        const curves = seats.map((s2, i) => {
          const p = view.players.find((x) => x.seat === s2);
          if (p.allIn) return { call: () => 1, raise: () => 0 };
          const stiff = view.currentBet > 0 && p.bet === view.currentBet ? 0.85 : 1;
          return responseCurve(ranges.get(s2), strength, ratio2, t[i], skill.foldEquity * stiff);
        });
        let ev = 0, folds = 0;
        const strong = seen > 0.62;
        for (let k2 = 0; k2 < count; k2++) {
          let callers = 0, best = -1, tied = 1, matched = 0, stayAll = 1;
          for (let o = 0; o < n; o++) {
            const s2 = force[k2 * n + o];
            const c = curves[o].call(s2);
            stayAll *= 1 - c;
            if (n > 1 && rng2.float() > c) continue;
            callers++;
            const p = view.players.find((x) => x.seat === seats[o]);
            matched += Math.min(to - p.bet, p.stack);
            const f = final[k2 * n + o];
            if (f > best) {
              best = f;
              tied = 1;
            } else if (f === best) tied++;
          }
          folds += stayAll;
          const heroShare = best < mine[k2] ? 1 : best === mine[k2] ? 1 / (tied + 1) : 0;
          const adjusted = clamp2(heroShare + bias, 0, 1);
          let contested = adjusted * (pot + Math.min(put2, matched + pot) + matched) - put2;
          if (put2 > matched && n === 1) contested = adjusted * (pot + 2 * matched - call) - matched + 0;
          const raised = n === 1 && behindStack > put2 ? curves[0].raise(force[k2 * n]) : 0;
          if (raised) {
            const more = Math.min(put2 * 3, hero.stack);
            const versus = strong ? adjusted * (pot + 2 * more) - more : -put2;
            contested = contested * (1 - raised) + versus * raised;
          }
          ev += n === 1 ? stayAll * pot + (1 - stayAll) * contested : callers ? contested : pot;
        }
        ev /= count;
        folds /= count;
        if (!river) ev += (1 - folds) * (seen - 0.45) * 0.12 * pot + implied * 0.35;
        const risk = riskFactor(view, skill, put2);
        ev -= (risk - 1) * put2 * (1 - folds) * (1 - seen);
        let score2 = ev + traits.aggression * pot;
        if (seen < 0.42) score2 += (traits.bluff - 1) * 0.045 * pot;
        options.push({ type: view.currentBet > 0 ? "raise" : "bet", amount: to, ev, score: score2, foldChance: folds });
      }
    }
    const passive = options[0].type === "check" ? options[0] : options[1];
    if (!river && seen > 0.86 && rng2.float() < traits.trap && passive) passive.score += 0.6 * pot;
    return {
      options,
      equity: equity2,
      win: wins / count,
      tie: ties / count,
      finals: finals.map((f) => f / count),
      potOdds,
      percentile: null,
      target: null,
      raiserWidth: null,
      inPosition: ip,
      draw: draw2,
      ranges
    };
  }
  function candidateSizes(view, skill, pot, call) {
    const { legal, bb } = view;
    const base = view.currentBet;
    const sizes = base > 0 ? [base * 2.6, skill.sizes.length > 2 ? base * 3.4 : 0] : skill.sizes.map((f) => f * pot);
    const out = /* @__PURE__ */ new Set();
    for (const raw of sizes) {
      if (!raw) continue;
      let to = Math.round(raw / Math.max(1, bb / 10)) * Math.max(1, bb / 10);
      to = clamp2(Math.round(to), legal.minTo, legal.maxTo);
      if (to > legal.maxTo * 0.62) to = legal.maxTo;
      out.add(to);
    }
    if (legal.maxTo <= (pot + call) * 1.3 + base) out.add(legal.maxTo);
    return [...out];
  }
  function choose(options, view, traits, skill, rng2) {
    const scale = Math.max(view.legal.pot, view.bb * 1.5) * skill.temperature;
    const best = Math.max(...options.map((o) => o.score));
    const weights = options.map((o) => Math.exp((o.score - best) / scale));
    let roll = rng2.float() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return options[i];
    }
    return options.find((o) => o.score === best);
  }
  function legalize(view, pick2, rng2) {
    const { legal, bb } = view;
    const passive = legal.canCheck ? { type: "check" } : null;
    if (pick2.type === "fold") return passive || { type: "fold" };
    if (pick2.type === "check") return passive || { type: "fold" };
    if (pick2.type === "call") return legal.canCall ? { type: "call" } : passive;
    if (!legal.canBet && !legal.canRaise) return legal.canCall ? { type: "call" } : passive;
    let amount = Math.round(pick2.amount);
    if (amount < legal.maxTo) {
      amount = Math.round(amount * (0.96 + rng2.float() * 0.08));
      const unit = bb >= 100 ? 10 : bb >= 20 ? 5 : 1;
      amount = Math.round(amount / unit) * unit;
    }
    amount = clamp2(amount, legal.minTo, legal.maxTo);
    return { type: legal.canBet ? "bet" : "raise", amount };
  }

  // shared/ai/view.js
  function buildView(hand, seat, { models = {}, prizes = null, recentNet = 0 } = {}) {
    return {
      seat,
      hole: hand.players.find((p) => p.seat === seat).hole.slice(),
      handNo: hand.handNo,
      sb: hand.sb,
      bb: hand.bb,
      ante: hand.ante,
      board: hand.board.slice(),
      phase: hand.phase,
      blinds: { ...hand.blinds },
      players: hand.players.map((p) => ({
        seat: p.seat,
        id: p.id,
        stack: p.stack,
        startStack: p.startStack,
        bet: p.bet,
        committed: p.committed,
        dead: p.dead,
        folded: p.folded,
        allIn: p.allIn,
        acted: p.actedAt !== null
      })),
      actions: hand.actions.map((a) => ({ ...a })),
      currentBet: hand.currentBet,
      minRaise: hand.minRaise,
      raises: hand.raises,
      legal: hand.toAct === seat ? legalActions(hand) : null,
      models,
      prizes,
      recentNet
    };
  }
  function sessionView(session, seat) {
    const info = session.seats[seat];
    const entrants = session.seats.length;
    return buildView(session.hand, seat, {
      models: session.models,
      prizes: session.mode === "tournament" ? payouts(session.config.buyIn * entrants, entrants) : null,
      recentNet: info.recentNet ?? 0
    });
  }

  // client/js/training/coach.js
  var NEUTRAL = { width: 1, raiseShare: 1, threeBet: 1, aggression: 0, calling: 0, bluff: 1, trap: 0, margin: 0 };
  var SKILL = { ...LEVELS.expert, noise: 0, rollouts: 2600, runouts: 100, adapt: 0.6 };
  var GRADES = {
    best: { label: "Excelente", hint: "A melhor linha, ou equivalente a ela" },
    good: { label: "Boa", hint: "Perde muito pouco valor" },
    inaccurate: { label: "Imprecisa", hint: "Havia uma opção claramente melhor" },
    mistake: { label: "Erro", hint: "Custa caro no longo prazo" }
  };
  var ACTION_LABEL = { fold: "Fold", check: "Check", call: "Call", bet: "Bet", raise: "Raise", allin: "All-in" };
  var percent2 = (x) => `${Math.round(x * 100)}%`;
  function advise(view, extra) {
    const analysis = analyze(view, NEUTRAL, SKILL, fastRng(Math.random() * 2 ** 31 | 0), extra);
    const ranked = [...analysis.options].sort((a, b) => b.score - a.score);
    return { ...analysis, best: ranked[0], ranked, reason: explain(view, analysis, ranked[0]) };
  }
  function explain(view, a, best) {
    const eq = percent2(a.equity), need = percent2(a.potOdds);
    const spot = positionNames(view.players.map((p) => p.seat), view.blinds)[view.seat];
    if (a.percentile !== null) {
      const hand = handClass(view.hole[0], view.hole[1]);
      const top = Math.max(1, Math.round(a.percentile * 100));
      if (a.raiserWidth === null) {
        const range3 = Math.round(a.target * 100);
        if (best.type === "raise" || best.type === "bet") return `${hand} está entre as ${top}% melhores mãos. Em ${POSITION_LONG[spot]}, vale abrir com cerca de ${range3}% delas.`;
        if (best.type === "check") return `${hand} não é forte o bastante para aumentar aqui, e ver o flop é de graça.`;
        if (best.type === "call") return `${hand} joga bem barato e em pote múltiplo, mas não sustenta um aumento.`;
        return `${hand} fica fora dos cerca de ${range3}% de mãos que compensam abrir em ${POSITION_LONG[spot]}.`;
      }
      const range2 = Math.max(1, Math.round(a.raiserWidth * 100));
      const base = `Quem aumentou representa cerca de ${range2}% das mãos; contra elas, ${hand} tem ${eq} de equidade`;
      if (best.type === "raise") return `${base}. É o bastante para reaumentar por valor${best.foldChance > 0.3 ? ` e ainda faz desistir em ~${percent2(best.foldChance)} das vezes` : ""}.`;
      if (best.type === "call") return `${base}, acima dos ${need} exigidos pelo pote.`;
      return `${base}. Pagar exige ${need}, mas a mão é dominada com frequência e realiza pouco disso${a.inPosition ? "" : " fora de posição"}.`;
    }
    const share = 1 / view.players.filter((p) => !p.folded).length;
    const ahead = a.equity > 0.55 || a.equity > share * 1.4 && best.foldChance < 0.3;
    const outs = a.draw.outs ? ` Seu projeto tem cerca de ${a.draw.outs} outs.` : "";
    switch (best.type) {
      case "bet":
        return ahead ? `Você tem ${eq} de equidade: aposte por valor antes que o bordo piore.${outs}` : `Com ${eq} de equidade, apostar ganha o pote na hora em ~${percent2(best.foldChance)} das vezes.${outs}`;
      case "raise":
        return ahead ? `${eq} de equidade contra o range de quem apostou: aumente e construa o pote.` : `Semiblefe: ~${percent2(best.foldChance)} de chance de desistência somados a ${eq} de equidade.${outs}`;
      case "call":
        return `Pagar exige ${need} e você tem ${eq} contra o range estimado.${outs}`;
      case "check":
        return a.equity > 0.55 ? `Você está à frente em ${eq} das vezes, mas poucas mãos piores pagariam uma aposta.` : `Com ${eq} de equidade, controle o pote e veja a próxima carta sem custo.${outs}`;
      default:
        return a.equity > a.potOdds ? `O pote pede ${need} e você tem ${eq}, mas novas apostas nas próximas ruas consomem essa margem.${outs}` : `O pote pede ${need} e você tem apenas ${eq} contra o range de quem apostou.${outs}`;
    }
  }
  function review(view, action) {
    const sized = action.type === "bet" || action.type === "raise";
    const advice = advise(view, sized ? action.amount : void 0);
    const same = advice.options.filter((o) => sized ? o.type === "bet" || o.type === "raise" : o.type === action.type);
    const chosen = sized ? same.sort((a, b) => Math.abs(a.amount - action.amount) - Math.abs(b.amount - action.amount))[0] : same[0];
    const loss = chosen ? Math.max(0, advice.best.score - chosen.score) : 0;
    const pot = view.legal.pot;
    const scale = loss / Math.max(pot, 2 * view.bb);
    const grade = scale < 0.07 ? "best" : scale < 0.15 ? "good" : scale < 0.32 ? "inaccurate" : "mistake";
    return {
      handNo: view.handNo,
      street: view.phase,
      action: action.type,
      amount: sized ? action.amount : null,
      best: advice.best.type,
      bestAmount: advice.best.amount ?? null,
      grade,
      loss: loss / view.bb,
      equity: advice.equity,
      potOdds: advice.potOdds,
      note: advice.reason,
      hole: view.hole,
      board: view.board
    };
  }

  // client/js/state/gameController.js
  var Stopped = class extends Error {
  };
  var GameController = class {
    /** @param {import('./app.js').App} app @param {import('../../../shared/game/session.js').Session} session @param {TableUI} ui */
    constructor(app, session, ui) {
      this.app = app;
      this.session = session;
      this.ui = ui;
      this.rng = secureRng();
      this.stopped = false;
      this.paused = false;
      this.skipping = false;
      this.resume = [];
      this.clockStart = performance.now();
    }
    get pace() {
      return this.skipping ? 0.12 : SPEEDS[this.app.settings.speed].factor;
    }
    /** Avançar a mão depois de desistir: possível porque os adversários são bots. */
    get canSkip() {
      return !this.skipping;
    }
    get coaching() {
      return this.session.mode === "training" || this.app.settings.hints;
    }
    // ------------------------------------------------ controle de tempo
    pause() {
      if (this.paused) return;
      this.paused = true;
      this.tick();
      this.app.save(this.session);
    }
    unpause() {
      if (!this.paused) return;
      this.paused = false;
      this.clockStart = performance.now();
      this.resume.splice(0).forEach((go) => go());
    }
    /** Espera respeitando pausa e encerramento. @param {number} ms */
    async wait(ms) {
      let left = ms;
      while (left > 0 || this.paused) {
        if (this.stopped) throw new Stopped();
        if (this.paused) {
          await new Promise((go) => this.resume.push(go));
          continue;
        }
        const step = Math.min(left, 60);
        await new Promise((go) => setTimeout(go, step));
        if (!this.paused) left -= this.skipping ? step * 6 : step;
      }
      if (this.stopped) throw new Stopped();
    }
    /** Contabiliza o tempo jogado. */
    tick() {
      const now = performance.now();
      this.session.playedMs += Math.round(now - this.clockStart);
      this.clockStart = now;
    }
    stop() {
      if (this.stopped) return;
      this.stopped = true;
      if (!this.paused) this.tick();
      this.paused = false;
      this.resume.splice(0).forEach((go) => go());
      this.ui.cancelAsk();
      if (this.session.status === "playing") this.app.save(this.session);
    }
    // ------------------------------------------------ ciclo da partida
    async run() {
      try {
        this.ui.sync();
        while (this.session.status === "playing") await this.playHand();
        this.conclude();
      } catch (error) {
        if (!(error instanceof Stopped)) throw error;
      }
    }
    async playHand() {
      const { session } = this;
      if (!session.hand || session.hand.phase === "complete") {
        if (this.unsettled) return this.endHand();
        if (!await this.ensureChips()) return;
        this.skipping = false;
        const events = startHand(session, this.rng);
        this.app.save(session);
        await this.play(events);
      }
      while (session.hand.toAct !== null) await this.turn();
      await this.endHand();
    }
    async play(events) {
      await this.ui.play(events);
      await this.wait(0);
    }
    async turn() {
      const { session } = this;
      const seatNo = session.hand.toAct;
      const seat = session.seats[seatNo];
      const view = sessionView(session, seatNo);
      let action;
      if (seat.kind === "human") action = await this.humanTurn(view);
      else {
        action = decide(view, { style: seat.style, level: seat.level, seed: session.seed + seatNo * 7919 }, this.rng);
        const ms = this.thinkTime(view);
        this.ui.thinking(seatNo, ms * this.pace);
        await this.wait(ms * this.pace);
      }
      const events = act(session, seatNo, action);
      if (seat.kind === "human") {
        this.ui.advice(null);
        if (this.coaching) this.grade(view, events.find((e) => e.t === "action"));
      }
      this.app.save(session);
      await this.play(events);
    }
    /** Tempo de reflexão: depende só do que é público, para não entregar a força da mão. */
    thinkTime(view) {
      const pressure = view.legal.toCall > 0 ? Math.min(1, view.legal.toCall / Math.max(1, view.legal.pot)) : 0;
      const street = view.board.length ? 250 : 0;
      return 520 + street + pressure * 900 + this.rng.float() * 700;
    }
    async humanTurn(view) {
      if (this.coaching) {
        setTimeout(() => {
          if (!this.stopped && this.session.hand?.toAct === view.seat) this.ui.advice(advise(view));
        }, 30);
      }
      const action = await this.ui.ask({ view, clock: this.session.config.clock });
      if (this.stopped) throw new Stopped();
      await this.wait(0);
      return action;
    }
    grade(view, played) {
      const result = review(view, { type: played.type, amount: played.to });
      this.session.decisions.push(result);
      if (this.session.decisions.length > 400) this.session.decisions.shift();
      this.ui.reviewed(result);
    }
    async endHand() {
      const info = this.settle();
      this.skipping = false;
      await this.ui.summary(info);
      await this.wait(900 * this.pace);
    }
    /** Fecha a mão: aprende com ela, atualiza stacks, estatísticas e histórico. */
    settle() {
      const { session } = this;
      if (!this.paused) this.tick();
      observeHand(session.models, session.hand);
      const info = settleHand(session);
      session.settledHand = session.hand.handNo;
      this.app.finishHand(session);
      return info;
    }
    /** Mão encerrada no motor, mas ainda sendo mostrada na mesa. */
    get unsettled() {
      const { hand, settledHand } = this.session;
      return Boolean(hand) && hand.phase === "complete" && settledHand !== hand.handNo;
    }
    /** Sem fichas entre mãos: oferece recompra ou encerra. */
    async ensureChips() {
      const { session } = this;
      const me2 = human(session);
      if (me2.stack > 0) return true;
      const amount = await this.ui.askRebuy();
      if (this.stopped) throw new Stopped();
      if (!amount) {
        leave(session);
        return false;
      }
      this.buy(amount);
      return true;
    }
    /** Recompra entre mãos. @param {number} amount */
    buy(amount) {
      const { session } = this;
      const me2 = human(session);
      if (session.mode !== "training") {
        if (amount > this.app.profile.bankroll) throw new Error("Saldo de fichas insuficiente.");
        rebuy(session, me2.seat, amount);
        this.app.spend(amount);
      } else rebuy(session, me2.seat, amount);
      this.app.save(session);
      this.ui.sync();
    }
    /** O jogador pediu para sair e encerrar a partida. */
    quit() {
      if (this.unsettled) this.settle();
      if (this.session.status === "playing") leave(this.session);
      this.stop();
      this.conclude();
    }
    conclude() {
      if (this.concluded) return;
      this.concluded = true;
      const record = this.app.closeSession(this.session);
      this.ui.finished(record);
    }
    get opponentsLeft() {
      return activeSeats(this.session).length - 1;
    }
  };

  // client/js/ui/art/chips.js
  var DENOMINATIONS = [
    { value: 1e6, face: "#e9e4d6", edge: "#b3262e", spot: "#14181a" },
    { value: 25e4, face: "#a8c7c2", edge: "#7da39d", spot: "#1b2b2a" },
    { value: 1e5, face: "#a63a52", edge: "#7e2a3d", spot: "#f1dba4" },
    { value: 25e3, face: "#1d6a86", edge: "#144b60", spot: "#efe8d6" },
    { value: 5e3, face: "#bf6230", edge: "#8f4620", spot: "#f5ead2" },
    { value: 1e3, face: "#d6ab52", edge: "#a37d33", spot: "#1a1d1c" },
    { value: 500, face: "#5c3a78", edge: "#422857", spot: "#e6d9ee" },
    { value: 100, face: "#23292b", edge: "#101415", spot: "#d9b566" },
    { value: 25, face: "#157355", edge: "#0c4f39", spot: "#eef0e2" },
    { value: 5, face: "#b3303a", edge: "#82212a", spot: "#f6e9df" },
    { value: 1, face: "#e8e3d5", edge: "#b9b3a2", spot: "#3a5f7a" }
  ];
  function breakdown(amount) {
    const out = [];
    for (const d of DENOMINATIONS) {
      const n = Math.floor(amount / d.value);
      if (n) out.push({ ...d, count: n });
      amount -= n * d.value;
    }
    return out;
  }
  var W = 40;
  var RY = 9;
  var H = 6.5;
  function column(chips2, x, baseY) {
    let out = "";
    chips2.forEach((d, i) => {
      const y = baseY - i * H;
      const j = i * 7 % 5 - 2;
      const cx = x + W / 2 + j * 0.5;
      const body = `M${cx - W / 2} ${y - H}v${H}a${W / 2} ${RY} 0 0 0 ${W} 0v-${H}Z`;
      out += `<path d="${body}" fill="${d.edge}"/>`;
      const shift = i * 13 % 9 - 4;
      for (const s2 of [-13, -1, 11]) {
        const sx = cx + s2 + shift * 0.6;
        const dip = RY * Math.sqrt(Math.max(0, 1 - ((sx + 1.5 - cx) / (W / 2)) ** 2));
        out += `<path d="M${sx - 2} ${(y - H + dip + 0.5).toFixed(1)}h6v${H - 1}h-6Z" fill="${d.spot}" opacity=".92"/>`;
      }
      out += `<ellipse cx="${cx}" cy="${y - H}" rx="${W / 2}" ry="${RY}" fill="${d.face}" stroke="${d.edge}" stroke-width=".7"/>`;
      if (i === chips2.length - 1) {
        for (let a = 0; a < 6; a++) {
          const t = a * Math.PI / 3 + i;
          out += `<ellipse cx="${(cx + Math.cos(t) * 16.5).toFixed(1)}" cy="${(y - H + Math.sin(t) * 7.3).toFixed(1)}" rx="2.800" ry="1.300" fill="${d.spot}"/>`;
        }
        out += `<ellipse cx="${cx}" cy="${y - H}" rx="11.500" ry="5" fill="${d.edge}"/><ellipse cx="${cx}" cy="${y - H}" rx="10" ry="4.200" fill="${d.face}"/>`;
      }
    });
    return out;
  }
  function chipStack(amount, maxColumns = 3) {
    const groups = breakdown(amount);
    const chips2 = [];
    for (const g of groups.slice(0, 4)) for (let i = 0; i < Math.min(g.count, 5); i++) chips2.push(g);
    const total = Math.min(chips2.length, maxColumns * 5);
    const columns = Math.min(maxColumns, Math.ceil(total / 5)) || 1;
    const perColumn = Math.ceil(total / columns);
    const width = columns * (W + 2), height = perColumn * H + RY * 2 + 2;
    let out = "";
    for (let c = columns - 1; c >= 0; c--) out += column(chips2.slice(c * perColumn, (c + 1) * perColumn).reverse(), c * (W + 2), height - RY - 1);
    return `<svg class="pilha" viewBox="0 0 ${width} ${height}" style="--colunas:${columns};--altura:${(height / W).toFixed(3)}" aria-hidden="true">${out}</svg>`;
  }

  // client/js/ui/screens/rankings.js
  var RANKING = [
    { name: "Royal flush", cards: "As Ks Qs Js Ts", used: 5, text: "Sequência de dez a ás, toda do mesmo naipe. Não existe mão melhor.", odds: "1 em 30.940" },
    { name: "Straight flush", cards: "9h 8h 7h 6h 5h", used: 5, text: "Cinco cartas seguidas do mesmo naipe. Vence a que termina na carta mais alta.", odds: "1 em 3.591" },
    { name: "Quadra", cards: "Qc Qd Qh Qs 7d", used: 4, text: "Quatro cartas do mesmo valor. A quinta carta desempata.", odds: "1 em 595" },
    { name: "Full house", cards: "Ks Kh Kd 9c 9s", used: 5, text: "Uma trinca e um par. Compara-se primeiro a trinca, depois o par.", odds: "1 em 39" },
    { name: "Flush", cards: "Ad Jd 8d 6d 2d", used: 5, text: "Cinco cartas do mesmo naipe, em qualquer ordem. Vence a carta mais alta.", odds: "1 em 33" },
    { name: "Sequência", cards: "Tc 9d 8s 7h 6c", used: 5, text: "Cinco cartas seguidas de naipes diferentes. O ás vale antes do 2 ou depois do rei.", odds: "1 em 22" },
    { name: "Trinca", cards: "8c 8d 8s Kh 4c", used: 3, text: "Três cartas do mesmo valor. As duas restantes desempatam.", odds: "1 em 21" },
    { name: "Dois pares", cards: "Jh Jc 5s 5d Ac", used: 4, text: "Dois pares diferentes. Vence o par mais alto, depois o segundo, depois a carta restante.", odds: "1 em 4,3" },
    { name: "Par", cards: "As Ad Qc 8h 3s", used: 2, text: "Duas cartas do mesmo valor. As outras três desempatam.", odds: "1 em 2,3" },
    { name: "Carta alta", cards: "Kd Jc 9s 6h 2c", used: 1, text: "Nenhuma combinação. Vale a carta mais alta, e assim por diante.", odds: "1 em 5,7" }
  ];
  var rankingList = (compact = false) => h("ol.ranking", { class: compact ? "compacto" : "" }, RANKING.map((r, i) => {
    const cards = parseCards(r.cards);
    return h(
      "li",
      h("span.ranking-ordem", { "aria-hidden": "true" }, String(i + 1)),
      h("div.ranking-cartas", cards.map((c, k2) => playingCard(c, { design: compact ? "mini" : "classic", class: k2 < r.used ? "" : "apagada" }))),
      h("div.ranking-texto", h("h3", r.name), !compact && h("p", r.text)),
      !compact && h("p.ranking-chance", h("strong", r.odds), h("span", "até o river"))
    );
  }));
  function rankingsScreen(app, nav) {
    return { el: h(
      "main.tela",
      pageHeader("Ranking das mãos", () => nav.back()),
      h("div.pagina", h("p.introducao", "Use a melhor combinação de cinco cartas entre as suas duas e as cinco da mesa. Os naipes têm o mesmo peso: se as cinco cartas empatam em valor, o pote é dividido."), rankingList())
    ) };
  }

  // client/js/ui/table/controls.js
  var PRESETS = [
    { label: "⅓", name: "um terço do pote", size: 1 / 3 },
    { label: "½", name: "metade do pote", size: 1 / 2 },
    { label: "¾", name: "três quartos do pote", size: 3 / 4 },
    { label: "Pote", name: "o pote", size: 1 }
  ];
  var Controls = class {
    /** @param {{ onsound: (name: string) => void, onskip: () => void }} hooks */
    constructor({ onsound, onskip }) {
      this.onsound = onsound;
      this.onskip = onskip;
      this.el = h("section.controles", { "aria-label": "Suas ações" });
      this.view = null;
      this.pre = null;
      this.onKey = (e) => this.key(e);
      document.addEventListener("keydown", this.onKey);
    }
    destroy() {
      document.removeEventListener("keydown", this.onKey);
    }
    /** @param {import('../../../../shared/ai/view.js').View} view @param {(a: import('../../../../shared/core/rules.js').Action) => void} onaction */
    show(view, onaction) {
      this.view = view;
      this.onaction = onaction;
      this.pre = null;
      const { legal } = view;
      const sizing = legal.canBet || legal.canRaise;
      this.to = legal.minTo;
      const fold = button("Fold", { kind: "acao fold", disabled: legal.canCheck, title: legal.canCheck ? "Não há aposta a pagar" : "Desistir da mão (F)", onclick: () => this.act({ type: "fold" }) });
      const call = legal.canCheck ? button("Check", { kind: "acao passar", title: "Passar a vez (C)", onclick: () => this.act({ type: "check" }) }) : h(
        "button.botao.acao.passar",
        { type: "button", title: "Pagar a aposta (C)", onclick: () => this.act({ type: "call" }) },
        h("span", legal.callIsAllIn ? "Call all-in" : "Call"),
        h("strong", chips(legal.callAmount))
      );
      this.raiseButton = sizing && h("button.botao.acao.apostar", { type: "button", title: "Apostar o valor escolhido (R)", onclick: () => this.submitRaise() });
      const main = h("div.acoes", fold, call, this.raiseButton);
      main.classList.toggle("sem-aposta", !sizing);
      fill(this.el, sizing && legal.minTo < legal.maxTo && this.sizingRow(view), main);
      this.el.className = "controles ativo";
      if (sizing) this.setAmount(legal.minTo);
    }
    /** @param {import('../../../../shared/ai/view.js').View} view */
    sizingRow(view) {
      const { legal } = view;
      this.presets = PRESETS.map((p) => {
        const to = this.presetValue(p.size);
        return h("button.atalho", {
          type: "button",
          title: `Apostar ${p.name}`,
          disabled: to < legal.minTo,
          onclick: () => {
            this.onsound("toggle");
            this.setAmount(to);
          },
          dataset: { valor: to }
        }, p.label);
      });
      this.presets.push(h("button.atalho.tudo", { type: "button", title: "Apostar todas as fichas (A)", onclick: () => {
        this.onsound("toggle");
        this.setAmount(legal.maxTo);
      }, dataset: { valor: legal.maxTo } }, "All-in"));
      this.slider = h("input.deslizante", { type: "range", id: "valor-deslizante", min: 0, max: 1e3, step: 1, value: 0, "aria-label": "Valor da aposta" });
      this.slider.addEventListener("input", () => {
        const t = Number(this.slider.value) / 1e3;
        const raw = legal.minTo + (legal.maxTo - legal.minTo) * t * t;
        this.setAmount(t === 1 ? legal.maxTo : this.neat(raw), true);
      });
      this.field = h("input.valor-aposta", { type: "text", id: "valor-aposta", inputmode: "numeric", autocomplete: "off", "aria-label": "Valor da aposta em fichas" });
      this.field.addEventListener("focus", () => this.field.select());
      this.field.addEventListener("change", () => this.setAmount(Number(this.field.value.replace(/\D/g, "")) || 0));
      this.field.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          this.setAmount(Number(this.field.value.replace(/\D/g, "")) || 0);
          this.field.blur();
          this.submitRaise();
        }
        if (e.key === "Escape") this.field.blur();
      });
      const step = (dir) => () => {
        this.onsound("tap");
        this.setAmount(this.to + dir * view.bb);
      };
      return h(
        "div.ajuste",
        h("div.atalhos", this.presets),
        h(
          "div.ajuste-linha",
          h("button.passo", { type: "button", "aria-label": "Diminuir um big blind", onclick: step(-1), html: icon("minus") }),
          this.slider,
          h("button.passo", { type: "button", "aria-label": "Aumentar um big blind", onclick: step(1), html: icon("plus") }),
          this.field
        )
      );
    }
    /** Aposta em fração do pote; em um raise, a fração conta depois de pagar. */
    presetValue(size) {
      const { legal, currentBet } = this.view;
      return Math.min(legal.maxTo, Math.round(currentBet + size * (legal.pot + legal.toCall)));
    }
    neat(value2) {
      const unit = this.view.bb >= 100 ? 10 : this.view.bb >= 20 ? 5 : 1;
      return Math.round(value2 / unit) * unit;
    }
    /** @param {number} value @param {boolean} [fromSlider] */
    setAmount(value2, fromSlider = false) {
      const { legal } = this.view;
      this.to = clamp(Math.round(value2), legal.minTo, legal.maxTo);
      const all = this.to === legal.maxTo;
      fill(this.raiseButton, h("span", all ? "All-in" : legal.canBet ? "Bet" : "Raise para"), h("strong", chips(this.to)));
      this.raiseButton.classList.toggle("tudo", all);
      if (!this.slider?.isConnected && !this.field) return;
      if (this.field) this.field.value = chips(this.to);
      if (this.slider) {
        const t = legal.maxTo > legal.minTo ? Math.sqrt((this.to - legal.minTo) / (legal.maxTo - legal.minTo)) : 1;
        if (!fromSlider) this.slider.value = String(Math.round(t * 1e3));
        this.slider.style.setProperty("--p", `${t * 100}%`);
        this.slider.setAttribute("aria-valuetext", `${chips(this.to)} fichas`);
      }
      for (const p of this.presets || []) p.classList.toggle("escolhido", Number(p.dataset.valor) === this.to);
    }
    submitRaise() {
      const { legal } = this.view;
      if (!this.raiseButton) return;
      this.act({ type: legal.canBet ? "bet" : "raise", amount: this.to });
    }
    act(action) {
      if (!this.view) return;
      const done = this.onaction;
      this.view = null;
      this.onaction = null;
      this.idle();
      done(action);
    }
    /** Fora da vez: pré-ações, aviso ou um botão. @param {{ message?: string, pre?: boolean, skip?: boolean, action?: Element|null }} [o] */
    idle({ message = "", pre = false, skip = false, action = null } = {}) {
      this.view = null;
      this.presets = this.slider = this.field = this.raiseButton = null;
      if (!pre) this.pre = null;
      const option = (value2, label, hint) => h(
        "label.pre-acao",
        { title: hint },
        h("input", { type: "checkbox", checked: this.pre === value2, onchange: (e) => {
          this.pre = e.target.checked ? value2 : null;
          this.onsound("toggle");
          this.el.querySelectorAll(".pre-acao input").forEach((i) => {
            if (i !== e.target) i.checked = false;
          });
        } }),
        h("span", label)
      );
      fill(
        this.el,
        message && h("p.espera", message),
        pre && h("div.pre-acoes", option("checkfold", "Check ou fold", "Passa se puder; senão, desiste"), option("check", "Só check", "Passa se ninguém apostar"), option("call", "Pagar sempre", "Paga a aposta, qualquer que seja o valor")),
        skip && button("Avançar mão", { icon: "forward", kind: "contorno", onclick: () => {
          this.onskip();
          this.idle({ message: "Avançando…" });
        } }),
        action
      );
      this.el.className = "controles";
    }
    /** Resolve a pré-ação escolhida, se ainda fizer sentido. @param {import('../../../../shared/ai/view.js').View} view */
    takePre(view) {
      const pre = this.pre;
      this.pre = null;
      if (pre === "checkfold") return view.legal.canCheck ? { type: "check" } : { type: "fold" };
      if (pre === "check" && view.legal.canCheck) return { type: "check" };
      if (pre === "call") return view.legal.canCheck ? { type: "check" } : { type: "call" };
      return null;
    }
    /** @param {KeyboardEvent} e */
    key(e) {
      if (!this.view || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      const { legal } = this.view;
      const k2 = e.key.toLowerCase();
      if (k2 === "f" && !legal.canCheck) this.act({ type: "fold" });
      else if (k2 === "c" || k2 === "k" && legal.canCheck) this.act({ type: legal.canCheck ? "check" : "call" });
      else if (k2 === "r" || k2 === "b") this.submitRaise();
      else if (k2 === "a" && this.raiseButton) this.setAmount(legal.maxTo);
      else if (/^[1-4]$/.test(k2) && this.raiseButton) this.setAmount(this.presetValue(PRESETS[Number(k2) - 1].size));
      else if ((k2 === "arrowup" || k2 === "arrowdown") && this.raiseButton && document.activeElement !== this.slider) this.setAmount(this.to + (k2 === "arrowup" ? 1 : -1) * this.view.bb);
      else return;
      e.preventDefault();
    }
  };

  // client/js/ui/table/insight.js
  var Insight = class {
    constructor() {
      this.hand = h("p.mao-atual", { "aria-live": "polite" });
      this.detail = h("div.dica");
      this.last = h("div.avaliacao");
      this.numbers = h("div.dica-numeros");
      this.el = h("section.leitura", { "aria-label": "Sua mão" }, this.hand, this.numbers, this.detail, this.last);
    }
    /** @param {number[]} hole @param {number[]} board @param {boolean} [folded] */
    setHand(hole, board, folded = false) {
      this.hand.textContent = hole.length < 2 ? "" : describeHolding(hole, board);
      this.hand.classList.toggle("apagada", folded);
    }
    /** @param {ReturnType<typeof import('../../training/coach.js').advise>|null} a @param {boolean} detailed */
    setAdvice(a, detailed) {
      if (!a) {
        fill(this.detail);
        fill(this.numbers);
        return;
      }
      fill(this.last);
      const best = a.best;
      const amount = best.amount ? ` ${chips(best.amount)}` : "";
      fill(
        this.numbers,
        h("div", h("span", "Equidade"), h("strong", percent(a.equity))),
        a.potOdds > 0 && h("div", h("span", "Pot odds"), h("strong", percent(a.potOdds))),
        a.draw.outs > 0 && h("div", h("span", "Outs"), h("strong", String(a.draw.outs)))
      );
      fill(
        this.detail,
        h(
          "div.balanca",
          { title: "Equidade estimada e equidade exigida para pagar" },
          h("i", { style: { width: `${a.equity * 100}%` } }),
          a.potOdds > 0 && h("b", { style: { left: `${a.potOdds * 100}%` } })
        ),
        h("p.dica-acao", h("strong", `Sugestão: ${ACTION_LABEL[best.type]}${amount}`), h("span", a.reason)),
        detailed && h(
          "details.chances",
          { open: this.chancesOpen, ontoggle: (e) => {
            this.chancesOpen = e.target.open;
          } },
          h("summary", "Chance de cada mão no river"),
          h("ul", a.finals.map((p, i) => ({ p, i })).filter((x) => x.p >= 5e-3).reverse().map(({ p, i }) => h("li", h("span", CATEGORY_NAMES[i]), h("i", h("b", { style: { width: `${p * 100}%` } })), h("em", percent(p)))))
        )
      );
    }
    /** @param {import('../../training/coach.js').Review} r */
    setReview(r) {
      const label = GRADES[r.grade];
      const better = r.grade === "best" || r.grade === "good" ? "" : ` Melhor: ${ACTION_LABEL[r.best]}${r.bestAmount ? ` ${chips(r.bestAmount)}` : ""}.`;
      fill(this.last, h("p", { dataset: { nota: r.grade } }, h("strong", `${ACTION_LABEL[r.action]}: ${label.label}.`), `${better} ${r.note}`));
    }
    clear() {
      fill(this.numbers);
      fill(this.detail);
      fill(this.last);
    }
  };

  // client/js/ui/table/layout.js
  function aroundEllipse(n, cx, cy, rx, ry, lowest) {
    const steps = 720;
    const points = [];
    let total = 0;
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI / 2 + i / steps * Math.PI * 2;
      const p = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), d: 0 };
      if (prev) total += Math.hypot(p.x - prev.x, p.y - prev.y);
      p.d = total;
      points.push(p);
      prev = p;
    }
    const first = Math.max(total / n, Math.min(points.find((p) => p.y <= lowest)?.d ?? 0, total * 0.3));
    const step = n > 2 ? (total - 2 * first) / (n - 2) : 0;
    return Array.from({ length: n }, (_, k2) => k2 === 0 ? points[0] : points.find((p) => p.d >= first + (k2 - 1) * step - 1e-6));
  }
  function tableLayout(width, height, seats, reserved) {
    const portrait2 = height > width * 0.95;
    const free = height - reserved;
    const u = portrait2 ? Math.min(width / 400, height / 590) : Math.min(width / 1160, free / 520, 1.45);
    const fullCard = (portrait2 ? 46 : 80) * u;
    const heroCard = (portrait2 ? 70 : 88) * u;
    const top = (portrait2 ? 70 : 68) * u;
    const heroHeight = heroCard * 1.4 + 46 * u;
    const bottom = portrait2 ? height - heroHeight * 0.72 : Math.min(free + 8, height - heroHeight * 0.62);
    const sideGap = portrait2 ? Math.max(45 * u, 42) + Math.max(0, u - 1) * 28 : Math.max(92 * u, (width - free * 2.35) / 2);
    const cx = width / 2, cy = (top + bottom) / 2;
    const rx = width / 2 - sideGap, ry = (bottom - top) / 2;
    const spots = aroundEllipse(seats, cx, cy, rx, ry, portrait2 ? bottom - 74 * u : free - 62 * u);
    const podX = Math.max(130 * u, 84), podY = Math.max(82 * u, 50);
    const plate = { half: Math.max(46 * u, 32), bottom: (43 * u + 9 * u + 2 + Math.max(13, 14.5 * u) * 1.25 + Math.max(14, 16 * u) * 1.22) / 2 };
    const places = spots.map((p, i) => {
      const x = p.x, y = i === 0 ? height - 8 - heroHeight / 2 : p.y;
      if (i === 0) return {
        x,
        y,
        bet: { x: cx, y: height - 8 - heroHeight - 20 * u },
        button: { x: cx - heroCard * 1.28, y: height - 8 - heroHeight * 0.72 }
      };
      const inward = x <= cx ? 1 : -1;
      if (portrait2) return {
        x,
        y,
        bet: { x: x - inward * 7 * u, y: y + plate.bottom + 8 },
        button: { x: x + inward * (plate.half - 1), y: y + plate.bottom - 2 }
      };
      const dx = cx - x, dy = cy - y;
      const reach = Math.min(podX / (Math.abs(dx) || 1e-6), podY / (Math.abs(dy) || 1e-6));
      const bet = { x: x + dx * reach, y: y + dy * reach };
      const len = Math.hypot(dx, dy) || 1;
      const beside = (side) => ({ x: bet.x - dy / len * 62 * u * side, y: bet.y + dx / len * 46 * u * side });
      const covers = (q) => Math.abs(q.x - cx) < 2.5 * fullCard + 32 * u && Math.abs(q.y - cy) < 0.7 * fullCard + 26 * u;
      return { x, y, bet, button: beside(covers(beside(1)) ? -1 : 1) };
    });
    const middle = { x: cx, y: cy - (portrait2 ? 14 : 12) * u };
    const { card, shift } = portrait2 ? fitBoard() : { card: fullCard, shift: 0 };
    function fitBoard() {
      let best = { card: 0, shift: 0 };
      for (let k2 = 0; k2 <= 14; k2++) for (const s2 of k2 ? [k2 * 2 * u, -k2 * 2 * u] : [0]) {
        const y = middle.y + 3 + s2, half = 0.7 * fullCard;
        const room = places.slice(1).filter((p) => p.y - plate.bottom - 8 < y + half && p.y + plate.bottom + 19 > y - half).map((p) => (2 * (Math.abs(cx - p.x) - plate.half - 3) - 28 * u) / 5);
        const fit = Math.min(fullCard, ...room);
        if (fit > best.card + 0.5) best = { card: fit, shift: s2 };
      }
      return best;
    }
    const inset = portrait2 ? 4 * u : 0;
    return {
      portrait: portrait2,
      u,
      card,
      heroCard,
      table: { left: cx - rx - inset, top: cy - ry, width: 2 * (rx + inset), height: 2 * ry },
      center: { x: cx, y: middle.y + shift },
      places
    };
  }

  // client/js/ui/table/animate.js
  var Motion = class {
    constructor() {
      this.enabled = true;
      this.pace = 1;
    }
    get active() {
      return this.enabled && !document.hidden;
    }
    /** @param {number} ms */
    time(ms) {
      return ms * this.pace;
    }
    /**
     * Anima e aguarda o fim. Sem animações, resolve na hora.
     * @param {Element} el @param {Keyframe[]} frames @param {KeyframeAnimationOptions & { duration: number }} options
     */
    async run(el, frames, options) {
      if (!this.active || !el.isConnected) return;
      const animation = el.animate(frames, {
        easing: "cubic-bezier(.22,.8,.3,1)",
        fill: "backwards",
        ...options,
        duration: this.time(options.duration),
        delay: this.time(Number(options.delay) || 0)
      });
      try {
        await animation.finished;
      } catch {
      }
    }
    /** Centro de um elemento em relação ao palco. @param {Element} el @param {Element} stage */
    center(el, stage) {
      const a = el.getBoundingClientRect(), b = stage.getBoundingClientRect();
      return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
    }
    /**
     * Traz o elemento de outro ponto do palco até onde ele já está.
     * @param {HTMLElement} el @param {{ x: number, y: number }} from @param {Element} stage
     */
    arrive(el, from, stage, { duration: duration2 = 320, delay = 0, spin = 0, scale = 1, lift = 0 } = {}) {
      const to = this.center(el, stage);
      const dx = from.x - to.x, dy = from.y - to.y;
      return this.run(el, [
        { transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(${scale})`, opacity: 0.2 },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) rotate(${spin * 0.4}deg) scale(${1 + (scale - 1) * 0.4})`, opacity: 1, offset: 0.5 },
        { transform: "none", opacity: 1 }
      ], { duration: duration2, delay });
    }
    /** Leva o elemento até outro ponto e o deixa lá invisível. @param {HTMLElement} el */
    async depart(el, to, stage, { duration: duration2 = 300, delay = 0, spin = 0, scale = 1 } = {}) {
      const from = this.center(el, stage);
      await this.run(el, [
        { transform: "none", opacity: 1 },
        { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(${spin}deg) scale(${scale})`, opacity: 0.15 }
      ], { duration: duration2, delay, easing: "cubic-bezier(.5,.05,.6,1)", fill: "both" });
    }
  };

  // client/js/ui/table/seat.js
  var shortName = (name) => {
    const words = name.split(" ").filter((w) => !w.endsWith("."));
    return words[0] === "Tio" ? words.join(" ") : words[0] || name;
  };
  var SeatView = class {
    /** @param {import('../../../../shared/game/session.js').Seat} seat @param {boolean} hero */
    constructor(seat, hero) {
      this.seat = seat;
      this.hero = hero;
      this.cards = h("div.lugar-cartas");
      this.ring = svg('<svg class="lugar-anel" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="anel-base"/><circle cx="50" cy="50" r="48" pathLength="100" class="anel-tempo"/></svg>');
      this.badge = h("span.lugar-posicao", { hidden: true });
      this.name = h("span.lugar-nome", h("span.nome-longo", seat.name), h("span.nome-curto", shortName(seat.name)));
      this.stack = h("span.lugar-fichas");
      this.action = h("span.lugar-acao", { hidden: true });
      this.odds = h("span.lugar-chance", { hidden: true });
      this.hand = h("span.lugar-mao", { hidden: true });
      this.presence = h("span.lugar-presenca", { hidden: true });
      this.clock = h("span.lugar-tempo", { hidden: true });
      this.el = h(
        "div.lugar",
        { class: hero ? "heroi" : "", title: hero ? void 0 : seat.style ? `${seat.name}: ${STYLES[seat.style]?.summary ?? ""}` : seat.name },
        this.cards,
        h("div.lugar-retrato", h("span.moldura", seat.status === "empty" ? {} : { html: avatar(seat.avatar) }), this.ring, this.presence, this.badge, this.clock),
        h("div.lugar-placa", this.name, this.stack),
        this.action,
        this.hand,
        this.odds
      );
      this.setStack(seat.stack);
      if (seat.status === "empty") {
        this.el.classList.add("vago");
        this.el.title = "Lugar vago";
        this.stack.textContent = "Vago";
      }
    }
    /** @param {number} amount */
    setStack(amount, allIn = false) {
      this.amount = amount;
      this.stack.textContent = allIn && amount === 0 ? "All-in" : this.hero ? chips(amount) : chipsShort(amount);
      this.stack.classList.toggle("tudo", allIn && amount === 0);
    }
    /** @param {string|null} name */
    setPosition(name) {
      this.badge.hidden = !name;
      this.badge.textContent = name || "";
      this.badge.title = name ? POSITION_LONG[name] : "";
      this.badge.dataset.posicao = name || "";
    }
    /** @param {string|null} text @param {string} [kind] */
    setAction(text2, kind = "") {
      this.action.hidden = !text2;
      this.action.textContent = text2 || "";
      this.action.dataset.tipo = kind;
    }
    setHand(text2) {
      this.hand.hidden = !text2;
      fill(this.hand, h("span.mao-longa", text2 || ""), h("span.mao-curta", (text2 || "").split(/[:,]/)[0]));
    }
    /** @param {number|null} p */
    setOdds(p) {
      this.odds.hidden = p === null;
      if (p !== null) this.odds.textContent = `${Math.round(p * 100)}%`;
    }
    setFolded(folded) {
      this.el.classList.toggle("fora-da-mao", folded);
    }
    setOut(out, place) {
      this.el.classList.toggle("eliminado", out);
      if (out && !this.el.classList.contains("vago")) this.stack.textContent = place ? `${place}º lugar` : "Fora";
    }
    setWinner(on2) {
      this.el.classList.toggle("vencedor", on2);
    }
    /** Conexão de um participante online. @param {string|null} kind ausente, sem-conexao ou saiu @param {string} [text] */
    setPresence(kind, text2 = "") {
      this.presence.hidden = !kind;
      this.presence.dataset.tipo = kind || "";
      if (this.presence.textContent !== text2) this.presence.textContent = text2;
    }
    /** Segundos que restam para decidir. @param {number|null} seconds */
    setClock(seconds2) {
      this.clock.hidden = seconds2 === null;
      if (seconds2 !== null) this.clock.textContent = String(seconds2);
    }
    /** @param {boolean} on @param {number} [ms] duração do anel; 0 = sem contagem @param {number} [left] quanto ainda resta dela */
    setTurn(on2, ms = 0, left = ms) {
      this.el.classList.toggle("na-vez", on2);
      const arc = this.ring.querySelector(".anel-tempo");
      arc.getAnimations().forEach((a) => a.cancel());
      this.timer = null;
      if (on2 && ms > 0) this.timer = arc.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], { duration: ms, fill: "forwards", delay: left - ms });
    }
    /** @param {number|null} card @param {{ up?: boolean, design?: string }} o */
    addCard(card, o) {
      const el = playingCard(card, o);
      if (card !== null) el.dataset.carta = String(card);
      this.cards.append(el);
      return el;
    }
    clearHand() {
      this.cards.textContent = "";
      this.setAction(null);
      this.setHand(null);
      this.setOdds(null);
      this.setFolded(false);
      this.setWinner(false);
      this.el.classList.remove("revelado");
    }
  };

  // client/js/ui/table/tableScreen.js
  var MODE_LABEL = { cash: "Cash game", tournament: "Torneio", headsup: "Heads-up", training: "Treinamento" };
  var PHASES = [["preflop", "Pré-flop"], ["flop", "Flop"], ["turn", "Turn"], ["river", "River"], ["showdown", "Showdown"]];
  var ACTION_TEXT = { fold: "Fold", check: "Check", call: "Call", bet: "Bet", raise: "Raise" };
  function tableScreen(app, nav, { session, audio }) {
    const screen = new TableScreen(app, nav, session, audio);
    return { el: screen.el, mounted: () => screen.start(), destroy: () => screen.destroy(), pause: () => screen.controller.pause() };
  }
  var TableScreen = class {
    /** Lugar de quem está vendo a mesa; null para quem só assiste. @type {number|null|undefined} */
    mySeat;
    /** @param {any} app @param {any} nav @param {import('../../../../shared/game/session.js').Session} session @param {any} audio @param {object} [extra] campos usados pela subclasse já na montagem */
    constructor(app, nav, session, audio, extra = {}) {
      Object.assign(this, extra);
      this.app = app;
      this.nav = nav;
      this.session = session;
      this.audio = audio;
      this.motion = new Motion();
      this.mySeat = this.mySeat === void 0 ? human(session).seat : this.mySeat;
      this.bets = {};
      this.betEls = {};
      this.build();
      this.controller = this.createController();
      this.applySettings();
      this.off = app.on("settings", () => this.applySettings());
      this.onKey = (e) => {
        if (document.querySelector("dialog[open]")) return;
        if (e.key === "Escape" || e.key.toLowerCase() === "p") {
          e.preventDefault();
          this.openPause();
        }
        if (e.key.toLowerCase() === "h") this.toggleLog();
      };
      this.onHide = () => {
        if (document.hidden && !this.controller.stopped && !document.querySelector("dialog[open]")) this.openPause();
      };
    }
    /** @returns {any} */
    createController() {
      return new GameController(
        this.app,
        this.session,
        /** @type {any} */
        this
      );
    }
    get me() {
      return this.mySeat === null ? null : this.session.seats[this.mySeat];
    }
    // ================================================== montagem
    build() {
      const s2 = this.session;
      this.seats = s2.seats.map((seat) => new SeatView(seat, seat.seat === this.mySeat));
      this.felt = h("div.mesa", h("div.mesa-filete", h("div.mesa-feltro", h("span.mesa-marca", { "aria-hidden": "true" }, "Veludo"))));
      this.potStack = h("span.pote-fichas");
      this.potValue = h("strong");
      this.sidePots = h("div.potes-extras");
      this.pot = h("div.pote", this.potStack, h("span.pote-texto", h("span", "Pote"), this.potValue), this.sidePots);
      this.board = h("div.bordo", { role: "group", "aria-label": "Cartas comunitárias" });
      this.phases = h("ol.fases", { "aria-label": "Fase da mão" }, PHASES.map(([id, label]) => h("li", { dataset: { fase: id } }, label)));
      this.center = h("div.centro", this.pot, this.board, this.phases);
      this.dealer = h("span.botao-dealer", { title: "Botão do dealer" }, "D");
      this.fx = h("div.efeitos", { "aria-hidden": "true" });
      this.banner = h("div.faixa", { role: "status", hidden: true });
      this.stage = h("div.palco", this.felt, this.center, this.seats.map((v) => v.el), this.dealer, this.fx, this.banner);
      this.controls = new Controls({ onsound: (n) => this.audio.play(n), onskip: () => this.skip() });
      this.insight = new Insight();
      this.logList = h("ol.registro-lista");
      this.log = h(
        "aside.registro",
        { "aria-label": "Histórico da mão", hidden: window.innerWidth < 1360 },
        h("header", h("h2", "Ações da mesa"), iconButton("close", "Fechar histórico", () => this.toggleLog(false))),
        this.logList
      );
      this.title = h("div.barra-titulo");
      this.soundButton = iconButton("sound", "Som", () => this.app.configure({ sound: !this.app.settings.sound }));
      this.menuButton = iconButton("pause", "Pausar (Esc)", () => this.openPause());
      this.actions = h("div.barra-acoes", this.soundButton, iconButton("log", "Histórico da mão (H)", () => this.toggleLog()));
      this.el = h(
        "main.tela-mesa",
        h("header.barra", this.menuButton, this.title, this.actions),
        h("div.salao", this.stage, this.insight.el, this.controls.el),
        this.log
      );
      this.resizer = new ResizeObserver(() => this.place());
    }
    start() {
      document.addEventListener("keydown", this.onKey);
      document.addEventListener("visibilitychange", this.onHide);
      this.resizer.observe(this.stage);
      this.place();
      this.controller.run().catch((error) => this.crash(error));
    }
    destroy() {
      this.controller.stop();
      this.controls.destroy();
      this.resizer.disconnect();
      this.off();
      clearInterval(this.clockTimer);
      document.removeEventListener("keydown", this.onKey);
      document.removeEventListener("visibilitychange", this.onHide);
    }
    /** Erro inesperado: a partida está salva; oferece voltar ao menu. */
    async crash(error) {
      console.error(error);
      this.controller.stop();
      await dialog({
        title: "A partida foi interrompida",
        body: h("p", "Ocorreu um erro inesperado, mas o jogo está salvo até a última ação. Volte ao menu e continue de onde parou."),
        actions: [{ label: "Voltar ao menu", value: true, kind: "ouro" }]
      });
      this.nav.go("menu");
    }
    applySettings() {
      const s2 = this.app.settings;
      this.motion.enabled = s2.animations && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.audio.configure(s2);
      this.soundButton.innerHTML = icon(s2.sound ? "sound" : "mute");
      this.soundButton.setAttribute("aria-label", s2.sound ? "Silenciar" : "Ativar som");
      this.soundButton.title = s2.sound ? "Silenciar" : "Ativar som";
      this.el.classList.toggle("com-dicas", Boolean(this.controller?.coaching));
      if (!this.controller?.coaching) this.insight.clear();
    }
    get pace() {
      return this.controller.pace;
    }
    // ================================================== posições
    place() {
      const { clientWidth: w, clientHeight: hgt } = this.stage;
      if (!w || !hgt) return;
      const wide = getComputedStyle(this.controls.el).position === "absolute";
      const n = this.session.seats.length;
      const layout = tableLayout(w, hgt, n, wide ? Math.min(168, hgt * 0.26) : 0);
      this.layout = layout;
      this.stage.style.setProperty("--u", `${layout.u}px`);
      this.stage.style.setProperty("--carta", `${layout.card}px`);
      this.stage.style.setProperty("--carta-heroi", `${layout.heroCard}px`);
      this.stage.classList.toggle("retrato-vertical", layout.portrait);
      this.stage.classList.toggle("apertado", layout.portrait || layout.u < 0.75);
      Object.assign(this.felt.style, { left: `${layout.table.left}px`, top: `${layout.table.top}px`, width: `${layout.table.width}px`, height: `${layout.table.height}px` });
      Object.assign(this.center.style, { left: `${layout.center.x}px`, top: `${layout.center.y}px` });
      this.session.seats.forEach((_, seat) => {
        const p = this.spot(seat);
        Object.assign(this.seats[seat].el.style, { left: `${p.x}px`, top: `${p.y}px` });
        this.seats[seat].el.classList.toggle("acima", p.y < layout.center.y);
        if (this.betEls[seat]) this.placeBet(seat);
      });
      this.placeDealer();
    }
    /** O jogador fica sempre embaixo; os demais seguem em sentido horário. */
    spot(seat) {
      const n = this.session.seats.length;
      return this.layout.places[(seat - (this.mySeat ?? 0) + n) % n];
    }
    placeBet(seat) {
      const { bet } = this.spot(seat);
      Object.assign(this.betEls[seat].style, { left: `${bet.x}px`, top: `${bet.y}px` });
    }
    placeDealer() {
      const button_ = this.session.blinds?.button;
      this.dealer.hidden = button_ === void 0;
      if (button_ === void 0) return;
      const { button: b } = this.spot(button_);
      Object.assign(this.dealer.style, { left: `${b.x}px`, top: `${b.y}px` });
    }
    deckPoint() {
      const p = this.layout.center;
      return { x: p.x, y: p.y - this.layout.table.height * 0.34 };
    }
    potPoint() {
      return this.motion.center(this.potStack, this.stage);
    }
    // ================================================== desenho completo
    /** Redesenha a mesa inteira a partir do estado salvo. */
    sync() {
      const s2 = this.session, hand = s2.hand;
      this.updateTitle();
      for (const seat in this.betEls) this.removeBet(Number(seat));
      s2.seats.forEach((seat, i) => {
        const v = this.seats[i];
        v.clearHand();
        v.setStack(seat.stack);
        v.setOut(seat.status === "out" || seat.status === "away", seat.place);
        v.setTurn(false);
        v.setPosition(null);
      });
      fill(this.board);
      this.setPhase(null);
      this.showPots([]);
      if (!hand) {
        this.controls.idle();
        return;
      }
      this.namePositions(hand);
      const over = hand.phase === "complete";
      for (const p of hand.players) {
        const v = this.seats[p.seat];
        v.setStack(over ? s2.seats[p.seat].stack || p.stack : p.stack, p.allIn);
        if (!over && p.bet > 0) this.setBet(p.seat, p.bet);
        if (p.folded) {
          v.setFolded(true);
          if (!v.hero) continue;
        }
        const open = v.hero || hand.revealed || over && hand.result.showdown.some((e) => e.seat === p.seat && e.shown);
        for (const c of p.hole) v.addCard(open ? c : null, { up: open, design: v.hero ? this.app.settings.cardFace : "mini" });
        if (open && !v.hero) v.el.classList.add("revelado");
      }
      for (const c of hand.board) this.boardCard(c, true);
      this.setPhase(over ? "showdown" : hand.phase);
      this.showPots(over ? [] : settledPots(hand));
      this.updateTotal();
      const mine = hand.players.find((p) => p.seat === this.mySeat);
      if (mine) this.insight.setHand(mine.hole, hand.board, mine.folded);
      this.rebuildLog(hand);
      if (hand.revealed && !over) this.updateOdds();
      this.controls.idle();
      if (hand.toAct !== null) this.seats[hand.toAct].setTurn(true);
    }
    /** Cartas pequenas usam o índice grande, para continuarem legíveis no celular. */
    get boardDesign() {
      return this.layout?.card < 52 ? "jumbo" : this.app.settings.cardFace;
    }
    /** @param {number} card @param {boolean} up */
    boardCard(card, up) {
      const el = playingCard(card, { up, design: this.boardDesign });
      el.dataset.carta = String(card);
      this.board.append(el);
      return el;
    }
    updateTitle() {
      const s2 = this.session, level = currentLevel(s2);
      const next = handsToNextLevel(s2);
      const left = s2.seats.filter((x) => x.status === "active").length;
      fill(
        this.title,
        h("strong", MODE_LABEL[s2.mode]),
        h("span", `Blinds ${chips(level.sb)}/${chips(level.bb)}${level.ante ? ` · ante ${chips(level.ante)}` : ""}`),
        next !== null && h("span.opcional", next > 0 ? `Sobem em ${next} ${next === 1 ? "mão" : "mãos"}` : "Sobem na próxima mão"),
        s2.mode === "tournament" && h("span.opcional", `${left} de ${s2.seats.length} jogadores`),
        s2.handNo > 0 && h("span.opcional", `Mão ${s2.handNo}`)
      );
    }
    namePositions(hand) {
      const names = positionNames(hand.players.map((p) => p.seat), hand.blinds);
      this.seats.forEach((v, i) => v.setPosition(names[i] || null));
      this.placeDealer();
    }
    setPhase(phase) {
      const index2 = PHASES.findIndex(([id]) => id === phase);
      [...this.phases.children].forEach((li, i) => {
        li.classList.toggle("atual", i === index2);
        li.classList.toggle("feita", i < index2);
        if (i === index2) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
      });
    }
    // ================================================== fichas
    setBet(seat, amount) {
      this.bets[seat] = amount;
      let el = this.betEls[seat];
      if (!el) {
        el = h("div.aposta", { dataset: { assento: seat } }, h("span.aposta-fichas"), h("span.aposta-valor"));
        this.betEls[seat] = el;
        this.stage.insertBefore(el, this.fx);
        this.placeBet(seat);
      }
      el.firstChild.innerHTML = chipStack(amount, this.layout?.portrait ? 1 : 2);
      el.lastChild.textContent = chipsShort(amount);
      this.updateTotal();
      return el;
    }
    removeBet(seat) {
      this.betEls[seat]?.remove();
      delete this.betEls[seat];
      delete this.bets[seat];
    }
    /** @param {Array<{ amount: number }>} pots */
    showPots(pots) {
      this.settled = pots.reduce((sum, p) => sum + p.amount, 0);
      this.potStack.innerHTML = this.settled ? chipStack(this.settled) : "";
      fill(this.sidePots, pots.length > 1 && pots.map((p, i) => h("span", i === 0 ? "Principal " : `Lateral ${pots.length > 2 ? i : ""} `, h("b", chipsShort(p.amount)))));
      this.updateTotal();
    }
    updateTotal() {
      const total = (this.settled || 0) + Object.values(this.bets).reduce((a, b) => a + b, 0);
      this.potValue.textContent = chips(total);
      this.pot.classList.toggle("vazio", total === 0);
    }
    /** Fichas soltas que voam de um ponto a outro. */
    async flyChips(amount, from, to, { duration: duration2 = 420, delay = 0 } = {}) {
      if (!this.motion.active) return;
      const el = h("span.ficha-voadora", { html: chipStack(amount, this.layout?.portrait ? 1 : 2) });
      Object.assign(el.style, { left: `${from.x}px`, top: `${from.y}px` });
      this.fx.append(el);
      await this.motion.run(el, [
        { transform: "translate(-50%,-50%) translate(0,0)" },
        { transform: `translate(-50%,-50%) translate(${(to.x - from.x) * 0.5}px, ${(to.y - from.y) * 0.5 - 14 * this.layout.u}px)`, offset: 0.5 },
        { transform: `translate(-50%,-50%) translate(${to.x - from.x}px, ${to.y - from.y}px)` }
      ], { duration: duration2, delay, easing: "cubic-bezier(.4,.1,.3,1)", fill: "both" });
      el.remove();
    }
    // ================================================== eventos do motor
    /** @param {import('../../../../shared/core/hand.js').HandEvent[]} events */
    async play(events) {
      this.motion.pace = Math.max(0.05, this.pace);
      for (const e of events) {
        const handler = this[`on_${e.t.replace("-", "_")}`];
        if (handler) await handler.call(this, e);
        if (this.controller.stopped) return;
      }
    }
    wait(ms) {
      return this.controller.wait(ms * this.pace);
    }
    async on_level({ level }) {
      this.audio.play("level");
      await this.announce(`Blinds ${chips(level.sb)}/${chips(level.bb)}${level.ante ? ` · ante ${chips(level.ante)}` : ""}`);
    }
    async on_hand_start() {
      const s2 = this.session;
      for (const seat in this.betEls) this.removeBet(Number(seat));
      this.insight.clear();
      this.insight.setHand([], []);
      fill(this.logList);
      fill(this.board);
      this.showPots([]);
      s2.seats.forEach((seat, i) => {
        this.seats[i].clearHand();
        this.seats[i].setTurn(false);
        this.seats[i].setOut(seat.status === "out" || seat.status === "away", seat.place);
        if (s2.hand.players.some((p) => p.seat === i)) this.seats[i].setStack(s2.hand.players.find((p) => p.seat === i)?.startStack ?? seat.stack);
      });
      this.updateTitle();
      this.setPhase("preflop");
      const before = this.dealer.hidden ? null : this.motion.center(this.dealer, this.stage);
      this.namePositions(s2.hand);
      if (before) this.motion.arrive(this.dealer, before, this.stage, { duration: 380 });
      this.controls.idle();
      this.note(`Mão ${s2.hand.handNo}`, "titulo");
      this.audio.play("shuffle");
      await this.wait(420);
    }
    async on_post({ seat, kind, amount, stack, allIn }) {
      const v = this.seats[seat];
      v.setStack(stack, allIn);
      this.audio.play("chips", 2);
      const label = { sb: "Small blind", bb: "Big blind", ante: "Ante" }[kind];
      this.note([this.who(seat), ` ${label.toLowerCase()} `, h("b", chips(amount))]);
      const from = this.motion.center(v.el, this.stage);
      if (kind === "ante") {
        await this.flyChips(amount, from, this.potPoint(), { duration: 300 });
        this.showPots([{ amount: (this.settled || 0) + amount }]);
      } else {
        const el = this.setBet(seat, (this.bets[seat] || 0) + amount);
        await this.motion.arrive(el, from, this.stage, { duration: 240, scale: 0.8 });
      }
    }
    async on_deal({ order }) {
      const hand = this.session.hand;
      const from = this.deckPoint();
      const flights = [];
      let k2 = 0;
      for (let round = 0; round < 2; round++) {
        for (const seat of order) {
          const v = this.seats[seat];
          const card = v.hero ? hand.players.find((p) => p.seat === seat).hole[round] : null;
          const el = v.addCard(card, { up: false, design: v.hero ? this.app.settings.cardFace : "mini" });
          if (this.motion.active) {
            const delay = k2 * 78;
            flights.push(this.motion.arrive(el, from, this.stage, { duration: 300, delay, spin: -160 + round * 30, scale: 0.7, lift: 10 }));
            const pan = (this.spot(seat).x / this.stage.clientWidth - 0.5) * 1.2;
            setTimeout(() => {
              if (!this.controller.stopped && !document.hidden) this.audio.play("deal", pan);
            }, delay * this.pace);
          }
          k2++;
        }
      }
      await Promise.all(flights);
      await this.wait(this.motion.active ? 60 : 260);
      const mine = hand.players.find((p) => p.seat === this.mySeat);
      if (mine) {
        const hero = this.seats[this.mySeat];
        mine.hole.forEach((c, i) => hero.cards.children[i].reveal(c, this.app.settings.cardFace));
        this.audio.play("flip");
        this.insight.setHand(mine.hole, []);
        await this.wait(260);
      }
    }
    async on_turn({ seat }) {
      this.seats.forEach((v, i) => v.setTurn(i === seat));
      const mine = this.session.hand.players.find((p) => p.seat === this.mySeat);
      if (seat === this.mySeat || !mine) return;
      const waiting = `Vez de ${this.session.seats[seat].name}`;
      if (mine.folded) this.controls.idle({ message: this.controller.skipping ? "Avançando…" : waiting, skip: this.controller.canSkip });
      else if (mine.allIn) this.controls.idle({ message: "Você está all-in" });
      else this.controls.idle({ message: waiting, pre: true });
    }
    thinking(seat, ms) {
      this.seats[seat].setTurn(true, Math.max(ms * 1.35, 300));
    }
    async on_action({ seat, street, type, amount, to, allIn, stack, raises }) {
      const v = this.seats[seat];
      v.setTurn(false);
      const verb = type === "raise" && street === "preflop" && raises > 1 && raises <= 4 ? `${raises + 1}-bet` : ACTION_TEXT[type];
      const text2 = allIn && type !== "fold" ? type === "call" ? "Call all-in" : "All-in" : type === "bet" || type === "raise" ? `${verb} ${chipsShort(to)}` : type === "call" ? `Call ${chipsShort(amount)}` : ACTION_TEXT[type];
      v.setAction(text2, allIn && type !== "fold" ? "allin" : type);
      this.note([
        this.who(seat),
        " ",
        { fold: "desiste", check: "passa", call: "paga ", bet: "aposta ", raise: "aumenta para " }[type],
        type === "fold" || type === "check" ? "" : h("b", chips(type === "call" ? amount : to)),
        allIn ? " e está all-in" : ""
      ], type);
      if (type === "fold") {
        this.audio.play("fold");
        if (v.hero) {
          v.setFolded(true);
          this.insight.setHand(this.session.hand.players.find((p) => p.seat === seat).hole, this.session.hand.board, true);
          await this.wait(200);
        } else {
          const to_ = this.deckPoint();
          await Promise.all([...v.cards.children].map((c, i) => this.motion.depart(c, to_, this.stage, { duration: 260, delay: i * 40, spin: 90, scale: 0.6 })));
          v.cards.textContent = "";
          v.setFolded(true);
        }
      } else if (type === "check") {
        this.audio.play("check");
        await this.wait(260);
      } else {
        v.setStack(stack, allIn);
        this.audio.play(allIn ? "allin" : "chips", 2 + Math.min(5, amount / this.session.hand.bb / 3));
        const from = this.motion.center(v.el, this.stage);
        const el = this.setBet(seat, to);
        await this.motion.arrive(el, from, this.stage, { duration: 280, scale: 0.8, lift: 8 });
        if (allIn) await this.wait(350);
      }
      await this.wait(120);
    }
    async on_uncalled({ seat, amount, stack }) {
      const left = (this.bets[seat] || 0) - amount;
      const { bet } = this.spot(seat);
      if (left > 0) this.setBet(seat, left);
      else this.removeBet(seat);
      this.updateTotal();
      this.note([h("b", chips(amount)), " devolvidas a ", this.who(seat)]);
      await this.flyChips(amount, bet, this.motion.center(this.seats[seat].el, this.stage), { duration: 320 });
      this.seats[seat].setStack(stack);
    }
    async on_collect({ pots }) {
      const seats = Object.keys(this.betEls).map(Number);
      if (seats.length) {
        await this.wait(160);
        this.audio.play("pot");
        const to = this.potPoint();
        await Promise.all(seats.map((s2) => this.motion.depart(this.betEls[s2], to, this.stage, { duration: 340, scale: 0.8 })));
        seats.forEach((s2) => this.removeBet(s2));
      }
      this.showPots(pots);
      this.session.hand.players.forEach((p) => {
        if (!p.folded && !this.seats[p.seat].stack.classList.contains("tudo")) this.seats[p.seat].setAction(null);
      });
    }
    async on_street({ phase, cards, board }) {
      if (this.session.hand.revealed) await this.wait(phase === "river" ? 900 : 600);
      this.setPhase(phase);
      this.controls.idle();
      const label = PHASES.find(([id]) => id === phase)[1];
      this.note([label, " ", cards.map((c) => this.cardWord(c))], "rua");
      const from = this.deckPoint();
      const els = cards.map((c) => this.boardCard(c, false));
      await Promise.all(els.map((el, i) => {
        if (this.motion.active) setTimeout(() => this.audio.play("deal"), i * 90 * this.pace);
        return this.motion.arrive(el, from, this.stage, { duration: 300, delay: i * 90, spin: -20, scale: 0.75, lift: 8 });
      }));
      for (const [i, el] of els.entries()) {
        el.reveal(cards[i], this.boardDesign);
        this.audio.play("flip");
        await this.wait(phase === "flop" ? 110 : 60);
      }
      await this.wait(260);
      const mine = this.session.hand.players.find((p) => p.seat === this.mySeat);
      if (mine) this.insight.setHand(mine.hole, board, mine.folded);
      if (this.session.hand.revealed) this.updateOdds(board);
      await this.wait(200);
    }
    async on_reveal({ hands }) {
      this.note("All-in: cartas na mesa", "rua");
      this.controls.idle({ message: "All-in: bordo correndo até o river" });
      await this.wait(250);
      for (const { seat, cards } of hands) this.openCards(seat, cards);
      this.audio.play("flip");
      this.session.hand.players.forEach((p) => {
        if (!p.folded) this.seats[p.seat].setAction(null);
      });
      this.updateOdds([...this.board.children].map((el) => Number(
        /** @type {HTMLElement} */
        el.dataset.carta
      )));
      await this.wait(900);
    }
    openCards(seat, cards) {
      const v = this.seats[seat];
      if (v.hero) return;
      if (!v.cards.children.length) for (let i = 0; i < 2; i++) v.addCard(null, { up: false });
      v.el.classList.add("revelado");
      cards.forEach((c, i) => {
        const el = (
          /** @type {any} */
          v.cards.children[i]
        );
        el.reveal(c, "mini");
        el.dataset.carta = String(c);
      });
    }
    updateOdds(board = this.session.hand.board) {
      const alive = this.session.hand.players.filter((p) => !p.folded);
      const odds = openOdds(alive.map((p) => p.hole), board, fastRng(Math.random() * 2 ** 31 | 0));
      alive.forEach((p, i) => this.seats[p.seat].setOdds(board.length === 5 ? null : odds[i]));
    }
    async on_showdown({ hands }) {
      this.setPhase("showdown");
      this.controls.idle();
      this.seats.forEach((v) => {
        v.setTurn(false);
        v.setOdds(null);
      });
      const already = this.session.hand.revealed;
      for (const e of hands) {
        const v = this.seats[e.seat];
        v.setAction(null);
        if (e.shown) {
          if (!already) {
            this.openCards(e.seat, e.cards);
            this.audio.play("flip");
          }
          v.setHand(describe(e.score));
          this.note([this.who(e.seat), " mostra ", e.cards.map((c) => this.cardWord(c)), ` ${describe(e.score)}`]);
          await this.wait(already ? 120 : 520);
        } else {
          this.note([this.who(e.seat), v.hero ? " perde e não mostra as cartas" : " descarta sem mostrar"]);
          if (v.hero) v.setHand(describe(e.score));
          else v.setAction("Não mostrou", "fold");
          await this.wait(200);
        }
      }
      await this.wait(250);
    }
    async on_award({ index: index2, count, amount, shares, score: score2, stacks }) {
      const winners = Object.keys(shares).map(Number);
      const hand = this.session.hand;
      this.highlight(score2 === null ? [] : winners);
      this.seats.forEach((v, i) => v.setWinner(winners.includes(i)));
      const potName = count === 1 ? "o pote" : index2 === 0 ? "o pote principal" : `o pote lateral${count > 2 ? ` ${index2}` : ""}`;
      for (const s2 of winners) this.note([this.who(s2), ` ganha ${winners.length > 1 ? "parte d" : ""}${potName}: `, h("b", chips(shares[s2]))], "vitoria");
      if (score2 !== null) await this.wait(520);
      const heroWins = winners.includes(this.mySeat);
      if (heroWins) this.audio.play("win");
      else this.audio.play("pot");
      const from = this.potPoint();
      await Promise.all(winners.map((s2) => this.flyChips(shares[s2], from, this.motion.center(this.seats[s2].el, this.stage), { duration: 560 })));
      for (const s2 of winners) {
        this.seats[s2].setStack(stacks[s2]);
        this.seats[s2].setAction(`+${chipsShort(shares[s2])}`, "ganho");
      }
      this.showPots([{ amount: Math.max(0, (this.settled || 0) - amount) }].filter((p) => p.amount));
      await this.wait(score2 === null ? 500 : 900);
      if (index2 === 0 && !heroWins && hand.players.some((p) => p.seat === this.mySeat && !p.folded)) this.audio.play("lose");
    }
    /** Destaca as cinco cartas de quem venceu e apaga as demais. */
    highlight(winners) {
      const hand = this.session.hand;
      const cards = new Set(winners.flatMap((s2) => bestFive([...hand.players.find((p) => p.seat === s2).hole, ...hand.board])));
      this.stage.querySelectorAll(".carta").forEach((el) => {
        const value2 = (
          /** @type {HTMLElement} */
          el.dataset.carta
        );
        const owner = el.closest(".lugar");
        const relevant = el.closest(".bordo") || owner && winners.some((s2) => this.seats[s2].el === owner);
        el.classList.toggle("premiada", winners.length > 0 && value2 !== void 0 && cards.has(Number(value2)) && Boolean(relevant));
        el.classList.toggle("apagada", winners.length > 0 && value2 !== void 0 && !(cards.has(Number(value2)) && relevant));
      });
    }
    async on_hand_end() {
      this.setPhase("showdown");
    }
    // ================================================== interface com o controlador
    /**
     * Pede a jogada. `left` é o tempo restante em ms; com `remote`, quem decide o que fazer no fim do tempo é o servidor.
     * @returns {Promise<import('../../../../shared/core/rules.js').Action|null>}
     */
    ask({ view, clock: clock2, left = clock2 * 1e3, remote = false }) {
      const pre = this.controls.takePre(view);
      if (pre) {
        this.controls.idle();
        return this.wait(180).then(() => (
          /** @type {any} */
          pre
        ));
      }
      this.audio.play("turn");
      if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false && this.app.settings.sound) {
        try {
          navigator.vibrate(30);
        } catch {
        }
      }
      return new Promise((resolve) => {
        const seat = this.seats[view.seat];
        const finish2 = (action) => {
          clearInterval(this.clockTimer);
          seat.setTurn(false);
          this.cancelAsk = () => {
          };
          resolve(action);
        };
        this.cancelAsk = () => {
          this.controls.idle();
          finish2(remote ? null : { type: "fold" });
        };
        seat.setTurn(true, clock2 * 1e3, left);
        this.controls.show(view, finish2);
        if (!clock2) return;
        let last = Date.now();
        this.clockTimer = setInterval(() => {
          const now = Date.now();
          if (this.controller.paused) {
            seat.timer?.pause();
            last = now;
            return;
          }
          if (seat.timer?.playState === "paused") seat.timer.play();
          const before = Math.ceil(left / 1e3);
          left -= now - last;
          last = now;
          const seconds2 = Math.ceil(left / 1e3);
          seat.el.classList.toggle("apressado", seconds2 <= 5);
          if (seconds2 !== before && seconds2 <= 5 && seconds2 > 0) this.audio.play("tick");
          if (left <= 0 && remote) {
            this.controls.idle({ message: "Tempo esgotado" });
            finish2(null);
          } else if (left <= 0) {
            const action = view.legal.canCheck ? { type: "check" } : { type: "fold" };
            toast(view.legal.canCheck ? "Tempo esgotado: check automático" : "Tempo esgotado: fold automático");
            this.controls.idle();
            finish2(action);
          }
        }, 100);
      }).finally(() => this.seats[view.seat].el.classList.remove("apressado"));
    }
    cancelAsk() {
    }
    advice(advice) {
      if (advice) this.insight.setAdvice(advice, this.session.mode === "training");
      else this.insight.setAdvice(null, false);
    }
    reviewed(review2) {
      this.insight.setReview(review2);
    }
    async summary({ eliminated, rebought }) {
      this.updateTitle();
      for (const seat of eliminated) {
        this.seats[seat.seat].setOut(true, seat.place);
        this.note([this.who(seat.seat), ` sai em ${seat.place}º lugar`], "rua");
        if (seat.seat !== this.mySeat) await this.announce(`${seat.name} sai em ${seat.place}º lugar`);
      }
      for (const seat of rebought) {
        this.seats[seat.seat].setStack(seat.stack);
        this.note([this.who(seat.seat), " recompra ", h("b", chips(seat.stack))]);
      }
      this.seats.forEach((v, i) => {
        if (this.session.seats[i].status === "active") v.setStack(this.session.seats[i].stack);
      });
      await this.wait(this.session.hand.result.showdown.length ? 1300 : 300);
    }
    async askRebuy() {
      const s2 = this.session;
      const free = s2.mode === "training";
      const bankroll = this.app.profile.bankroll;
      const amount = Math.min(s2.config.stack, free ? Infinity : bankroll);
      const minimum = s2.config.bb * 2;
      if (amount < minimum) {
        await dialog({ title: "Suas fichas acabaram", body: h("p", "O saldo não cobre uma recompra nesta mesa. No menu, você pode recarregar fichas virtuais de graça."), actions: [{ label: "Ver resultado", value: null, kind: "ouro" }] });
        return null;
      }
      this.controller.pause();
      const choice = await dialog({
        title: "Suas fichas acabaram",
        body: h("p", free ? "No treinamento as fichas são livres. Continuar na mesa?" : `Recomprar ${chips(amount)} fichas virtuais e seguir jogando? Seu saldo é de ${chips(bankroll)}.`),
        actions: [{ label: `Recomprar ${chips(amount)}`, value: amount, kind: "ouro" }, { label: "Sair da mesa", value: null }]
      });
      this.controller.unpause();
      return choice;
    }
    finished(record) {
      if (record.hands === 0) {
        this.nav.go("menu");
        return;
      }
      const won = record.net > 0;
      this.audio.play(record.place === 1 && isKnockout(this.session) ? "triumph" : won ? "win" : "lose");
      this.nav.go("results", { record, session: this.session });
    }
    skip() {
      this.controller.skipping = true;
      this.motion.pace = 0.12;
    }
    // ================================================== textos
    who(seat) {
      return h("span", { class: seat === this.mySeat ? "eu" : "" }, seat === this.mySeat ? "Você" : this.session.seats[seat].name);
    }
    cardWord(c) {
      return h("span.carta-texto", { class: `naipe-${"cdhs"[c & 3]}` }, cardText(c));
    }
    note(content, kind = "") {
      const near = this.logList.scrollHeight - this.logList.scrollTop - this.logList.clientHeight < 60;
      this.logList.append(h("li", { dataset: { tipo: kind } }, content));
      if (near) this.logList.scrollTop = this.logList.scrollHeight;
    }
    /** Refaz o registro ao retomar uma partida. */
    rebuildLog(hand) {
      fill(this.logList);
      this.note(`Mão ${hand.handNo}`, "titulo");
      let street = "preflop";
      for (const a of hand.actions) {
        if (a.street !== street) {
          street = a.street;
          const n = { flop: [0, 3], turn: [3, 4], river: [4, 5] }[street];
          this.note([PHASES.find(([id]) => id === street)[1], " ", hand.board.slice(n[0], n[1]).map((c) => this.cardWord(c))], "rua");
        }
        this.note([
          this.who(a.seat),
          " ",
          { fold: "desiste", check: "passa", call: "paga ", bet: "aposta ", raise: "aumenta para " }[a.type],
          a.type === "fold" || a.type === "check" ? "" : h("b", chips(a.type === "call" ? a.amount : a.to)),
          a.allIn ? " e está all-in" : ""
        ], a.type);
      }
    }
    async announce(text2) {
      this.banner.textContent = text2;
      this.banner.hidden = false;
      await this.motion.run(this.banner, [{ opacity: 0, transform: "translate(-50%,-50%) scale(.96)" }, { opacity: 1, transform: "translate(-50%,-50%)" }], { duration: 260 });
      await this.wait(1150);
      this.banner.hidden = true;
    }
    toggleLog(show = this.log.hidden) {
      this.log.hidden = !show;
      this.logList.scrollTop = this.logList.scrollHeight;
      this.place();
    }
    // ================================================== pausa
    async openPause() {
      if (this.controller.stopped || this.pauseOpen) return;
      this.pauseOpen = true;
      this.controller.pause();
      this.audio.play("tap");
      const s2 = this.session, set = this.app.settings;
      const betweenHands = !s2.hand || s2.hand.phase === "complete";
      const missing = s2.config.stack - this.me.stack;
      const canTopUp = !isKnockout(s2) && missing > 0 && betweenHands;
      const info = `${MODE_LABEL[s2.mode]}, mão ${s2.handNo}. ${this.app.storage.persistent ? "A partida está salva neste aparelho." : "Este navegador bloqueou o armazenamento: a partida vale só até fechar a página."}`;
      const choice = await dialog({
        title: "Jogo pausado",
        wide: true,
        body: h(
          "div.pausa",
          h("p", info),
          segmented({ label: "Velocidade", value: set.speed, options: Object.entries(SPEEDS).map(([value2, x]) => ({ value: value2, label: x.label })), onchange: (speed) => this.app.configure({ speed }) }),
          range({ label: "Volume", value: Math.round(set.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => {
            this.app.configure({ volume: v / 100, sound: v > 0 });
            this.audio.play("chips", 2);
          } }),
          toggle({ label: "Animações", checked: set.animations, onchange: (animations) => this.app.configure({ animations }) }),
          s2.mode !== "training" && toggle({ label: "Informações estratégicas", hint: "Equidade, pot odds e sugestões na sua vez", checked: set.hints, onchange: (hints) => this.app.configure({ hints }) }),
          h("details.pausa-ranking", h("summary", "Ranking das mãos"), rankingList(true)),
          !isKnockout(s2) && missing > 0 && !betweenHands && h("p.campo-dica", "Para completar suas fichas, pause entre duas mãos.")
        ),
        actions: [
          { label: "Continuar", value: "resume", kind: "ouro" },
          ...canTopUp ? [{ label: `Completar ${chips(missing)} fichas`, value: "topup" }] : [],
          { label: "Salvar e ir ao menu", value: "menu" },
          { label: s2.mode === "tournament" ? "Abandonar torneio" : "Encerrar partida", value: "quit", kind: "perigo" }
        ],
        dismiss: "resume"
      });
      this.pauseOpen = false;
      if (choice === "menu") {
        this.nav.go("menu");
        return;
      }
      if (choice === "quit" && await this.confirmQuit()) {
        this.controller.quit();
        return;
      }
      if (choice === "topup") {
        try {
          this.controller.buy(Math.min(missing, s2.mode === "training" ? missing : this.app.profile.bankroll));
          this.audio.play("chips", 5);
        } catch (error) {
          toast(
            /** @type {Error} */
            error.message
          );
        }
      }
      if (choice !== null) this.controller.unpause();
    }
    confirmQuit() {
      const s2 = this.session;
      const midHand = s2.hand && s2.hand.phase !== "complete" && s2.hand.players.some((p) => p.seat === this.mySeat && !p.folded);
      const text2 = s2.mode === "tournament" ? "Você será eliminado na colocação atual e a entrada não é devolvida." : `${midHand ? "O que você já apostou nesta mão fica no pote. " : ""}${s2.mode === "training" ? "O treino termina aqui." : `Suas fichas voltam para o saldo.`}`;
      return dialog({ title: s2.mode === "tournament" ? "Abandonar o torneio?" : "Encerrar a partida?", body: h("p", text2), actions: [{ label: s2.mode === "tournament" ? "Abandonar" : "Encerrar", value: true, kind: "perigo" }, { label: "Voltar ao jogo", value: false }], dismiss: false });
    }
  };

  // client/js/online/people.js
  var countdown = (ms) => {
    const s2 = Math.max(0, Math.ceil(ms / 1e3));
    return `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, "0")}`;
  };
  async function attempt(request) {
    try {
      await request;
      return true;
    } catch (error) {
      toast(error.message);
      return false;
    }
  }
  var quality = (ms) => ms === null ? "" : ms < 120 ? "boa" : ms < 280 ? "media" : "ruim";
  var QUALITY = { boa: "boa", media: "razoável", ruim: "lenta", "": "medindo" };
  function signal(ms) {
    const q = quality(ms);
    return h(
      "span.sinal",
      { dataset: { sinal: q }, title: ms === null ? "Medindo a conexão" : `Conexão ${QUALITY[q]}: ${ms} ms de ida e volta` },
      h("i"),
      h("i"),
      h("i"),
      h("span", ms === null ? "…" : `${ms} ms`)
    );
  }
  function signalChip(online2) {
    const el = h("span.sinal-proprio");
    const draw2 = () => fill(el, online2.status === "online" ? signal(online2.latency) : h("span.sinal", { dataset: { sinal: "fora" } }, h("i"), h("i"), h("i"), h("span", "sem conexão")));
    const offs = [online2.on("latency", draw2), online2.on("status", draw2)];
    draw2();
    return { el, destroy: () => offs.forEach((off) => off()) };
  }
  async function personMenu(online2, member) {
    const hushed = online2.hushed.has(member.id);
    const host = online2.isHost;
    const choice = await dialog({
      title: member.name,
      body: h(
        "div.pessoa-acoes",
        option(hushed ? "Voltar a ver as mensagens" : "Ocultar mensagens só para mim", "hush"),
        host && option(member.muted ? "Liberar no chat" : "Silenciar no chat para todos", "mute"),
        host && option("Passar a função de anfitrião", "host", !member.online),
        host && option("Remover da sala", "kick", false, "perigo")
      ),
      actions: [{ label: "Fechar", value: null }]
    });
    if (choice === "hush") {
      if (hushed) online2.hushed.delete(member.id);
      else online2.hushed.add(member.id);
      online2.emit("hushed");
      toast(hushed ? `Você voltou a ver as mensagens de ${member.name}` : `Mensagens de ${member.name} ocultas para você`);
    }
    if (choice === "mute") await attempt(online2.request(CALL.mute, { id: member.id, muted: !member.muted }));
    if (choice === "host") await attempt(online2.request(CALL.host, { id: member.id }));
    if (choice === "kick" && await dialog({
      title: `Remover ${member.name}?`,
      body: h("p", online2.room?.status === "playing" ? "A pessoa sai da mesa agora e não consegue voltar a esta sala." : "A pessoa não consegue voltar a esta sala."),
      actions: [{ label: "Remover", value: true, kind: "perigo" }, { label: "Cancelar", value: false }],
      dismiss: false
    })) await attempt(online2.request(CALL.kick, { id: member.id }));
    function option(label, value2, disabled = false, kind = "contorno") {
      return button(label, { kind, disabled, onclick: (e) => (
        /** @type {any} */
        e.target.closest("dialog").finish(value2)
      ) });
    }
  }
  async function confirmLeave(online2) {
    const playing = online2.room?.status === "playing";
    const alone = online2.room?.members.length === 1;
    const me2 = online2.game?.session.seats[online2.game.seat ?? -1];
    const knockout = ["tournament", "headsup"].includes(online2.game?.session.mode);
    const text2 = [
      playing && me2?.status === "active" ? knockout ? "Você sai da disputa na colocação atual." : "Você desiste da mão atual. Se voltar enquanto a partida durar, recebe as mesmas fichas." : "",
      alone ? "Você é a última pessoa: a sala será encerrada." : online2.isHost ? "Outra pessoa passa a ser o anfitrião." : ""
    ].filter(Boolean).join(" ") || "Para voltar, use o mesmo código.";
    if (!await dialog({ title: "Sair da sala?", body: h("p", text2), actions: [{ label: "Sair da sala", value: true, kind: "perigo" }, { label: "Ficar", value: false }], dismiss: false })) return false;
    return attempt(online2.leave());
  }
  async function copyText(text2) {
    try {
      await navigator.clipboard.writeText(text2);
      return true;
    } catch {
    }
    const area = h("textarea", { value: text2, style: { position: "fixed", opacity: "0" } });
    (document.querySelector("dialog[open]") || document.body).append(area);
    area.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
    }
    area.remove();
    return done;
  }
  async function invite(online2) {
    const url2 = online2.inviteUrl;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: "Veludo Poker", text: `Vem jogar poker comigo no Veludo. Sala ${online2.room.code}.`, url: url2 });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
      }
    }
    if (await copyText(url2)) return toast("Convite copiado. Cole na conversa com seus amigos.");
    await dialog({ title: "Copie o convite", body: h("div", h("textarea.copia", { rows: 2, readonly: true, "aria-label": "Convite", onfocus: (e) => e.target.select() }, url2)), actions: [{ label: "Fechar", value: null, kind: "ouro" }] });
  }

  // client/js/ui/screens/newGame.js
  var BLINDS = [[5, 10], [10, 20], [25, 50], [50, 100], [100, 200], [250, 500], [500, 1e3]];
  var INTRO = {
    cash: "Fichas valem o que está escrito nelas. Você pode recomprar entre as mãos e sair quando quiser.",
    tournament: "Todos começam iguais e os blinds sobem. O último com fichas vence; os melhores dividem o prêmio.",
    headsup: "Um contra um até alguém ficar com tudo. O dealer paga o small blind e fala primeiro no pré-flop.",
    training: "As fichas do treino são livres e não mexem no saldo nem nas suas estatísticas principais."
  };
  var random = secureRng();
  function defaultSetup(app, mode) {
    const s2 = app.settings;
    const count = mode === "headsup" ? 1 : mode === "tournament" ? Math.max(2, s2.opponents) : s2.opponents;
    return {
      sb: s2.bb / 2,
      bb: s2.bb,
      stackBb: s2.stackBb,
      clock: mode === "training" ? 0 : s2.clock,
      buyIn: 2500,
      pace: "regular",
      antes: true,
      rising: false,
      difficulty: s2.difficulty,
      lineup: pickLineup(count, s2.difficulty)
    };
  }
  function pickLineup(count, level, taken = []) {
    const pool = shuffle(BOTS.filter((b) => !taken.includes(b.id)), random);
    const picked = [];
    const used = {};
    for (const id of taken) used[botById(id).style] = (used[botById(id).style] || 0) + 1;
    while (picked.length < count && pool.length) {
      pool.sort((a, b) => (used[a.style] || 0) - (used[b.style] || 0));
      const bot = pool.shift();
      used[bot.style] = (used[bot.style] || 0) + 1;
      picked.push({ id: bot.id, level });
    }
    return picked;
  }
  function cleanSetup(app, mode) {
    const base = defaultSetup(app, mode);
    const setup = { ...base, ...app.profile.setups[mode] || {} };
    setup.lineup = setup.lineup.filter((x) => botById(x.id) && LEVELS[x.level]);
    const min = mode === "tournament" ? 2 : 1;
    if (setup.lineup.length < min) setup.lineup = base.lineup;
    return setup;
  }
  var stackOf = (setup) => setup.bb * setup.stackBb;
  var costOf = (mode, setup) => mode === "training" ? 0 : mode === "tournament" ? setup.buyIn : stackOf(setup);
  function newGameScreen(app, nav, { mode = "cash", setup = cleanSetup(app, mode) }) {
    const form = h("div.preparo-forma");
    const side = h("aside.preparo-resumo", { "aria-label": "Resumo da mesa" });
    const max = mode === "headsup" ? 1 : 8, min = mode === "tournament" ? 2 : 1;
    const update = (patch, redraw = false) => {
      Object.assign(setup, patch);
      if (redraw) drawForm();
      drawSide();
    };
    const setCount = (n) => {
      const { lineup } = setup;
      if (n > lineup.length) lineup.push(...pickLineup(n - lineup.length, setup.difficulty, lineup.map((x) => x.id)));
      else lineup.length = n;
      drawSide();
    };
    const setDifficulty = (level) => update({ difficulty: level, lineup: setup.lineup.map((x) => ({ ...x, level })) });
    function drawForm() {
      const custom = !BLINDS.some(([sb, bb]) => sb === setup.sb && bb === setup.bb) || setup.custom;
      const blindOptions = [...BLINDS.map(([sb, bb]) => ({ value: `${sb}/${bb}`, label: `${chips(sb)}/${chips(bb)}` })), { value: "custom", label: "Personalizado" }];
      const blindField = select({
        label: mode === "tournament" ? "Blinds iniciais" : "Blinds",
        value: (
          /** @type {any} */
          custom ? "custom" : `${setup.sb}/${setup.bb}`
        ),
        options: blindOptions,
        onchange: (v) => {
          if (v === "custom") return update({ custom: true }, true);
          const [sb, bb] = v.split("/").map(Number);
          update({ sb, bb, custom: false }, true);
        }
      });
      const customFields = custom && h(
        "div.duplo",
        numberField({ label: "Small blind", value: setup.sb, min: 1, max: 5e3, onchange: (sb) => update({ sb, bb: Math.max(setup.bb, sb) }, true) }),
        numberField({ label: "Big blind", value: setup.bb, min: 2, max: 1e4, onchange: (bb) => update({ bb, sb: Math.min(setup.sb, bb) }, true) })
      );
      const levels = segmented({ label: "Dificuldade", value: setup.lineup.every((x) => x.level === setup.lineup[0].level) ? setup.lineup[0].level : null, options: levelOptions(), onchange: setDifficulty });
      fill(
        form,
        h("p.introducao", INTRO[mode]),
        mode !== "headsup" && range({ label: "Jogadores à mesa", value: setup.lineup.length + 1, min: min + 1, max: max + 1, format: (v) => `${v}, contando você`, onchange: (v) => setCount(v - 1) }),
        levels,
        mode === "tournament" && select({ label: "Entrada", value: setup.buyIn, options: [500, 1e3, 2500, 5e3, 1e4].map((value2) => ({ value: value2, label: `${chips(value2)} fichas` })), onchange: (buyIn) => update({ buyIn }) }),
        mode !== "tournament" && blindField,
        mode !== "tournament" && customFields,
        range({ label: "Stack inicial", value: setup.stackBb, min: 20, max: 300, step: 10, format: (v) => `${chips(v * setup.bb)} (${v} big blinds)`, onchange: (stackBb) => update({ stackBb }) }),
        mode === "headsup" && toggle({ label: "Blinds progressivos", hint: "Os blinds sobem durante o duelo, que termina mais cedo", checked: setup.rising, onchange: (rising) => update({ rising }, true) }),
        (mode === "tournament" || mode === "headsup" && setup.rising) && segmented({ label: "Ritmo", value: setup.pace, options: Object.entries(PACES).map(([value2, p]) => ({ value: value2, label: p.label, hint: `${p.hint}.` })), onchange: (pace) => update({ pace }) }),
        mode === "tournament" && blindField,
        mode === "tournament" && customFields,
        mode === "tournament" && toggle({ label: "Ante do big blind", hint: "A partir do 4º nível, o big blind paga também um ante pela mesa", checked: setup.antes, onchange: (antes) => update({ antes }) }),
        segmented({ label: "Tempo de decisão", value: setup.clock, options: CLOCKS, onchange: (clock2) => update({ clock: clock2 }) })
      );
    }
    function drawSide() {
      const cost = costOf(mode, setup);
      const afford = cost <= app.profile.bankroll;
      const full = Object.keys(app.saves).length >= MAX_SAVES;
      const entrants = setup.lineup.length + 1;
      const prizes = payouts(setup.buyIn * entrants, entrants);
      fill(
        side,
        h("h2", mode === "headsup" ? "Seu adversário" : "Seus adversários"),
        h("ul.escalacao", setup.lineup.map((x) => {
          const bot = botById(x.id);
          return h("li", portrait(bot.id), h("span", h("strong", bot.name), h("span", `${STYLES[bot.style].label}, ${LEVELS[x.level].label.toLowerCase()}`)));
        })),
        h(
          "div.botoes",
          button(mode === "headsup" ? "Escolher adversário" : "Escolher adversários", { kind: "contorno", onclick: () => nav.go("opponents", { mode, setup }) }),
          button("Sortear", { icon: "dice", kind: "contorno", onclick: () => update({ lineup: pickLineup(setup.lineup.length, setup.difficulty) }) })
        ),
        mode === "tournament" && h("dl.dados", prizes.map((p, i) => [h("dt", `${i + 1}º lugar`), h("dd", chips(p))])),
        h(
          "dl.dados",
          h("dt", mode === "tournament" ? "Entrada" : "Fichas que você leva"),
          h("dd", mode === "training" ? `${chips(stackOf(setup))} de treino` : chips(cost)),
          h("dt", "Saldo depois de sentar"),
          h("dd", chips(app.profile.bankroll - cost))
        ),
        !afford && h("p.alerta", "Seu saldo não cobre esta mesa. Escolha blinds ou stack menores, ou recarregue nas configurações."),
        full && h("p.alerta", `Você já tem ${MAX_SAVES} partidas em andamento. Termine ou encerre uma no menu.`),
        button("Sentar à mesa", { kind: "ouro grande", disabled: !afford || full, onclick: start })
      );
    }
    function start() {
      try {
        const { custom, ...saved } = (
          /** @type {any} */
          setup
        );
        app.updateProfile({ setups: { ...app.profile.setups, [mode]: saved } });
        const session = buildSession(app, mode, setup);
        app.openSession(session);
        nav.go("table", { session });
      } catch (error) {
        toast(
          /** @type {Error} */
          error.message
        );
      }
    }
    drawForm();
    drawSide();
    return { el: h("main.tela", pageHeader(MODE_LABEL[mode], () => nav.go("menu")), h("div.pagina.preparo", form, side)) };
  }
  function buildSession(app, mode, setup) {
    const stack = stackOf(setup);
    const bots = setup.lineup.map((x) => {
      const bot = botById(x.id);
      return { id: bot.id, kind: (
        /** @type {const} */
        "bot"
      ), name: bot.name, avatar: bot.id, style: bot.style, level: x.level };
    });
    return createSession({
      mode,
      sb: setup.sb,
      bb: setup.bb,
      stack,
      buyIn: mode === "tournament" ? setup.buyIn : stack,
      pace: setup.pace,
      antes: setup.antes,
      rising: mode === "headsup" && setup.rising,
      clock: setup.clock
    }, [{ id: HUMAN_ID, kind: "human", name: app.profile.name, avatar: app.profile.avatar }, ...bots], random);
  }
  function opponentsScreen(app, nav, { mode = "cash", setup = cleanSetup(app, mode) }) {
    const max = mode === "headsup" ? 1 : 8, min = mode === "tournament" ? 2 : 1;
    let style = "all";
    const seats = h("ol.assentos");
    const gallery = h("div.elenco");
    const count = h("p.assentos-conta", { "aria-live": "polite" });
    const { lineup } = setup;
    function toggleBot(id) {
      const at2 = lineup.findIndex((x) => x.id === id);
      if (at2 >= 0) {
        if (lineup.length <= min) return toast(min === 1 ? "A mesa precisa de ao menos um adversário" : `O torneio precisa de ao menos ${min} adversários`);
        lineup.splice(at2, 1);
      } else if (max === 1) lineup[0] = { id, level: lineup[0]?.level || setup.difficulty };
      else if (lineup.length >= max) return toast("A mesa está cheia. Remova alguém para trocar.");
      else lineup.push({ id, level: setup.difficulty });
      draw2();
    }
    function draw2() {
      count.textContent = max === 1 ? "Toque em um perfil para desafiá-lo" : `${plural(lineup.length, "adversário", "adversários")} de ${max} lugares`;
      fill(seats, lineup.map((x, i) => {
        const bot = botById(x.id);
        const move = (d) => () => {
          [lineup[i], lineup[i + d]] = [lineup[i + d], lineup[i]];
          draw2();
        };
        return h(
          "li",
          portrait(bot.id),
          h("div.assento-texto", h("strong", bot.name), h("span", STYLES[bot.style].label)),
          select({ label: `Nível de ${bot.name}`, value: (
            /** @type {any} */
            x.level
          ), options: Object.entries(LEVELS).map(([value2, l]) => ({ value: value2, label: l.label })), onchange: (v) => {
            x.level = v;
          } }),
          max > 1 && h(
            "div.assento-acoes",
            iconButton("back", "Mover para o assento anterior", move(-1), { class: "girar", disabled: i === 0 }),
            iconButton("next", "Mover para o próximo assento", move(1), { class: "girar", disabled: i === lineup.length - 1 }),
            iconButton("close", `Remover ${bot.name}`, () => toggleBot(x.id))
          )
        );
      }));
      fill(gallery, BOTS.filter((b) => style === "all" || b.style === style).map((bot) => {
        const chosen = lineup.some((x) => x.id === bot.id);
        return h(
          "button.adversario",
          { type: "button", class: chosen ? "escolhido" : "", "aria-pressed": String(chosen), onclick: () => toggleBot(bot.id) },
          portrait(bot.id),
          h("strong", bot.name),
          styleTag(bot.style),
          h("span.adversario-bio", bot.bio),
          h("span.adversario-dica", STYLES[bot.style].summary)
        );
      }));
    }
    const filter = segmented({
      label: "Perfil",
      value: "all",
      hideLabel: true,
      options: [{ value: "all", label: "Todos" }, ...Object.entries(STYLES).map(([value2, s2]) => ({ value: value2, label: s2.label, hint: `${s2.summary}. ${s2.tip}` }))],
      onchange: (v) => {
        style = v;
        draw2();
      }
    });
    draw2();
    const back = () => nav.go("new", { mode, setup });
    return { el: h(
      "main.tela",
      pageHeader(max === 1 ? "Escolha seu adversário" : "Escolha seus adversários", back),
      h(
        "div.pagina.selecao",
        h("div.selecao-elenco", filter, gallery),
        h("aside.selecao-mesa", h("h2", max === 1 ? "No duelo" : "Na mesa, em ordem de assento"), count, seats, button("Pronto", { kind: "ouro grande", onclick: back }))
      )
    ) };
  }
  async function playAgain(app, nav, mode) {
    const setup = cleanSetup(app, mode);
    if (costOf(mode, setup) > app.profile.bankroll) {
      await dialog({ title: "Saldo insuficiente", body: h("p", `Esta mesa pede ${chips(costOf(mode, setup))} fichas e você tem ${chips(app.profile.bankroll)}. Ajuste a mesa ou recarregue no menu.`), actions: [{ label: "Ajustar a mesa", value: true, kind: "ouro" }] });
      nav.go("new", { mode });
      return;
    }
    const session = buildSession(app, mode, setup);
    try {
      app.openSession(session);
    } catch (error) {
      toast(
        /** @type {Error} */
        error.message
      );
      nav.go("menu");
      return;
    }
    nav.go("table", { session });
  }

  // client/js/online/rules.js
  var MODE_HINT = {
    cash: "Fichas valem o que está escrito nelas. Entra e sai quem quiser, entre as mãos.",
    tournament: "Todos começam iguais e os blinds sobem. Vence o último com fichas.",
    headsup: "Um contra um até alguém ficar com tudo.",
    training: "Como o cash game, com probabilidades e sugestões na vez de cada um. Não conta no placar."
  };
  var seconds = (s2) => s2 < 60 ? `${s2} s` : s2 % 60 ? `${Math.floor(s2 / 60)} min ${s2 % 60} s` : `${s2 / 60} min`;
  function rulesForm(config, onchange, { people = 1 } = {}) {
    const el = h("div.preparo-forma");
    let custom = !BLINDS.some(([sb, bb]) => sb === config.sb && bb === config.bb);
    const update = (patch, redraw = false) => {
      Object.assign(config, patch);
      onchange(patch);
      if (redraw) draw2();
    };
    function draw2() {
      const { mode } = config, knockout = mode === "tournament" || mode === "headsup";
      const blinds = select({
        label: mode === "tournament" ? "Blinds iniciais" : "Blinds",
        value: (
          /** @type {any} */
          custom ? "custom" : `${config.sb}/${config.bb}`
        ),
        options: [...BLINDS.map(([sb, bb]) => ({ value: `${sb}/${bb}`, label: `${chips(sb)}/${chips(bb)}` })), { value: "custom", label: "Personalizado" }],
        onchange: (v) => {
          custom = v === "custom";
          if (custom) return draw2();
          const [sb, bb] = v.split("/").map(Number);
          update({ sb, bb }, true);
        }
      });
      fill(
        el,
        segmented({
          label: "Modo de jogo",
          value: mode,
          options: OPTIONS.mode.map((value2) => ({ value: value2, label: MODE_LABEL[value2], hint: MODE_HINT[value2] })),
          onchange: (value2) => update({ mode: value2, antes: value2 === "tournament", ...value2 === "headsup" ? { seats: 2 } : mode === "headsup" ? { seats: Math.max(6, people) } : {} }, true)
        }),
        mode !== "headsup" && range({ label: "Lugares na mesa", value: Math.max(config.seats, people), min: Math.max(RANGES.seats[0], people), max: RANGES.seats[1], format: (v) => `até ${v} participantes`, onchange: (seats) => update({ seats }) }),
        blinds,
        custom && h(
          "div.duplo",
          numberField({ label: "Small blind", value: config.sb, min: RANGES.sb[0], max: RANGES.sb[1], onchange: (sb) => update({ sb, bb: Math.max(config.bb, sb, 2) }, true) }),
          numberField({ label: "Big blind", value: config.bb, min: RANGES.bb[0], max: RANGES.bb[1], onchange: (bb) => update({ bb, sb: Math.min(config.sb, bb) }, true) })
        ),
        range({ label: "Fichas iniciais", value: config.stackBb, min: RANGES.stackBb[0], max: RANGES.stackBb[1], step: 10, format: (v) => `${chips(v * config.bb)} (${v} big blinds)`, onchange: (stackBb) => update({ stackBb }) }),
        mode === "headsup" && toggle({ label: "Blinds progressivos", hint: "Os blinds sobem durante o duelo, que termina mais cedo", checked: config.rising, onchange: (rising) => update({ rising }, true) }),
        (mode === "tournament" || mode === "headsup" && config.rising) && segmented({ label: "Ritmo", value: config.pace, options: Object.entries(PACES).map(([value2, p]) => ({ value: value2, label: p.label, hint: `${p.hint}.` })), onchange: (pace) => update({ pace }) }),
        mode === "tournament" && select({ label: "Entrada", value: config.buyIn, options: OPTIONS.buyIn.map((value2) => ({ value: value2, label: `${chips(value2)} fichas` })), onchange: (buyIn) => update({ buyIn }) }),
        (mode === "tournament" || mode === "cash") && toggle({ label: "Ante do big blind", hint: mode === "cash" ? "Em toda mão, o big blind paga também um ante pela mesa" : "A partir do 4º nível, o big blind paga também um ante pela mesa", checked: config.antes, onchange: (antes) => update({ antes }) }),
        mode === "cash" && toggle({ label: "Permitir recompra", hint: "Quem ficar sem fichas pode voltar com o valor inicial", checked: config.rebuys, onchange: (rebuys) => update({ rebuys }) }),
        segmented({ label: "Tempo por jogada", value: config.clock, options: OPTIONS.clock.map((value2) => ({ value: value2, label: seconds(value2) })), onchange: (clock2) => update({ clock: clock2 }) }),
        segmented({ label: "Reserva de lugar para quem cair", value: config.reserve, options: OPTIONS.reserve.map((value2) => ({ value: value2, label: seconds(value2) })), onchange: (reserve) => update({ reserve }) }),
        segmented({ label: "Velocidade da mesa", value: config.speed, options: Object.entries(SPEEDS).map(([value2, s2]) => ({ value: value2, label: s2.label })), onchange: (speed) => update({ speed }) }),
        !knockout && h("p.campo-dica", "No cash game e no treinamento a partida segue até o anfitrião encerrar.")
      );
    }
    draw2();
    return el;
  }
  function rulesSummary(c) {
    const rows = [
      ["Modo", MODE_LABEL[c.mode]],
      c.mode !== "headsup" && ["Lugares", `até ${c.seats}`],
      [c.mode === "tournament" ? "Blinds iniciais" : "Blinds", `${chips(c.sb)}/${chips(c.bb)}`],
      ["Fichas iniciais", chips(c.bb * c.stackBb)],
      (c.mode === "tournament" || c.mode === "headsup" && c.rising) && ["Ritmo", PACES[c.pace].hint],
      c.mode === "tournament" && ["Entrada", chips(c.buyIn)],
      (c.mode === "tournament" || c.mode === "cash") && ["Ante do big blind", !c.antes ? "não" : c.mode === "cash" ? "em toda mão" : "a partir do 4º nível"],
      c.mode === "cash" && ["Recompra", c.rebuys ? "permitida" : "não"],
      ["Tempo por jogada", seconds(c.clock)],
      ["Reserva de lugar", seconds(c.reserve)],
      ["Velocidade", SPEEDS[c.speed].label]
    ].filter(Boolean);
    return h("div.regras", h("p.introducao", MODE_HINT[c.mode]), h("dl.dados", rows.map(([k2, v]) => [h("dt", k2), h("dd", v)])));
  }
  var prizeRows = (c, people) => payouts(c.buyIn * people, people).map((p, i) => [`${i + 1}º lugar`, chips(p)]);

  // client/js/online/entrance.js
  var tidyCode = (text2) => text2.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  function identity(app) {
    const draft = { name: app.profile.welcomed && app.profile.name !== "Você" ? app.profile.name : "", avatar: app.profile.welcomed ? app.profile.avatar : PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)] };
    const el = h("section", h("h2", "Quem é você na mesa"), profileForm(draft, (patch) => Object.assign(draft, patch), "Apelido"));
    const field = (
      /** @type {HTMLInputElement} */
      el.querySelector('input[type="text"]')
    );
    field.placeholder = "Como seus amigos chamam você";
    field.maxLength = LIMITS.name;
    return {
      el,
      field,
      /** Confirma com o servidor e guarda no perfil. @param {import('./connection.js').Online} online */
      async confirm(online2) {
        const name = draft.name.trim();
        if (name.length < 2) {
          field.focus();
          throw new Error("Escolha um apelido com pelo menos 2 letras.");
        }
        await online2.identify({ name, avatar: draft.avatar });
        app.updateProfile({ name: online2.player.name, avatar: online2.player.avatar, welcomed: true });
      }
    };
  }
  function submit(label, run) {
    const problem = h("p.alerta", { role: "alert", hidden: true });
    const say2 = (message) => {
      problem.textContent = message;
      problem.hidden = !message;
    };
    const el = button(label, { kind: "ouro grande", onclick: () => go() });
    async function go() {
      if (el.disabled) return;
      el.disabled = true;
      say2("");
      try {
        await run(say2);
      } catch (error) {
        say2(error.message);
      } finally {
        el.disabled = false;
      }
    }
    return { el, problem, go, say: say2 };
  }
  var textField = (label, props, hint) => h("div.campo", h("label", { for: props.id }, label), h("span.entrada", h("input", { type: "text", autocomplete: "off", ...props })), hint && h("p.campo-dica", hint));
  function createScreen(app, nav) {
    const online2 = nav.online;
    online2.open();
    const me2 = identity(app);
    const config = { ...DEFAULT_CONFIG, ...online2.saved.config || {} };
    const summary = h("div");
    const drawSummary = () => fill(summary, rulesSummary(config));
    const rules = rulesForm(config, drawSummary);
    drawSummary();
    const name = textField("Nome da sala", { id: "sala-nome", maxlength: LIMITS.room, placeholder: "Mesa de sexta" });
    const password = textField("Senha", { id: "sala-senha", maxlength: LIMITS.password, placeholder: "Sem senha" }, "Opcional. O código já é secreto; a senha é uma proteção a mais.");
    const send = submit("Criar sala", async () => {
      await me2.confirm(online2);
      await online2.create({ name: name.querySelector("input").value, password: password.querySelector("input").value, config });
      online2.save({ config });
      nav.go("room");
    });
    return {
      el: h("main.tela", pageHeader("Criar sala", () => nav.go("menu", { tab: "online" })), h(
        "div.pagina.preparo",
        h("div", me2.el, h("section.sala-dados", h("h2", "A sala"), h("div.duplo", name, password)), h("section", h("h2", "Regras da mesa"), rules)),
        h(
          "aside.preparo-resumo",
          { "aria-label": "Resumo da sala" },
          h("h2", "Como fica"),
          summary,
          send.problem,
          send.el,
          h("p.campo-dica", "Os bots entram na próxima tela, e as regras podem mudar até o início.")
        )
      ))
    };
  }
  function joinScreen(app, nav, { code: invited = "" }) {
    const online2 = nav.online;
    online2.open();
    const me2 = identity(app);
    const code = h("input.codigo-campo", {
      type: "text",
      id: "codigo",
      value: tidyCode(invited),
      maxlength: 12,
      autocomplete: "off",
      autocapitalize: "characters",
      spellcheck: false,
      placeholder: "ABC234",
      "aria-label": "Código da sala",
      oninput: (e) => {
        e.target.value = tidyCode(e.target.value);
        look();
      }
    });
    const password = h("input", { type: "password", id: "senha", maxlength: LIMITS.password, autocomplete: "off" });
    const passwordRow = h("div.campo", { hidden: true }, h("label", { for: "senha" }, "Senha da sala"), h("span.entrada", password));
    const found = h("div.sala-achada", { role: "status" });
    const claimRow = h("div.sala-retorno", { hidden: true });
    let asked = 0;
    async function look() {
      const ticket = ++asked;
      send.say("");
      claimRow.hidden = true;
      if (code.value.length < 6) return fill(found, h("p.campo-dica", "São 6 letras e números. O anfitrião vê o código na sala dele."));
      if (online2.status !== "online") return fill(found, h("p.campo-dica", "Conectando ao servidor…"));
      try {
        const room = await online2.request(CALL.peek, { code: code.value });
        if (ticket !== asked) return;
        passwordRow.hidden = !room.locked || room.mine;
        fill(found, h("strong", room.name), h("p.campo-dica", `${plural(room.people, "participante", "participantes")} de ${room.seats}${room.locked ? ", com senha" : ""}. ${room.mine ? "Você já está nesta sala." : room.playing ? "A partida já começou." : "Ainda na preparação."}`));
      } catch (error) {
        if (ticket !== asked) return;
        passwordRow.hidden = true;
        fill(found, h("p.campo-dica.erro", error.message));
      }
    }
    const send = submit("Entrar na sala", async () => {
      if (code.value.length !== 6) {
        code.focus();
        throw new Error("O código tem 6 letras e números.");
      }
      claimRow.hidden = true;
      await me2.confirm(online2);
      try {
        await online2.join(code.value, password.value);
      } catch (error) {
        if (error.code === "NEED_PASSWORD") {
          passwordRow.hidden = false;
          password.focus();
        }
        if (error.code === "NAME_TAKEN" && error.extra?.claimable) return offerReturn();
        throw error;
      }
      nav.go(online2.game ? "onlineTable" : "room");
    });
    function offerReturn() {
      claimRow.hidden = false;
      fill(
        claimRow,
        h("p", `Alguém chamado ${online2.player.name} está nesta sala, sem conexão no momento. Se é você, peça o lugar de volta: o anfitrião confirma. Se não é, escolha outro apelido.`),
        button("Sou eu, quero meu lugar", { kind: "contorno", onclick: async (e) => {
          e.target.disabled = true;
          try {
            await online2.request(CALL.claim, { code: code.value, password: password.value });
            fill(claimRow, h("p", "Pedido enviado. Você entra assim que o anfitrião confirmar."));
          } catch (error) {
            claimRow.hidden = true;
            send.say(error.message);
          }
        } })
      );
    }
    for (const field of [me2.field, password]) field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") send.go();
    });
    code.addEventListener("keydown", (e) => {
      if (e.key === "Enter") send.go();
    });
    const offs = [
      online2.on("status", () => {
        if (online2.status === "online") look();
      }),
      online2.on("problem", () => {
        claimRow.hidden = true;
      })
    ];
    look();
    return {
      el: h("main.tela", pageHeader("Entrar em uma sala", () => nav.go("menu", { tab: "online" })), h(
        "div.pagina.preparo.entrada-sala",
        me2.el,
        h(
          "div.sala-lado",
          h("aside.preparo-resumo", { "aria-label": "Código da sala" }, h("label.codigo-rotulo", { for: "codigo" }, "Código da sala"), code, found, passwordRow),
          h("div.entrada-enviar", claimRow, send.problem, send.el)
        )
      )),
      mounted: () => (code.value ? me2.field : code).focus({ preventScroll: true }),
      destroy: () => offs.forEach((off) => off())
    };
  }
  var row = (title, text2, onclick) => h("button.modo", { type: "button", onclick }, h("strong", title), h("span", text2), h("i", { html: icon("next") }));
  function onlineMenu(app, nav) {
    const online2 = nav.online;
    const back = h("section.retomar", { "aria-label": "Sala em andamento" });
    const state = h("div.menu-servidor");
    const busy = () => dialog({
      title: "Você já está em uma sala",
      body: h("p", `Volte à sala ${online2.room.code} ou saia dela antes de entrar em outra.`),
      actions: [{ label: "Voltar à sala", value: true, kind: "ouro" }, { label: "Fechar", value: false }],
      dismiss: false
    }).then((go) => go && nav.go(online2.game ? "onlineTable" : "room"));
    function draw2() {
      const { room } = online2;
      back.hidden = !room;
      fill(back, room && h("div.retomar-item", h(
        "button.retomar-botao",
        { type: "button", onclick: () => nav.go(online2.game ? "onlineTable" : "room") },
        h("span.retomar-icone", { html: icon("play") }),
        h("span", h("strong", `Voltar à sala ${room.code}`), h("span", `${room.name} · ${MODE_LABEL[room.config.mode].toLowerCase()} · ${online2.game ? "partida em andamento" : "na preparação"}`))
      )));
      const { url: url2 } = online2.address;
      const text2 = {
        idle: "Conectando ao servidor…",
        connecting: "Conectando ao servidor…",
        offline: "Sem conexão com o servidor. Tentando de novo…",
        replaced: "O modo Online está aberto em outra aba.",
        online: online2.isLocal ? url2 ? "Aberto para a internet" : "Aberto só neste computador e na rede local" : "Conectado ao servidor"
      }[online2.status];
      state.dataset.estado = online2.status;
      fill(
        state,
        h("p", h("i"), text2),
        online2.status === "replaced" && button("Usar aqui", { kind: "contorno", onclick: () => online2.open() }),
        online2.status === "online" && online2.isLocal && (url2 ? h("div.menu-endereco", h("span", url2.replace("https://", "")), button("Copiar endereço", { icon: "copy", kind: "contorno", onclick: async () => toast(await copyText(url2) ? "Endereço copiado" : url2) })) : h("p.campo-dica", "Para jogar com amigos de outros lugares, feche o servidor e abra pelo iniciar-online.bat."))
      );
    }
    const offs = ["room", "status", "address", "left", "closed", "session", "game", "finish"].map((event) => online2.on(event, draw2));
    draw2();
    return {
      el: h("div", back, h(
        "nav.modos",
        { "aria-label": "Jogar online" },
        row("Criar uma sala", "Você define as regras, chama bots se quiser e envia o convite.", () => online2.room ? busy() : nav.go("create")),
        row("Entrar com código", "Use as 6 letras e números que o anfitrião enviou.", () => online2.room ? busy() : nav.go("join"))
      ), state),
      open: () => online2.open(),
      destroy: () => offs.forEach((off) => off())
    };
  }

  // client/js/ui/screens/results.js
  var STREET = { preflop: "Pré-flop", flop: "Flop", turn: "Turn", river: "River" };
  function resultsScreen(app, nav, { record, session, past = false }) {
    const [title, text2] = headline(record);
    const facts = [
      ["Mãos jogadas", chips(record.hands)],
      ["Mãos vencidas", chips(record.handsWon)],
      ["Maior pote", chips(record.biggestPot)],
      ["Tempo de jogo", duration(record.playedMs)],
      record.mode === "tournament" ? ["Prêmio", chips(record.returned)] : ["Fichas no fim", chips(record.returned)],
      [record.mode === "tournament" ? "Entrada" : "Fichas compradas", chips(record.invested)],
      record.accuracy !== null && ["Decisões boas ou excelentes", percent(record.accuracy)]
    ].filter(Boolean);
    const hands = app.hands.some((x) => x.session === record.id);
    return { el: h(
      "main.tela",
      pageHeader(past ? MODE_LABEL[record.mode] : "Resultado", () => past ? nav.back() : nav.go("menu")),
      h(
        "div.pagina.resultado",
        h(
          "section.resultado-topo",
          h("h2", title),
          h("p", text2),
          record.mode !== "training" && h("p.resultado-saldo", { dataset: { sinal: Math.sign(record.net) } }, signed(record.net), h("span", " fichas"))
        ),
        h("dl.fatos", facts.map(([k2, v]) => h("div", h("dt", k2), h("dd", v)))),
        session && record.accuracy !== null && gradesBar(session.decisions),
        mistakes(session?.decisions || []),
        h(
          "section",
          h("h2", record.mode === "tournament" ? "Classificação final" : "A mesa no fim"),
          h("ol.classificacao", record.standings.map((s2, i) => h(
            "li",
            { class: s2.me ? "eu" : "" },
            h("span.classificacao-lugar", s2.place ? `${s2.place}º` : `${i + 1}º`),
            portrait(s2.avatar),
            h("strong", s2.me ? "Você" : s2.name),
            h("span", record.mode === "tournament" ? s2.prize ? `${chips(s2.prize)} fichas` : "sem prêmio" : `${chips(s2.stack)} fichas`)
          )))
        ),
        h(
          "div.botoes",
          !past && button("Jogar de novo", { kind: "ouro grande", onclick: () => playAgain(app, nav, record.mode) }),
          hands && button("Rever as mãos", { kind: "contorno grande", onclick: () => nav.go("history", { tab: "hands", session: record.id }) }),
          !past && button("Voltar ao menu", { kind: "contorno grande", onclick: () => nav.go("menu") })
        )
      )
    ) };
  }
  var say = (action, amount) => `${ACTION_LABEL[action].toLowerCase()}${amount ? ` ${chips(amount)}` : ""}`;
  var cardWord = (c) => typeof c === "number" ? h("span.carta-texto", { class: `naipe-${"cdhs"[c & 3]}` }, cardText(c)) : h("i", c);
  function headline(r) {
    if (r.mode === "tournament") {
      if (r.place === 1) return ["Campeão do torneio", `Você eliminou a mesa e venceu ${r.entrants - 1} adversários.`];
      if (r.returned > 0) return [`${r.place}º lugar, na premiação`, `Entre ${r.entrants} jogadores, você terminou na faixa premiada.`];
      return [`${r.place}º lugar`, r.reason === "encerrada" ? "Você deixou o torneio antes do fim." : "Suas fichas acabaram antes da faixa de premiação."];
    }
    if (r.mode === "headsup") {
      const rival = r.opponents[0]?.name || "o adversário";
      if (r.reason === "completa") return r.net > 0 ? ["Duelo vencido", `${rival} ficou sem fichas.`] : ["Duelo perdido", `${rival} levou todas as suas fichas.`];
      return ["Duelo encerrado", `Você saiu antes de alguém ficar com tudo contra ${rival}.`];
    }
    if (r.mode === "training") return ["Treino encerrado", `Resultado no treino: ${signed(r.net)} fichas, sem efeito no saldo.`];
    return [r.net > 0 ? "Sessão no lucro" : r.net < 0 ? "Sessão no prejuízo" : "Sessão no zero a zero", "As fichas da mesa voltaram para o seu saldo."];
  }
  function mistakes(decisions) {
    const errors = decisions.filter((d) => d.grade === "mistake" || d.grade === "inaccurate").sort((a, b) => b.loss - a.loss).slice(0, 6);
    return errors.length > 0 && h("section", h("h2", "Onde você deixou mais fichas"), h("ul.revisoes", errors.map((d) => h(
      "li",
      { dataset: { nota: d.grade } },
      h("div", h("strong", GRADES[d.grade].label), h("span", `Mão ${d.handNo}, ${STREET[d.street].toLowerCase()}`), h("span.cartas-texto", [...d.hole, ...d.board.length ? ["·"] : [], ...d.board].map(cardWord))),
      h("p", `Você fez ${say(d.action, d.amount)}; o melhor era ${say(d.best, d.bestAmount)}. Custo estimado: ${decimal(d.loss)} bb.`),
      h("p.campo-dica", d.note)
    ))));
  }
  function gradesBar(decisions) {
    const total = decisions.length;
    const counts = Object.keys(GRADES).map((k2) => [k2, decisions.filter((d) => d.grade === k2).length]);
    return h(
      "section",
      h("h2", "Suas decisões"),
      h("div.notas-barra", { "aria-hidden": "true" }, counts.filter(([, n]) => n).map(([k2, n]) => h("i", { dataset: { nota: k2 }, style: { "flex-grow": String(n) } }))),
      h("ul.notas-legenda", counts.map(([k2, n]) => h("li", { dataset: { nota: k2 } }, h("strong", `${GRADES[k2].label}: ${n}`), h("span", `${percent(
        /** @type {number} */
        n / total
      )}. ${GRADES[k2].hint}.`))))
    );
  }

  // client/js/online/finale.js
  var KNOCKOUT = ["tournament", "headsup"];
  function onlineResultsScreen(app, nav, { record, decisions = [] }) {
    const online2 = nav.online;
    const knockout = KNOCKOUT.includes(record.mode);
    const mine = record.standings.find((s2) => s2.id === online2.player.id);
    const [title, text2] = headline2(record, mine);
    const value2 = (s2) => record.mode === "tournament" ? s2.prize ? `${chips(s2.prize)} fichas` : "sem prêmio" : record.mode === "headsup" ? s2.place === 1 ? "venceu" : "" : [h("b", { dataset: { sinal: Math.sign(s2.net) } }, signed(s2.net)), h("span.so-largo", ` · ficou com ${chips(s2.stack)}`)];
    return {
      el: h("main.tela", pageHeader("Resultado", () => nav.go("room"), h("span.etiqueta", `Sala ${online2.room?.code ?? ""}`)), h(
        "div.pagina.resultado",
        h(
          "section.resultado-topo",
          h("h2", title),
          h("p", text2),
          mine && !knockout && h("p.resultado-saldo", { dataset: { sinal: Math.sign(mine.net) } }, signed(mine.net), h("span", " fichas")),
          mine && record.mode === "tournament" && mine.prize > 0 && h("p.resultado-saldo", { dataset: { sinal: 1 } }, chips(mine.prize), h("span", " fichas de prêmio"))
        ),
        h("dl.fatos.fatos-online", [["Modo", MODE_LABEL[record.mode]], ["Mãos jogadas", chips(record.hands)], ["Tempo de jogo", duration(record.playedMs)], ["Participantes", chips(record.standings.length)]].map(([k2, v]) => h("div", h("dt", k2), h("dd", v)))),
        decisions.length > 0 && gradesBar(decisions),
        mistakes(decisions),
        h(
          "section",
          h("h2", knockout ? "Classificação final" : "Resultado de cada um"),
          h("ol.classificacao", record.standings.map((s2, i) => h(
            "li",
            { class: s2 === mine ? "eu" : "" },
            h("span.classificacao-lugar", `${s2.place || i + 1}º`),
            portrait(s2.avatar),
            h("strong", s2 === mine ? "Você" : s2.name, s2.kind === "bot" && h("small", " bot")),
            h("span", value2(s2))
          )))
        ),
        h("div.botoes", button("Voltar à sala", { kind: "ouro grande", onclick: () => nav.go("room") }), button("Sair da sala", { kind: "contorno grande", onclick: () => confirmLeave(online2) })),
        h("p.campo-dica", "As fichas são virtuais, sem valor em dinheiro, e não mudam o saldo do modo Solo.")
      ))
    };
  }
  function headline2(r, mine) {
    const winner = r.standings[0];
    const early = r.reason === "encerrada";
    if (r.mode === "tournament" || r.mode === "headsup") {
      const duel = r.mode === "headsup";
      if (!mine) return [`${winner.name} venceu`, `Foram ${plural(r.hands, "mão", "mãos")} até o fim.`];
      if (mine.place === 1) return [duel ? "Duelo vencido" : "Campeão do torneio", early ? "A partida foi encerrada com você na frente em fichas." : duel ? "Todas as fichas são suas." : `Você terminou à frente de ${plural(r.standings.length - 1, "adversário", "adversários")}.`];
      if (duel) return ["Duelo perdido", early ? `A partida foi encerrada com ${winner.name} na frente.` : `${winner.name} levou todas as fichas.`];
      return [`${mine.place}º lugar${mine.prize ? ", na premiação" : ""}`, `${winner.name} venceu o torneio.`];
    }
    if (r.mode === "training") return ["Treino encerrado", "O treinamento não conta no placar da sala."];
    if (!mine) return ["Fim da partida", `${winner.name} teve o melhor resultado.`];
    if (mine === winner && mine.net > 0) return ["Melhor resultado da mesa", "Ninguém ganhou mais fichas nesta partida."];
    return [mine.net > 0 ? "Partida no lucro" : mine.net < 0 ? "Partida no prejuízo" : "Partida no zero a zero", `${winner.name} teve o melhor resultado.`];
  }

  // client/js/online/chatPanel.js
  var clock = (at2) => new Date(at2).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  var ChatPanel = class {
    /** @param {import('./connection.js').Online} online @param {{ onsound?: () => void }} [hooks] */
    constructor(online2, { onsound = () => {
    } } = {}) {
      this.online = online2;
      this.list = h("ol.conversa-lista", { role: "log", "aria-label": "Mensagens", tabindex: 0 });
      this.field = h("input", { type: "text", id: "mensagem", maxlength: LIMITS.message, autocomplete: "off", enterkeyhint: "send", placeholder: "Escreva uma mensagem", "aria-label": "Mensagem" });
      this.field.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          this.send();
        }
        if (e.key === "Escape") this.field.blur();
      });
      this.sendButton = iconButton("send", "Enviar", () => this.send());
      this.notice = h("p.conversa-aviso", { hidden: true }, "O anfitrião silenciou você.");
      this.el = h("div.conversa", this.list, this.notice, h("div.conversa-escrita", this.field, this.sendButton));
      this.offs = [
        online2.on("chat", (message) => {
          if (!message) return this.draw();
          if (message.kind === "person" && message.from !== online2.player.id && !online2.hushed.has(message.from)) onsound();
          this.add(message);
        }),
        online2.on("room", () => this.permission()),
        online2.on("hushed", () => this.draw())
      ];
      this.draw();
      this.permission();
    }
    destroy() {
      this.offs.forEach((off) => off());
      this.online.chatOpen = false;
    }
    /** Visível ao jogador: zera as não lidas. @param {boolean} open */
    setOpen(open) {
      this.online.chatOpen = open;
      if (!open) return;
      this.online.unread = 0;
      this.online.emit("read");
      this.list.scrollTop = this.list.scrollHeight;
    }
    draw() {
      fill(this.list);
      for (const m of this.online.chat) this.add(m, true);
      this.list.scrollTop = this.list.scrollHeight;
    }
    add(m, quiet = false) {
      if (m.from && this.online.hushed.has(m.from)) return;
      const near = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 80;
      const mine = m.from === this.online.player.id;
      this.list.append(m.kind === "system" ? h("li.conversa-sistema", h("span", m.text), " ", h("time", clock(m.at))) : h("li", { class: mine ? "minha" : "" }, h("div.conversa-autor", h("strong", mine ? "Você" : m.name), h("time", clock(m.at))), h("p", m.text)));
      if (this.list.children.length > 200) this.list.firstChild.remove();
      if (near || mine || quiet) this.list.scrollTop = this.list.scrollHeight;
    }
    permission() {
      const muted = Boolean(this.online.room?.members.find((m) => m.id === this.online.player.id)?.muted);
      this.field.disabled = muted;
      this.sendButton.disabled = muted;
      this.notice.hidden = !muted;
    }
    async send() {
      const text2 = this.field.value.trim();
      if (!text2) return;
      this.field.value = "";
      try {
        await this.online.request(CALL.say, { text: text2 });
      } catch (error) {
        if (!this.field.value) this.field.value = text2;
        toast(error.message);
      }
    }
  };
  function collapsibleChat(chat, online2) {
    const count = h("span.contador", { hidden: true });
    const toggle2 = h("button.conversa-topo", { type: "button", onclick: () => set(!open) }, h("h2", "Conversa"), count);
    const el = h("section.sala-conversa", toggle2, chat.el);
    let open = matchMedia("(min-width: 900px)").matches;
    const set = (value2) => {
      open = value2;
      el.classList.toggle("recolhida", !open);
      toggle2.setAttribute("aria-expanded", String(open));
      chat.setOpen(open);
      paint();
    };
    const paint = () => {
      count.hidden = !online2.unread;
      count.textContent = String(online2.unread);
    };
    const offs = [online2.on("chat", paint), online2.on("read", paint)];
    set(open);
    return { el, destroy: () => {
      offs.forEach((off) => off());
      chat.destroy();
    } };
  }

  // client/js/online/lobby.js
  var nextBot = { style: "", level: "medium" };
  function lobbyScreen(app, nav, { audio }) {
    const online2 = nav.online;
    const people = h("ul.pessoas");
    const seats = h("p.campo-dica");
    const botRow = h("div.sala-bot");
    const rules = h("div");
    const code = h("div.sala-codigo");
    const action = h("div.sala-acao");
    const scores = h("section.sala-placar");
    const title = h("h1");
    const chip = signalChip(online2);
    const chat = collapsibleChat(new ChatPanel(online2, { onsound: () => audio.play("toggle") }), online2);
    const me2 = () => online2.room.members.find((m) => m.id === online2.player.id);
    let draft = null, waiting = {}, timer = 0, wasHost = null, shown = "";
    const push = (patch) => {
      Object.assign(waiting, patch);
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const sent = waiting;
        waiting = {};
        timer = 0;
        if (!await attempt(online2.request(CALL.configure, sent))) shown = "";
        drawRules();
      }, 300);
    };
    function drawRules() {
      if (!online2.room || timer) return;
      const { config } = online2.room, host = online2.isHost;
      const now = JSON.stringify([config, host, host && online2.room.members.length + online2.room.bots.length]);
      if (now === shown || host && wasHost && shown && JSON.stringify(draft) === JSON.stringify(config)) {
        shown = now;
        return;
      }
      shown = now;
      wasHost = host;
      draft = { ...config };
      fill(rules, host ? rulesForm(draft, push, { people: online2.room.members.length + online2.room.bots.length }) : rulesSummary(config));
    }
    function drawPeople() {
      const { room, isHost } = online2;
      fill(people, room.members.map((m) => {
        const mine = m.id === online2.player.id, host = m.id === room.hostId;
        const state = !m.online ? `Sem conexão${m.until === null ? "" : `, lugar reservado por ${countdown(m.until - performance.now())}`}` : host ? "Conduz a sala" : m.ready ? "Pronto para jogar" : "Ainda não confirmou";
        return h(
          "li",
          { class: m.online ? "" : "fora", dataset: { pronto: m.ready || host ? "sim" : "nao" } },
          portrait(m.avatar),
          h(
            "span.pessoas-nome",
            h("strong", m.name),
            mine && h("span.etiqueta", "Você"),
            host && h("span.etiqueta.ouro", "Anfitrião"),
            m.muted && h("span.etiqueta", "Silenciado"),
            h("span.pessoas-estado", state)
          ),
          m.online && signal(m.latency),
          mine ? h("span.vao") : iconButton("more", `Opções de ${m.name}`, () => personMenu(online2, m))
        );
      }), room.bots.map((b) => h(
        "li",
        { dataset: { pronto: "sim" } },
        portrait(b.id),
        h("span.pessoas-nome", h("strong", b.name), h("span.etiqueta", { dataset: { estilo: b.style } }, STYLES[b.style].label), h("span.pessoas-estado", isHost ? STYLES[b.style].summary : `Bot, nível ${LEVELS[b.level].label.toLowerCase()}`)),
        isHost && select({ label: `Nível de ${b.name}`, value: (
          /** @type {any} */
          b.level
        ), options: levelOptions(), onchange: (level) => attempt(online2.request(CALL.setBot, { id: b.id, level })) }),
        isHost ? iconButton("close", `Remover ${b.name}`, () => attempt(online2.request(CALL.removeBot, { id: b.id }))) : h("span.vao")
      )));
      const free = room.config.seats - room.members.length - room.bots.length;
      seats.textContent = free === 0 ? "A mesa está completa." : free === 1 ? "Há mais um lugar." : `Há mais ${free} lugares.`;
      drawBotRow(free);
    }
    let botShape = "";
    function drawBotRow(free) {
      const shape = `${online2.isHost}|${free > 0}`;
      if (shape === botShape) return;
      botShape = shape;
      botRow.hidden = !online2.isHost;
      fill(
        botRow,
        select({ label: "Estilo do bot", value: (
          /** @type {any} */
          nextBot.style
        ), options: [{ value: "", label: "Qualquer estilo" }, ...Object.entries(STYLES).map(([value2, s2]) => ({ value: value2, label: s2.label }))], onchange: (style) => {
          nextBot.style = style;
        } }),
        select({ label: "Dificuldade", value: (
          /** @type {any} */
          nextBot.level
        ), options: levelOptions(), onchange: (level) => {
          nextBot.level = level;
        } }),
        button("Adicionar bot", { icon: "plus", kind: "contorno", disabled: free <= 0, onclick: () => attempt(online2.request(CALL.addBot, { style: nextBot.style || null, level: nextBot.level })) })
      );
    }
    const REACH = {
      internet: "O convite abre em qualquer navegador, de qualquer lugar.",
      rede: "Este convite só funciona para quem está na mesma rede (Wi-Fi). Para jogar pela internet, abra o servidor pelo iniciar-online.bat.",
      aqui: "O servidor só está acessível neste computador. Para convidar amigos, abra-o pelo iniciar-online.bat."
    };
    function drawCode() {
      const { room } = online2;
      title.textContent = room.name;
      fill(
        code,
        h("span", "Código da sala", room.locked && h("i.cadeado", { html: icon("lock"), title: "Sala com senha" })),
        h("strong", room.code),
        h(
          "div.botoes",
          button("Copiar código", { icon: "copy", kind: "contorno", onclick: async () => toast(await copyText(room.code) ? "Código copiado" : `O código é ${room.code}`) }),
          button("Convidar", { icon: "link", kind: "contorno", onclick: () => invite(online2) })
        ),
        h("p.campo-dica", REACH[online2.reach]),
        online2.isHost && h("button.ligacao", { type: "button", onclick: changePassword }, room.locked ? "Mudar ou tirar a senha" : "Proteger com senha")
      );
    }
    function drawAction() {
      const { room, isHost } = online2;
      const present = room.members.filter((m) => m.online), total = present.length + room.bots.length;
      const missing = minimumPlayers(room.config.mode) - total;
      const late = present.filter((m) => !m.ready && m.id !== room.hostId);
      const hint = missing > 0 ? missing === 1 ? "Falta ao menos um participante" : `Faltam ao menos ${missing} participantes` : late.length ? `Falta confirmar: ${late.map((m) => m.name).join(", ")}` : isHost ? "Todos prontos" : "O anfitrião já pode começar";
      const ready = me2()?.ready;
      fill(
        action,
        room.config.mode === "tournament" && total > 1 && h("dl.dados", prizeRows(room.config, total).map(([k2, v]) => [h("dt", k2), h("dd", v)])),
        isHost ? button("Começar a partida", { kind: "ouro grande", disabled: missing > 0 || late.length > 0, onclick: () => attempt(online2.request(CALL.start)) }) : button(ready ? "Pronto: aguardando o anfitrião" : "Estou pronto", { icon: ready ? "check" : void 0, kind: ready ? "contorno grande" : "ouro grande", onclick: () => attempt(online2.request(CALL.ready, { ready: !ready })) }),
        h("p.campo-dica", { role: "status" }, hint)
      );
    }
    function drawScores() {
      const { room } = online2;
      scores.hidden = !room.scores.length;
      fill(
        scores,
        h("h2", "Placar da sala"),
        h("ol.classificacao", room.scores.map((s2, i) => h(
          "li",
          { class: s2.id === online2.player.id ? "eu" : "" },
          h("span.classificacao-lugar", `${i + 1}º`),
          portrait(s2.avatar),
          h("strong", s2.name),
          h("span", h("b", { dataset: { sinal: Math.sign(s2.net) } }, signed(s2.net)), ` · venceu ${s2.wins} de ${s2.matches}`)
        ))),
        h("p.campo-dica", "Soma das partidas desde que a sala foi criada, em fichas virtuais."),
        room.last && button("Ver a última partida", { kind: "contorno", onclick: () => nav.go("onlineResults", { record: room.last }) })
      );
    }
    async function changePassword() {
      const field = h("input", { type: "text", id: "senha-sala", maxlength: 40, autocomplete: "off", placeholder: "Sem senha" });
      const ok = await dialog({
        title: "Senha da sala",
        body: h("div", h("p", "Quem já está na sala continua. Deixe em branco para abrir a quem tiver o código."), h("div.campo", h("label", { for: "senha-sala" }, "Nova senha"), h("span.entrada", field))),
        actions: [{ label: "Salvar", value: true, kind: "ouro" }, { label: "Cancelar", value: false }],
        dismiss: false
      });
      if (ok && await attempt(online2.request(CALL.password, { password: field.value }))) toast(field.value ? "Senha definida" : "Sala sem senha");
    }
    function draw2() {
      if (!online2.room) return;
      drawCode();
      drawPeople();
      drawRules();
      drawAction();
      drawScores();
    }
    draw2();
    const offs = [online2.on("room", draw2), online2.on("latency", () => online2.room && drawPeople()), online2.on("address", () => online2.room && drawCode())];
    const ticker = setInterval(() => {
      if (online2.room?.members.some((m) => !m.online)) drawPeople();
    }, 1e3);
    const header = pageHeader("", () => confirmLeave(online2), chip.el);
    header.querySelector("h1").replaceWith(title);
    header.querySelector("button").title = "Sair da sala";
    header.querySelector("button").setAttribute("aria-label", "Sair da sala");
    return {
      el: h("main.tela", header, h(
        "div.pagina.preparo.sala",
        h(
          "div.sala-principal",
          h("section", h("h2", "Participantes"), people, seats, botRow),
          h("section", h("h2", "Regras da mesa"), rules),
          scores
        ),
        h("div.sala-lado", h("aside.preparo-resumo", { "aria-label": "Convite e início" }, code, action), chat.el)
      )),
      destroy: () => {
        offs.forEach((off) => off());
        clearInterval(ticker);
        clearTimeout(timer);
        if (timer && online2.room) online2.request(CALL.configure, waiting).catch(() => {
        });
        chip.destroy();
        chat.destroy();
      }
    };
  }

  // client/js/online/controller.js
  var Stopped2 = class extends Error {
  };
  var intentId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  var OnlineController = class {
    /** @param {import('./connection.js').Online} online @param {any} session cópia local do estado visível @param {any} ui */
    constructor(online2, session, ui) {
      this.online = online2;
      this.session = session;
      this.ui = ui;
      this.queue = [];
      this.v = -1;
      this.turn = null;
      this.asking = null;
      this.stopped = false;
      this.paused = false;
      this.skipping = false;
      this.canSkip = false;
      this.wake = void 0;
      this.decisions = [];
    }
    /** O ritmo é o da sala; quem ficou para trás acelera até alcançar os demais. */
    get pace() {
      const base = SPEEDS[this.online.room?.config.speed ?? "normal"].factor;
      return base * (this.queue.length > 2 ? 0.15 : this.queue.length ? 0.5 : 1);
    }
    /** Dicas só no treinamento online: nos outros modos seriam vantagem indevida. */
    get coaching() {
      return this.session.mode === "training";
    }
    /** @param {number} ms */
    async wait(ms) {
      const end = performance.now() + ms;
      for (let left = ms; left > 0 && !this.stopped && !document.hidden; left = end - performance.now()) await new Promise((go) => setTimeout(go, Math.min(left, 60)));
      if (this.stopped) throw new Stopped2();
    }
    async run() {
      this.offs = [this.online.on("game", (u) => this.push(u)), this.online.on("finish", (record) => this.push({ finish: record }))];
      if (this.online.game) this.push(this.online.game);
      try {
        while (!this.stopped) await this.apply(await this.next());
      } catch (error) {
        if (!(error instanceof Stopped2)) throw error;
      }
    }
    /** @param {any} update */
    push(update) {
      if (!update.finish && !update.events) this.queue = this.queue.filter((u) => u.finish);
      this.queue.push(update);
      this.wake?.();
    }
    async next() {
      while (!this.queue.length) {
        if (this.stopped) throw new Stopped2();
        await new Promise((go) => {
          this.wake = go;
        });
      }
      return this.queue.shift();
    }
    stop() {
      if (this.stopped) return;
      this.stopped = true;
      this.offs?.forEach((off) => off());
      this.wake?.();
      this.closeAsk();
    }
    closeAsk() {
      if (this.asking === null) return;
      this.asking = null;
      this.ui.cancelAsk();
    }
    /** @param {any} u */
    async apply(u) {
      if (u.finish) {
        this.closeAsk();
        this.ui.finished(u.finish);
        return;
      }
      const complete = !u.events;
      if (!complete && u.v <= this.v) return;
      const jump = complete || document.hidden || this.queue.length > 5 || this.v >= 0 && u.v !== this.v + 1;
      this.v = u.v;
      this.turn = u.turn && { ...u.turn, endsAt: u.at + u.turn.left };
      if (jump || u.events.length || this.asking !== this.turn?.id) this.closeAsk();
      Object.assign(this.session, u.session);
      const reshaped = this.ui.adopt(u);
      const starting = u.events?.some((e) => e.t === "hand-start");
      if (jump || reshaped && !starting) this.ui.sync();
      else if (u.events.length) await this.ui.play(u.events);
      else this.ui.refresh();
      if (this.stopped) throw new Stopped2();
      if (!this.queue.length) this.openTurn();
    }
    openTurn() {
      const { turn, session, ui } = this;
      if (!turn || !session.hand || session.hand.toAct === null) return ui.rest();
      if (this.asking === turn.id) return;
      const left = Math.max(400, turn.endsAt - performance.now());
      if (turn.seat !== ui.mySeat || !turn.clock) {
        ui.watch(turn, left);
        return ui.rest();
      }
      this.asking = turn.id;
      const view = sessionView(session, turn.seat);
      if (this.coaching) setTimeout(() => {
        if (this.asking === turn.id) ui.advice(advise(view));
      }, 30);
      ui.ask({ view, clock: turn.clock / 1e3, left: Math.min(left, turn.clock), remote: true }).then((action) => {
        if (this.asking !== turn.id || this.stopped) return;
        this.asking = null;
        ui.advice(null);
        if (action) this.send(view, turn, action);
      }, (error) => {
        if (!(error instanceof Stopped2)) throw error;
      });
    }
    /** Envia a intenção; quem valida e aplica é o servidor. */
    async send(view, turn, action) {
      this.ui.sending();
      try {
        await this.online.request(CALL.action, { id: intentId(), turn: turn.id, type: action.type, amount: action.amount }, { tries: 3, timeout: 4e3 });
        if (this.coaching) this.grade(view, action);
      } catch (error) {
        if (this.stopped) return;
        toast(error.message);
        if (error.code !== "OFFLINE") this.resync();
      }
    }
    /** Pede o estado atual ao servidor. */
    async resync() {
      try {
        const { game } = await this.online.request(CALL.sync, {}, { tries: 2 });
        if (game) this.push({ ...game, at: performance.now() });
      } catch {
      }
    }
    grade(view, action) {
      const result = review(view, action);
      this.decisions.push(result);
      if (!this.stopped) this.ui.reviewed(result);
    }
    /** A aba voltou a ser vista: mostra direto a situação atual. */
    catchUp() {
      if (this.online.game) this.push(this.online.game);
    }
  };

  // client/js/online/onlineTable.js
  function onlineTableScreen(app, nav, { audio }) {
    const screen = new OnlineTable(app, nav, nav.online, audio);
    return { el: screen.el, mounted: () => screen.start(), destroy: () => screen.destroy() };
  }
  var OnlineTable = class extends TableScreen {
    /** @param {any} app @param {any} nav @param {import('./connection.js').Online} online @param {any} audio */
    constructor(app, nav, online2, audio) {
      const { game } = online2;
      super(app, nav, structuredClone(game.session), audio, { online: online2, info: game, mySeat: game.seat });
      this.online = online2;
      this.controller = this.controller;
      this.onHide = () => this.visibility();
    }
    createController() {
      return new OnlineController(this.online, this.session, this);
    }
    build() {
      super.build();
      const { online: online2 } = this;
      this.shape = this.shapeOf(this.info);
      const menu = iconButton("menu", "Menu da mesa (Esc)", () => this.openPause());
      this.menuButton.replaceWith(menu);
      this.menuButton = menu;
      this.chat = new ChatPanel(online2, { onsound: () => {
        if (!this.chatVisible) this.audio.play("toggle");
      } });
      this.unread = h("span.contador", { hidden: true });
      this.chatButton = iconButton("chat", "Conversa", () => this.openPanel("chat"));
      this.chatButton.append(this.unread);
      this.chip = signalChip(online2);
      this.actions.prepend(this.chip.el);
      this.actions.append(this.chatButton);
      this.tabs = ["chat", "log"].map((id) => h("button", { type: "button", role: "tab", dataset: { aba: id }, onclick: () => this.showTab(id) }, id === "chat" ? "Conversa" : "Ações da mesa"));
      fill(this.log.querySelector("header"), h("div.abas", { role: "tablist" }, this.tabs), iconButton("close", "Fechar painel", () => this.toggleLog(false)));
      this.log.setAttribute("aria-label", "Conversa e histórico da mão");
      this.log.append(this.chat.el);
      this.showTab("chat");
      this.offs = [
        online2.on("room", () => this.presence()),
        online2.on("chat", () => this.paintUnread()),
        online2.on("read", () => this.paintUnread()),
        online2.on("status", () => this.presence())
      ];
      this.paintUnread();
    }
    start() {
      super.start();
      this.ticker = setInterval(() => this.tick(), 250);
      this.presence();
    }
    destroy() {
      clearInterval(this.ticker);
      this.offs.forEach((off) => off());
      this.chip.destroy();
      this.chat.destroy();
      super.destroy();
    }
    /** Aba escondida: conclui os movimentos em curso; ao voltar, mostra a situação atual. */
    visibility() {
      if (document.hidden) this.stage.getAnimations({ subtree: true }).forEach((a) => a.finish());
      else this.controller.catchUp();
    }
    // ------------------------------------------------ painel lateral
    get chatVisible() {
      return !this.log.hidden && this.log.dataset.aba === "chat" && !document.hidden;
    }
    /** @param {string} id */
    showTab(id) {
      this.log.dataset.aba = id;
      for (const tab of this.tabs) tab.setAttribute("aria-selected", String(tab.dataset.aba === id));
      this.chat.setOpen(!this.log.hidden && id === "chat");
      this.logList.scrollTop = this.logList.scrollHeight;
    }
    /** @param {string} id */
    openPanel(id) {
      if (!this.log.hidden && this.log.dataset.aba === id) return this.toggleLog(false);
      this.log.hidden = false;
      this.showTab(id);
      this.place();
    }
    toggleLog(show = this.log.hidden || this.log.dataset.aba !== "log") {
      if (show) return this.openPanel("log");
      this.log.hidden = true;
      this.chat?.setOpen(false);
      this.place();
    }
    paintUnread() {
      this.unread.hidden = !this.online.unread;
      this.unread.textContent = String(this.online.unread);
    }
    // ------------------------------------------------ estado recebido
    shapeOf({ seat, session }) {
      return `${seat}|${session.seats.map((s2) => s2.status === "empty" ? "" : s2.id).join()}`;
    }
    /** Guarda a situação recebida; refaz os lugares se alguém entrou ou saiu. @param {any} u */
    adopt(u) {
      this.info = u;
      this.mySeat = u.seat;
      const shape = this.shapeOf(u);
      if (shape === this.shape) return false;
      this.shape = shape;
      for (const v of this.seats) v.el.remove();
      for (const seat in this.betEls) this.removeBet(Number(seat));
      this.seats = this.session.seats.map((seat) => new SeatView(seat, seat.seat === this.mySeat));
      for (const v of this.seats) this.stage.insertBefore(v.el, this.dealer);
      this.place();
      this.presence();
      return true;
    }
    sync() {
      super.sync();
      this.presence();
    }
    /** Mudança sem lances: ajusta textos e lugares sem mexer nas cartas nem nos botões. */
    refresh() {
      this.updateTitle();
      const { hand, seats } = this.session;
      const mid = hand && hand.phase !== "complete";
      seats.forEach((s2, i) => {
        if (mid && hand.players.some((p) => p.seat === i)) return;
        if (s2.status === "active") this.seats[i].setStack(s2.stack);
        this.seats[i].setOut(s2.status === "out" || s2.status === "away", s2.place);
      });
      this.presence();
    }
    updateTitle() {
      super.updateTitle();
      if (this.online.room) this.title.append(h("span.opcional", `Sala ${this.online.room.code}`));
    }
    /** Conexão de cada participante, desenhada sobre o retrato. */
    presence() {
      const members = new Map(this.online.room?.members.map((m) => [m.id, m]));
      this.session.seats.forEach((s2, i) => {
        if (s2.kind !== "human" || s2.status === "empty") return;
        const m = members.get(s2.id), view = this.seats[i];
        if (!m) view.setPresence(s2.status === "out" ? null : "saiu", "Saiu");
        else if (!m.online) view.setPresence("sem-conexao", m.until === null ? "…" : countdown(m.until - performance.now()));
        else if (m.away && s2.status !== "out") view.setPresence("ausente", "Ausente");
        else view.setPresence(null);
      });
    }
    /** Relógio da vez e contagem das reservas. */
    tick() {
      const turn = this.controller.turn;
      const hand = this.session.hand;
      const live = turn?.clock && hand && hand.toAct === turn.seat;
      this.seats.forEach((v, i) => {
        if (!live || i !== turn.seat) return v.setClock(null);
        const left = Math.min(turn.clock, turn.endsAt - performance.now());
        v.setClock(Math.max(0, Math.ceil(left / 1e3)));
      });
      if (this.online.room?.members.some((m) => !m.online)) this.presence();
    }
    // ------------------------------------------------ vez de jogar
    /** Vez de outra pessoa ou de um bot. */
    watch(turn, left) {
      if (turn.clock) this.seats[turn.seat].setTurn(true, turn.clock, Math.min(left, turn.clock));
      else this.thinking(turn.seat, left);
    }
    sending() {
      this.controls.idle({ message: "Enviando…" });
    }
    get absent() {
      return Boolean(this.online.room?.members.find((m) => m.id === this.online.player.id)?.away);
    }
    /** Fora da vez: o que mostrar no lugar dos botões. */
    rest() {
      const { info, me: me2, session: s2, controls } = this;
      const cash = !isKnockout(s2);
      const hand = s2.hand && s2.hand.phase !== "complete" ? s2.hand : null;
      const say2 = (message, action = null) => controls.idle({ message, action });
      if (!me2) return say2(info.queued ? "Você entra na próxima mão" : "Você está assistindo à partida");
      if (me2.status === "out" && !cash) return say2(`Você terminou em ${me2.place}º lugar. Acompanhe o fim da disputa.`);
      if (this.absent) return say2("Você está ausente: a mesa passa ou desiste por você.", button("Voltar ao jogo", { kind: "ouro", onclick: () => attempt(this.online.request(CALL.back)) }));
      if (me2.stack === 0 && cash && !hand?.players.some((p) => p.seat === this.mySeat)) {
        if (info.rebuying) return say2("Recompra pedida: você volta na próxima mão");
        if (s2.config.rebuys === false) return say2("Suas fichas acabaram e esta mesa não tem recompra");
        return say2("Suas fichas acabaram", button(`Recomprar ${chips(s2.config.stack)}`, { kind: "ouro", onclick: () => this.rebuy() }));
      }
      if (info.waiting) return say2("Aguardando mais um participante para a próxima mão", button("Convidar", { kind: "contorno", icon: "link", onclick: () => invite(this.online) }));
      if (hand && hand.toAct !== null && hand.toAct !== this.mySeat) this.on_turn({ seat: hand.toAct });
    }
    async on_turn(e) {
      if (e.seat !== this.mySeat && (this.absent || !this.me)) {
        this.seats.forEach((v, i) => v.setTurn(i === e.seat));
        return;
      }
      await super.on_turn(e);
    }
    /** Ação que o servidor fez por alguém. */
    async on_auto({ seat, why, type }) {
      const act2 = type === "check" ? "check automático" : "fold automático";
      if (seat === this.mySeat) {
        if (why === "timeout") toast(`Tempo esgotado: ${act2}`);
        return;
      }
      this.note([this.who(seat), { timeout: " deixou o tempo acabar", away: " está ausente", left: " saiu da mesa" }[why], `: ${act2}`], "fold");
    }
    async on_summary({ eliminated, rebought }) {
      const { seats } = this.session;
      await this.summary({ eliminated: eliminated.map((e) => ({ ...seats[e.seat], place: e.place })), rebought: rebought.map((i) => seats[i]) });
    }
    async rebuy() {
      if (await attempt(this.online.request(CALL.rebuy))) {
        this.audio.play("chips", 5);
        this.info.rebuying = true;
        if (this.me?.stack === 0) this.rest();
        else toast("Suas fichas serão completadas na próxima mão");
      }
    }
    /** @param {any} record */
    finished(record) {
      const mine = record.standings.find((s2) => s2.id === this.online.player.id);
      if (mine) this.audio.play(mine.place === 1 ? "triumph" : mine.net > 0 ? "win" : "lose");
      this.nav.go(record.hands > 0 ? "onlineResults" : "room", { record, decisions: this.controller.decisions });
    }
    // ------------------------------------------------ menu da mesa
    /** A partida online não pausa: o menu abre por cima e o jogo segue. */
    async openPause() {
      if (this.controller.stopped || this.pauseOpen) return;
      this.pauseOpen = true;
      this.audio.play("tap");
      const { online: online2, session: s2, me: me2 } = this, set = this.app.settings;
      const missing = me2 ? s2.config.stack - me2.stack : 0;
      const topUp = me2 && !isKnockout(s2) && s2.config.rebuys !== false && missing > 0 && me2.stack > 0 && !this.info.rebuying;
      const choice = await dialog({
        title: "Mesa",
        wide: true,
        dismiss: null,
        body: h(
          "div.pausa",
          h("p", `${online2.room?.name ?? "Sala"}: ${MODE_LABEL[s2.mode].toLowerCase()}, mão ${s2.handNo}. O jogo continua enquanto este menu está aberto.`),
          h(
            "div.botoes",
            button("Convidar", { icon: "link", kind: "contorno", onclick: () => invite(online2) }),
            topUp && button(`Completar ${chips(missing)} fichas`, { kind: "contorno", onclick: (e) => {
              e.target.closest("dialog").finish(null);
              this.rebuy();
            } })
          ),
          this.peopleList(),
          range({ label: "Volume", value: Math.round(set.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => {
            this.app.configure({ volume: v / 100, sound: v > 0 });
            this.audio.play("chips", 2);
          } }),
          toggle({ label: "Animações", checked: set.animations, onchange: (animations) => this.app.configure({ animations }) }),
          segmented({ label: "Face das cartas", value: set.cardFace, options: [{ value: "classic", label: "Clássica" }, { value: "jumbo", label: "Índice grande" }], onchange: (cardFace2) => this.app.configure({ cardFace: cardFace2 }) }),
          h("details.pausa-ranking", h("summary", "Ranking das mãos"), rankingList(true))
        ),
        actions: [
          { label: "Continuar", value: null, kind: "ouro" },
          ...online2.isHost && !this.info.closing ? [{ label: "Encerrar partida", value: "stop" }] : [],
          { label: "Sair da sala", value: "leave", kind: "perigo" }
        ]
      });
      this.pauseOpen = false;
      if (choice === "leave") await confirmLeave(online2);
      if (choice === "stop" && await dialog({
        title: "Encerrar a partida para todos?",
        body: h("p", isKnockout(s2) ? "A mão atual termina e a classificação sai pelas fichas do momento." : "A mão atual termina e o resultado é calculado com as fichas do momento."),
        actions: [{ label: "Encerrar", value: true, kind: "perigo" }, { label: "Continuar jogando", value: false }],
        dismiss: false
      })) await attempt(online2.request(CALL.stop));
    }
    peopleList() {
      const { online: online2 } = this;
      return h("ul.pessoas.compacta", (online2.room?.members ?? []).map((m) => h(
        "li",
        h("span.pessoas-nome", h("strong", m.name), m.id === online2.room.hostId && h("span.etiqueta.ouro", "Anfitrião")),
        m.online ? signal(m.latency) : h("span.campo-dica", "sem conexão"),
        m.id !== online2.player.id && iconButton("more", `Opções de ${m.name}`, (e) => {
          e.target.closest("dialog").finish(null);
          personMenu(online2, m);
        })
      )));
    }
  };

  // client/js/online/status.js
  var PATIENCE = 1500;
  var LONG = 25e3;
  function watchConnection(online2, { inRoom, onleave }) {
    const title = h("h2", { id: "conexao-titulo" }), text2 = h("div.janela-corpo"), actions = h("div.janela-acoes");
    const el = h("dialog.conexao", { "aria-labelledby": "conexao-titulo" }, h("div.conexao-onda", { "aria-hidden": "true" }, h("i"), h("i"), h("i")), title, text2, actions);
    el.addEventListener("cancel", (e) => e.preventDefault());
    let shown = "";
    function show(kind, content, buttons) {
      if (!el.isConnected) document.body.append(el);
      if (!el.open) el.showModal();
      fill(text2, content);
      if (shown === kind) return;
      shown = kind;
      el.dataset.tipo = kind;
      title.textContent = kind === "replaced" ? "A sala está aberta em outro lugar" : "Conexão perdida";
      fill(actions, buttons());
    }
    function hide() {
      if (!el.open) return;
      el.close();
      el.remove();
      shown = "";
    }
    const leave2 = (label) => button(label, { kind: "contorno", onclick: () => {
      hide();
      onleave();
    } });
    function check() {
      if (online2.status === "replaced" && inRoom()) {
        return show(
          "replaced",
          h("p", "Você entrou por outra aba ou janela deste navegador. Só uma pode jogar por vez."),
          () => [button("Continuar aqui", { kind: "ouro", onclick: () => {
            hide();
            online2.open();
          } }), leave2("Ir para o menu")]
        );
      }
      const away = Date.now() - online2.lostAt;
      if (online2.status !== "offline" || !inRoom() || away < PATIENCE) return hide();
      const reserve = (online2.room?.config.reserve ?? 0) * 1e3 - away;
      show("offline", [
        h("p", "Tentando voltar para a sala. Isso acontece sozinho assim que a internet voltar."),
        online2.game && reserve > 0 && h("p", "Seu lugar está reservado por ", h("strong", countdown(reserve)), ". Na sua vez, a mesa passa ou desiste por você."),
        reserve <= 0 && h("p", "O prazo da reserva terminou. Quando a conexão voltar, entre de novo pelo código da sala."),
        away > LONG && h("p.alerta", "Está demorando. O computador do servidor pode ter sido desligado, ou o endereço mudou. Peça um link novo a quem abriu o jogo.")
      ], () => [button("Tentar agora", { kind: "ouro", onclick: () => online2.retryNow() }), leave2("Ir para o menu")]);
    }
    online2.on("status", check);
    setInterval(check, 500);
  }

  // client/js/online/index.js
  var online = (nav) => (
    /** @type {Online} */
    nav.online
  );
  var ONLINE_SCREENS = {
    create: { hash: "criar-sala", view: createScreen, ready: (nav) => !online(nav).room },
    join: { hash: "entrar", view: joinScreen, ready: (nav) => !online(nav).room },
    returning: { hash: "voltando", view: returningScreen, ready: (nav) => online(nav).wasInRoom && online(nav).status !== "online" },
    room: { hash: "sala", view: lobbyScreen, ready: (nav) => Boolean(online(nav).room) },
    onlineTable: { hash: "mesa-online", view: onlineTableScreen, ready: (nav) => Boolean(online(nav).game) },
    onlineResults: { hash: "resultado-online", view: onlineResultsScreen, needs: "record" }
  };
  var INSIDE = ["room", "onlineTable", "onlineResults"];
  function returningScreen(app, nav) {
    const link = online(nav);
    return { el: h("main.tela", pageHeader("Voltando à sala", () => nav.go("menu", { tab: "online" })), h("div.pagina", h(
      "div.vazio",
      h("div.conexao-onda", { "aria-hidden": "true" }, h("i"), h("i"), h("i")),
      h("h2", `Sala ${link.saved.code}`),
      h("p", { role: "status" }, "Recuperando seu lugar, suas cartas e suas fichas…"),
      button("Ir para o menu", { kind: "contorno", onclick: () => nav.go("menu", { tab: "online" }) })
    ))) };
  }
  function startOnline(app, nav) {
    const link = nav.online = new Online(app);
    const inside = () => INSIDE.includes(nav.name);
    const toMenu = () => nav.go("menu", { tab: "online" });
    watchConnection(link, { inRoom: inside, onleave: toMenu });
    link.on("session", ({ lostRoom }) => {
      if (link.room && (nav.name === "returning" || nav.name === "join")) return nav.go(link.game ? "onlineTable" : "room");
      if (lostRoom && (inside() || nav.name === "returning")) {
        toMenu();
        dialog({ title: "A sala não está mais aberta", body: h("p", "Ela foi encerrada, ou o prazo da reserva do seu lugar terminou. Se a partida continua, entre de novo com o código."), actions: [{ label: "Entendi", value: true, kind: "ouro" }] });
        return;
      }
      if (nav.name === "onlineTable" && link.room && !link.game) nav.go(link.room.last ? "onlineResults" : "room", { record: link.room.last });
    });
    link.on("game", () => {
      if (nav.name !== "room" && nav.name !== "onlineResults") return;
      nav.go("onlineTable");
    });
    link.on("left", toMenu);
    link.on("closed", async ({ message }) => {
      const was = inside();
      if (was) toMenu();
      await dialog({ title: "Você saiu da sala", body: h("p", message), actions: [{ label: "Entendi", value: true, kind: "ouro" }] });
    });
    link.on("problem", ({ message }) => toast(message));
    link.on("claim", async ({ id, name }) => {
      const accept = await dialog({
        title: `${name} quer voltar`,
        body: h("p", `Alguém pede o lugar de ${name}, que está sem conexão. Confirme com a pessoa por outro meio antes de aceitar: quem entrar assume as cartas e as fichas dela.`),
        actions: [{ label: "É a mesma pessoa", value: true, kind: "ouro" }, { label: "Recusar", value: false }],
        dismiss: false
      });
      await attempt(link.request(CALL.answerClaim, { id, accept: accept === true }));
    });
    const invited = new URLSearchParams(location.search).get("sala");
    if (invited !== null) history.replaceState(null, "", location.pathname + location.hash);
    if (link.wasInRoom && (!invited || invited.toUpperCase() === link.saved.code)) {
      link.open();
      nav.go("returning");
      return true;
    }
    if (invited) {
      nav.go("join", { code: invited });
      return true;
    }
    return false;
  }

  // client/js/ui/screens/history.js
  var STREETS = [["preflop", "Pré-flop", 0, 0], ["flop", "Flop", 0, 3], ["turn", "Turn", 3, 4], ["river", "River", 4, 5]];
  var VERB = { fold: "desiste", check: "passa", call: "paga", bet: "aposta", raise: "aumenta para" };
  var PAGE = 40;
  function historyScreen(app, nav, { tab = "sessions", session = null }) {
    const body = h("div");
    const draw2 = () => fill(body, tab === "sessions" ? sessionList(app, nav) : handList(app, nav, session, (v) => {
      session = v;
      draw2();
    }));
    draw2();
    return { el: h("main.tela", pageHeader("Histórico", () => nav.go("menu")), h(
      "div.pagina",
      segmented({ label: "Mostrar", hideLabel: true, value: tab, options: [{ value: "sessions", label: "Partidas" }, { value: "hands", label: "Mãos" }], onchange: (v) => {
        tab = v;
        draw2();
      } }),
      body
    )) };
  }
  function sessionList(app, nav) {
    const list = [...app.sessions].reverse();
    if (!list.length) return emptyState("Nenhuma partida encerrada", "Quando você terminar ou encerrar uma partida, o resultado fica guardado aqui.", button("Começar uma partida", { kind: "ouro", onclick: () => nav.go("new", { mode: "cash" }) }));
    return h("ul.lista", list.map((r) => h("li", h(
      "button.lista-item",
      { type: "button", onclick: () => nav.go("results", { record: r, past: true }) },
      h(
        "span.lista-texto",
        h("strong", r.mode === "tournament" && r.place ? `${MODE_LABEL[r.mode]}, ${r.place}º de ${r.entrants}` : MODE_LABEL[r.mode]),
        h("span.partes", [dateTime(r.startedAt), plural(r.hands, "mão", "mãos"), `Blinds ${r.blinds}`].map((t) => h("span", t)))
      ),
      h("span.lista-faces", { "aria-hidden": "true" }, r.opponents.slice(0, 4).map((o) => portrait(o.avatar)), r.opponents.length > 4 && h("i", `+${r.opponents.length - 4}`)),
      h("span.lista-valor", { dataset: { sinal: r.mode === "training" ? 0 : Math.sign(r.net) } }, r.mode === "training" ? "Treino" : signed(r.net))
    ))));
  }
  function handList(app, nav, session, onfilter) {
    if (!app.hands.length) return emptyState("Nenhuma mão registrada", "As últimas 300 mãos ficam guardadas com cartas, apostas e resultado.", button("Começar uma partida", { kind: "ouro", onclick: () => nav.go("new", { mode: "cash" }) }));
    const ids = [...new Set(app.hands.map((x) => x.session))].reverse();
    const label = (id) => {
      const x = app.hands.find((y) => y.session === id);
      return `${MODE_LABEL[x.mode]}, ${dateTime(x.t)}`;
    };
    const list = app.hands.filter((x) => !session || x.session === session).reverse();
    const items = h("ul.lista");
    let shown = 0;
    const more = button("Mostrar mais", { kind: "contorno", onclick: () => grow() });
    const grow = () => {
      items.append(...list.slice(shown, shown + PAGE).map((x) => handRow(nav, x, session)));
      shown += PAGE;
      more.hidden = shown >= list.length;
    };
    grow();
    return h("div.historico-maos", select({ label: "Partida", value: session, options: [{ value: null, label: "Todas as partidas" }, ...ids.map((value2) => ({ value: value2, label: label(value2) }))], onchange: onfilter }), items, more);
  }
  function handRow(nav, x, session) {
    const me2 = x.players.find((p) => p.seat === x.me);
    return h("li", h(
      "button.lista-item",
      { type: "button", onclick: () => nav.go("hand", { hand: x, session }) },
      h("span.lista-cartas", me2.hole.map((c) => playingCard(c, { design: "mini" }))),
      h("span.lista-texto", h("strong", `Mão ${x.no}`, h("span.cartas-texto", x.board.map(cardWord))), h("span.partes", [!session && MODE_LABEL[x.mode], dateTime(x.t), `Pote ${chips(x.pot)}`].filter(Boolean).map((t) => h("span", t)))),
      h("span.lista-valor", { dataset: { sinal: Math.sign(x.net) } }, signed(x.net))
    ));
  }
  function handScreen(app, nav, { hand, session = null }) {
    const list = app.hands.filter((x) => !session || x.session === session);
    const at2 = list.findIndex((x) => x.id === hand.id);
    const name = (seat) => h("span", { class: seat === hand.me ? "eu" : "" }, seat === hand.me ? "Você" : hand.players.find((p) => p.seat === seat).name);
    const positions = positionNames(hand.players.map((p) => p.seat), { button: hand.button, sb: hand.sbSeat, bb: hand.bbSeat, sbMark: hand.sbSeat });
    const go = (d) => () => nav.go("hand", { hand: list[at2 + d], session });
    const rows = STREETS.filter(([id, , , to]) => hand.actions.some((a) => a[0] === id) || to > 0 && hand.board.length >= to);
    return { el: h(
      "main.tela",
      pageHeader(`Mão ${hand.no}`, () => nav.go("history", { tab: "hands", session })),
      h(
        "div.pagina.mao-detalhe",
        h("p.introducao", `${MODE_LABEL[hand.mode]}, ${dateTime(hand.t)}. Blinds ${chips(hand.sb)}/${chips(hand.bb)}${hand.ante ? `, ante ${chips(hand.ante)}` : ""}. Resultado: `, h("strong", { dataset: { sinal: Math.sign(hand.net) } }, `${signed(hand.net)} fichas`), "."),
        hand.board.length > 0 && h("div.mao-bordo", hand.board.map((c) => playingCard(c, { design: app.settings.cardFace }))),
        h(
          "div.colunas",
          h("section", h("h2", "Jogadores"), h("ul.mao-jogadores", hand.players.map((p) => {
            const pot = hand.pots.find((q) => q.shares[p.seat]);
            return h(
              "li",
              portrait(p.avatar),
              h("span.lista-texto", h("strong", name(p.seat)), h("span.partes", [positions[p.seat], `${chips(p.start)} → ${chips(p.end)}`].filter(Boolean).map((t) => h("span", t)))),
              pot && h("span.etiqueta.ouro", pot.score === null ? "Venceu" : describe(pot.score)),
              p.hole ? h("span.lista-cartas", p.hole.map((c) => playingCard(c, { design: "mini" }))) : h("span.campo-dica", "Não mostrou")
            );
          }))),
          h(
            "section",
            h("h2", "Ações"),
            rows.map(([id, label, from, to]) => h(
              "div.mao-rua",
              h("h3", label, h("span.cartas-texto", hand.board.slice(from, to).map(cardWord))),
              h("ol", hand.actions.filter((a) => a[0] === id).map(([, seat, type, amount, total, allIn]) => h("li", name(seat), ` ${VERB[type]}`, type === "call" ? ` ${chips(amount)}` : type === "bet" || type === "raise" ? ` ${chips(total)}` : "", allIn ? " (all-in)" : "")))
            )),
            h("div.mao-rua", h("h3", "Resultado"), h("ol", hand.pots.map((p, i) => h(
              "li",
              `${hand.pots.length === 1 ? "Pote" : i === 0 ? "Pote principal" : `Pote lateral ${i}`} de ${chips(p.amount)}: `,
              Object.entries(p.shares).map(([seat, v], k2) => [k2 ? ", " : "", name(Number(seat)), ` ${chips(v)}`])
            ))))
          )
        ),
        hand.review.length > 0 && h("section", h("h2", "Análise das suas decisões"), h("ul.revisoes", hand.review.map((d) => h(
          "li",
          { dataset: { nota: d.grade } },
          h("div", h("strong", GRADES[d.grade].label), h("span", `${STREETS.find(([id]) => id === d.street)[1]}: ${ACTION_LABEL[d.action].toLowerCase()}${d.amount ? ` ${chips(d.amount)}` : ""}`)),
          h("p", d.grade === "best" ? d.note : `Melhor opção: ${ACTION_LABEL[d.best].toLowerCase()}${d.bestAmount ? ` ${chips(d.bestAmount)}` : ""}. ${d.note}`)
        )))),
        h("div.botoes", button("Mão anterior", { kind: "contorno", disabled: at2 <= 0, onclick: go(-1) }), button("Próxima mão", { kind: "contorno", disabled: at2 < 0 || at2 >= list.length - 1, onclick: go(1) }))
      )
    ) };
  }

  // client/js/ui/screens/menu.js
  var MODES2 = [
    ["cash", "Cash game", "De 2 a 9 jogadores. Recompre e saia quando quiser."],
    ["tournament", "Torneio", "Os blinds sobem e só os melhores levam o prêmio."],
    ["headsup", "Heads-up", "Duelo contra o adversário que você escolher."],
    ["training", "Treinamento", "Probabilidades, sugestões e análise das decisões."]
  ];
  var SLOGAN = { solo: "Texas Hold'em sem limite, contra adversários que pensam.", online: "Texas Hold'em sem limite, com seus amigos na mesma mesa." };
  var LINKS = [
    ["stats", "chart", "Estatísticas"],
    ["history", "history", "Histórico"],
    ["tutorial", "book", "Tutorial"],
    ["rankings", "crown", "Ranking das mãos"],
    ["settings", "gear", "Configurações"]
  ];
  function menuScreen(app, nav) {
    const open = app.openSessions();
    const balance = app.balance();
    const profile = h(
      "button.perfil",
      { type: "button", onclick: () => nav.go("settings"), title: "Editar perfil" },
      portrait(app.profile.avatar),
      h("span", h("strong", app.profile.name), h("span", `${chips(app.profile.bankroll)} fichas`))
    );
    const low = balance < STARTING_BANKROLL / 5;
    const online2 = onlineMenu(app, nav);
    const solo = h(
      "div",
      open.length > 0 && h("section.retomar", { "aria-label": "Partidas em andamento" }, open.map((s2) => resumeRow(app, nav, s2))),
      h("nav.modos", { "aria-label": "Nova partida" }, MODES2.map(([mode, title, text2]) => h("button.modo", { type: "button", onclick: () => nav.go("new", { mode }) }, h("strong", title), h("span", text2), h("i", { html: icon("next") }))))
    );
    const slogan = h("p");
    const panels = { solo, online: online2.el };
    const tabs = [["solo", "Solo"], ["online", "Online"]].map(([id, label]) => h("button", { type: "button", role: "tab", dataset: { modalidade: id }, onclick: () => choose2(id) }, label));
    function choose2(id) {
      nav.tab = id;
      slogan.textContent = SLOGAN[id];
      for (const tab of tabs) tab.setAttribute("aria-selected", String(tab.dataset.modalidade === id));
      for (const [key, panel] of Object.entries(panels)) {
        panel.classList.toggle("guardado", key !== id);
        panel.inert = key !== id;
      }
      if (id === "online") online2.open();
    }
    choose2(nav.tab);
    const el = h(
      "main.menu",
      h(
        "div.menu-cena",
        { "aria-hidden": "true" },
        h("div.cena-luz"),
        h("div.cena-mesa", h("div.cena-feltro")),
        h("div.cena-leque", parseCards("Ts Js Qs Ks As").map((c, i) => playingCard(c, { class: `leque-${i}` }))),
        h("div.cena-fichas", [96500, 28600, 5575].map((v) => h("span", { html: chipStack(v, 1) })))
      ),
      h("header.menu-topo", low && button("Recarregar fichas", { kind: "contorno", onclick: () => refill(app, nav) }), profile),
      h(
        "div.menu-corpo",
        h("div.menu-marca", h("h1", "Veludo"), slogan),
        h("div.modalidades", { role: "tablist", "aria-label": "Como jogar" }, tabs),
        h("div.modalidade-paineis", solo, online2.el),
        h("nav.menu-links", { "aria-label": "Mais" }, LINKS.map(([screen, name, label]) => h("button", { type: "button", onclick: () => nav.go(screen), html: icon(
          /** @type {any} */
          name
        ) }, h("span", label))))
      )
    );
    return { el, mounted: () => {
      if (!app.profile.welcomed) welcome(app, nav);
    }, destroy: () => online2.destroy() };
  }
  function resumeRow(app, nav, session) {
    const me2 = human(session);
    const left = session.seats.filter((s2) => s2.status === "active").length;
    const detail = session.mode === "tournament" ? `${left} jogadores restantes` : `Mão ${session.handNo}`;
    return h(
      "div.retomar-item",
      h(
        "button.retomar-botao",
        { type: "button", onclick: () => nav.go("table", { session }) },
        h("span.retomar-icone", { html: icon("play") }),
        h(
          "span",
          h("strong", `Continuar ${MODE_LABEL[session.mode].toLowerCase()}`),
          h("span", `${chips(liveStack(session))} fichas · ${detail} · ${dateTime(session.updatedAt)}`)
        )
      ),
      h("button.botao-redondo", { type: "button", "aria-label": `Descartar ${MODE_LABEL[session.mode].toLowerCase()}`, title: "Encerrar sem jogar", html: icon("trash"), onclick: async () => {
        const text2 = session.mode === "tournament" ? "Você sai na colocação atual e a entrada não é devolvida." : session.mode === "training" ? "O treino será encerrado." : `Suas ${chips(me2.stack)} fichas voltam para o saldo; o que já está no pote fica na mesa.`;
        if (await dialog({ title: "Encerrar esta partida?", body: h("p", text2), actions: [{ label: "Encerrar", value: true, kind: "perigo" }, { label: "Manter", value: false }], dismiss: false })) {
          app.abandon(session);
          nav.go("menu");
        }
      } })
    );
  }
  function refill(app, nav) {
    const amount = app.refill();
    toast(amount ? `Você recebeu ${chips(amount)} fichas virtuais` : "Seu saldo já está completo");
    nav.go("menu");
  }
  var NOT_SAVED = "Este navegador bloqueou o armazenamento local. O jogo funciona, mas o progresso vale só até fechar a página.";
  async function welcome(app, nav) {
    const draft = { name: "", avatar: app.profile.avatar };
    await dialog({
      title: "Boas-vindas ao Veludo",
      wide: true,
      body: h("div", h("p", `Você começa com ${chips(STARTING_BANKROLL)} fichas virtuais. Elas não têm valor em dinheiro${app.storage.persistent ? ", e tudo fica salvo neste aparelho" : ""}.`), !app.storage.persistent && h("p.alerta", NOT_SAVED), profileForm(draft, (patch) => Object.assign(draft, patch))),
      actions: [{ label: "Entrar no salão", value: true, kind: "ouro" }]
    });
    app.updateProfile({ name: draft.name.trim() || "Você", avatar: draft.avatar, welcomed: true });
    nav.go("menu");
  }

  // client/js/ui/charts.js
  var NS = "http://www.w3.org/2000/svg";
  var s = (tag, attrs, ...children) => {
    const el = document.createElementNS(NS, tag);
    for (const k2 in attrs) el.setAttribute(k2, String(attrs[k2]));
    el.append(...children);
    return el;
  };
  function ticks(lo, hi, count) {
    const raw = (hi - lo) / count || 1;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
    const out = [];
    for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(Math.round(v));
    return out;
  }
  var KIND = { start: "Início", hand: "Depois de uma mão", refill: "Recarga de fichas", tournament: "Fim de torneio", leave: "Saída no meio da mão" };
  function balanceChart(points) {
    const box = h("div.grafico", { role: "group", "aria-label": `Evolução do saldo: de ${chips(points[0].v)} a ${chips(points.at(-1).v)} fichas em ${points.length} registros`, tabindex: "0" });
    const tip = h("div.grafico-dica", { hidden: true });
    let index2 = points.length - 1;
    function draw2() {
      const width = box.clientWidth, height = 260;
      if (!width) return;
      const left = 62, right = 14, top = 14, bottom = 28;
      const values = points.map((p) => p.v);
      let lo = Math.min(...values), hi = Math.max(...values);
      const pad = Math.max((hi - lo) * 0.08, hi * 0.01, 1);
      const marks = ticks(Math.max(0, lo - pad), hi + pad, 4);
      lo = marks[0];
      hi = marks.at(-1);
      const x = (i) => left + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (width - left - right);
      const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
      const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
      const last = points.length - 1;
      const svg2 = s(
        "svg",
        { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
        ...marks.flatMap((v) => [s("line", { x1: left, x2: width - right, y1: y(v), y2: y(v), class: "grade" }), text(left - 10, y(v) + 4, chipsShort(v), "end")]),
        text(left, height - 6, dateTime(points[0].t), "start"),
        ...points.length > 1 ? [text(width - right, height - 6, dateTime(points[last].t), "end")] : [],
        s("path", { d: `${line}L${x(last)} ${y(lo)}L${x(0)} ${y(lo)}Z`, class: "area" }),
        s("path", { d: line, class: "linha" }),
        ...points.flatMap((p, i) => p.k === "refill" ? [s("circle", { cx: x(i), cy: y(p.v), r: 4, class: "recarga" })] : []),
        s("circle", { cx: x(last), cy: y(points[last].v), r: 4.5, class: "fim" })
      );
      const cross = s("g", { class: "mira", visibility: "hidden" }, s("line", { y1: top, y2: height - bottom }), s("circle", { r: 5 }));
      svg2.append(cross);
      const show = (i) => {
        index2 = clamp(i, 0, last);
        const p = points[index2], px = x(index2), py = y(p.v);
        cross.setAttribute("visibility", "visible");
        const [rule, dot] = (
          /** @type {any} */
          cross.children
        );
        rule.setAttribute("x1", String(px));
        rule.setAttribute("x2", String(px));
        dot.setAttribute("cx", String(px));
        dot.setAttribute("cy", String(py));
        fill(tip, h("strong", `${chips(p.v)} fichas`), h("span", KIND[p.k] || ""), h("span", dateTime(p.t)));
        tip.hidden = false;
        tip.style.left = `${clamp(px, 84, width - 84)}px`;
        tip.style.top = `${py > 92 ? py - 78 : py + 14}px`;
      };
      const hide = () => {
        cross.setAttribute("visibility", "hidden");
        tip.hidden = true;
      };
      const at2 = (e) => Math.round((e.clientX - svg2.getBoundingClientRect().left - left) / (width - left - right) * last);
      svg2.addEventListener("pointermove", (e) => show(at2(e)));
      svg2.addEventListener("pointerdown", (e) => show(at2(e)));
      svg2.addEventListener("pointerleave", hide);
      box.onfocus = () => {
        if (box.matches(":focus-visible")) show(index2);
      };
      box.onblur = hide;
      box.onkeydown = (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length }[e.key];
        if (step) {
          e.preventDefault();
          show(index2 + step);
        }
      };
      fill(box, svg2, tip);
    }
    new ResizeObserver(draw2).observe(box);
    return box;
  }
  var text = (x, y, content, anchor) => s("text", { x, y, "text-anchor": anchor }, content);
  function divergingBars(rows) {
    const top = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
    return h("div.divergente", { role: "list" }, rows.map((r) => h(
      "div.divergente-linha",
      { role: "listitem", tabindex: "0", title: r.detail },
      h("span.divergente-nome", h("strong", r.label), h("small", plural(r.hands, "mão", "mãos"))),
      h("span.divergente-trilho", { "aria-hidden": "true" }, h("i", { class: r.value < 0 ? "perda" : "ganho", style: { width: `${Math.abs(r.value) / top * 50}%` } })),
      h("span.divergente-valor", `${signedDecimal(r.value)} bb`)
    )));
  }

  // client/js/ui/screens/stats.js
  var REAL = ["cash", "tournament", "headsup"];
  var FILTERS = [{ value: "all", label: "Todos" }, ...["cash", "tournament", "headsup", "training"].map((value2) => ({ value: value2, label: MODE_LABEL[value2] }))];
  var GUIDE = [
    ["vpip", "VPIP", percent, "Mãos em que você colocou fichas por vontade própria antes do flop", "18% a 28%"],
    ["pfr", "PFR", percent, "Mãos em que você aumentou antes do flop", "14% a 23%"],
    ["threeBet", "3-bet", percent, "Vezes em que reaumentou quando teve chance", "5% a 10%"],
    ["aggression", "Fator de agressão", (v) => decimal(v, 1), "Apostas e aumentos para cada call depois do flop", "2 a 4"],
    ["fold", "Fold", percent, "Mãos em que você desistiu em algum momento", "70% a 82%"],
    ["foldToBet", "Fold diante de aposta", percent, "Desistências quando alguém apostou depois do flop", "40% a 55%"],
    ["showdownRate", "Ida ao showdown", percent, "Flops vistos que chegaram ao showdown", "24% a 32%"],
    ["showdownWin", "Vitória no showdown", percent, "Showdowns em que você levou ao menos parte do pote", "48% a 56%"]
  ];
  function statsScreen(app, nav) {
    const body = h("div");
    let filter = "all";
    const draw2 = () => {
      const modes = filter === "all" ? REAL : [filter];
      const totals = combine(app.stats, modes);
      const n = indicators(totals);
      const sessions = modes.map((m) => app.stats.sessions[m]).reduce((a, b) => ({ played: a.played + b.played, won: a.won + b.won, profit: a.profit + b.profit }), { played: 0, won: 0, profit: 0 });
      if (!n.hands) {
        fill(body, emptyState(
          filter === "all" ? "Nenhuma mão jogada ainda" : `Nenhuma mão de ${MODE_LABEL[filter].toLowerCase()}`,
          "Os números aparecem aqui depois da primeira mão, sempre calculados a partir do que você jogou.",
          button("Começar uma partida", { kind: "ouro", onclick: () => nav.go("new", { mode: filter === "all" ? "cash" : filter }) })
        ));
        return;
      }
      const byStyle = Object.entries(totals.styles).filter(([k2]) => STYLES[k2]).map(([k2, v]) => ({ label: STYLES[k2].label, value: v.netBb, hands: v.hands, detail: `${STYLES[k2].label}: ganhou fichas em ${v.won} mãos e perdeu em ${v.lost}` })).sort((a, b) => b.value - a.value);
      const order = ["UTG", "UTG+1", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"];
      const byPosition = Object.entries(totals.positions).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([k2, v]) => ({ label: k2, value: v.netBb, hands: v.hands, detail: POSITION_LONG[k2] }));
      const curve = app.stats.curve;
      fill(
        body,
        h(
          "dl.destaques",
          tile(filter === "training" ? "Resultado no treino" : "Lucro em partidas encerradas", signed(sessions.profit), "fichas", Math.sign(sessions.profit)),
          tile("Resultado por 100 mãos", signedDecimal(n.bbPer100), "bb", Math.sign(n.bbPer100)),
          tile("Mãos jogadas", chips(n.hands), `${chips(totals.won)} vencidas`),
          tile("Taxa de vitória", percent(n.winRate, 1), "das mãos"),
          tile("Maior pote", chips(totals.biggestPot), "fichas"),
          tile("Partidas", chips(sessions.played), `${chips(sessions.won)} no lucro`)
        ),
        n.hands < 200 && h("p.campo-dica", `Amostra pequena: com ${plural(n.hands, "mão", "mãos")}, a sorte ainda pesa mais que o estilo.`),
        filter !== "training" && h("section", h("h2", "Evolução do saldo"), curve.length > 1 ? [balanceChart(curve), h("p.campo-dica", `Saldo do perfil somado às fichas em mesas abertas, em todos os modos.${curve.some((p) => p.k === "refill") ? " Os pontos dourados marcam recargas." : ""}`)] : h("p.campo-dica", "A curva começa na próxima mão valendo fichas do saldo.")),
        h(
          "section",
          h("h2", "Seu estilo"),
          h(
            "table.tabela.indicadores",
            h("thead", h("tr", h("th", "Indicador"), h("th.numero", "Você"), h("th.numero", "Referência"))),
            h("tbody", GUIDE.map(([key, label, format, text2, guide]) => h(
              "tr",
              h("th", { scope: "row" }, h(
                "strong",
                /** @type {string} */
                label
              ), h(
                "small",
                /** @type {string} */
                text2
              )),
              h("td.numero", h(
                "strong",
                /** @type {Function} */
                format(n[
                  /** @type {string} */
                  key
                ])
              )),
              h(
                "td.numero",
                /** @type {string} */
                guide
              )
            )))
          ),
          h("p.campo-dica", "Referências para mesas de seis jogadores. Em heads-up, jogar muito mais mãos é o correto.")
        ),
        h(
          "div.colunas",
          h("section", h("h2", "Contra cada perfil"), h("p.campo-dica", "Fichas ganhas ou perdidas diretamente para cada estilo, em big blinds."), divergingBars(byStyle)),
          h("section", h("h2", "Por posição"), h("p.campo-dica", "Resultado conforme o lugar em relação ao dealer, em big blinds."), divergingBars(byPosition))
        ),
        filter === "all" && h("section", h("h2", "Partidas por modo"), h("div.rolagem", h(
          "table.tabela",
          h("thead", h("tr", h("th", "Modo"), h("th.numero", "Partidas"), h("th.numero", "No lucro"), h("th.numero", "Mãos"), h("th.numero", "Resultado"))),
          h("tbody", REAL.map((m) => h("tr", h("th", { scope: "row" }, MODE_LABEL[m]), h("td.numero", chips(app.stats.sessions[m].played)), h("td.numero", chips(app.stats.sessions[m].won)), h("td.numero", chips(app.stats.modes[m].model.hands)), h("td.numero", signed(app.stats.sessions[m].profit)))))
        )))
      );
    };
    draw2();
    return { el: h("main.tela", pageHeader("Estatísticas", () => nav.back()), h("div.pagina", segmented({ label: "Modo", hideLabel: true, value: filter, options: FILTERS, onchange: (v) => {
      filter = v;
      draw2();
    } }), body)) };
  }
  var tile = (label, value2, unit, sign = 0) => h("div", h("dt", label), h("dd", { dataset: { sinal: sign } }, value2, h("span", ` ${unit}`)));

  // client/js/training/rigDeck.js
  function rigDeck({ order, holes, board = "" }) {
    const hands = Object.fromEntries(Object.entries(holes).map(([s2, t]) => [s2, parseCards(t)]));
    const boardCards = parseCards(board);
    const used = /* @__PURE__ */ new Set([...Object.values(hands).flat(), ...boardCards]);
    const filler = freshDeck().filter((c) => !used.has(c));
    const deck = [];
    for (let round = 0; round < 2; round++) for (const seat of order) deck.push(hands[seat] ? hands[seat][round] : filler.shift());
    const next = () => boardCards.length ? boardCards.shift() : filler.shift();
    for (const count of [3, 1, 1]) {
      deck.push(filler.shift());
      for (let i = 0; i < count; i++) deck.push(next());
    }
    return [...deck, ...filler];
  }

  // client/js/training/lessons.js
  var LESSONS = [
    { id: "cinco", title: "As cinco melhores", summary: "Monte a melhor mão com sete cartas à disposição" },
    { id: "mao", title: "Sua primeira mão", summary: "Jogue uma mão guiada, do pré-flop ao showdown" },
    { id: "posicoes", title: "Posições e blinds", summary: "Descubra quem paga, quem fala primeiro e por que isso importa" },
    { id: "vencedor", title: "Quem vence?", summary: "Compare mãos, kickers e empates" },
    { id: "odds", title: "Pagar ou desistir", summary: "Use pot odds e outs para decidir um call" },
    { id: "potes", title: "All-in e side pots", summary: "Veja como o pote se divide quando os stacks são diferentes" }
  ];
  function dealSeven(rng2) {
    for (; ; ) {
      const cards = shuffle(freshDeck(), rng2).slice(0, 7);
      const category = categoryOf(evaluate(cards));
      if (category >= 2 || category === 1 && rng2.float() < 0.15) return { hole: cards.slice(0, 2), board: cards.slice(2), score: evaluate(cards) };
    }
  }
  function whoWins(rng2) {
    const wantTie = rng2.float() < 0.2;
    for (; ; ) {
      const c = shuffle(freshDeck(), rng2);
      const a = c.slice(0, 2), b = c.slice(2, 4), board = c.slice(4, 9);
      const sa = evaluate([...a, ...board]), sb = evaluate([...b, ...board]);
      if (sa === sb !== wantTie) continue;
      if (Math.min(categoryOf(sa), categoryOf(sb)) < 1) continue;
      if (!wantTie && categoryOf(sa) !== categoryOf(sb) && rng2.float() < 0.6) continue;
      return { a, b, board, scores: [sa, sb], answer: sa === sb ? "empate" : sa > sb ? "a" : "b" };
    }
  }
  function potOddsSpot(rng2) {
    for (; ; ) {
      const deck = shuffle(freshDeck(), rng2);
      const hole = deck.slice(0, 2), board = deck.slice(2, 6), rest = deck.slice(6);
      if (categoryOf(evaluate([...hole, ...board])) > 0) continue;
      const outs = rest.filter((c) => categoryOf(evaluate([...hole, ...board, c])) >= 4 && categoryOf(evaluate([...board, c])) < 4).length;
      if (outs < 4) continue;
      const pot = (4 + rng2.int(16)) * 100;
      const bet = Math.max(100, Math.round(pot * [0.2, 0.33, 0.5, 0.75, 1][rng2.int(5)] / 50) * 50);
      const chance = outs / rest.length, need = bet / (pot + bet * 2);
      if (Math.abs(chance - need) < 0.025) continue;
      return { hole, board, outs, unseen: rest.length, pot, bet, chance, need, call: chance > need };
    }
  }
  function sidePotSpot(rng2) {
    const short = (2 + rng2.int(8)) * 100;
    const middle = short + (2 + rng2.int(8)) * 100;
    const big = middle + (1 + rng2.int(6)) * 100;
    const stacks = [short, middle, big];
    const best = rng2.int(2);
    const pots = potsFor(stacks);
    const answer = best === 0 ? pots[0].amount : pots[0].amount + pots[1].amount;
    const total = short + middle + big;
    const wrong = [stacks[best] * 2, total, pots[1].amount, answer + short].filter((v) => v !== answer);
    const options = shuffle([answer, ...[...new Set(wrong)].slice(0, 2)], rng2);
    return { stacks, best, pots, answer, options };
  }
  function potsFor(stacks) {
    const sorted = [...stacks].sort((a, b) => b - a);
    return buildPots(stacks.map((s2, seat) => ({ seat, committed: Math.min(s2, sorted[1]), folded: false })));
  }
  var SIX = [0, 1, 2, 3, 4, 5];
  function positionQuestions(button2) {
    const blinds = firstBlinds(button2, SIX);
    const after = seatsAfter(button2, SIX);
    return [
      { ask: "Quem paga o small blind?", seat: blinds.sb, why: "O primeiro à esquerda do dealer paga o small blind, metade da aposta mínima." },
      { ask: "Quem paga o big blind?", seat: blinds.bb, why: "O segundo à esquerda do dealer paga o big blind, que define a aposta mínima da mão." },
      { ask: "Quem fala primeiro no pré-flop?", seat: nextSeat(blinds.bb, SIX), why: "Os blinds já apostaram; por isso, a fala começa logo depois do big blind." },
      { ask: "Quem fala primeiro depois do flop?", seat: after[0], why: "Do flop em diante, começa quem estiver à esquerda do dealer. Falar antes é uma desvantagem." },
      { ask: "Quem fala por último depois do flop?", seat: button2, why: "O dealer decide sabendo o que todos fizeram. É a posição em que se pode jogar mais mãos." }
    ];
  }
  var GUIDED = {
    seats: [
      { id: "voce", kind: "human", name: "Você" },
      { id: "greta", kind: "bot", name: "Greta", avatar: "greta", style: "tightPassive" },
      { id: "beto", kind: "bot", name: "Tio Beto", avatar: "beto", style: "loosePassive" },
      { id: "dante", kind: "bot", name: "Dante", avatar: "dante", style: "lag" }
    ],
    /** Cada passo aplica ações dos adversários e pede uma ação do jogador. */
    steps: [
      {
        before: [[3, "raise", 300]],
        play: ["raise", 900],
        text: "Você é o dealer e recebeu ás e rei, uma das melhores mãos iniciais. Greta e Tio Beto pagaram os blinds, e Dante aumentou para 300. Reaumente para 900 e faça as mãos fracas pagarem caro.",
        wrong: { fold: "Ás e rei é forte demais para desistir aqui.", call: "Pagar é aceitável, mas aumentar enche o pote quando você está na frente e isola um só adversário." }
      },
      {
        before: [[1, "fold"], [2, "fold"], [3, "call"], [3, "check"]],
        play: ["bet", 1e3],
        text: "Só Dante pagou. O flop trouxe um rei: você tem o par mais alto com o melhor kicker, a carta que desempata. Dante passou. Aposte 1.000, cerca de metade do pote, para receber de pares menores.",
        wrong: { check: "Passar dá uma carta de graça. Com a melhor mão provável, aposte por valor." }
      },
      {
        before: [[3, "call"], [3, "bet", 1500]],
        play: ["call"],
        text: "O turn repetiu o 8, e Dante saiu apostando 1.500 em um pote de 3.950. Para pagar, você precisa vencer uma em cada cinco vezes, e seu par de reis ganha muito mais do que isso. Pague.",
        wrong: { fold: "Você teria de vencer só cerca de 22% das vezes. Desistir aqui joga dinheiro fora.", raise: "Um raise faria as mãos piores desistirem e deixaria só as melhores na mão." }
      },
      {
        before: [[3, "check"]],
        play: ["check"],
        text: "O river não mudou nada e Dante passou. Você pode passar também e ir ao showdown, em que as cartas são comparadas.",
        wrong: { bet: "Apostar também seria razoável. Aqui, passe para ver como funciona o showdown." }
      }
    ],
    end: "Os dois têm par de reis e o par de 8 da mesa. O desempate é a quinta carta: seu ás supera a dama de Dante, e o pote é seu. É para isso que serve um bom kicker."
  };
  function guidedHand() {
    const seats = [0, 1, 2, 3];
    const blinds = firstBlinds(0, seats);
    return createHand({
      sb: 50,
      bb: 100,
      blinds,
      players: seats.map((seat) => ({ seat, id: GUIDED.seats[seat].id, stack: 1e4 })),
      deck: rigDeck({ order: seatsAfter(0, seats), holes: { 0: "Ah Kd", 3: "Kh Qs" }, board: "Kc 8h 3s 8d 2c" })
    }).hand;
  }

  // client/js/ui/table/staticTable.js
  var StaticTable = class {
    /** @param {Array<any>} seats o assento 0 fica embaixo @param {{ onseat?: (seat: number) => void }} [o] */
    constructor(seats, { onseat } = {}) {
      this.seats = seats.map((s2, seat) => new SeatView({ stack: 1e4, ...s2, seat }, s2.kind === "human"));
      if (onseat) this.seats.forEach((v, seat) => {
        v.el.classList.add("clicavel");
        v.el.setAttribute("role", "button");
        v.el.tabIndex = 0;
        v.el.addEventListener("click", () => onseat(seat));
        v.el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onseat(seat);
          }
        });
      });
      this.felt = h("div.mesa", h("div.mesa-filete", h("div.mesa-feltro")));
      this.pot = h("div.pote.vazio");
      this.board = h("div.bordo");
      this.center = h("div.centro", this.pot, this.board);
      this.dealer = h("span.botao-dealer", { title: "Botão do dealer" }, "D");
      this.bets = this.seats.map(() => h("div.aposta", { hidden: true }));
      this.el = h("div.palco.palco-licao", this.felt, this.center, this.seats.map((v) => v.el), this.bets, this.dealer);
      this.button = 0;
      this.resizer = new ResizeObserver(() => this.place());
      this.resizer.observe(this.el);
    }
    place() {
      const { clientWidth: w, clientHeight: hgt } = this.el;
      if (!w) return;
      const l = tableLayout(w, hgt, this.seats.length, 0);
      for (const [k2, v] of [["--u", l.u], ["--carta", l.card], ["--carta-heroi", l.heroCard]]) this.el.style.setProperty(
        /** @type {string} */
        k2,
        `${v}px`
      );
      this.el.classList.toggle("retrato-vertical", l.portrait);
      this.el.classList.toggle("apertado", l.portrait || l.u < 0.75);
      const at2 = (el, p) => {
        el.style.left = `${p.x}px`;
        el.style.top = `${p.y}px`;
      };
      Object.assign(this.felt.style, { left: `${l.table.left}px`, top: `${l.table.top}px`, width: `${l.table.width}px`, height: `${l.table.height}px` });
      at2(this.center, l.center);
      this.seats.forEach((v, i) => {
        at2(v.el, l.places[i]);
        at2(this.bets[i], l.places[i].bet);
      });
      at2(this.dealer, l.places[this.button].button);
    }
    /** @param {number} button */
    setButton(button2) {
      this.button = button2;
      this.place();
    }
    /** @param {import('../../../../shared/core/hand.js').HandState} hand */
    show(hand) {
      const names = positionNames(hand.players.map((p) => p.seat), hand.blinds);
      const over = hand.phase === "complete";
      hand.players.forEach((p) => {
        const v = this.seats[p.seat];
        const open = v.hero || over && hand.result.showdown.some((s2) => s2.seat === p.seat && s2.shown);
        v.clearHand();
        v.setPosition(names[p.seat]);
        v.setStack(p.stack, p.allIn);
        v.setFolded(p.folded);
        v.setTurn(hand.toAct === p.seat);
        if (!p.folded || v.hero) for (const c of p.hole) v.addCard(open ? c : null, { up: open, design: v.hero ? "classic" : "mini" });
        v.el.classList.toggle("revelado", open && !v.hero);
        const last = hand.actions.filter((a) => a.seat === p.seat && a.street === hand.phase).at(-1);
        if (p.folded) v.setAction("Fold", "fold");
        else if (last) v.setAction({ check: "Check", call: "Call", bet: "Bet", raise: "Raise" }[last.type], last.type);
        fill(this.bets[p.seat], !over && p.bet > 0 && [h("span.aposta-fichas", { html: chipStack(p.bet, this.el.classList.contains("retrato-vertical") ? 1 : 2) }), h("span.aposta-valor", chips(p.bet))]);
        this.bets[p.seat].hidden = over || p.bet === 0;
      });
      while (this.board.children.length > hand.board.length) this.board.lastChild.remove();
      hand.board.slice(this.board.children.length).forEach((c) => this.board.append(playingCard(c)));
      const total = settledPots(hand).reduce((sum, p) => sum + p.amount, 0);
      this.pot.classList.toggle("vazio", over || total === 0);
      fill(this.pot, h("span.pote-texto", h("span", "Pote"), h("strong", chips(total))));
      this.setButton(hand.blinds.button);
    }
    destroy() {
      this.resizer.disconnect();
    }
  };

  // client/js/ui/screens/tutorial.js
  var rng = secureRng();
  function tutorialScreen(app, nav) {
    const done = app.profile.lessons;
    const next = LESSONS.find((l) => !done.includes(l.id));
    return { el: h("main.tela", pageHeader("Tutorial", () => nav.go("menu")), h(
      "div.pagina",
      h("p.introducao", "O objetivo do Texas Hold'em é ganhar fichas: com a melhor mão no showdown ou fazendo todos desistirem antes. Estas lições levam cerca de dez minutos."),
      h("ol.licoes", LESSONS.map((l, i) => h("li", h(
        "button.licao-item",
        { type: "button", class: done.includes(l.id) ? "feita" : "", onclick: () => nav.go("lesson", { id: l.id }) },
        h("span.licao-numero", done.includes(l.id) ? { html: icon("check") } : {}, done.includes(l.id) ? null : String(i + 1)),
        h("span.lista-texto", h("strong", l.title), h("span", l.summary)),
        h("span.licao-estado", done.includes(l.id) ? "Concluída" : l === next ? "Começar" : "")
      )))),
      !next && h("div.botoes", h("p.introducao", "Você concluiu o tutorial. O próximo passo é o treinamento, com sugestões em cada decisão."), button("Ir para o treinamento", { kind: "ouro", onclick: () => nav.go("new", { mode: "training" }) }))
    )) };
  }
  function lessonScreen(app, nav, { id = "cinco", audio }) {
    const at2 = LESSONS.findIndex((l) => l.id === id);
    const lesson = LESSONS[at2], after = LESSONS[at2 + 1];
    const footer = h("div.licao-rodape");
    const complete = () => {
      if (footer.childElementCount) return;
      app.completeLesson(id);
      audio.play("win");
      fill(footer, h("p", h("strong", "Lição concluída.")), after ? button(`Próxima: ${after.title}`, { kind: "ouro", onclick: () => nav.go("lesson", { id: after.id }) }) : button("Ir para o treinamento", { kind: "ouro", onclick: () => nav.go("new", { mode: "training" }) }));
      footer.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const view = VIEWS[id]({ complete, audio });
    return { el: h("main.tela", pageHeader(lesson.title, () => nav.go("tutorial")), h("div.pagina.licao", view.el, footer)), destroy: view.destroy };
  }
  var verdict = (ok, ...text2) => h("div.veredito", { class: ok ? "certo" : "errado", role: "status" }, h("strong", ok ? "Certo." : "Não foi dessa vez."), " ", text2);
  function score(goal, complete) {
    let hits = 0;
    const el = h("div.placar", { "aria-live": "polite" });
    const draw2 = () => fill(el, h("span", `${Math.min(hits, goal)} de ${goal} acertos`), h("span.placar-pontos", { "aria-hidden": "true" }, Array.from({ length: goal }, (_, i) => h("i", { class: i < hits ? "cheio" : "" }))));
    draw2();
    return { el, hit() {
      hits++;
      draw2();
      if (hits === goal) complete();
    } };
  }
  function drill({ goal, complete, audio, ask }) {
    const points = score(goal, complete);
    const stage = h("div.exercicio"), feedback = h("div.exercicio-resposta");
    const round = () => {
      fill(feedback);
      let open = true;
      ask(stage, (ok, ...why) => {
        if (!open) return;
        open = false;
        audio.play(ok ? "win" : "fold");
        if (ok) points.hit();
        fill(feedback, verdict(ok, why), button("Outro exercício", { icon: "next", kind: "contorno", onclick: round }));
        stage.querySelectorAll(".resposta, .opcoes button").forEach((b) => {
          b.disabled = true;
        });
      });
    };
    round();
    return [points.el, stage, feedback];
  }
  var VIEWS = {
    cinco({ complete, audio }) {
      return { el: h(
        "div",
        h("p.introducao", "Você recebe duas cartas e divide cinco com a mesa. Vale a melhor combinação de cinco entre as sete: pode usar as suas duas, uma só ou nenhuma. Toque nas cinco cartas que formam a melhor mão."),
        drill({ goal: 3, complete, audio, ask: (stage, answer) => {
          const { hole, board, score: target } = dealSeven(rng);
          const picked = /* @__PURE__ */ new Set();
          const check = button("Conferir", { kind: "ouro resposta", disabled: true, onclick: () => {
            const ok = evaluate([...picked]) === target;
            const best = bestFive([...hole, ...board]);
            stage.querySelectorAll(".escolha").forEach((el) => {
              el.disabled = true;
              el.firstChild.classList.toggle("premiada", best.includes(Number(el.dataset.carta)));
            });
            answer(ok, `A melhor mão é ${describe(target)}.`, !ok && ` Você montou ${describe(evaluate([...picked]))}.`);
          } });
          const choice = (c) => h("button.escolha", { type: "button", "aria-pressed": "false", dataset: { carta: c }, onclick: (e) => {
            const el = e.currentTarget;
            if (picked.has(c)) picked.delete(c);
            else if (picked.size < 5) picked.add(c);
            else return;
            audio.play("tap");
            el.setAttribute("aria-pressed", String(picked.has(c)));
            el.classList.toggle("escolhida", picked.has(c));
            check.disabled = picked.size !== 5;
            check.lastChild.textContent = picked.size === 5 ? "Conferir" : `Escolha mais ${5 - picked.size}`;
          } }, playingCard(c));
          check.lastChild.textContent = "Escolha 5 cartas";
          fill(stage, h("div.sete", h("div", h("h2", "Suas cartas"), h("div.fileira", hole.map(choice))), h("div", h("h2", "Mesa"), h("div.fileira", board.map(choice)))), check);
        } })
      ) };
    },
    mao({ complete, audio }) {
      const table = new StaticTable(GUIDED.seats.map((s2) => ({ avatar: "j1", ...s2 })));
      const panel = h("div.licao-painel", { "aria-live": "polite" });
      let hand, step;
      const phase = { preflop: "Pré-flop", flop: "Flop", turn: "Turn", river: "River" };
      const show = () => {
        const s2 = GUIDED.steps[step];
        for (const [seat, type2, amount2] of s2.before) applyAction(
          hand,
          seat,
          /** @type {any} */
          { type: type2, amount: amount2 }
        );
        table.show(hand);
        audio.play(step ? "flip" : "deal");
        const [type, amount] = s2.play;
        const note = h("p.licao-nota");
        const options = hand.currentBet > hand.players[0].bet ? [["fold", "Fold"], ["call", `Call ${chips(hand.currentBet - hand.players[0].bet)}`], ["raise", type === "raise" ? `Raise para ${chips(amount)}` : `Raise para ${chips(hand.currentBet * 3)}`]] : [["check", "Check"], ["bet", `Bet ${chips(type === "bet" ? amount : 2500)}`]];
        fill(panel, h("h2", phase[hand.phase]), h("p", s2.text), h("div.opcoes", options.map(([id, label]) => button(label, {
          kind: "contorno",
          onclick: () => {
            if (id !== type) {
              note.textContent = s2.wrong[id];
              audio.play("tap");
              return;
            }
            audio.play(type === "check" ? "check" : "chips", 4);
            applyAction(
              hand,
              0,
              /** @type {any} */
              { type, amount }
            );
            step++;
            if (step < GUIDED.steps.length) show();
            else finish2();
          }
        }))), note);
      };
      const finish2 = () => {
        table.show(hand);
        hand.result.showdown.forEach((s2) => table.seats[s2.seat].setHand(describe(s2.score)));
        table.seats[0].setWinner(true);
        const best = bestFive([...hand.players[0].hole, ...hand.board]);
        table.el.querySelectorAll(".bordo .carta").forEach((el, i) => el.classList.toggle("premiada", best.includes(hand.board[i])));
        fill(panel, h("h2", "Showdown"), h("p", GUIDED.end), h("div.opcoes", button("Repetir a mão", { kind: "contorno", onclick: begin })));
        complete();
      };
      const begin = () => {
        hand = guidedHand();
        step = 0;
        fill(table.board);
        show();
      };
      begin();
      return { el: h("div.licao-mesa", table.el, panel), destroy: () => table.destroy() };
    },
    posicoes({ complete, audio }) {
      const people = ["j1", "greta", "beto", "dante", "yara", "baltazar"];
      const names = ["Você", "Greta", "Tio Beto", "Dante", "Yara", "Baltazar"];
      const points = score(5, complete);
      const panel = h("div.licao-painel", { "aria-live": "polite" });
      let questions, q, open;
      const table = new StaticTable(people.map((avatar2, i) => ({ avatar: avatar2, name: names[i], kind: i ? "bot" : "human", style: "balanced" })), { onseat: (seat) => {
        if (!open) return;
        open = false;
        const ok = seat === questions[q].seat;
        audio.play(ok ? "win" : "fold");
        if (ok) points.hit();
        table.seats[questions[q].seat].setWinner(true);
        fill(
          panel,
          h("h2", questions[q].ask),
          verdict(ok, `${ok ? "" : `A resposta é ${names[questions[q].seat]}. `}${questions[q].why}`),
          button(q + 1 < questions.length ? "Próxima pergunta" : "Mover o botão e repetir", { kind: "contorno", onclick: () => {
            if (q + 1 < questions.length) {
              q++;
              ask();
            } else begin();
          } })
        );
      } });
      table.seats.forEach((v) => {
        v.stack.textContent = "";
      });
      const ask = () => {
        open = true;
        table.seats.forEach((v) => v.setWinner(false));
        fill(panel, h("h2", questions[q].ask), h("p", "Toque no jogador. O disco branco com a letra D marca o dealer, e a ação segue em sentido horário."));
      };
      const begin = () => {
        const b = rng.int(6);
        table.setButton(b);
        questions = positionQuestions(b);
        q = 0;
        ask();
      };
      begin();
      return { el: h("div", h("p.introducao", "A cada mão, o botão do dealer passa para a esquerda. Ele decide quem paga os blinds, as apostas obrigatórias, e quem fala por último: a maior vantagem da mesa."), points.el, h("div.licao-mesa", table.el, panel)), destroy: () => table.destroy() };
    },
    vencedor({ complete, audio }) {
      return { el: h(
        "div",
        h("p.introducao", "Compare primeiro a categoria da mão, depois os valores que a formam e, por fim, as cartas que sobram para completar cinco. Se as cinco empatam, o pote é dividido."),
        drill({ goal: 5, complete, audio, ask: (stage, answer) => {
          const spot = whoWins(rng);
          const reply = (v) => () => {
            const [a, b] = spot.scores.map(describe);
            const why = spot.answer === "empate" ? `As duas melhores mãos de cinco cartas são iguais: ${a}.` : a === b ? `Os dois têm ${a}; a carta de desempate favorece ${spot.answer === "a" ? "Ana" : "Bruno"}.` : categoryOf(spot.scores[0]) === categoryOf(spot.scores[1]) ? `Ana tem ${a} e Bruno tem ${b}. Na mesma categoria, vale o maior valor.` : `Ana tem ${a} e Bruno tem ${b}.`;
            const five = spot.answer === "empate" ? [] : bestFive([...spot[spot.answer], ...spot.board]);
            stage.querySelectorAll(".carta").forEach((el) => el.classList.toggle("premiada", five.includes(Number(el.dataset.carta))));
            answer(v === spot.answer, why);
          };
          fill(
            stage,
            h("div.duelo", h("div", h("h2", "Ana"), withCards(spot.a)), h("div", h("h2", "Mesa"), withCards(spot.board)), h("div", h("h2", "Bruno"), withCards(spot.b))),
            h("div.opcoes", button("Ana vence", { kind: "contorno", onclick: reply("a") }), button("Empate", { kind: "contorno", onclick: reply("empate") }), button("Bruno vence", { kind: "contorno", onclick: reply("b") }))
          );
        } })
      ) };
    },
    odds({ complete, audio }) {
      return { el: h(
        "div",
        h("p.introducao", "Outs são as cartas que completam a sua mão. Pot odds são o preço do call: o que você paga dividido pelo pote depois de pagar. Se a sua chance é maior que o preço, o call dá lucro no longo prazo."),
        drill({ goal: 4, complete, audio, ask: (stage, answer) => {
          const s2 = potOddsSpot(rng);
          const reply = (call) => () => answer(
            call === s2.call,
            `São ${s2.outs} outs em ${s2.unseen} cartas desconhecidas: ${percent(s2.chance)} de chance. O preço é ${chips(s2.bet)} ÷ ${chips(s2.pot + s2.bet * 2)}, ou ${percent(s2.need)}. ${s2.call ? "Pagar dá lucro." : "Pagar custa mais do que rende."}`
          );
          fill(
            stage,
            h("div.duelo", h("div", h("h2", "Suas cartas"), withCards(s2.hole)), h("div", h("h2", "Mesa, no turn"), withCards(s2.board))),
            h("dl.fatos", h("div", h("dt", "Pote antes da aposta"), h("dd", chips(s2.pot))), h("div", h("dt", "Aposta a pagar"), h("dd", chips(s2.bet)))),
            h("p", "Falta uma carta. Considere que você só vence se completar sequência ou flush. Vale a pena pagar?"),
            h("div.opcoes", button("Pagar", { kind: "contorno", onclick: reply(true) }), button("Desistir", { kind: "contorno", onclick: reply(false) }))
          );
        } })
      ) };
    },
    potes({ complete, audio }) {
      const names = ["Ana", "Bruno", "Caio"];
      const stacks = [600, 1500, 2400];
      const out = h("div.potes-demo", { "aria-live": "polite" });
      const draw2 = () => {
        const pots = potsFor(stacks), sorted = [...stacks].sort((a, b) => b - a);
        const back = sorted[0] - sorted[1];
        fill(
          out,
          pots.map((p, i) => h("div", h("span", i ? `Pote lateral${pots.length > 2 ? ` ${i}` : ""}` : "Pote principal"), h("strong", chips(p.amount)), h("small", `Disputam: ${p.eligible.map((x) => names[x]).join(", ")}`))),
          back > 0 && h("div", h("span", "Devolvido"), h("strong", chips(back)), h("small", `${names[stacks.indexOf(sorted[0])]} recebe de volta o que ninguém cobriu`))
        );
      };
      draw2();
      return { el: h(
        "div",
        h("p.introducao", "Quem vai all-in só pode ganhar de cada adversário o mesmo que apostou. O excedente forma potes laterais, disputados por quem tem mais fichas. Mude os stacks e veja os potes, com os três em all-in."),
        h("div.potes-controles", names.map((n, i) => range({ label: n, value: stacks[i], min: 100, max: 3e3, step: 100, format: chips, onchange: (v) => {
          stacks[i] = v;
          draw2();
        } }))),
        out,
        h("h2", "Agora calcule"),
        drill({ goal: 3, complete, audio, ask: (stage, answer) => {
          const s2 = sidePotSpot(rng);
          const why = s2.best === 0 ? `Ana só disputa o pote principal: ${chips(s2.stacks[0])} de cada um dos três, ${chips(s2.answer)} no total.` : `Bruno ganha o pote principal, ${chips(s2.pots[0].amount)}, e o lateral, ${chips(s2.pots[1].amount)}. O que Caio apostou a mais volta para ele.`;
          fill(
            stage,
            h("p", `Os três vão all-in: Ana com ${chips(s2.stacks[0])}, Bruno com ${chips(s2.stacks[1])} e Caio com ${chips(s2.stacks[2])}. ${names[s2.best]} tem a melhor mão. Quanto recebe?`),
            h("div.opcoes", s2.options.map((v) => button(chips(v), { kind: "contorno", onclick: () => answer(v === s2.answer, why) })))
          );
        } })
      ) };
    }
  };
  function withCards(cards) {
    return h("div.fileira", cards.map((c) => {
      const el = playingCard(c);
      el.dataset.carta = String(c);
      return el;
    }));
  }

  // client/js/main.js
  var SCREENS = {
    menu: { hash: "menu", view: menuScreen },
    new: { hash: "nova-partida", view: newGameScreen },
    opponents: { hash: "adversarios", view: opponentsScreen },
    table: { hash: "mesa", view: tableScreen, needs: "session" },
    results: { hash: "resultado", view: resultsScreen, needs: "record" },
    stats: { hash: "estatisticas", view: statsScreen },
    history: { hash: "historico", view: historyScreen },
    hand: { hash: "mao", view: handScreen, needs: "hand" },
    tutorial: { hash: "tutorial", view: tutorialScreen },
    lesson: { hash: "licao", view: lessonScreen },
    rankings: { hash: "ranking", view: rankingsScreen },
    settings: { hash: "configuracoes", view: settingsScreen },
    ...ONLINE_SCREENS
  };
  var Router = class {
    /** @param {App} app @param {AudioEngine} audio @param {Element} root */
    constructor(app, audio, root) {
      this.app = app;
      this.audio = audio;
      this.root = root;
      this.current = null;
      this.name = "";
      this.previous = "menu";
      this.online = null;
      this.tab = "solo";
      window.addEventListener("hashchange", () => {
        const name = this.fromHash();
        if (name && name !== this.name) this.go(name);
      });
    }
    fromHash() {
      const hash = location.hash.slice(1);
      return Object.keys(SCREENS).find((k2) => SCREENS[k2].hash === hash);
    }
    /** @param {string} name @param {Record<string, any>} [params] */
    go(name, params = {}) {
      let screen = SCREENS[name] || SCREENS.menu;
      if (name === "table" && !params.session) params.session = this.app.openSessions()[0];
      if (screen.needs && !params[screen.needs] || screen.ready && !screen.ready(this)) {
        if (screen.ready) this.tab = "online";
        name = "menu";
        screen = SCREENS.menu;
      }
      if (name === "menu" && params.tab) this.tab = params.tab;
      if (this.current) {
        closeDialogs();
        this.current.destroy?.();
      }
      if (this.name && this.name !== name) this.previous = this.name;
      this.name = name;
      this.current = screen.view(this.app, this, { ...params, audio: this.audio });
      fill(this.root, this.current.el);
      document.body.dataset.tela = name;
      if (location.hash.slice(1) !== screen.hash) location.hash = screen.hash;
      this.current.el.scrollTop = 0;
      this.current.mounted?.();
    }
    /** Volta à tela anterior, sem reabrir a mesa por acidente. */
    back() {
      this.go(["stats", "history", "tutorial", "new", "menu"].includes(this.previous) ? this.previous : "menu");
    }
  };
  function applyTheme(settings) {
    const d = document.documentElement.dataset;
    d.feltro = settings.felt;
    d.borda = settings.rail;
    d.verso = settings.cardBack;
    d.cores = settings.fourColor ? "4" : "2";
    d.animacoes = settings.animations ? "sim" : "nao";
  }
  function boot() {
    const root = document.getElementById("app");
    const app = new App();
    const audio = new AudioEngine();
    document.body.prepend(svg(cardSymbols()));
    applyTheme(app.settings);
    audio.configure(app.settings);
    app.on("settings", (s2) => {
      applyTheme(s2);
      audio.configure(s2);
    });
    app.on("problem", (message) => toast(message));
    app.pendingProblems.splice(0).forEach((message) => toast(message));
    document.addEventListener("pointerdown", () => audio.unlock(), { capture: true });
    document.addEventListener("keydown", () => audio.unlock(), { capture: true });
    document.addEventListener("click", (e) => {
      const target = (
        /** @type {Element} */
        e.target.closest("button, .segmento, .chave input")
      );
      if (target && !target.closest(".controles, .escolha, .opcoes")) audio.play("tap");
    });
    const nav = new Router(app, audio, root);
    window.addEventListener("pagehide", () => {
      if (nav.name === "table") nav.current.pause?.();
    });
    if (!startOnline(app, nav)) nav.go(nav.fromHash() || "menu");
    if (!app.storage.persistent) toast("Armazenamento local bloqueado: o progresso não será guardado ao fechar.");
  }
  try {
    boot();
  } catch (error) {
    console.error(error);
    dialog({
      title: "Não foi possível abrir seus dados",
      body: h("p", "Os dados salvos parecem danificados. Você pode tentar de novo ou começar do zero neste aparelho."),
      actions: [{ label: "Tentar de novo", value: "retry", kind: "ouro" }, { label: "Apagar dados e recomeçar", value: "reset", kind: "perigo" }],
      dismiss: "retry"
    }).then((choice) => {
      if (choice === "reset") try {
        Object.keys(localStorage).filter((k2) => k2.startsWith("veludo.")).forEach((k2) => localStorage.removeItem(k2));
      } catch {
      }
      location.reload();
    });
  }
})();
