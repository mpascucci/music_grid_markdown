// Editor page: the text on one side, its grid on the other, redrawn while typing. The text stays on the device.
(function () {
  const KEY = 'musicgrid:text:v1';
  const LINKED = 'musicgrid:linked:v1';   // the last text taken from a link: unchanged, the next link replaces it silently
  const EXAMPLE = `# The Tune title
## A super cool subtitle
Author: The Author
Tempo: 120

- [A]x2 Play in a certain way.

4/4 [: Dm | {1.} Dm  A7 :]{2.} Dm D7 |
| G | % | % | A7 Dm |

- [B]x2

| Gm | Dm - - - | === |
| {solo trumpet} -7- .l | A7 Dm |

- [A]x2 -> [B]x2 -> [A]`;

  const source = document.getElementById('source');
  const preview = document.getElementById('preview');
  const draw = () => preview.replaceChildren(Grid.render(Grid.parse(source.value)));

  // Storage can be refused (private mode, blocked site data): the page still works, without remembering.
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  // A link can carry the text: #text=… (stays in the browser) or ?text=… (sent to the server, which limits its length).
  // It replaces the saved text, asking first if that was written or changed here. The address is then cleaned, so
  // that a reload keeps the edits.
  const linked = new URLSearchParams(location.hash.slice(1)).get('text') ?? new URLSearchParams(location.search).get('text');
  let saved = read(KEY);
  if (linked !== null) {
    if ([null, EXAMPLE, linked, read(LINKED)].includes(saved) || confirm('Replace the text in the editor with the one from the link?')) {
      saved = linked;
      write(KEY, linked);
      write(LINKED, linked);
    }
    history.replaceState(null, '', location.pathname);
  }
  source.value = saved ?? EXAMPLE;
  source.addEventListener('input', () => {
    write(KEY, source.value);
    draw();
  });
  // The example replaces the text, asking first if that was written or changed here.
  document.getElementById('example').addEventListener('click', () => {
    if (![EXAMPLE, '', read(LINKED)].includes(source.value) && !confirm('Replace the text in the editor with the example?')) return;
    source.value = EXAMPLE;
    write(KEY, EXAMPLE);
    draw();
  });
  document.getElementById('print').addEventListener('click', () => window.print());

  // Syntax help. Each example is also drawn; a tap on it (its syntax or its drawing) copies the syntax.
  const help = document.getElementById('help');
  document.getElementById('syntax').addEventListener('click', () => help.showModal());
  help.addEventListener('click', (e) => { if (e.target === help) help.close(); });   // a click outside
  for (const dd of help.querySelectorAll('dd[data-ex]')) {
    const cell = document.createElement('dd');
    cell.className = 'ex';
    cell.append(Grid.render(Grid.parse(dd.dataset.ex)));
    dd.before(cell);
  }
  for (const code of help.querySelectorAll('code')) { code.tabIndex = 0; code.setAttribute('role', 'button'); }
  const toast = document.getElementById('copied');
  async function copy(e) {
    const cell = e.target.closest('dt, .ex');
    const code = (cell?.matches('.ex') ? cell.previousElementSibling : cell)?.querySelector('code');
    if (!code) return;
    try { await navigator.clipboard.writeText(code.textContent); } catch { return; }
    toast.classList.add('shown');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => toast.classList.remove('shown'), 2000);
  }
  help.addEventListener('click', copy);
  help.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('code')) { e.preventDefault(); copy(e); }
  });

  if (window.parent !== window) document.documentElement.classList.add('embedded');   // inside another app: no title
  draw();
})();
