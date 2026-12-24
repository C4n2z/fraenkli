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

// Spec 006b, Teil 5a: Zustand im Kopf der Detailseite und Abstand unter
// Link-Knöpfen.
test('CSS: Zustand-Chip mit Kreis, Farben je Zustand', () => {
  assert.match(regel('.zustand-chip'), /align-items: flex-start;/);
  assert.match(regel('.zustand-chip'), /background: rgb\(30 58 138 \/ 0.55\);/);
  assert.match(regel('.zustand-kreis'), /width: 20px;/);
  assert.match(regel('.zustand-reicht'), /background: #dcfce7;\n  color: #166534;/);
  assert.match(regel('.zustand-fehlt'), /background: #ffedd5;\n  color: #9a3412;/);
  assert.match(regel('.zustand-minus'), /color: var\(--fehler-text\);/);
});

// Spec 006b, Teil 5b: Verlauf nach Monat.
test('CSS: Verlauf mit Monatskopf, Kreisen je Art und ruhigen Zeilen', () => {
  assert.match(regel('.verlauf-monat'), /border-top: 1px solid var\(--linie\);/);
  assert.match(regel('.verlauf-monat'), /color: var\(--nebentext\);/);
  assert.match(regel('.verlauf-kreis,\n.verlauf-punkt'), /width: 28px;/);
  assert.match(regel('.verlauf-kreis,\n.verlauf-punkt'), /font-variant-emoji: text;/);
  assert.match(regel('.verlauf-eingezahlt,\n.verlauf-ausgleich'), /background: #dcfce7;\n  color: #166534;/);
  assert.match(regel('.verlauf-auszahlung'), /background: var\(--babyblau\);\n  color: var\(--hauptblau\);/);
  assert.match(regel('.verlauf-entnahme'), /background: #ffedd5;\n  color: #9a3412;/);
  assert.match(regel('.verlauf-rueckzahlung'), /background: var\(--linie\);\n  color: #334155;/);
  assert.match(regel('.verlauf-punkt,\n.verlauf-start .posten-kopf'), /color: var\(--nebentext\);/);
  assert.match(regel('.verlauf-leer'), /color: var\(--nebentext\);/);
});

test('CSS: kleiner Zustandskreis in Nebenzeilen, Zustandstext darf umbrechen (Spec 006b, Teil 5c)', () => {
  assert.match(regel('.zustand-klein'), /width: 18px;\n  height: 18px;/);
  assert.match(regel('.zustand-klein'), /display: inline-flex;/);
  assert.match(regel('.zustand-klein'), /font-size: 12px;/);
  assert.match(regel('.zustand-klein'), /text-indent: 0;/);
  assert.match(regel('.neben-zustand'), /white-space: normal;/);
  assert.match(regel('.zustand-zeile'), /padding-left: calc\(18px \+ 0\.25rem\);\n  text-indent: calc\(-18px - 0\.25rem\);/);
});

test('CSS: Link unter einem Link-Knopf hat denselben Abstand wie unter dem Löschknopf', () => {
  assert.match(regel('a.knopf + .link-zurueck'), /margin-top: 0.25rem;/);
  assert.match(regel('.knopf-loeschen'), /margin-bottom: 0.25rem;/);
});
