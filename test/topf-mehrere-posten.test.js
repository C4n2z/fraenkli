// Tests für Töpfe mit mehreren Teil-Posten (Spec 008, Teil 2): Soll, Art,
// «Reicht es?» und «bezahlt» in src/toepfe.js. Beispiel wie in der Spec
// («Auto»), alle Zahlen erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { topfSoll, topfArt, reichtEs, topfZusammenfassung } = require('../src/toepfe');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (felder) => ({
  abMonat: '2026-01',
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  ...felder,
  betrag: CHF(felder.rappen),
});
const jaehrlich = (id, name, rappen, faelligkeitsmonat) => ({
  id,
  name,
  sollStaende: [stand({ rappen, zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true })],
});

// Spec 008, Beispiel: Topf «Auto» ab Dezember 2026.
const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3); // 100.00 im Monat
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1); // 3.34 im Monat
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6); // 30.00 im Monat
const REPARATUREN = { id: 'r', name: 'Reparaturen', sollStaende: [stand({ rappen: 5000 })] };
const ALLE = [VERSICHERUNG, VIGNETTE, STEUER, REPARATUREN];

const dazu = (postenId, abMonat = '2026-12', bisMonat = null) => ({ postenId, abMonat, bisMonat });
const auto = (felder = {}) => ({
  id: 't',
  name: 'Auto',
  startMonat: '2026-12',
  startbetrag: CHF(0),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  zugehoerigkeiten: [dazu('v'), dazu('g'), dazu('s'), dazu('r')],
  ...felder,
});
const auszahlung = (monat, postenId, rappen) => ({
  id: `b-${monat}-${postenId}`,
  topfId: 't',
  monat,
  art: 'auszahlung',
  betrag: CHF(rappen),
  text: '',
  schuldner: null,
  postenId,
});
const OHNE_IST = new Map();

test('Kriterium 2: Soll des Topfs ist die Summe der Teil-Posten (CHF 183.34)', () => {
  assert.deepEqual(topfSoll(auto(), ALLE, '2026-12'), CHF(18334));
  assert.deepEqual(topfSoll(auto(), ALLE, '2027-07'), CHF(18334));
  // Vor dem Start gehört kein Posten dazu.
  assert.deepEqual(topfSoll(auto(), ALLE, '2026-11'), CHF(0));
});

test('Kriterium 9: Posten ab März herausgenommen, Soll sinkt erst ab März', () => {
  const topf = auto({ zugehoerigkeiten: [dazu('v'), dazu('g'), dazu('s', '2026-12', '2027-02'), dazu('r')] });
  assert.deepEqual(topfSoll(topf, ALLE, '2027-02'), CHF(18334));
  assert.deepEqual(topfSoll(topf, ALLE, '2027-03'), CHF(15334));
});

test('Soll: ein Posten, der später dazukommt, zählt erst ab dann', () => {
  const topf = auto({ zugehoerigkeiten: [dazu('r'), dazu('g', '2027-02')] });
  assert.deepEqual(topfSoll(topf, ALLE, '2027-01'), CHF(5000));
  assert.deepEqual(topfSoll(topf, ALLE, '2027-02'), CHF(5334));
});

test('Art: Rechnung mit mindestens einem Rechnungs-Teil, sonst Sparziel oder Reserve', () => {
  assert.equal(topfArt(auto(), ALLE, '2026-12'), 'rechnung');
  const nurReserve = auto({ zugehoerigkeiten: [dazu('r')] });
  assert.equal(topfArt(nurReserve, ALLE, '2026-12'), 'reserve');
  assert.equal(topfArt({ ...nurReserve, zielbetrag: CHF(100000) }, ALLE, '2026-12'), 'sparziel');
  // Die Vignette kommt erst im Februar dazu: im Januar noch Reserve.
  const spaeter = auto({ zugehoerigkeiten: [dazu('r'), dazu('g', '2027-02')] });
  assert.equal(topfArt(spaeter, ALLE, '2027-01'), 'reserve');
  assert.equal(topfArt(spaeter, ALLE, '2027-02'), 'rechnung');
});

test('Ein fehlender Teil-Posten in der Liste bricht laut ab', () => {
  assert.throws(() => topfSoll(auto(), [VIGNETTE], '2026-12'), RangeError);
});

test('Kriterium 8: Reicht es meldet die erste nicht gedeckte Rechnung mit Posten', () => {
  // Dez 183.34, Jan 366.68 − 40.00 Vignette, Feb 510.02, März 693.36 < 1'200.00.
  assert.deepEqual(reichtEs(auto(), ALLE, OHNE_IST, [], '2026-12'), {
    faellig: '2027-03',
    postenId: 'v',
    rechnung: CHF(120000),
    erwartet: CHF(69336),
    reicht: false,
    fehlt: CHF(50664),
    monate: 4,
    mehrJeMonat: CHF(12666),
  });
  // Wenig Ist: schon die Vignette im Januar ist nicht gedeckt.
  const wenig = new Map([['2026-12', CHF(100)], ['2027-01', CHF(100)]]);
  const januar = reichtEs(auto(), ALLE, wenig, [], '2027-01');
  assert.equal(januar.postenId, 'g');
  assert.equal(januar.faellig, '2027-01');
  assert.deepEqual(januar.fehlt, CHF(3800));
  assert.equal(januar.monate, 1);
});

test('Reicht es: reicht alles, steht die nächste Rechnung da', () => {
  const ergebnis = reichtEs(auto({ startbetrag: CHF(100000) }), ALLE, OHNE_IST, [], '2026-12');
  assert.equal(ergebnis.reicht, true);
  assert.equal(ergebnis.faellig, '2027-01');
  assert.equal(ergebnis.postenId, 'g');
  assert.deepEqual(ergebnis.erwartet, CHF(100000 + 2 * 18334));
  assert.equal(ergebnis.fehlt, null);
  assert.equal(ergebnis.mehrJeMonat, null);
});

test('Kriterium 7: nach «Rechnung bezahlt · Vignette» im Januar zeigt der Topf die Autoversicherung', () => {
  const daten = {
    topf: auto({ startbetrag: CHF(100000) }),
    postenListe: ALLE,
    ist: OHNE_IST,
    bewegungen: [auszahlung('2027-01', 'g', 4000)],
  };
  const z = topfZusammenfassung(daten, '2027-01');
  assert.deepEqual(z.rechnungenJetzt, [{ postenId: 'g', name: 'Vignette', rechnung: CHF(4000), bezahlt: true }]);
  assert.equal(z.faelligJetzt, true);
  assert.equal(z.bezahlt, true);
  assert.equal(z.monat, '2027-01');
  assert.equal(z.reicht.faellig, '2027-03');
  assert.equal(z.reicht.postenId, 'v');
  // Stand Ende Dezember 1'000.00 (kein Ist eingetragen), Januar bis März
  // je 183.34 geplant, minus die bezahlte Vignette 40.00.
  assert.deepEqual(z.reicht.erwartet, CHF(100000 + 3 * 18334 - 4000));
});

test('bezahlt erst, wenn alle Rechnungen des Monats bezahlt sind', () => {
  const haftpflicht = jaehrlich('h', 'Haftpflicht', 6000, 1);
  const topf = auto({ startbetrag: CHF(100000), zugehoerigkeiten: [dazu('g'), dazu('h')] });
  const daten = (bewegungen) => ({ topf, postenListe: [VIGNETTE, haftpflicht], ist: OHNE_IST, bewegungen });
  const eine = topfZusammenfassung(daten([auszahlung('2027-01', 'g', 4000)]), '2027-01');
  assert.deepEqual(
    eine.rechnungenJetzt.map((r) => [r.postenId, r.bezahlt]),
    [['g', true], ['h', false]],
  );
  assert.equal(eine.faelligJetzt, true);
  assert.equal(eine.bezahlt, false);
  // Die offene Haftpflicht ist die nächste Rechnung.
  assert.equal(eine.reicht.postenId, 'h');
  assert.equal(eine.reicht.faellig, '2027-01');
  const beide = topfZusammenfassung(daten([auszahlung('2027-01', 'g', 4000), auszahlung('2027-01', 'h', 6000)]), '2027-01');
  assert.equal(beide.bezahlt, true);
});

test('Reicht es: eine Auszahlung für Reparaturen senkt «erwartet»', () => {
  const ohne = reichtEs(auto(), ALLE, OHNE_IST, [], '2027-01');
  const mit = reichtEs(auto(), ALLE, OHNE_IST, [auszahlung('2027-01', 'r', 3000)], '2027-01');
  assert.equal(mit.postenId, ohne.postenId);
  assert.deepEqual(mit.erwartet, CHF(ohne.erwartet.rappen - 3000));
});

test('Früh bezahlt: Autoversicherung im Februar zählt für März und nicht doppelt', () => {
  const topf = auto({ startbetrag: CHF(150000) });
  const bewegungen = [auszahlung('2027-02', 'v', 120000)];
  const maerz = topfZusammenfassung({ topf, postenListe: ALLE, ist: OHNE_IST, bewegungen }, '2027-03');
  assert.equal(maerz.faelligJetzt, true);
  assert.equal(maerz.bezahlt, true);
  // Im Februar: die Autosteuer im Juni ist die nächste offene Rechnung.
  const februar = reichtEs(topf, ALLE, OHNE_IST, bewegungen, '2027-02');
  assert.equal(februar.postenId, 's');
  assert.equal(februar.faellig, '2027-06');
  // Stand Ende Januar 1'500.00 (kein Ist eingetragen); Februar bis Juni je
  // 183.34 geplant, minus 1'200.00 nur einmal (nicht doppelt).
  assert.deepEqual(februar.erwartet, CHF(150000 + 5 * 18334 - 120000));
  assert.equal(februar.reicht, true);
});

test('Verspätet bezahlt: Rechnung März 2026 im April bezahlt, März 2027 bleibt offen', () => {
  const rechtsschutz = jaehrlich('v', 'Rechtsschutz', 24000, 3);
  const topf = auto({ startMonat: '2026-01', zugehoerigkeiten: [dazu('v', '2026-01')] });
  const daten = (bewegungen) => ({ topf, postenListe: [rechtsschutz], ist: OHNE_IST, bewegungen });
  const april = [auszahlung('2026-04', 'v', 24000)];
  assert.equal(topfZusammenfassung(daten(april), '2026-03').bezahlt, true);
  assert.equal(topfZusammenfassung(daten(april), '2027-03').bezahlt, false);
  assert.equal(reichtEs(topf, [rechtsschutz], OHNE_IST, april, '2026-05').faellig, '2027-03');
  // Gleich weit weg (September): gehört zur früheren Fälligkeit.
  assert.equal(topfZusammenfassung(daten([auszahlung('2026-09', 'v', 24000)]), '2027-03').bezahlt, false);
  assert.equal(topfZusammenfassung(daten([auszahlung('2026-10', 'v', 24000)]), '2027-03').bezahlt, true);
});

test('Schon im Voraus erfasste Zahlung: «Reicht es?» zielt auf die nächste offene Rechnung', () => {
  // Wie Strom in den Screenshot-Testdaten: Die Rechnung im März ist schon
  // erfasst, im Dezember zählt darum die Rechnung im März 2028.
  const rechtsschutz = jaehrlich('v', 'Rechtsschutz', 24000, 3);
  const topf = auto({ zugehoerigkeiten: [dazu('v')] });
  const ohne = reichtEs(topf, [rechtsschutz], OHNE_IST, [], '2026-12');
  assert.equal(ohne.faellig, '2027-03');
  const mit = reichtEs(topf, [rechtsschutz], OHNE_IST, [auszahlung('2027-03', 'v', 24000)], '2026-12');
  assert.equal(mit.faellig, '2028-03');
  assert.equal(mit.monate, 16);
});

test('Kriterium 9: herausgenommener Posten zählt nach dem Herausnehmen nicht für «Reicht es?»', () => {
  // Vignette und Autosteuer; die Steuer gehört nur bis Februar dazu.
  const mitSteuer = auto({ zugehoerigkeiten: [dazu('g'), dazu('s')] });
  const bisFebruar = auto({ zugehoerigkeiten: [dazu('g'), dazu('s', '2026-12', '2027-02')] });
  // Mit der Steuer fehlt im Juni Geld …
  const voll = reichtEs(mitSteuer, ALLE, OHNE_IST, [], '2026-12');
  assert.equal(voll.postenId, 's');
  assert.equal(voll.reicht, false);
  // … ohne sie (ab März) gilt nur noch die Vignette im Januar.
  const ohne = reichtEs(bisFebruar, ALLE, OHNE_IST, [], '2026-12');
  assert.equal(ohne.reicht, true);
  assert.equal(ohne.faellig, '2027-01');
  assert.equal(ohne.postenId, 'g');
});

test('Reicht es: ein Posten, der nach seiner Fälligkeit dazukommt, zählt ab der nächsten', () => {
  // Vignette (fällig Januar) erst ab Februar 2027 im Topf.
  const topf = auto({ zugehoerigkeiten: [dazu('r'), dazu('g', '2027-02')] });
  const februar = reichtEs(topf, ALLE, OHNE_IST, [], '2027-02');
  assert.equal(februar.faellig, '2028-01');
  assert.equal(februar.postenId, 'g');
  assert.equal(februar.monate, 12);
});
