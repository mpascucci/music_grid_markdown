// Editor page: the text on one side, its grid on the other, redrawn while typing. The text stays on the device.
(function () {
  const KEY = 'musicgrid:text:v1';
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
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  source.value = saved ?? EXAMPLE;
  source.addEventListener('input', () => {
    try { localStorage.setItem(KEY, source.value); } catch {}
    draw();
  });
  document.getElementById('print').addEventListener('click', () => window.print());
  if (window.parent !== window) document.documentElement.classList.add('embedded');   // inside another app: no title
  draw();
})();
