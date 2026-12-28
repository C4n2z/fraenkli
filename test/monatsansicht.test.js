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
  ansparen: null,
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
  sollStaende: [stand('2027-01', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false })],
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

// Spec 004: Rhythmus und Ansparen
const RECHTSSCHUTZ = posten('r', 'Rechtsschutz', {
  sollStaende: [stand('2027-01', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
});
const STROM = posten('s', 'Strom', {
  sollStaende: [stand('2027-01', 25500, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: true })],
});

test('Spec 004, Kriterium 10: Summen im Kopf rechnen mit den Monatsanteilen', () => {
  const miete = posten('m', 'Miete', { sollStaende: [stand('2027-01', 150000)] });
  const ist = new Map([['r', CHF(2000)]]);
  const { zeilen, summe } = monatsUebersicht([miete, RECHTSSCHUTZ, STROM], ist, '2027-01');
  assert.deepEqual(zeilen.map((z) => z.soll.rappen), [150000, 2000, 8500]);
  assert.deepEqual(summe.soll, CHF(160500));
  assert.deepEqual(summe.ist, CHF(2000));
  assert.deepEqual(summe.uebrig, CHF(158500));
  // Übrig und Balken beziehen sich auf den Monatsanteil.
  assert.deepEqual(zeilen[1].uebrig, CHF(0));
  assert.equal(zeilen[1].anteil, 1);
});

test('Ohne Ansparen erscheint ein Rhythmus-Posten nur im Fälligkeitsmonat, mit vollem Betrag', () => {
  const ohne = posten('s', 'Strom', {
    sollStaende: [stand('2027-01', 25500, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: false })],
  });
  assert.equal(monatsUebersicht([ohne], new Map(), '2027-01').zeilen.length, 0);
  const [mai] = monatsUebersicht([ohne], new Map(), '2027-05').zeilen;
  assert.deepEqual(mai.soll, CHF(25500));
});

test('Jede Zeile kennt den geltenden Soll-Stand und die nächste Fälligkeit', () => {
  const zeileIn = (p, monat) => monatsUebersicht([p], new Map(), monat).zeilen[0];
  const januar = zeileIn(RECHTSSCHUTZ, '2027-01');
  assert.deepEqual(januar.stand.betrag, CHF(24000));
  assert.equal(januar.stand.zyklus, 'jaehrlich');
  assert.equal(januar.stand.ansparen, true);
  assert.equal(januar.naechsteFaelligkeit, '2027-03');
  assert.equal(zeileIn(RECHTSSCHUTZ, '2027-03').naechsteFaelligkeit, '2027-03');
  assert.equal(zeileIn(RECHTSSCHUTZ, '2027-04').naechsteFaelligkeit, '2028-03');
  assert.equal(zeileIn(STROM, '2027-03').naechsteFaelligkeit, '2027-05');

  const miete = zeileIn(MIETE, '2026-12');
  assert.equal(miete.stand.zyklus, 'monatlich');
  assert.equal(miete.naechsteFaelligkeit, null);
});

test('Nach einem Wechsel zählt der Soll-Stand des Monats (Kriterium 7)', () => {
  const p = posten('r', 'Rechtsschutz', {
    sollStaende: [
      stand('2027-01', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true }),
      stand('2027-04', 2000),
    ],
  });
  const [maerz] = monatsUebersicht([p], new Map(), '2027-03').zeilen;
  assert.equal(maerz.stand.zyklus, 'jaehrlich');
  const [april] = monatsUebersicht([p], new Map(), '2027-04').zeilen;
  assert.equal(april.stand.zyklus, 'monatlich');
  assert.deepEqual(april.soll, CHF(2000));
  assert.equal(april.naechsteFaelligkeit, null);
});

test('Die Zeile gibt eine Kopie des Soll-Stands heraus', () => {
  const [z] = monatsUebersicht([RECHTSSCHUTZ], new Map(), '2027-01').zeilen;
  z.stand.betrag.rappen = 1;
  assert.equal(RECHTSSCHUTZ.sollStaende[0].betrag.rappen, 24000);
});

// Spec 006, Kriterium 11: Ausgleiche des Monats zählen zu «verplant» und
// machen den Rest kleiner.
test('Ausgleich zählt zu verplant, der Rest wird kleiner', () => {
  const beitrag = CHF(500000);
  const ohne = monatsUebersicht([MIETE], new Map(), '2027-05', { beitrag });
  const mit = monatsUebersicht([MIETE], new Map(), '2027-05', { beitrag, ausgleich: CHF(5000) });
  assert.deepEqual(ohne.budget.verplant, CHF(150000));
  assert.deepEqual(mit.budget.verplant, CHF(155000));
  assert.deepEqual(mit.budget.rest, CHF(345000));
  // Die Summe «Geplant» bleibt: der Ausgleich ist kein Posten.
  assert.deepEqual(mit.summe.soll, ohne.summe.soll);
  assert.throws(
    () => monatsUebersicht([MIETE], new Map(), '2027-05', { ausgleich: { rappen: 1, waehrung: 'EUR' } }),
    RangeError,
  );
});

test('Topf in der Zeile erst ab dem Startmonat', () => {
  // Spec 008: ein Topf mit einem Teil-Posten (Miete) bleibt eine Postenzeile.
  const topf = { id: 't', zugehoerigkeiten: [{ postenId: 'm', abMonat: '2026-12', bisMonat: null }] };
  const eintrag = (gestartet) => new Map([['m', { topf, zusammenfassung: { gestartet } }]]);
  const [laeuft] = monatsUebersicht([MIETE], new Map(), '2026-12', { toepfe: eintrag(true) }).zeilen;
  assert.equal(laeuft.topf.topf.id, 't');
  const [spaeter] = monatsUebersicht([MIETE], new Map(), '2026-12', { toepfe: eintrag(false) }).zeilen;
  assert.equal(spaeter.topf, null);
  const [ohne] = monatsUebersicht([MIETE], new Map(), '2026-12').zeilen;
  assert.equal(ohne.topf, null);
});
