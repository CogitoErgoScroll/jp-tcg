// Game logs for bug reports. While a game runs, every answer from both players (human and computer) is recorded.
// "Save game log" writes a text file: a readable play-by-play on top, then replay data (seed, both decks, and every
// answer). JP.GameLog.replay() rebuilds the same game from that file, choice by choice, to see exactly what happened.
// Answers are stored as positions in the list of options the game offered, so they replay identically.
(function () {
  'use strict';
  const JP = window.JP;
  const MARK = '== Replay data (used to replay this game for bug reports; please don\'t edit) ==';

  // Turn an answer into plain data.
  function encode(req, ans) {
    const opts = req.options || [];
    const enc1 = (x) => {
      const i = opts.indexOf(x);
      if (i >= 0) return { o: i };
      if (x && typeof x === 'object' && x.def) return { u: x.uid };
      if (x && typeof x === 'object') return { j: JSON.parse(JSON.stringify(x, (k, v) => (v && typeof v === 'object' && v.def ? { u: v.uid } : v))) };
      return { v: x === undefined ? null : x };
    };
    if (Array.isArray(ans)) return { a: ans.map(enc1) };
    return enc1(ans);
  }
  // Turn plain data back into the answer, using the options the replayed game offers at that moment.
  function decode(g, req, code) {
    const opts = req.options || [];
    const byUid = (u) => { for (const p of g.players) for (const z of JP.ZONES) for (const c of p[z]) if (c.uid === u) return c; return null; };
    const revive = (v) => (v && typeof v === 'object' ? (v.u != null && Object.keys(v).length === 1 ? byUid(v.u) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x)]))) : v);
    const dec1 = (c) => ('o' in c ? opts[c.o] : 'u' in c ? byUid(c.u) : 'j' in c ? revive(c.j) : c.v);
    return code && 'a' in code ? code.a.map(dec1) : dec1(code);
  }

  // Wraps a player's controller and writes down each answer (in order, with which player gave it).
  class Recorder {
    constructor(inner, pi, book) { this.inner = inner; this.pi = pi; this.book = book; }
    async choose(g, pi, req) {
      const ans = await this.inner.choose(g, pi, req);
      if (g === this.book.game) this.book.choices.push([pi, req.kind, encode(req, ans)]);
      return ans;
    }
  }
  // Starts a recording. info: { seed, decks, deckNames, names, level }. Returns the book; give it the game later.
  function startRecording(info) { return Object.assign({ v: 1, choices: [], game: null, started: Date.now() }, info); }

  function resultText(g) {
    if (g.winner === undefined) return 'Game not finished (saved during turn ' + g.turn + ').';
    if (g.winner == null) return 'Draw' + (g.endReason ? ' (' + g.endReason + ')' : '') + '.';
    return g.players[g.winner].name + ' won' + (g.endReason ? ' (' + g.endReason + ')' : '') + '.';
  }

  // The file: readable on top, replay data underneath.
  function toText(book) {
    const g = book.game;
    const data = { v: 1, seed: book.seed, maxTurns: g.maxTurns, decks: book.decks, deckNames: book.deckNames, names: book.names, level: book.level, choices: book.choices };
    return [
      'Jurassic Park TCG - game log',
      'Saved: ' + new Date().toLocaleString(),
      'Your deck: ' + book.deckNames[0],
      "Opponent's deck: " + book.deckNames[1] + ' (opponent: ' + (book.level === 'hard' ? 'Hard' : 'Easy') + ')',
      'Result: ' + resultText(g),
      '',
      '== Play-by-play ==',
      ...g.logLines,
      '',
      MARK,
      JSON.stringify(data),
      '',
    ].join('\n');
  }
  function parse(text) {
    const i = text.indexOf(MARK);
    if (i < 0) throw new Error('This file has no replay data.');
    const line = text.slice(i + MARK.length).trim().split('\n')[0];
    return JSON.parse(line);
  }

  // Plays back recorded answers for one player. If the game asks something the recording doesn't match, it stops.
  class Replayer {
    constructor(data, state) { this.data = data; this.state = state; }
    async choose(g, pi, req) {
      const st = this.state;
      const next = this.data.choices[st.i];
      if (!next || next[0] !== pi || next[1] !== req.kind) {
        st.diverged = st.diverged || { at: st.i, expected: next, got: [pi, req.kind, req.prompt] };
        throw new JP.ReplayStop();
      }
      st.i++;
      if (st.until != null && st.i > st.until) { st.i--; throw new JP.ReplayStop(); }
      return decode(g, req, next[2]);
    }
  }
  class ReplayStop extends Error { constructor() { super('Replay stopped'); } }
  JP.ReplayStop = ReplayStop;

  // Rebuild a saved game. opts.until = stop just before answer number N (to look at the board at that moment).
  // Resolves to { game, state } — state.i is how many answers were replayed; state.diverged explains a mismatch.
  async function replay(textOrData, opts) {
    const data = typeof textOrData === 'string' ? parse(textOrData) : textOrData;
    const state = { i: 0, diverged: null, until: opts && opts.until != null ? opts.until : null };
    const g = new JP.Game({ seed: data.seed, maxTurns: data.maxTurns, decks: data.decks, names: data.names,
      controllers: [new Replayer(data, state), new Replayer(data, state)] });
    try { await g.run(); } catch (e) { if (!(e instanceof ReplayStop)) { state.error = e; } }
    return { game: g, state, data };
  }

  JP.GameLog = { encode, decode, Recorder, startRecording, toText, parse, replay, MARK };
})();
