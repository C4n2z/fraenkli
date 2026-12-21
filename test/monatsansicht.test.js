// Tests für src/monatsansicht.js (Spec 002, Teil B1). Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { monatsUebersicht } = require('../src/monatsansicht');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
// Ein Soll-Stand (Spec 004). Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ...felder,
});

function posten(id, name, felder = {}) {
  return {
    id,
    name,
    sollStaende: [stand('2026-12', 60000)],
    ...felder,
  };
}

const LEBENSMITTEL = posten('l', 'Lebensmittel');
const MIETE = posten('m', 'Miete', { sollStaende: [stand('2026-12', 150000)] });
const VERSICHERUNG = posten('v', 'Versicherung', {
  sollStaende: [stand('2027-01', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3 })],
});

test('Ohne Ist: Ist ist null, Übrig gleich Soll, Balken leer', () => {
  const { zeilen } = monatsUebersicht([MIETE], new Map(), '2026-12');
  assert.equal(zeilen.length, 1);
  assert.deepEqual(zeilen[0].soll, CHF(150000));
  assert.equal(zeilen[0].ist, null);
  assert.deepEqual(zeilen[0].uebrig, CHF(150000));
  assert.equal(zeilen[0].ueberschritten, false);
  assert.equal(zeilen[0].anteil, 0);
});

test('Kriterium 5: Ist über dem Soll ergibt negatives Übrig und «überschritten»', () => {
  const { zeilen } = monatsUebersicht([LEBENSMITTEL], new Map([['l', CHF(64500)]]), '2026-12');
  assert.deepEqual(zeilen[0].ist, CHF(64500));
  assert.deepEqual(zeilen[0].uebrig, CHF(-4500));
  assert.equal(zeilen[0].ueberschritten, true);
  assert.equal(zeilen[0].anteil, 1); // Balken höchstens voll
});

test('Genau aufgebraucht ist nicht überschritten', () => {
  const { zeilen } = monatsUebersicht([LEBENSMITTEL], new Map([['l', CHF(60000)]]), '2026-12');
  assert.deepEqual(zeilen[0].uebrig, CHF(0));
  assert.equal(zeilen[0].ueberschritten, false);
  assert.equal(zeilen[0].anteil, 1);
});

test('Ein Ist von CHF 0.00 zählt als eingetragen', () => {
  const { zeilen } = monatsUebersicht([LEBENSMITTEL], new Map([['l', CHF(0)]]), '2026-12');
  assert.deepEqual(zeilen[0].ist, CHF(0));
  assert.deepEqual(zeilen[0].uebrig, CHF(60000));
});

test('Anteil für den Balken', () => {
  const { zeilen } = monatsUebersicht([LEBENSMITTEL], new Map([['l', CHF(15000)]]), '2026-12');
  assert.equal(zeilen[0].anteil, 0.25);
});

test('Kriterium 6: Summen für Soll, Ist und Übrig', () => {
  const ist = new Map([['l', CHF(64500)], ['m', CHF(150000)]]);
  const { summe } = monatsUebersicht([LEBENSMITTEL, MIETE], ist, '2026-12');
  assert.deepEqual(summe.soll, CHF(210000));
  assert.deepEqual(summe.ist, CHF(214500));
  assert.deepEqual(summe.uebrig, CHF(-4500));
});

test('Summen ohne Posten sind CHF 0.00', () => {
  const { zeilen, summe } = monatsUebersicht([], new Map(), '2026-12');
  assert.deepEqual(zeilen, []);
  assert.deepEqual(summe, { soll: CHF(0), ist: CHF(0), uebrig: CHF(0) });
});

test('Kriterium 1: Posten erscheint erst ab seinem Startmonat', () => {
  assert.equal(monatsUebersicht([MIETE], new Map(), '2026-11').zeilen.length, 0);
  assert.equal(monatsUebersicht([MIETE], new Map(), '2026-12').zeilen.length, 1);
  assert.equal(monatsUebersicht([MIETE], new Map(), '2028-07').zeilen.length, 1);
});

test('Kriterium 2: jährlicher Posten nur im Fälligkeitsmonat, ab seinem Start', () => {
  const monate = ['2026-03', '2027-02', '2027-03', '2027-04', '2028-03'];
  const gefunden = monate.filter(
    (m) => monatsUebersicht([VERSICHERUNG], new Map(), m).zeilen.length === 1,
  );
  assert.deepEqual(gefunden, ['2027-03', '2028-03']);
});

test('Kriterium 14: Soll gilt ab dem gewählten Monat, frühere Monate bleiben', () => {
  const miete = posten('m', 'Miete', {
    sollStaende: [
      stand('2026-12', 150000),
      stand('2027-04', 160000),
    ],
  });
  const soll = (monat) => monatsUebersicht([miete], new Map(), monat).zeilen[0].soll.rappen;
  assert.equal(soll('2026-12'), 150000);
  assert.equal(soll('2027-03'), 150000);
  assert.equal(soll('2027-04'), 160000);
  assert.equal(soll('2027-09'), 160000);
});

test('Reihenfolge der Posten bleibt wie geliefert (alphabetisch aus dem Speicher)', () => {
  const { zeilen } = monatsUebersicht([LEBENSMITTEL, MIETE], new Map(), '2026-12');
  assert.deepEqual(zeilen.map((z) => z.posten.name), ['Lebensmittel', 'Miete']);
});

test('Geliefertes Ist wird nicht verändert', () => {
  const ist = CHF(1000);
  const { zeilen } = monatsUebersicht([LEBENSMITTEL], new Map([['l', ist]]), '2026-12');
  zeilen[0].ist.rappen = 5;
  assert.equal(ist.rappen, 1000);
});

test('Andere Währung führt zu einem Fehler statt zu einer falschen Summe', () => {
  assert.throws(
    () => monatsUebersicht([LEBENSMITTEL], new Map([['l', { rappen: 100, waehrung: 'EUR' }]]), '2026-12'),
    RangeError,
  );
});
