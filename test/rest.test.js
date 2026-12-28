// Tests für den Restposten (Spec 005, Teil 2): src/rest.js, die Rest-Regeln
// in src/budgetposten.js und die Monatsübersicht mit Rest. Die Nummern
// beziehen sich auf die Akzeptanzkriterien der Spec. Alle Daten sind
// erfunden, Personen heissen Alex und Sam.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { restpostenIn, verplant, restRechnen } = require('../src/rest');
const {
  sollStandSetzen,
  sollWerteGleich,
  istRestStand,
  hatRestStaende,
  andererRestposten,
  bekommtRestIn,
  monatsSoll,
  erscheintIn,
  postenAendern,
  geltenderSollStand,
} = require('../src/budgetposten');
const { gemeinsamerBeitrag } = require('../src/beitraege');
const { monatsUebersicht } = require('../src/monatsansicht');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
// Ein Soll-Stand. Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  ...felder,
});
// Ein Soll-Stand «Bekommt den Rest».
const restStand = (abMonat) => ({
  abMonat,
  betrag: null,
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: true,
  fest: false,
});
const posten = (id, name, sollStaende) => ({ id, name, sollStaende });
const person = (id, name, staende) => ({
  id,
  name,
  beitragsStaende: staende.map(([abMonat, rappen]) => ({ abMonat, betrag: CHF(rappen) })),
});

// Daten aus Kriterium 1 und 2.
const ALEX = person('a', 'Alex', [['2026-12', 280000]]);
const SAM = person('s', 'Sam', [['2026-12', 220000]]);
const MIETE = posten('m', 'Miete', [stand('2026-12', 200000)]);
const RECHTSSCHUTZ = posten('r', 'Rechtsschutz', [
  stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true }),
]);
const STROM = posten('s', 'Strom', [
  stand('2026-12', 25500, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: true }),
]);
const LEBENSMITTEL = posten('l', 'Lebensmittel', [restStand('2026-12')]);
const ALLE = [LEBENSMITTEL, MIETE, RECHTSSCHUTZ, STROM];

// Rest eines Monats aus Personen und Posten, wie die App ihn rechnet.
function restIn(personen, alle, monat) {
  return restRechnen(gemeinsamerBeitrag(personen, monat), verplant(alle, monat));
}

// ---------------------------------------------------------------------------
// Rest-Stände in src/budgetposten.js

test('istRestStand: nur rest: true zählt; fehlt das Feld (ältere Daten), nein', () => {
  assert.equal(istRestStand(restStand('2026-12')), true);
  assert.equal(istRestStand(stand('2026-12', 100)), false);
  const { rest, ...ohneFeld } = stand('2026-12', 100);
  assert.equal(rest, false);
  assert.equal(istRestStand(ohneFeld), false);
  assert.equal(istRestStand(null), false);
});

test('Restposten erscheint in jedem Monat, in dem er den Rest bekommt; monatsSoll lehnt ab', () => {
  assert.equal(bekommtRestIn(LEBENSMITTEL, '2026-12'), true);
  assert.equal(bekommtRestIn(LEBENSMITTEL, '2026-11'), false);
  assert.equal(erscheintIn(LEBENSMITTEL, '2027-06'), true);
  assert.equal(erscheintIn(LEBENSMITTEL, '2026-11'), false);
  assert.throws(() => monatsSoll(LEBENSMITTEL, '2026-12'), RangeError);
});

test('Kriterium 8 (Regel): nur ein Posten darf Soll-Stände mit «Bekommt den Rest» haben', () => {
  assert.equal(andererRestposten(ALLE), LEBENSMITTEL);
  // Beim Ändern zählt der Posten selbst nicht.
  assert.equal(andererRestposten(ALLE, 'l'), null);
  assert.equal(andererRestposten([MIETE, STROM]), null);
  // Auch ein Posten, der nur früher den Rest bekam, zählt.
  const frueher = posten('f', 'Früher', [restStand('2026-12'), stand('2027-06', 50000)]);
  assert.equal(hatRestStaende(frueher), true);
  assert.equal(bekommtRestIn(frueher, '2027-06'), false);
  assert.equal(andererRestposten([MIETE, frueher], 'm'), frueher);
});

test('Zwei Rest-Stände sind gleich; Rest und fester Betrag nie', () => {
  assert.equal(sollWerteGleich(restStand('2026-12'), restStand('2027-02')), true);
  assert.equal(sollWerteGleich(restStand('2026-12'), stand('2026-12', 90000)), false);
  assert.equal(sollWerteGleich(stand('2026-12', 90000), restStand('2026-12')), false);
});

test('Kopien eines Rest-Stands behalten betrag: null (nicht {})', () => {
  assert.equal(geltenderSollStand(LEBENSMITTEL, '2027-01').betrag, null);
  const liste = sollStandSetzen([stand('2026-12', 90000)], restStand('2027-02'));
  assert.deepEqual(liste, [stand('2026-12', 90000), restStand('2027-02')]);
});

test('postenAendern: Wechsel auf «Bekommt den Rest» ab einem Monat, gleicher Rest erzeugt nichts', () => {
  const fest = posten('l', 'Lebensmittel', [stand('2026-12', 90000)]);
  const werte = { name: 'Lebensmittel', rest: true, betrag: CHF(12345), abMonat: '2027-02' };
  const geaendert = postenAendern(fest, werte);
  // Mitgeschickter Betrag wird ignoriert.
  assert.deepEqual(geaendert.sollStaende, [stand('2026-12', 90000), restStand('2027-02')]);
  const nochmals = postenAendern(geaendert, { ...werte, abMonat: '2027-05' });
  assert.deepEqual(nochmals.sollStaende, geaendert.sollStaende);
});

// ---------------------------------------------------------------------------
// src/rest.js

test('restpostenIn: der Posten, der im Monat den Rest bekommt, sonst null', () => {
  assert.equal(restpostenIn(ALLE, '2026-12'), LEBENSMITTEL);
  assert.equal(restpostenIn([MIETE], '2026-12'), null);
  assert.equal(restpostenIn(ALLE, '2026-11'), null);
});

test('Kriterium 1 und 2: verplant CHF 2105.00, Rest CHF 2895.00', () => {
  assert.deepEqual(gemeinsamerBeitrag([ALEX, SAM], '2026-12'), CHF(500000));
  assert.deepEqual(verplant(ALLE, '2026-12'), CHF(210500));
  assert.deepEqual(restIn([ALEX, SAM], ALLE, '2026-12'), { rest: CHF(289500), fehlbetrag: null });
});

test('verplant: ohne Posten CHF 0.00; Posten, die noch nicht gelten, zählen nicht', () => {
  assert.deepEqual(verplant([], '2026-12'), CHF(0));
  const spaeter = posten('x', 'Später', [stand('2027-03', 10000)]);
  assert.deepEqual(verplant([spaeter], '2027-02'), CHF(0));
  assert.deepEqual(verplant([spaeter], '2027-03'), CHF(10000));
});

test('Kriterium 3: Rechtsschutz ab März 2027 CHF 360.00 → Rest CHF 2885.00, Februar bleibt', () => {
  const teurer = posten('r', 'Rechtsschutz', [
    ...RECHTSSCHUTZ.sollStaende,
    stand('2027-03', 36000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true }),
  ]);
  const alle = [LEBENSMITTEL, MIETE, teurer, STROM];
  assert.deepEqual(restIn([ALEX, SAM], alle, '2027-02').rest, CHF(289500));
  assert.deepEqual(restIn([ALEX, SAM], alle, '2027-03').rest, CHF(288500));
});

test('Kriterium 4: Sam ab April 2027 CHF 2000.00 → Rest ab April CHF 200.00 kleiner', () => {
  const sam = person('s', 'Sam', [['2026-12', 220000], ['2027-04', 200000]]);
  assert.deepEqual(restIn([ALEX, sam], ALLE, '2027-03').rest, CHF(289500));
  assert.deepEqual(restIn([ALEX, sam], ALLE, '2027-04').rest, CHF(269500));
});

test('Kriterium 5: Miete CHF 5500.00 → Rest CHF 0.00, Fehlbetrag CHF 605.00', () => {
  const teuer = posten('m', 'Miete', [stand('2026-12', 550000)]);
  const alle = [LEBENSMITTEL, teuer, RECHTSSCHUTZ, STROM];
  assert.deepEqual(restIn([ALEX, SAM], alle, '2026-12'), { rest: CHF(0), fehlbetrag: CHF(60500) });
});

test('restRechnen: genau aufgebraucht ergibt Rest CHF 0.00 ohne Fehlbetrag; ohne Beitrag nichts', () => {
  assert.deepEqual(restRechnen(CHF(1000), CHF(1000)), { rest: CHF(0), fehlbetrag: null });
  assert.deepEqual(restRechnen(null, CHF(1000)), { rest: null, fehlbetrag: null });
  // Alle zahlen CHF 0.00 ein: Beitrag CHF 0.00, kein «kein Beitrag».
  assert.deepEqual(restRechnen(CHF(0), CHF(0)), { rest: CHF(0), fehlbetrag: null });
  assert.throws(() => restRechnen({ rappen: 1, waehrung: 'EUR' }, CHF(0)), RangeError);
});

test('Kriterium 6: Vignette ohne Ansparen, fällig im Januar → Rest Januar CHF 2855.00, Februar CHF 2895.00', () => {
  const vignette = posten('v', 'Vignette', [
    stand('2026-12', 4000, { zyklus: 'jaehrlich', faelligkeitsmonat: 1, ansparen: false }),
  ]);
  const alle = [...ALLE, vignette];
  assert.deepEqual(restIn([ALEX, SAM], alle, '2027-01').rest, CHF(285500));
  assert.deepEqual(restIn([ALEX, SAM], alle, '2027-02').rest, CHF(289500));
});

// ---------------------------------------------------------------------------
// Monatsübersicht mit Rest

test('Kriterium 2: Monatsübersicht zeigt Lebensmittel mit Soll = Rest, Summe Soll = Beitrag', () => {
  const u = monatsUebersicht(ALLE, new Map(), '2026-12', { beitrag: CHF(500000) });
  const lebensmittel = u.zeilen.find((z) => z.posten.id === 'l');
  assert.equal(lebensmittel.rest, true);
  assert.deepEqual(lebensmittel.soll, CHF(289500));
  assert.deepEqual(lebensmittel.uebrig, CHF(289500));
  assert.equal(u.zeilen.find((z) => z.posten.id === 'm').rest, false);
  assert.deepEqual(u.summe.soll, CHF(500000));
  assert.deepEqual(u.budget, {
    beitrag: CHF(500000),
    verplant: CHF(210500),
    rest: CHF(289500),
    fehlbetrag: null,
  });
});

test('Kriterium 5: bei Fehlbetrag Soll CHF 0.00, Ist CHF 600.00 → Übrig CHF -600.00; Summe Soll = Verplant', () => {
  const teuer = posten('m', 'Miete', [stand('2026-12', 550000)]);
  const alle = [LEBENSMITTEL, teuer, RECHTSSCHUTZ, STROM];
  const u = monatsUebersicht(alle, new Map([['l', CHF(60000)]]), '2026-12', { beitrag: CHF(500000) });
  const lebensmittel = u.zeilen.find((z) => z.posten.id === 'l');
  assert.deepEqual(lebensmittel.soll, CHF(0));
  assert.deepEqual(lebensmittel.uebrig, CHF(-60000));
  assert.equal(lebensmittel.ueberschritten, true);
  assert.equal(lebensmittel.anteil, 1);
  assert.deepEqual(u.budget.fehlbetrag, CHF(60500));
  assert.deepEqual(u.summe.soll, CHF(560500));
  // Der Fehlbetrag steckt nicht noch einmal im «Übrig»: nur das Ist zählt.
  assert.deepEqual(u.summe.uebrig, CHF(560500 - 60000));
});

test('Rest CHF 0.00 ohne Ist: Balken leer, nicht überschritten', () => {
  const u = monatsUebersicht([LEBENSMITTEL, MIETE], new Map(), '2026-12', { beitrag: CHF(200000) });
  const lebensmittel = u.zeilen.find((z) => z.posten.id === 'l');
  assert.deepEqual(lebensmittel.soll, CHF(0));
  assert.equal(lebensmittel.anteil, 0);
  assert.equal(lebensmittel.ueberschritten, false);
});

test('Kriterium 7: ohne Beiträge hat Lebensmittel kein Soll und kein Übrig, Summe ohne ihn', () => {
  const u = monatsUebersicht(ALLE, new Map([['l', CHF(5000)]]), '2026-12');
  const lebensmittel = u.zeilen.find((z) => z.posten.id === 'l');
  assert.equal(lebensmittel.soll, null);
  assert.equal(lebensmittel.uebrig, null);
  assert.equal(lebensmittel.ueberschritten, false);
  assert.equal(lebensmittel.anteil, 0);
  assert.deepEqual(lebensmittel.ist, CHF(5000));
  assert.deepEqual(u.summe.soll, CHF(210500));
  assert.deepEqual(u.summe.ist, CHF(5000));
  assert.deepEqual(u.budget, { beitrag: null, verplant: CHF(210500), rest: null, fehlbetrag: null });
});

test('Kriterium 9: Lebensmittel bis Januar fest CHF 900.00, ab Februar Rest', () => {
  const lebensmittel = posten('l', 'Lebensmittel', [stand('2026-12', 90000), restStand('2027-02')]);
  const alle = [lebensmittel, MIETE, RECHTSSCHUTZ, STROM];
  const januar = monatsUebersicht(alle, new Map(), '2027-01', { beitrag: CHF(500000) });
  const februar = monatsUebersicht(alle, new Map(), '2027-02', { beitrag: CHF(500000) });
  const zeileL = (u) => u.zeilen.find((z) => z.posten.id === 'l');
  assert.equal(zeileL(januar).rest, false);
  assert.deepEqual(zeileL(januar).soll, CHF(90000));
  // Im Januar gibt es keinen Restposten: Rest ist das noch nicht Verplante.
  assert.deepEqual(januar.budget.verplant, CHF(300500));
  assert.deepEqual(januar.budget.rest, CHF(199500));
  assert.equal(zeileL(februar).rest, true);
  assert.deepEqual(zeileL(februar).soll, CHF(289500));
});

test('Kriterium 10: Ist beim Restposten → Übrig = Rest minus Ist', () => {
  const u = monatsUebersicht(ALLE, new Map([['l', CHF(100000)]]), '2026-12', { beitrag: CHF(500000) });
  const lebensmittel = u.zeilen.find((z) => z.posten.id === 'l');
  assert.deepEqual(lebensmittel.uebrig, CHF(189500));
  assert.equal(lebensmittel.anteil, 100000 / 289500);
});

test('Monatsübersicht ohne Restposten und ohne Beitrag bleibt wie bisher', () => {
  const u = monatsUebersicht([MIETE], new Map(), '2026-12');
  assert.equal(u.zeilen[0].rest, false);
  assert.deepEqual(u.summe.soll, CHF(200000));
  assert.deepEqual(u.budget, { beitrag: null, verplant: CHF(200000), rest: null, fehlbetrag: null });
});
