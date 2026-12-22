// Tune structure, for playing: a small subset of "Music Grid Markdown"
// Only the harmony is used: bars, repeats, endings, chords.
// Tempo signs, text annotations, titles and sections are ignored.
//
//   parseTune(text) -> bars (repeats expanded); bar = { beatMode, slots, fillFrom, text, group, pos }   (group: { name, label, texts, breaks } of the section pass, br: the bar ends a line of the text, pos: the bar's index in it)
//   slot = { root: [midi], rest: [midi] }  or  null (muted)
//   slotAt(bar, i, n) -> the slot sounding on beat i of a measure of n beats
//
// Permissive: missing bar lines at the start or end are added silently; a bar with fewer tokens than the measure has
// beats keeps its last chord for the missing ones.
// Sections "- [A]x2" repeat their bars; a route "- [A]x2 -> [B] -> [CODA]" sets the order of the sections.
// "-4-" is a pause of 4 silent measures; a staff "===" without chords is one silent measure.
// "!" fills the remaining beats of the measure with silence (every token is then one beat): | D . ! | | Dm ! |
// Inside a bar, chords (and "-" = muted) split the measure equally; if the bar contains a "/" (or ".") every token is one beat
// and "/" or "." keeps the previous chord:  | D / / / G / / |
(function (root) {
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pcOf = (letter, acc) => (PC[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;

  const CHORD_MODS = /^\((?:(?:maj|Maj|M|Δ|add|sus|[b#])\d{1,2},?|alt)+\)$/;

  // Chord quality -> intervals above the root (semitones).
  function intervals(q) {
    if (/^7?alt$/.test(q)) return [0, 4, 10, 13, 15, 20];   // altered dominant: no 5th, ♭9 ♯9 ♭13
    let minMaj = false;   // "mMaj7", "m(maj7)": a minor chord with a major 7th
    q = q.replace(/^(min|m|-)(?:maj|Maj|M|Δ)/, () => { minMaj = true; return 'm'; });
    const m = q.match(/^(maj|Maj|M|Δ|min|m|-|dim|°|ø|aug|\+|sus2|sus4|sus)?(\d{0,2})((?:[b#]\d{1,2}|add\d{1,2}|sus[24])*)$/);
    if (!m) return null;
    const [, kind = '', num, mods] = m;
    const minor = ['min', 'm', '-'].includes(kind), dim = kind === 'dim' || kind === '°', half = kind === 'ø';
    let iv = [0, minor || dim || half ? 3 : kind === 'sus2' ? 2 : kind.startsWith('sus') ? 5 : 4,
      dim || half ? 6 : kind === 'aug' || kind === '+' ? 8 : 7];
    const major7 = minMaj || ['maj', 'Maj', 'M', 'Δ'].includes(kind);
    if (num === '5') iv = [0, 7];
    else if (num === '6') iv.push(9);
    else if (num === '69') iv.push(9, 14);
    else if (num) {
      const n = +num;
      if (n >= 7) iv.push(dim && n === 7 ? 9 : major7 ? 11 : half ? 10 : 10);
      if (n >= 9) iv.push(14);
      if (n >= 11) iv.push(17);
      if (n >= 13) iv.push(21);
    } else if (major7 || half) iv.push(half ? 10 : 11);
    for (const mod of mods.match(/[b#]\d+|add\d+|sus[24]/g) || []) {
      if (mod === 'b5') iv = iv.map((x) => (x === 7 ? 6 : x));
      else if (mod === '#5') iv = iv.map((x) => (x === 7 ? 8 : x));
      else if (mod === 'b9') iv.push(13);
      else if (mod === '#9') iv.push(15);
      else if (mod === '#11') iv.push(18);
      else if (mod === 'b13') iv.push(20);
      else if (mod === 'sus4') iv = iv.map((x) => (x === 3 || x === 4 ? 5 : x));
      else if (mod === 'sus2') iv = iv.map((x) => (x === 3 || x === 4 ? 2 : x));
      else if (mod.startsWith('add')) iv.push({ 2: 14, 4: 17, 6: 9, 9: 14, 11: 17, 13: 21 }[+mod.slice(3)] ?? 14);
    }
    return iv;
  }

  // "Dm7", "F#maj7", "Bb/D" -> { root: [midi], rest: [midi...] } or null when the token is not a chord.
  // The root note (or the slash bass) is placed from G♯1 to G2 (MIDI 32–43: G2 the highest).
  // The chord ("rest"): 1, 3, 5 and 7 (or 6, sus) within the octave from F3 (MIDI 53–64), the extensions (9, 11, 13) in the one above.
  function parseChord(tok) {
    const m = tok.replace('6/9', '69').replace(/\(([^()]*)\)/, (_, mods) => mods.replace(/,/g, '')).match(/^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/);
    if (!m) return null;
    const iv = intervals(m[3]);
    if (!iv) return null;
    const rootPc = pcOf(m[1], m[2]);
    const bassPc = m[4] ? pcOf(m[4], m[5]) : rootPc;
    const rest = [...new Set(iv.map((x) => (x < 12 ? 53 : 65) + (rootPc + x + 7) % 12))].sort((a, b) => a - b);
    return { root: [bassPc > 7 ? 24 + bassPc : 36 + bassPc], rest };
  }

  function parseTune(text) {
    // Clean: keep bar lines only, drop comments / braces text / parenthesised text (marking endings first).
    // Section lines "- [A]x2 ..." start a section played x2; a line with "->" is a route giving the order of the sections:
    // "- [A]x2 -> [B]x2 -> [CODA]".
    const sections = [{ name: '', count: 1, bars: [] }];
    let route = null;
    const lines = [];
    String(text).split('\n').forEach((l, li) => {
      l = l.replace(/\/\/.*$/, '').trim();
      if (!l || /^(#|Author:|Copyright:|Tempo:|%vspace)/i.test(l)) return;
      if (/^-(\s|\s*\[)/.test(l)) {
        const items = [...l.matchAll(/\[([^\]]+)\]\s*(?:[x×]\s*(\d+))?/gi)].map((m) => ({ name: m[1].trim(), count: Math.min(+m[2] || 1, 99), given: !!m[2] }));
        if (/->/.test(l) && items.length) route = (route || []).concat(items);
        else if (items.length) { sections.push({ name: items[0].name, count: items[0].count, bars: [] }); lines.push('@S' + (sections.length - 1)); }
        return;
      }
      lines.push(`@L${li} ${l}`);   // @L: the line's index in the text, for the bars' keys
    });
    // Permissive: the bar lines at the start / end of a line are optional (a line end closes the bar), a missing
    // repeat start is the beginning of the section, a stray ending without any repeat sign is ignored.
    const src = lines.join(' @N ')   // @N: a line end (closes the bar, and is kept for the display)
     
      .replace(/\{\s*([12])\.\s*\}/g, ' @$1 ')
      .replace(/\{[^}]*\}/g, ' ')
      // parentheses are comments, except chord modifiers written against their chord: "Cm(maj7)", "C7(b9,#11)"
      .replace(/\([^)]*\)/g, (p, at, all) => (CHORD_MODS.test(p) && /[^\s|[\]:]/.test(all[at - 1] ?? ' ') ? p : ' '));

    let sec = sections[0];
    let cur = null, pendingStart = false, pendingEnding = 0;
    // key "line:n": the bar's line in the text and the number of bar lines before it in that line, as Grid.parse numbers
    // the bars it draws (grid.js), so the metronome can highlight the written bar being played.
    let line = 0, barlines = 0;
    const open = () => (cur ??= { slots: [], toks: [], beatMode: false, copy: false, start: pendingStart, end: false, ending: pendingEnding, key: `${line}:${barlines}` });
    const lastBar = () => sec.bars.at(-1) ?? sections.slice(0, sections.indexOf(sec)).reverse().map((x) => x.bars.at(-1)).find(Boolean);
    const close = () => {
      if (cur?.staff && !cur.slots.length && !cur.copy) cur.slots.push(null);
      if (cur && (cur.slots.length || cur.copy)) {
        const prev = lastBar();
        if (cur.copy && !cur.slots.length && prev) cur.slots = prev.slots, cur.beatMode = prev.beatMode, cur.fillFrom = prev.fillFrom;
        if (cur.slots.length) sec.bars.push(cur);
      }
      if (cur) { pendingStart = false; pendingEnding = 0; }
      cur = null;
    };
    for (const tok of src.match(/\|:|:\||\[:|:\]|\|\||\||\[|\]|@N|@S\d+|@L\d+|@[12]|[^\s|[\]:]+/g) || []) {
      if (/^[|[\]:]+$/.test(tok)) barlines++;
      if (tok === '|:' || tok === '[:') { close(); pendingStart = true; }
      else if (tok === ':|' || tok === ':]') { if (cur) cur.end = true; else if (sec.bars.length) sec.bars.at(-1).end = true; close(); }
      else if (tok === '|' || tok === '||' || tok === '[' || tok === ']') close();
      else if (tok === '@N') { close(); if (sec.bars.length) sec.bars.at(-1).br = true; }
      else if (tok[0] === '@' && tok[1] === 'L') { line = +tok.slice(2); barlines = 0; }
      else if (tok[0] === '@' && tok[1] === 'S') { close(); pendingStart = false; pendingEnding = 0; sec = sections[+tok.slice(2)]; }
      else if (tok[0] === '@') { if (cur && (cur.slots.length || cur.copy)) close(); open().ending = +tok[1]; pendingEnding = +tok[1]; }
      else if (tok === '%') { const b = open(); b.copy = true; b.toks.push(tok); }
      else if (tok === '!') { const b = open(); if (b.fillFrom == null) { b.toks.push(tok); b.fillFrom = b.slots.length; b.beatMode = true; if (!b.slots.length) b.slots.push(null); } }   // the rest of the measure is silent
      else if (tok === '.' || tok === '/') { const b = open(); b.toks.push(tok); b.beatMode = true; b.slots.push(b.slots.at(-1) ?? null); }
      else if (/^-\d+-$/.test(tok)) { const b = open(); b.toks.push(tok); b.slots.push(null); b.rest = Math.min(+tok.slice(1, -1) || 1, 99); }
      else if (/^==+$/.test(tok)) { const b = open(); b.toks.push(tok); b.staff = true; }
      else if (tok === '-') { const b = open(); b.toks.push(tok); b.slots.push(null); }
      else { const c = parseChord(tok); if (c) { const b = open(); b.toks.push(tok); b.slots.push(c); } }
    }
    close();

    // Expand the repeats of one section: ":]" plays again from the last "[:" (or the section start);
    // endings {1.} / {2.} select the pass.
    const expand = (bars) => {
      if (!bars.some((b) => b.end)) bars = bars.map((b) => ({ ...b, ending: 0 }));
      const res = [];
      let rs = 0, pass = 1, jumped = -1, guard = 0;
      for (let i = 0; i < bars.length && guard++ < 10000;) {
        const b = bars[i];
        if (b.start && jumped !== i) { rs = i; pass = 1; }
        jumped = -1;
        if (b.ending && b.ending !== pass) { i++; continue; }
        const rest = b.slots.length === 1 && !b.slots[0] ? b.rest || 1 : 1;   // a pause "-4-": that many measures
        for (let k = 1; k <= rest; k++) res.push({ beatMode: b.beatMode, slots: b.slots, fillFrom: b.fillFrom, rest, key: b.key, text: b.toks.join(' '), br: k === rest && !!(b.br || b.end) });   // br: a line end, or the end of a repeat ":]"
        if (b.end && pass === 1) { pass = 2; jumped = rs; i = rs; continue; }
        i++;
      }
      return res;
    };
    // Play order: the route if there is one (sections not defined are skipped), else the sections as written.
    const order = route
      ? route.map((r) => ({ sec: sections.find((x) => x.name === r.name && x.bars.length), count: r.count })).filter((r) => r.sec)
      : sections.map((x) => ({ sec: x, count: x.count }));
    const out = [];
    for (const { sec: x, count } of order) {
      const one = expand(x.bars);
      for (let k = 0; k < count && out.length < 4000; k++) {
        // The bars of this pass of the section share a group: what the metronome shows above the beats.
        const group = { name: x.name, label: x.name ? x.name + (count > 1 ? ` ${k + 1}/${count}` : '') : '', texts: one.map((b) => b.text), breaks: one.map((b) => b.br) };
        out.push(...one.map((b, pos) => ({ ...b, group, pos })));
      }
    }
    return out;
  }

  function slotAt(bar, i, n) {
    if (bar.fillFrom != null && i >= bar.fillFrom) return null;   // "!": the remaining beats are silent
    const c = bar.slots.length;
    return bar.beatMode ? bar.slots[Math.min(i, c - 1)] : bar.slots[Math.min(c - 1, Math.floor((i * c) / n))];
  }

  const api = { parseChord, parseTune, slotAt };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Tune = api;
})(typeof window !== 'undefined' ? window : globalThis);
