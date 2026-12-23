// Tests für src/betrag.js (Spec 002, Abschnitt «Darstellung von Beträgen»,
// Regeln zum Soll und Akzeptanzkriterien 4 und 13).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { betragLesen, betragFormatieren, betragMitVorzeichen, betraegeGleich } = require('../src/betrag');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });

test('betragLesen akzeptiert die erlaubten Schreibweisen', () => {
  const faelle = [
    ['1250.50', 125050],
    ['1250,50', 125050],
    ["1'250.50", 125050],
    ['1250', 125000],
    ["1'250", 125000],
    ['0.05', 5],
    ['1.5', 150],
    ["1'000'000", 100000000],
    ['1000000.00', 100000000],
    ['  600  ', 60000],
  ];
  for (const [eingabe, rappen] of faelle) {
    assert.deepEqual(betragLesen(eingabe), { betrag: chf(rappen), fehler: null }, eingabe);
  }
});

test('betragLesen lehnt ungültige Beträge mit Meldung ab (Kriterium 4)', () => {
  const faelle = [
    ['abc', "Bitte einen Betrag wie 1'250.50 eingeben."],
    ['0', 'Bitte einen Betrag grösser als 0 eingeben.'],
    ['0.00', 'Bitte einen Betrag grösser als 0 eingeben.'],
    ['-5', 'Bitte einen Betrag ohne Minuszeichen eingeben.'],
    ['12.345', 'Bitte höchstens zwei Stellen nach dem Komma eingeben.'],
    ['1000000.01', "Bitte höchstens CHF\u00a01'000'000.00 eingeben."],
    ['99999999999', "Bitte höchstens CHF\u00a01'000'000.00 eingeben."],
    ['', 'Bitte einen Betrag eingeben.'],
    ['   ', 'Bitte einen Betrag eingeben.'],
  ];
  for (const [eingabe, meldung] of faelle) {
    assert.deepEqual(betragLesen(eingabe), { betrag: null, fehler: meldung }, eingabe);
  }
});

test('betragLesen lehnt andere Schreibweisen ab', () => {
  const ungueltig = [
    '1 250', '12,50.00', "12'50", "1'2500", '1.250,50', '.50', '50.', 'CHF 50',
    '1e3', '+5', '--5', '-abc', '0x10', '١٢٣', '1'.repeat(30),
  ];
  for (const eingabe of ungueltig) {
    const ergebnis = betragLesen(eingabe);
    assert.equal(ergebnis.betrag, null, eingabe);
    assert.equal(typeof ergebnis.fehler, 'string', eingabe);
  }
});

test('betragLesen lehnt Eingaben ab, die kein Text sind', () => {
  assert.equal(betragLesen(['5', '6']).betrag, null);
  assert.equal(betragLesen(undefined).fehler, 'Bitte einen Betrag eingeben.');
  assert.equal(betragLesen(null).betrag, null);
  assert.equal(betragLesen(5).betrag, null);
});

test('betragLesen erlaubt 0 nur mit nullErlaubt (für das Ist)', () => {
  assert.deepEqual(betragLesen('0', { nullErlaubt: true }), { betrag: chf(0), fehler: null });
  assert.equal(betragLesen('-5', { nullErlaubt: true }).betrag, null);
});

test('betragFormatieren schreibt immer CHF und zwei Nachkommastellen (Kriterium 13)', () => {
  assert.equal(betragFormatieren(chf(0)), 'CHF\u00a00.00');
  assert.equal(betragFormatieren(chf(5)), 'CHF\u00a00.05');
  assert.equal(betragFormatieren(chf(60000)), 'CHF\u00a0600.00');
  assert.equal(betragFormatieren(chf(125050)), "CHF\u00a01'250.50");
  assert.equal(betragFormatieren(chf(150000)), "CHF\u00a01'500.00");
  assert.equal(betragFormatieren(chf(100000000)), "CHF\u00a01'000'000.00");
  assert.equal(betragFormatieren(chf(-4500)), 'CHF\u00a0-45.00');
  assert.equal(betragFormatieren(chf(-125050)), "CHF\u00a0-1'250.50");
});

test('betragFormatieren lehnt ungültige Beträge ab', () => {
  assert.throws(() => betragFormatieren(null), TypeError);
  assert.throws(() => betragFormatieren({ rappen: 1.5, waehrung: 'CHF' }), TypeError);
  assert.throws(() => betragFormatieren({ rappen: 100 }), TypeError);
});

test('Lesen und Formatieren passen zusammen', () => {
  for (const eingabe of ["1'250.50", '0.05', "1'000'000.00", '600.00']) {
    assert.equal(betragFormatieren(betragLesen(eingabe).betrag), `CHF\u00a0${eingabe}`);
  }
});

test('betragFormatieren: zwischen CHF und Zahl steht ein geschütztes Leerzeichen', () => {
  // Ein normales Leerzeichen dürfte der Browser umbrechen, U+00A0 nicht.
  const text = betragFormatieren(chf(125050));
  assert.equal(text.charCodeAt(3), 0xa0);
  assert.equal(text.includes(' '), false);
  // Auch die Meldung zum Höchstbetrag bricht nicht nach «CHF» um.
  assert.equal(betragLesen('1000000.01').fehler.includes('CHF\u00a0'), true);
});

test('betraegeGleich vergleicht Rappen und Währung', () => {
  assert.equal(betraegeGleich(chf(100), chf(100)), true);
  assert.equal(betraegeGleich(chf(100), chf(101)), false);
  assert.equal(betraegeGleich(chf(100), { rappen: 100, waehrung: 'EUR' }), false);
  assert.equal(betraegeGleich(null, chf(100)), false);
});

test('betragMitVorzeichen setzt + oder - nach CHF und dem geschützten Leerzeichen (Spec 006b, Verlauf)', () => {
  assert.equal(betragMitVorzeichen(chf(20000), '+'), 'CHF +200.00');
  assert.equal(betragMitVorzeichen(chf(25500), '-'), 'CHF -255.00');
  assert.equal(betragMitVorzeichen(chf(5), '+'), 'CHF +0.05');
  assert.equal(betragMitVorzeichen(chf(125050), '-'), "CHF -1'250.50");
  // Das Minus sieht aus wie bei einem negativen Stand (Leitsatz 11).
  assert.equal(betragMitVorzeichen(chf(5000), '-'), betragFormatieren(chf(-5000)));
});

test('betragMitVorzeichen lehnt ungültige Richtung und negative Beträge ab', () => {
  assert.throws(() => betragMitVorzeichen(chf(100), ''), TypeError);
  assert.throws(() => betragMitVorzeichen(chf(100), '−'), TypeError);
  assert.throws(() => betragMitVorzeichen(chf(100)), TypeError);
  assert.throws(() => betragMitVorzeichen(chf(-100), '+'), TypeError);
  assert.throws(() => betragMitVorzeichen(null, '+'), TypeError);
});
