// Tests für die gemeinsamen Formular-Bausteine (src/views/formular.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fehlerbox, ariaAttribute, monatsOptionen, betragFuerEingabe } = require('../src/views/formular');

const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'betrag', ziel: 'feld-betrag', text: 'Betrag <CHF>' },
];

test('fehlerbox: leer ohne Fehler, sonst Links in der Reihenfolge der Felder, escaped', () => {
  assert.equal(fehlerbox(FELDER, {}), '');
  const html = fehlerbox(FELDER, { betrag: 'Zu <gross>', name: 'Fehlt' });
  assert.ok(html.indexOf('#feld-name') < html.indexOf('#feld-betrag'));
  assert.match(html, /<a href="#feld-betrag">Betrag &lt;CHF&gt;: Zu &lt;gross&gt;<\/a>/);
  assert.doesNotMatch(html, /<gross>/);
});

test('ariaAttribute: Fehler vor Hilfetexten, ohne Fehler nur Hilfe', () => {
  assert.equal(ariaAttribute('name', {}), '');
  assert.equal(ariaAttribute('name', {}, 'hilfe-a hilfe-b'), ' aria-describedby="hilfe-a hilfe-b"');
  assert.equal(
    ariaAttribute('name', { name: 'x' }, 'hilfe-a'),
    ' aria-invalid="true" aria-describedby="fehler-name hilfe-a"',
  );
});

test('monatsOptionen: 37 Monate, gewählter Monat markiert, ungültig ergibt «Bitte wählen»', () => {
  const html = monatsOptionen('2026-12', '2026-12');
  assert.equal((html.match(/<option /g) || []).length, 37);
  assert.match(html, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  assert.match(monatsOptionen('kaputt', '2026-12'), /<option value="" selected>Bitte wählen<\/option>/);
  // Gültiger Monat ausserhalb des Bereichs bleibt erhalten
  assert.match(monatsOptionen('2020-01', '2026-12'), /<option value="2020-01" selected>/);
});

test('betragFuerEingabe: ohne Währung', () => {
  assert.equal(betragFuerEingabe({ rappen: 150000, waehrung: 'CHF' }), "1'500.00");
});
