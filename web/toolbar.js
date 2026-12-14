// The editor's toolbar: one icon button per syntax element, writing it at the cursor. Text edits go through
// execCommand so that the browser's undo still works.
(function () {
  const source = document.getElementById('source');
  const bar = document.getElementById('toolbar');

  // Icons: the inside of a 24×24 SVG, stroked with the text colour; t() writes text in it.
  const t = (s, size = 13, x = 12, y = 12, extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="currentColor" stroke="none" ${extra}>${s}</text>`;
  const dots = (x) => `<path d="M${x} 9h.01M${x} 15h.01" stroke-width="3"/>`;
  const thick = (x) => `<path d="M${x} 4v16" stroke-width="4" stroke-linecap="butt"/>`;

  // ---------- Writing in the text ----------
  // Replaces [from, to] by text, then selects [selFrom, selTo] of the inserted text (by default: the cursor after it).
  function put(from, to, text, selFrom = text.length, selTo = selFrom) {
    source.focus();
    source.setSelectionRange(from, to);
    if (!document.execCommand('insertText', false, text)) {
      source.setRangeText(text, from, to, 'end');
      source.dispatchEvent(new Event('input', { bubbles: true }));
    }
    source.setSelectionRange(from + selFrom, from + selTo);
  }

  // A token inside a bar line, with a space on each side. A selected text is replaced.
  function token(text) {
    const { value, selectionStart: from, selectionEnd: to } = source;
    const before = from && !/\s/.test(value[from - 1]) ? ' ' : '';
    const after = /[ \t]/.test(value[to] ?? '') ? '' : ' ';
    put(from, to, before + text + after, before.length + text.length + 1);   // past the space after it
  }

  // A note in curly brackets: around the selected text, else around a placeholder left selected.
  function note() {
    const { value, selectionStart: from, selectionEnd: to } = source;
    const inner = value.slice(from, to).trim() || 'Note';
    const before = from && !/\s/.test(value[from - 1]) ? ' ' : '';
    put(from, to, `${before}{${inner}} `, before.length + 1, before.length + 1 + inner.length);
  }

  // A line of its own, after the cursor's line (on it if it is empty), its placeholder left selected.
  function line(text, placeholder = '') {
    const { value, selectionEnd } = source;
    const start = selectionEnd ? value.lastIndexOf('\n', selectionEnd - 1) + 1 : 0;
    let end = value.indexOf('\n', selectionEnd);
    if (end < 0) end = value.length;
    const empty = !value.slice(start, end).trim();
    const from = empty ? (start) : end;
    const head = empty ? '' : '\n';
    const at = text.indexOf(placeholder);
    if (placeholder) put(from, end, head + text, head.length + at, head.length + at + placeholder.length);
    else put(from, end, head + text + '\n');
  }

  // A heading field, written once: if the text has it, its value is selected; else its line is added to the heading,
  // which keeps the order of FIELDS.
  const FIELDS = [
    { re: /^#(?!#)[ \t]*/, prefix: '# ', value: 'Title' },
    { re: /^#{2,3}[ \t]*/, prefix: '## ', value: 'Subtitle' },
    { re: /^[ \t]*author:[ \t]*/i, prefix: 'Author: ', value: 'Name' },
    { re: /^[ \t]*copyright:[ \t]*/i, prefix: 'Copyright: ', value: 'Owner' },
    { re: /^[ \t]*tempo:[ \t]*/i, prefix: 'Tempo: ', value: '120' },
  ];
  function field(i) {
    const { re, prefix, value } = FIELDS[i];
    const lines = source.value.split('\n');
    const starts = [];
    lines.reduce((pos, l) => (starts.push(pos), pos + l.length + 1), 0);
    const found = lines.findIndex((l) => re.test(l));
    if (found >= 0) {
      const from = starts[found] + lines[found].match(re)[0].length;
      const to = starts[found] + lines[found].length;
      source.focus();
      if (from === to) put(from, to, value, 0, value.length);
      else source.setSelectionRange(from, to);
      return;
    }
    // after the last heading line that comes before it, else at the top
    let after = -1;
    for (const f of FIELDS.slice(0, i)) after = Math.max(after, lines.findIndex((l) => f.re.test(l)));
    if (after >= 0) {
      const at = starts[after] + lines[after].length;
      put(at, at, '\n' + prefix + value, 1 + prefix.length, 1 + prefix.length + value.length);
    } else put(0, 0, prefix + value + '\n', prefix.length, prefix.length + value.length);
  }

  // A comment: "//" before the selection or at the cursor.
  function comment() {
    const { value, selectionStart: from, selectionEnd: to } = source;
    const inner = value.slice(from, to) || 'comment';
    const before = from && !/\s/.test(value[from - 1]) ? ' ' : '';
    put(from, to, `${before}// ${inner}`, before.length + 3, before.length + 3 + inner.length);
  }

  // ---------- Buttons, in groups: [label, syntax, icon, action] ----------
  const GROUPS = [
    [
      ['Title', '# Title', t('T', 21, 12, 12, 'font-weight="700"'), () => field(0)],
      ['Subtitle', '## Subtitle', t('T', 14, 12, 13, 'font-weight="700"'), () => field(1)],
      ['Author', 'Author:', '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7"/>', () => field(2)],
      ['Copyright', 'Copyright:', '<circle cx="12" cy="12" r="9"/>' + t('C', 11, 12, 12.5), () => field(3)],
      ['Tempo', 'Tempo: 120', '<path d="M8 3h8l3 18H5zM12 17l6-11"/>', () => field(4)],
    ],
    [
      ['Section', '- [A]x2', '<rect x="4" y="4" width="16" height="16" rx="3"/>' + t('A', 12, 12, 12.5, 'font-weight="700"'), () => line('- [A]x2', 'A')],
      ['Structure (playing order)', '- [A] -> [B]', '<rect x="1.5" y="8" width="7" height="8" rx="1.5"/><rect x="15.5" y="8" width="7" height="8" rx="1.5"/><path d="M10 12h4m-2-2 2 2-2 2"/>', () => line('- [A]x2 -> [B]', '[A]x2 -> [B]')],
      ['Time signature', '4/4', t('4', 12, 12, 6.5, 'font-weight="700"') + t('4', 12, 12, 17.5, 'font-weight="700"'), () => token('4/4')],
    ],
    [
      ['Bar line', '|', '<path d="M12 4v16"/>', () => token('|')],
      ['Double bar line', '||', '<path d="M9 4v16M15 4v16"/>', () => token('||')],
      ['Start bar line', '[', thick(8) + '<path d="M15 4v16"/>', () => token('[')],
      ['End bar line', ']', '<path d="M9 4v16"/>' + thick(16), () => token(']')],
      ['Repeat start', '[:', thick(5) + '<path d="M11 4v16"/>' + dots(17), () => token('[:')],
      ['Repeat end', ':]', dots(7) + '<path d="M13 4v16"/>' + thick(19), () => token(':]')],
      ['First ending', '{1.}', '<path d="M3 20V6h18"/>' + t('1.', 11, 12, 14), () => token('{1.}')],
      ['Second ending', '{2.}', '<path d="M3 20V6h18"/>' + t('2.', 11, 12, 14), () => token('{2.}')],
    ],
    [
      ['Repeat last bar', '%', '<path d="M7 18 17 6M7.5 8h.01M16.5 16h.01" stroke-width="2.5"/>', () => token('%')],
      ['Pause (silent bars)', '-4-', '<path d="M3 16h18" stroke-width="4" stroke-linecap="butt"/><path d="M3 12v8M21 12v8"/>' + t('4', 10, 12, 7), () => token('-4-')],
      ['Muted beat', '-', '<path d="M7 12h10"/>', () => token('-')],
      ['Same chord beat', '/', '<path d="M8 19 16 5" stroke-width="3"/>', () => token('/')],
      ['Silence to the end of the bar', '!', '<path d="M12 5v9M12 19h.01" stroke-width="3"/>', () => token('!')],
      ['Staff', '===', '<path d="M3 5h18M3 8.5h18M3 12h18M3 15.5h18M3 19h18" stroke-width="1.2"/>', () => token('===')],
    ],
    [
      ['Note above a bar', '{Note}', '<path d="M4 4h16v12H10l-5 4v-4H4z"/>', note],
      ['Long bar', '.l', '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>', () => token('.l')],
      ['Short bar', '.s', '<path d="M2 12h8M14 12h8M6 8l4 4-4 4M18 8l-4 4 4 4"/>', () => token('.s')],
      ['Vertical space', '%vspace%', '<path d="M4 3h16M4 21h16M12 7v10M9 10l3-3 3 3M9 14l3 3 3-3"/>', () => line('%vspace%')],
      ['Comment (not shown)', '//', t('//', 15, 12, 12, 'font-weight="700"'), comment],
    ],
  ];

  for (const group of GROUPS) {
    const box = bar.appendChild(document.createElement('div'));
    box.className = 'group';
    for (const [label, syntax, icon, action] of group) {
      const b = box.appendChild(document.createElement('button'));
      b.type = 'button';
      b.title = `${label}  ${syntax}`;
      b.setAttribute('aria-label', label);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
      b.addEventListener('click', action);
    }
  }
  // The text keeps the focus (and a phone its keyboard) when a button is pressed.
  bar.addEventListener('mousedown', (e) => e.preventDefault());
})();
