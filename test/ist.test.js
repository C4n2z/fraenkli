// Tests für das Lesen der Ist-Beträge aus dem Formular (src/ist.js).
// Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { istEingabePruefen, istFeldname } = require('../src/ist');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const POSTEN = [
  { id: 'a', name: 'Lebensmittel' },
  { id: 'b', name: 'Miete' },
];

test('Feldname eines Postens', () => {
  assert.equal(istFeldname('abc'), 'ist-abc');
});

test('Gültige Beträge in allen erlaubten Formaten, auch 0', () => {
  const { werte, fehler } = istEingabePruefen(POSTEN, { 'ist-a': "1'250,50", 'ist-b': '0' });
  assert.deepEqual(fehler, {});
  assert.deepEqual(werte.get('a'), CHF(125050));
  assert.deepEqual(werte.get('b'), CHF(0));
});

test('Leeres Feld (auch nur Leerzeichen) heisst: Ist löschen', () => {
  const { werte, fehler } = istEingabePruefen(POSTEN, { 'ist-a': '', 'ist-b': '   ' });
  assert.deepEqual(fehler, {});
  assert.equal(werte.get('a'), null);
  assert.equal(werte.get('b'), null);
});

test('Fehlendes Feld bleibt unverändert, unbekannte Felder werden ignoriert', () => {
  // Wie vom Formular-Parser: ein Objekt ohne Prototyp.
  const body = Object.assign(Object.create(null), { 'ist-a': '12', 'ist-gibt-es-nicht': '99' });
  const { werte, eingabe, fehler } = istEingabePruefen(POSTEN, body);
  assert.deepEqual(fehler, {});
  assert.deepEqual([...werte.keys()], ['a']);
  assert.deepEqual(Object.keys(eingabe), ['a']);
});

test('Ungültige Beträge geben eine Meldung pro Posten und behalten die Eingabe', () => {
  const { werte, eingabe, fehler } = istEingabePruefen(POSTEN, { 'ist-a': 'abc', 'ist-b': '-5' });
  assert.equal(fehler.a, "Bitte einen Betrag wie 1'250.50 eingeben.");
  assert.equal(fehler.b, 'Bitte einen Betrag ohne Minuszeichen eingeben.');
  assert.equal(werte.size, 0);
  assert.deepEqual(eingabe, { a: 'abc', b: '-5' });
});

test('Zu viele Nachkommastellen und über der Obergrenze werden abgelehnt', () => {
  const { fehler } = istEingabePruefen(POSTEN, { 'ist-a': '12.345', 'ist-b': '1000000.01' });
  assert.equal(fehler.a, 'Bitte höchstens zwei Stellen nach dem Komma eingeben.');
  assert.equal(fehler.b, "Bitte höchstens CHF\u00a01'000'000.00 eingeben.");
});

test('Obergrenze CHF 1\'000\'000.00 ist erlaubt', () => {
  const { werte, fehler } = istEingabePruefen(POSTEN, { 'ist-a': "1'000'000" });
  assert.deepEqual(fehler, {});
  assert.deepEqual(werte.get('a'), CHF(100000000));
});

test('Doppelt geschicktes Feld (Liste) ist ein Fehler', () => {
  const { fehler, eingabe } = istEingabePruefen(POSTEN, { 'ist-a': ['1', '2'] });
  assert.equal(fehler.a, "Bitte einen Betrag wie 1'250.50 eingeben.");
  assert.equal(eingabe.a, '');
});

test('Ohne Formulardaten passiert nichts', () => {
  const { werte, fehler } = istEingabePruefen(POSTEN, undefined);
  assert.equal(werte.size, 0);
  assert.deepEqual(fehler, {});
});
