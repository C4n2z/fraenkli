// Tests für public/style.css: Aufräumen nach dem Abnahmetest von Spec 003.
// Ob es wirklich gut aussieht, zeigen die Bilder von `npm run screenshots`.
// Diese Tests sichern nur, dass die Regeln da sind und nicht verloren gehen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Zeilenenden vereinheitlichen (unter Windows kann Git CRLF auschecken).
const css = fs
  .readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8')
  .replaceAll('\r\n', '\n');

// Inhalt der ersten Regel, die genau mit diesem Selektor beginnt.
function regel(selektor) {
  const start = css.indexOf(`${selektor} {`);
  assert.notEqual(start, -1, `Regel fehlt: ${selektor}`);
  return css.slice(start, css.indexOf('}', start));
}

test('CSS: lange Postennamen brechen mit Trennstrich um', () => {
  for (const selektor of ['.posten-name', '.ist-name', '.kopfzeile h1']) {
    const inhalt = regel(selektor);
    assert.match(inhalt, /hyphens: auto;/, selektor);
    assert.match(inhalt, /-webkit-hyphens: auto;/, selektor);
    // Rückfall, wenn der Browser keine Trennstelle kennt.
    assert.match(inhalt, /overflow-wrap: anywhere;/, selektor);
  }
});

test('CSS: fehlerhafte Felder im Postenformular haben den roten Rand der Ist-Seite', () => {
  const fehler = regel(".feld input[type='text'][aria-invalid='true'],\n.feld select[aria-invalid='true']");
  assert.match(fehler, /border: 2px solid var\(--fehler-text\);/);
  // Gleicher Rand wie auf «Ausgaben eintragen».
  assert.match(regel(".feld-betrag-rahmen:has(input[aria-invalid='true'])"), /border: 2px solid var\(--fehler-text\);/);
  // Die alte, zu schwache Regel ist weg (sie verlor gegen den grauen Rand).
  assert.doesNotMatch(css, /^\.feld \[aria-invalid='true'\] \{/m);
  // Die Fehlerregel steht nach der Regel mit dem grauen Rand, damit sie gewinnt.
  assert.ok(css.indexOf(".feld input[type='text'][aria-invalid='true']") > css.indexOf(".feld input[type='text'],\n.feld select {"));
});

test('CSS: Fokusring der Postenzeile hat Abstand zu Kreis und Betrag', () => {
  const ring = regel('.posten-link:focus-visible::after');
  // 8 px über die Zeile hinaus, dazu 2 px Abstand und 3 px Ring: 13 px,
  // also innerhalb des Blattrands von mindestens 16 px.
  assert.match(ring, /inset: 0 -0\.5rem;/);
  assert.match(ring, /outline: 3px solid var\(--hauptblau\);/);
  assert.match(ring, /outline-offset: 2px;/);
  assert.match(regel('.posten-link:focus-visible'), /outline: none;/);
  assert.match(css, /--rand-links: max\(var\(--abstand\)/);
  assert.match(css, /--abstand: 1rem;/);
  // Der alte Ring direkt an der Zeile ist weg.
  assert.doesNotMatch(css, /\.posten:has\(\.posten-link:focus-visible\)/);
});

test('CSS: weitere Aktionen der Detailseite stehen je auf einer Zeile, ohne Punkte', () => {
  assert.match(regel('.aktionen-neben'), /list-style: none;/);
  assert.match(regel('.aktionen-neben .link-neben'), /display: flex;/);
  // Die Tippfläche kommt von .link-neben (44 px).
  assert.match(regel('.link-neben'), /min-height: 44px;/);
});
