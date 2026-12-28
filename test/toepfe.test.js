// Tests für die Regeln der Töpfe (Spec 006, Teil 1a): src/toepfe.js. Die
// Nummern beziehen sich auf die Akzeptanzkriterien der Spec. Alle Daten sind
// erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  standVerlauf,
  verlaufFuerSeite,
  standEnde,
  ersterMinusMonat,
  interneSchuld,
  interneSchuldGesamt,
  topfArt,
  reichtEs,
  sparzielProzent,
  ausgleicheIn,
  topfZusammenfassung,
  standSumme,
} = require('../src/toepfe');
const { aufMonateVerteilen, monatsanteil } = require('../src/budgetposten');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  ...felder,
});
const jaehrlichImMaerz = (abMonat, rappen) =>
  stand(abMonat, rappen, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true });
// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (felder = {}) =>
  einPosten({
    id: 't',
    name: 'Topf',
    postenId: 'p',
    startMonat: '2026-12',
    startbetrag: CHF(0),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldText: '',
    ...felder,
  });
let naechsteId = 0;
// Entnahmen und Ausgleiche haben einen Schuldner (Spec 006b), ohne Angabe
// das gemeinsame Konto.
const KONTO_SCHULDNER = { art: 'konto', id: null, text: '' };
// Eine Auszahlung gehört zu einem Posten (Spec 008), ohne Angabe zu 'p'.
const bewegung = (monat, art, rappen, text = '', schuldner = art === 'auszahlung' ? null : KONTO_SCHULDNER) => ({
  id: `b${(naechsteId += 1)}`,
  topfId: 't',
  monat,
  art,
  betrag: CHF(rappen),
  text,
  schuldner,
  ...(art === 'auszahlung' ? { postenId: 'p' } : {}),
});
const istMap = (eintraege) => new Map(eintraege.map(([monat, rappen]) => [monat, CHF(rappen)]));

// Kriterium 1: Rechtsschutz CHF 240.00 jährlich, fällig im März, ansparen an.
const RECHTSSCHUTZ = { id: 'p', name: 'Rechtsschutz', sollStaende: [jaehrlichImMaerz('2026-12', 24000)] };
const OHNE_IST = new Map();

test('Kriterium 1: Stand Ende Februar ist Startbetrag plus Ist', () => {
  const ist = istMap([['2026-12', 2000], ['2027-01', 2000], ['2027-02', 2000]]);
  assert.deepEqual(standEnde(topf(), ist, [], '2027-02'), CHF(6000));
});

test('Stand: vor dem Startmonat keiner, Ist vor dem Start zählt nicht', () => {
  const ist = istMap([['2026-11', 5000], ['2026-12', 2000]]);
  assert.equal(standEnde(topf(), ist, [], '2026-11'), null);
  assert.deepEqual(standEnde(topf(), ist, [], '2026-12'), CHF(2000));
});

test('Verlauf nennt Einzahlung, Bewegungen und Stand je Monat', () => {
  const ist = istMap([['2026-12', 2000]]);
  const b = bewegung('2027-01', 'auszahlung', 500);
  const verlauf = standVerlauf(topf({ startbetrag: CHF(1000) }), ist, [b], '2027-01');
  assert.deepEqual(verlauf, [
    { monat: '2026-12', einzahlung: CHF(2000), bewegungen: [], stand: CHF(3000) },
    { monat: '2027-01', einzahlung: null, bewegungen: [b], stand: CHF(2500) },
  ]);
  assert.deepEqual(standVerlauf(topf(), ist, [], '2026-11'), []);
});

test('Art: Rechnung, Sparziel, Reserve; Zielbetrag entfernen macht Reserve (Kriterium 8)', () => {
  const kaution = { id: 'p', name: 'Kaution', sollStaende: [stand('2026-12', 1000)] };
  assert.equal(topfArt(topf(), [RECHTSSCHUTZ], '2026-12'), 'rechnung');
  assert.equal(topfArt(topf({ zielbetrag: CHF(300000) }), [kaution], '2026-12'), 'sparziel');
  assert.equal(topfArt(topf({ zielbetrag: null }), [kaution], '2026-12'), 'reserve');
  // Wird der Posten ab April monatlich, ist der Topf dann keine Rechnung mehr.
  const wechsel = { ...RECHTSSCHUTZ, sollStaende: [jaehrlichImMaerz('2026-12', 24000), stand('2027-04', 2000)] };
  assert.equal(topfArt(topf(), [wechsel], '2027-03'), 'rechnung');
  assert.equal(topfArt(topf(), [wechsel], '2027-04'), 'reserve');
});

test('Kriterium 2: Anlauf-Lücke im Dezember ohne Ist, mit Vorschlag', () => {
  assert.deepEqual(reichtEs(topf(), [RECHTSSCHUTZ], OHNE_IST, [], '2026-12'), {
    faellig: '2027-03',
    postenId: 'p',
    rechnung: CHF(24000),
    erwartet: CHF(8000),
    reicht: false,
    fehlt: CHF(16000),
    monate: 4,
    mehrJeMonat: CHF(4000),
  });
});

test('Kriterium 3: mit Startbetrag CHF 200.00 reicht es bis März 2027', () => {
  const ergebnis = reichtEs(topf({ startbetrag: CHF(20000) }), [RECHTSSCHUTZ], OHNE_IST, [], '2026-12');
  assert.equal(ergebnis.reicht, true);
  assert.equal(ergebnis.faellig, '2027-03');
  assert.equal(ergebnis.fehlt, null);
  assert.equal(ergebnis.mehrJeMonat, null);
});

test('Kriterium 4: nach der Auszahlung im März reicht es im April bis März 2028', () => {
  const t = topf({ startbetrag: CHF(20000) });
  const ist = istMap([['2026-12', 2000], ['2027-01', 2000], ['2027-02', 2000], ['2027-03', 2000]]);
  const bewegungen = [bewegung('2027-03', 'auszahlung', 24000)];
  assert.deepEqual(standEnde(t, ist, bewegungen, '2027-03'), CHF(4000));
  const april = reichtEs(t, [RECHTSSCHUTZ], ist, bewegungen, '2027-04');
  assert.equal(april.faellig, '2028-03');
  assert.deepEqual(april.erwartet, CHF(28000));
  assert.equal(april.reicht, true);
});

test('Reicht es: eingetragenes Ist zählt statt des Solls, ab Vormonat mit Stand', () => {
  // Januar: Stand Ende Dezember 20 (Ist), dann Januar Ist 50, Feb/März Soll 20.
  const ist = istMap([['2026-12', 2000], ['2027-01', 5000]]);
  const januar = reichtEs(topf(), [RECHTSSCHUTZ], ist, [], '2027-01');
  assert.deepEqual(januar.erwartet, CHF(2000 + 5000 + 2000 + 2000));
  assert.equal(januar.monate, 3);
  // Fehlt 130.00 auf 3 Monate: 43.333… aufgerundet auf 43.34.
  assert.deepEqual(januar.mehrJeMonat, CHF(4334));
});

test('Reicht es: entfällt ohne Fälligkeit, vor dem Start und bei Reserve', () => {
  const monatlich = { id: 'p', name: 'Strom', sollStaende: [stand('2026-12', 2000)] };
  assert.equal(reichtEs(topf(), [monatlich], OHNE_IST, [], '2026-12'), null);
  assert.equal(reichtEs(topf({ startMonat: '2027-01' }), [RECHTSSCHUTZ], OHNE_IST, [], '2026-12'), null);
});

test('Reicht es: Rechnungsbetrag ist der Soll-Stand, der in der Fälligkeit gilt', () => {
  const teurer = {
    ...RECHTSSCHUTZ,
    sollStaende: [jaehrlichImMaerz('2026-12', 24000), jaehrlichImMaerz('2027-03', 36000)],
  };
  const ergebnis = reichtEs(topf({ startbetrag: CHF(30000) }), [teurer], OHNE_IST, [], '2026-12');
  assert.deepEqual(ergebnis.rechnung, CHF(36000));
});

test('Kriterium 5 und 6: frühester Minus-Monat, verschwindet mit nachgetragenem Ist', () => {
  const t = topf({ startbetrag: CHF(20000) });
  const auszahlung = [bewegung('2027-03', 'auszahlung', 24000)];
  // Nur Dezember-Ist: 200 + 20 − 240 = −20 Ende März.
  const wenig = istMap([['2026-12', 2000]]);
  assert.equal(ersterMinusMonat(t, wenig, auszahlung, '2026-12'), '2027-03');
  // Ein nachgetragenes Ist bringt den Stand wieder über 0.
  const genug = istMap([['2026-12', 2000], ['2027-01', 2000]]);
  assert.equal(ersterMinusMonat(t, genug, auszahlung, '2026-12'), null);
  // Kriterium 6: Ist im Januar wieder löschen → Minus erscheint wieder.
  genug.delete('2027-01');
  assert.equal(ersterMinusMonat(t, genug, auszahlung, '2026-12'), '2027-03');
});

test('Minus-Monat: der früheste zählt, auch nach heute', () => {
  const t = topf({ startbetrag: CHF(1000) });
  const bewegungen = [bewegung('2027-01', 'entnahme', 2000), bewegung('2027-05', 'entnahme', 500)];
  assert.equal(ersterMinusMonat(t, OHNE_IST, bewegungen, '2026-12'), '2027-01');
  assert.equal(ersterMinusMonat(topf(), OHNE_IST, [], '2026-12'), null);
});

test('Kriterium 9 und 11: Entnahme und Ausgleich bei der Kaution', () => {
  const t = topf({ startbetrag: CHF(100000) });
  const entnahme = bewegung('2027-04', 'entnahme', 20000, 'Waschmaschine repariert');
  assert.deepEqual(standEnde(t, OHNE_IST, [entnahme], '2027-04'), CHF(80000));
  assert.deepEqual(interneSchuld(t, [entnahme]), CHF(20000));

  const ausgleich = bewegung('2027-05', 'ausgleich', 5000);
  assert.deepEqual(interneSchuld(t, [entnahme, ausgleich]), CHF(15000));
  assert.deepEqual(standEnde(t, OHNE_IST, [entnahme, ausgleich], '2027-05'), CHF(85000));
  // Der Ausgleich zählt nur im Mai zu «verplant», der April bleibt.
  assert.deepEqual(ausgleicheIn([entnahme, ausgleich], '2027-05'), CHF(5000));
  assert.deepEqual(ausgleicheIn([entnahme, ausgleich], '2027-04'), CHF(0));
});

test('Kriterien 5 und 6: nur Rückzahlungen vom gemeinsamen Konto zählen zu «verplant»', () => {
  const vomKonto = bewegung('2027-05', 'ausgleich', 5000);
  const vonAlex = bewegung('2027-05', 'ausgleich', 3000, '', { art: 'person', id: 'p-alex', text: '' });
  const vonAuto = bewegung('2027-05', 'ausgleich', 2000, '', { art: 'topf', id: 't-auto', text: '' });
  const sonstiges = bewegung('2027-05', 'ausgleich', 1000, '', { art: 'sonstiges', id: null, text: 'Verein' });
  assert.deepEqual(ausgleicheIn([vomKonto, vonAlex, vonAuto, sonstiges], '2027-05'), CHF(5000));
  assert.deepEqual(ausgleicheIn([vonAlex, vonAuto, sonstiges], '2027-05'), CHF(0));
});

test('Kriterium 13: schon offene Schuld verändert den Stand nicht', () => {
  const t = topf({ startbetrag: CHF(50000), startschuld: CHF(30000), startschuldText: 'Möbel vorgestreckt' });
  assert.deepEqual(standEnde(t, OHNE_IST, [], '2026-12'), CHF(50000));
  assert.deepEqual(interneSchuld(t, []), CHF(30000));
  const ausgleich = bewegung('2026-12', 'ausgleich', 10000);
  assert.deepEqual(interneSchuld(t, [ausgleich]), CHF(20000));
  assert.deepEqual(standEnde(t, OHNE_IST, [ausgleich], '2026-12'), CHF(60000));
});

test('Gesamte interne Schuld ist die Summe aller Töpfe', () => {
  const kaution = { topf: topf(), bewegungen: [bewegung('2027-04', 'entnahme', 20000, 'Reparatur')] };
  const ruecklagen = { topf: topf({ startschuld: CHF(15000) }), bewegungen: [] };
  assert.deepEqual(interneSchuldGesamt([kaution, ruecklagen]), CHF(35000));
  assert.deepEqual(interneSchuldGesamt([]), CHF(0));
});

test('Kriterium 14: Sparziel in ganzen Prozent, abgerundet', () => {
  const t = topf({ startbetrag: CHF(80000), zielbetrag: CHF(300000) });
  const ist = istMap([['2026-12', 20000]]);
  const stand1 = standEnde(t, ist, [], '2026-12');
  assert.deepEqual(stand1, CHF(100000));
  assert.equal(sparzielProzent(stand1, t.zielbetrag), 33);
  assert.equal(sparzielProzent(CHF(-500), t.zielbetrag), 0);
  assert.equal(sparzielProzent(CHF(330000), t.zielbetrag), 110);
});

test('Aufrundung auf Rappen an einer Stelle: Monatsanteil und Vorschlag', () => {
  assert.deepEqual(aufMonateVerteilen(CHF(16000), 4), CHF(4000));
  assert.deepEqual(aufMonateVerteilen(CHF(10000), 12), CHF(834));
  assert.deepEqual(monatsanteil(CHF(10000), 'jaehrlich'), CHF(834));
  assert.throws(() => aufMonateVerteilen(CHF(100), 0), RangeError);
});

test('Nur CHF: eine andere Währung bricht laut ab', () => {
  const euro = { ...bewegung('2026-12', 'entnahme', 100, 'Test'), betrag: { rappen: 100, waehrung: 'EUR' } };
  assert.throws(() => interneSchuld(topf(), [euro]), RangeError);
  assert.throws(() => standEnde(topf(), OHNE_IST, [euro], '2026-12'), RangeError);
});

// Spec 006, Teil 2: was die Liste «Töpfe» über einen Topf zeigt.
test('topfZusammenfassung: Rechnung mit Anlauf-Lücke (Kriterium 2)', () => {
  const z = topfZusammenfassung(
    { topf: topf(), postenListe: [RECHTSSCHUTZ], ist: OHNE_IST, bewegungen: [] },
    '2026-12',
  );
  assert.equal(z.gestartet, true);
  assert.equal(z.art, 'rechnung');
  assert.deepEqual(z.stand, CHF(0));
  assert.equal(z.reicht.faellig, '2027-03');
  assert.deepEqual(z.reicht.fehlt, CHF(16000));
  assert.equal(z.prozent, null);
  assert.deepEqual(z.schuld, CHF(0));
  assert.equal(z.minusMonat, null);
});

test('topfZusammenfassung: Sparziel mit Fortschritt, Reserve mit Schuld und Minus', () => {
  const urlaub = { id: 'p', name: 'Urlaub', sollStaende: [stand('2026-12', 20000)] };
  const sparziel = topfZusammenfassung(
    {
      topf: topf({ startbetrag: CHF(80000), zielbetrag: CHF(300000) }),
      postenListe: [urlaub],
      ist: istMap([['2026-12', 20000]]),
      bewegungen: [],
    },
    '2026-12',
  );
  assert.equal(sparziel.art, 'sparziel');
  assert.equal(sparziel.prozent, 33);
  assert.equal(sparziel.reicht, null);

  const reserve = topfZusammenfassung(
    {
      topf: topf({ startbetrag: CHF(10000) }),
      postenListe: [urlaub],
      ist: OHNE_IST,
      bewegungen: [bewegung('2026-12', 'entnahme', 30000, 'Waschmaschine')],
    },
    '2026-12',
  );
  assert.equal(reserve.art, 'reserve');
  assert.deepEqual(reserve.stand, CHF(-20000));
  assert.deepEqual(reserve.schuld, CHF(30000));
  assert.equal(reserve.minusMonat, '2026-12');
  assert.equal(reserve.prozent, null);
});

test('topfZusammenfassung: Topf startet später, kein Stand, Art im Startmonat', () => {
  const z = topfZusammenfassung(
    { topf: topf({ startMonat: '2027-02' }), postenListe: [RECHTSSCHUTZ], ist: OHNE_IST, bewegungen: [] },
    '2026-12',
  );
  assert.equal(z.gestartet, false);
  assert.equal(z.stand, null);
  assert.equal(z.art, 'rechnung');
  assert.equal(z.reicht, null);
});

test('standSumme: Summe der Stände, später startende Töpfe zählen nicht', () => {
  assert.deepEqual(standSumme([]), CHF(0));
  assert.deepEqual(
    standSumme([{ stand: CHF(6000) }, { stand: null }, { stand: CHF(-4000) }]),
    CHF(2000),
  );
  assert.throws(() => standSumme([{ stand: { rappen: 1, waehrung: 'EUR' } }]), RangeError);
});

test('verlaufFuerSeite: neueste zuerst, höchstens 12 Monate bis heute, dazu «ältere»', () => {
  const ist = istMap([['2026-12', 2000], ['2027-01', 3000]]);
  const lang = topf({ startMonat: '2025-06', startbetrag: CHF(10000) });
  const { monate: verlauf, aeltere, ganz } = verlaufFuerSeite(lang, ist, [], '2027-01');
  assert.equal(verlauf.length, 12);
  assert.equal(verlauf[0].monat, '2027-01');
  assert.equal(verlauf.at(-1).monat, '2026-02');
  assert.deepEqual(verlauf[0].stand, CHF(15000));
  assert.deepEqual(verlauf[0].einzahlung, CHF(3000));
  assert.equal(verlauf[2].einzahlung, null);
  assert.equal(aeltere, true);
  assert.equal(ganz, false);
});

test('verlaufFuerSeite mit «alle»: bis zum Startmonat, nichts Älteres mehr', () => {
  const lang = topf({ startMonat: '2025-06', startbetrag: CHF(10000) });
  const { monate, aeltere, ganz } = verlaufFuerSeite(lang, OHNE_IST, [], '2027-01', true);
  assert.equal(monate.length, 20);
  assert.equal(monate.at(-1).monat, '2025-06');
  assert.equal(aeltere, false);
  assert.equal(ganz, true);
  // Genau 12 Monate seit dem Start: alles sichtbar, auch ohne «alle».
  const genau = verlaufFuerSeite(topf({ startMonat: '2026-02' }), OHNE_IST, [], '2027-01');
  assert.equal(genau.monate.length, 12);
  assert.equal(genau.aeltere, false);
  assert.equal(genau.ganz, true);
});

test('verlaufFuerSeite: spätere Monate nur mit Bewegung oder Ist, leer vor dem Start', () => {
  const spaeter = [bewegung('2027-03', 'auszahlung', 500)];
  const kurz = verlaufFuerSeite(topf({ startMonat: '2026-11' }), istMap([['2027-05', 100]]), spaeter, '2026-12');
  // Januar, Februar und April 2027 sind leer und fehlen; März (Bewegung)
  // und Mai (Ist) stehen oben.
  assert.deepEqual(
    kurz.monate.map((z) => z.monat),
    ['2027-05', '2027-03', '2026-12', '2026-11'],
  );
  assert.equal(kurz.ganz, true);
  assert.deepEqual(verlaufFuerSeite(topf({ startMonat: '2027-01' }), OHNE_IST, [], '2026-12'), {
    monate: [],
    aeltere: false,
    ganz: true,
  });
});

test('verlaufFuerSeite: Topf startet später, eine schon erfasste Bewegung steht trotzdem darin', () => {
  const spaeter = topf({ startMonat: '2027-02', startbetrag: CHF(5000) });
  const { monate, aeltere, ganz } = verlaufFuerSeite(spaeter, OHNE_IST, [bewegung('2027-03', 'auszahlung', 500)], '2026-12');
  assert.deepEqual(monate.map((z) => z.monat), ['2027-03']);
  assert.deepEqual(monate[0].stand, CHF(4500));
  assert.equal(aeltere, false);
  assert.equal(ganz, true);
});

// Spec 006, Teil 5a: fällig und bezahlt (Ergänzung von Can, 23.12.2026).
test('topfZusammenfassung: fällig im März, nach der Auszahlung bezahlt', () => {
  const daten = (bewegungen) => ({ topf: topf(), postenListe: [RECHTSSCHUTZ], ist: OHNE_IST, bewegungen });
  const vorher = topfZusammenfassung(daten([]), '2027-03');
  assert.equal(vorher.faelligJetzt, true);
  assert.equal(vorher.bezahlt, false);

  const auszahlung = bewegung('2027-03', 'auszahlung', 24000);
  const nachher = topfZusammenfassung(daten([auszahlung]), '2027-03');
  assert.equal(nachher.faelligJetzt, true);
  assert.equal(nachher.bezahlt, true);

  // Spec 008: Eine Auszahlung gehört zur nächstgelegenen Fälligkeit. Im
  // Februar früh bezahlt zählt für März; im Oktober gehört sie schon zu
  // März 2028. Vor März ist nichts fällig.
  assert.equal(topfZusammenfassung(daten([bewegung('2027-02', 'auszahlung', 100)]), '2027-03').bezahlt, true);
  assert.equal(topfZusammenfassung(daten([bewegung('2027-10', 'auszahlung', 100)]), '2027-03').bezahlt, false);
  const februar = topfZusammenfassung(daten([]), '2027-02');
  assert.equal(februar.faelligJetzt, false);
  assert.equal(februar.bezahlt, false);
});

test('topfZusammenfassung: Reserve ist nie fällig', () => {
  const kaution = { id: 'p', name: 'Kaution', sollStaende: [stand('2026-12', 1000)] };
  const z = topfZusammenfassung(
    { topf: topf(), postenListe: [kaution], ist: OHNE_IST, bewegungen: [bewegung('2026-12', 'auszahlung', 100)] },
    '2026-12',
  );
  assert.equal(z.faelligJetzt, false);
  assert.equal(z.bezahlt, false);
});
