// Music grid: draws a tune written in "Music Grid Markdown" as a chord grid, a JS port of the Python renderer
// of https://github.com/mpascucci/music_grid_markdown (musicmd/__init__.py, musicgrid.css). Needs tune.js (chords); styles in grid.css.
// render() draws the whole tune (printable), renderPart() one section.
//
//   parse(text) -> doc = { title, subtitle, tempo, author, copyright, items, parts, partOf }
//     items: { type: 'section', route, name: [{ name, times } | 'arrow' | { note }], part }
//            { type: 'row', bars, part } | { type: 'text', text, part } | { type: 'vspace', size, part }
//     bar:   { key, size, caseText, ending, lead: [mark], chords: [{ text, cls, beats }], pause, staff, tail: [mark] }
//            ("!": a chord of cls 'break', a long dash as wide as the beats left in the bar)
//     mark:  { line: '' | 'double' | 'start' | 'end' } | { repeat: true } | { time: [num, den] }
//     parts: [{ section, items }]: the rows after a section line "- [A]x2" (part 0: before the first one); partOf: key -> part
//   render(doc) -> element: the whole grid (title, sections, rows, copyright)
//   renderPart(doc, part, pass) -> element: one section (its name and the pass, e.g. "1/2", at the left, then its rows)
//
// A bar's key "line:n" (its line in the text, n bar lines before it in that line) is the same as in Tune.parseTune
// (tune.js), so the bar being played can be found in the grid: el.querySelector(`[data-key="${bar.key}"]`).
// Keep the bar-line tokens in step with tune.js.
(function (root) {
  // The first alternative: a chord with its modifiers in parentheses (CHORD_MODS of tune.js); other "(…)" are comments.
  const TOKEN = /[A-G][#b]?[^\s|[\]{}():]*\((?:(?:maj|Maj|M|Δ|add|sus|[b#])\d{1,2},?|alt)+\)(?:\/[A-G][#b]?)?|\{[^}]*\}|\([^)]*\)|\|:|:\||\[:|:\]|\|\||\||\[|\]|:|[^\s|[\]{}():]+/g;
  const BARLINE = { '|': '', '||': 'double', '[': 'start', ']': 'end', '|:': 'start', '[:': 'start', ':|': 'end', ':]': 'end' };
  const isChord = (tok) => !!(root.Tune && root.Tune.parseChord(tok));
  const KNOWN = /^(?:[-!%/.:]|\d+\/\d+|-\d+-|==+|\.i?[ls]|[{(].*)$/i;

  // "Bb7#11" -> "B♭7♯11", "F#m/C#" -> "F♯m/C♯" (chords only)
  const pretty = (tok) => (isChord(tok) ? tok.replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯').replace(/b(\d)/g, '♭$1') : tok);

  // Writes a chord: root, "m" and slash bass on the line, the rest (°, ø, maj, 7, sus, (♭9)…) as superscript.
  const PARTS = /^([A-G][♭♯]?(?:min|m(?!aj)|-)?)(.*?)(\/[A-G][♭♯]?)?$/;
  // ♭ ♯ get their own font (grid.css): the serif has none, and its stand-in leaves a gap ("♭ 9").
  const withAcc = (e, text) => {
    e.append(...text.split(/([♭♯])/).filter(Boolean).map((s) => (/[♭♯]/.test(s) ? el('span', 'mg-acc', s) : s)));
    return e;
  };
  function setChord(e, text) {
    const [, name, ext, bass = ''] = text.match(PARTS) || [, text, ''];
    e.textContent = '';
    withAcc(e, name);
    if (ext) e.appendChild(withAcc(document.createElement('sup'), ext));
    withAcc(e, bass);
  }

  function parseSection(l, part) {
    const name = [];
    let last = 0;
    const note = (s) => { s = s.trim(); if (s) name.push({ note: s }); };
    for (const m of l.matchAll(/\[([^\]]+)\]\s*(?:[x×]\s*(\d+))?|->/gi)) {
      note(l.slice(last, m.index));
      name.push(m[0] === '->' ? 'arrow' : { name: m[1].trim(), times: m[2] ? +m[2] : 0 });
      last = m.index + m[0].length;
    }
    note(l.slice(last));
    return { type: 'section', route: /->/.test(l), name, part };
  }

  function parseRow(tokens, li, meter) {
    const bars = [];
    let cur = null, n = 0, time = null;
    const bar = (lead) => (cur = { key: `${li}:${n}`, size: '', caseText: null, ending: false, lead, chords: [], pause: null, staff: false, tail: [], filled: false }, bars.push(cur), cur);
    const lead = () => { const l = time ? [{ time }] : []; time = null; return l; };   // a time signature goes before the next bar line
    for (const tok of tokens) {
      if (tok in BARLINE) {
        if (tok[0] === ':' && cur) cur.tail.push({ repeat: true });
        // two bar lines in a row (":| ||"): no empty bar between them (none is played), the first one closes the bar before
        if (cur && !cur.filled && cur.caseText == null && bars.length > 1 && !cur.lead.some((x) => x.time)) { bars.pop(); bars.at(-1).tail.push(...cur.lead, ...cur.tail); cur = bars.at(-1); }
        n++;
        bar([...lead(), { line: BARLINE[tok] }, ...(tok.length > 1 && tok.endsWith(':') ? [{ repeat: true }] : [])]);
        continue;
      }
      if (tok === ':') { if (cur && cur.filled) cur.tail.push({ repeat: true }); else (cur || bar(lead())).lead.push({ repeat: true }); continue; }
      let m;
      if ((m = tok.match(/^(\d+)\/(\d+)$/))) { time = [m[1], m[2]]; meter.beats = +m[1] || 4; continue; }
      const b = cur || bar([...lead(), { line: '' }]);   // no bar line at the start of the line: drawn anyway
      if (tok[0] === '{' || tok[0] === '(') {
        b.caseText = tok.slice(1, -1).trim();
        b.ending = /^\d+\.?$/.test(b.caseText);
        continue;
      }
      if ((m = tok.match(/^\.(i?)([ls])$/i))) { b.size = m[2].toLowerCase() === 'l' ? 'long' : 'short'; continue; }
      if (b.chords.some((c) => c.cls === 'break')) continue;   // after "!" everything is silent: not drawn
      b.filled = true;
      if ((m = tok.match(/^-(\d+)-$/))) { b.pause = m[1]; if (!b.size) b.size = 'short'; }
      else if (/^==+$/.test(tok)) b.staff = true;
      else if (tok === '%') b.chords.push({ text: '%', cls: 'same' });
      else if (tok === '-') b.chords.push({ text: '', cls: '' });
      else if (tok === '!') b.chords.push({ text: '', cls: 'break', beats: Math.max(1, meter.beats - b.chords.length) });   // a long dash over the rest of the bar
      else if (tok === '/' || tok === '.') b.chords.push({ text: '/', cls: 'beat' });
      else b.chords.push({ text: pretty(tok), cls: '', chord: isChord(tok) });
    }
    // The bar line closing the line opens an empty bar: it belongs to the last one. No closing bar line: drawn anyway.
    const end = bars.at(-1);
    if (end && !end.filled && end.caseText == null && bars.length > 1) {
      bars.pop();
      bars.at(-1).tail.push(...end.lead.filter((x) => !x.time));
    } else if (end && !end.tail.some((x) => 'line' in x)) end.tail.push({ line: '' });
    return bars;
  }

  function parse(text) {
    const doc = { title: '', subtitle: '', tempo: 0, author: '', copyright: '', items: [], parts: [{ section: null, items: [] }], partOf: new Map() };
    let part = 0;
    const meter = { beats: 4 };   // the last time signature ("!" fills the rest of the bar: one beat per token before it)
    const add = (item) => { doc.items.push(item); if (item.part != null) doc.parts[item.part].items.push(item); };
    String(text).split('\n').forEach((raw, li) => {
      const l = raw.replace(/\/\/.*$/, '').trim();
      let m;
      if (!l || /^<.*>$/.test(l)) return;   // raw HTML lines of music_grid_markdown: not drawn
      if ((m = l.match(/^(#{1,3})\s*(.*)$/))) doc[m[1].length === 1 ? 'title' : 'subtitle'] = m[2];
      else if ((m = l.match(/^tempo:\s*(\d+)\s*(?:bpm)?$/i))) doc.tempo = +m[1];   // "Tempo: 120": also played (app.js)
      else if ((m = l.match(/^author:\s*(.*)$/i))) doc.author = m[1];
      else if ((m = l.match(/^copyright:\s*(.*)$/i))) doc.copyright = m[1];
      else if ((m = l.match(/^%vspace(?:-(big|small))?%$/i))) add({ type: 'vspace', size: (m[1] || '').toLowerCase(), part });
      else if (/^-(\s|\s*\[)/.test(l)) {
        const sec = parseSection(l.slice(1), null);
        if (!sec.route && sec.name.some((x) => x.name)) { doc.parts.push({ section: sec, items: [] }); part = doc.parts.length - 1; }
        add(sec);
      } else {
        const tokens = l.match(TOKEN) || [];
        if (tokens.some((t) => t in BARLINE) || tokens.every((t) => KNOWN.test(t) || isChord(t))) {
          const bars = parseRow(tokens, li, meter);
          for (const b of bars) doc.partOf.set(b.key, part);
          add({ type: 'row', bars, part });
        } else add({ type: 'text', text: l, part });
      }
    });
    return doc;
  }

  // ---------- Drawing ----------
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function mark(x) {
    if (x.repeat) return el('div', 'mg-rep', ':');
    if (x.time) { const e = el('div', 'mg-time'); e.append(el('span', '', x.time[0]), el('span', '', x.time[1])); return e; }
    return el('div', 'mg-line' + (x.line ? ' mg-' + x.line : ''));
  }

  function renderBar(b) {
    const block = el('div', 'mg-block' + (b.size ? ' mg-' + b.size : ''));
    block.dataset.key = b.key;
    if (b.caseText != null) block.append(el('div', 'mg-case' + (b.ending ? ' mg-ending' : ''), b.caseText || ' '));
    const bar = block.appendChild(el('div', 'mg-bar'));
    bar.append(...b.lead.map(mark));
    if (b.staff) { const s = bar.appendChild(el('div', 'mg-staff')); for (let i = 0; i < 5; i++) s.append(el('i')); }
    if (b.pause != null) { const p = bar.appendChild(el('div', 'mg-pause')); p.append(el('i'), el('b', '', b.pause), el('i')); }
    if (b.chords.length || (b.pause == null)) {
      const c = bar.appendChild(el('div', 'mg-chords'));
      for (const ch of b.chords) {
        const e = c.appendChild(el('div', 'mg-chord' + (ch.cls ? ' mg-' + ch.cls : ''), ch.text));
        if (ch.chord) { e.dataset.chord = ''; setChord(e, ch.text); }
        if (ch.beats) e.style.flexGrow = ch.beats;
      }
    }
    bar.append(...b.tail.map(mark));
    return block;
  }

  function renderSection(sec, pass) {
    const e = el('div', 'mg-section');
    for (const x of sec.name) {
      if (x === 'arrow') e.append(el('span', 'mg-arrow', '→'));
      else if (x.name != null) {
        e.append(el('span', 'mg-name', x.name));
        if (pass) e.append(el('span', 'mg-times', pass));
        else if (x.times) e.append(el('span', 'mg-times', '×' + x.times));
      } else if (!pass) e.append(el('span', 'mg-note', x.note));
    }
    return e;
  }

  function renderItem(item) {
    if (item.type === 'section') return renderSection(item);
    if (item.type === 'text') return el('p', 'mg-textline', item.text);
    if (item.type === 'vspace') return el('div', 'mg-vspace' + (item.size ? '-' + item.size : ''));
    const row = el('div', 'mg-row');
    row.append(...item.bars.map(renderBar));
    return row;
  }

  function render(doc) {
    const page = el('div', 'mg');
    if (doc.title || doc.subtitle || doc.tempo || doc.author) {
      const head = page.appendChild(el('div', 'mg-head'));
      if (doc.title) head.append(el('h1', 'mg-title', doc.title));
      if (doc.subtitle) head.append(el('h2', 'mg-subtitle', doc.subtitle));
      if (doc.tempo) head.append(el('p', 'mg-tempo', `♩ = ${doc.tempo}`));
      if (doc.author) head.append(el('p', 'mg-author', doc.author));
    }
    page.append(...doc.items.map(renderItem));
    if (doc.copyright) page.append(el('p', 'mg-foot', '© ' + doc.copyright));
    return page;
  }

  function renderPart(doc, part, pass) {
    const p = doc.parts[part];
    const page = el('div', 'mg mg-part');
    if (p.section) page.append(renderSection(p.section, pass));
    const rows = page.appendChild(el('div', 'mg-rows'));
    rows.append(...p.items.filter((x) => x.type === 'row').map(renderItem));
    return page;
  }

  const api = { parse, render, renderPart, setChord };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Grid = api;
})(typeof window !== 'undefined' ? window : globalThis);
