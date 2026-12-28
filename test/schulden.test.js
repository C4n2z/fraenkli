// Tests für die Regeln zu Schulden je Schuldner und zur Sperre gegen Minus
// (Spec 006b, Teil 1): src/toepfe.js. Die Nummern beziehen sich auf die
// Akzeptanzkriterien von Spec 006b. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  bewegungenFuerTopf,
  schuldnerSchluessel,
  gleicherSchuldner,
  schuldJeSchuldner,
  offeneSchulden,
  schuldVon,
  zuWenigImTopf,
  verfuegbarAb,
  interneSchuld,
  standEnde,
  standVerlauf,
  schuldenNachSchuldner,
  interneSchuldGesamt,
  inOffenerSchuld,
  schuldetAn,
} = require('../src/toepfe');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (id, felder = {}) =>
  einPosten({
    id,
    name: id,
    postenId: `p-${id}`,
    startMonat: '2026-12',
    startbetrag: CHF(0),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldText: '',
    startschuldner: null,
    ...felder,
  });
let naechsteId = 0;
const bewegung = (topfId, monat, art, rappen, schuldner = null) => ({
  id: `b${(naechsteId += 1)}`,
  topfId,
  monat,
  art,
  betrag: CHF(rappen),
  text: '',
  schuldner,
});
const istMap = (eintraege) => new Map(eintraege.map(([monat, rappen]) => [monat, CHF(rappen)]));
const OHNE_IST = new Map();

const AN_AUTO = { art: 'topf', id: 'auto', text: '' };
const KONTO = { art: 'konto', id: null, text: '' };
const ALEX = { art: 'person', id: 'alex', text: '' };
const VELO_REPARATUR = { art: 'sonstiges', id: null, text: 'Velo-Reparatur' };

const RECHTSSCHUTZ = topf('rechtsschutz', { startbetrag: CHF(30000) });
const AUTO = topf('auto');

// Kriterium 1 als Ausgangslage: Ausleihen aus Rechtsschutz für die Bremsen,
// Schuldner ist der Topf Auto.
const BREMSEN = bewegung('rechtsschutz', '2026-12', 'entnahme', 20000, AN_AUTO);

test('Kriterium 1: Ausleihen senkt nur den Stand des Gläubigers, Schuld liegt beim Schuldner', () => {
  const alle = [BREMSEN];
  const rs = bewegungenFuerTopf('rechtsschutz', alle);
  const auto = bewegungenFuerTopf('auto', alle);
  assert.deepEqual(standEnde(RECHTSSCHUTZ, OHNE_IST, rs, '2026-12'), CHF(10000));
  assert.deepEqual(standEnde(AUTO, OHNE_IST, auto, '2026-12'), CHF(0));
  assert.deepEqual(schuldJeSchuldner(RECHTSSCHUTZ, rs), [{ schuldner: AN_AUTO, betrag: CHF(20000) }]);
  assert.deepEqual(auto, []);
});

test('Kriterium 3: Auto zahlt zurück, Stand von Auto sinkt ohne zweite Bewegung', () => {
  const autoIst = istMap([['2027-01', 15000]]);
  const zurueck = bewegung('rechtsschutz', '2027-01', 'ausgleich', 15000, AN_AUTO);
  const alle = [BREMSEN, zurueck];
  const rs = bewegungenFuerTopf('rechtsschutz', alle);
  const auto = bewegungenFuerTopf('auto', alle);

  assert.deepEqual(standEnde(RECHTSSCHUTZ, OHNE_IST, rs, '2027-01'), CHF(25000));
  assert.deepEqual(standEnde(AUTO, autoIst, auto, '2027-01'), CHF(0));
  assert.deepEqual(schuldVon(RECHTSSCHUTZ, rs, AN_AUTO), CHF(5000));
  // Die Rückzahlung steht im Verlauf von Auto im Monat, in dem sie geschah.
  const januar = standVerlauf(AUTO, autoIst, auto, '2027-01').at(-1);
  assert.deepEqual(januar.bewegungen.map((b) => b.id), [zurueck.id]);
  // Für Auto ist die Rückzahlung keine eigene Schuld.
  assert.deepEqual(interneSchuld(AUTO, auto), CHF(0));
  assert.deepEqual(schuldJeSchuldner(AUTO, auto), []);
});

test('Kriterium 4: Auto mit CHF 0.00 kann nicht zurückzahlen', () => {
  const zurueck = bewegung('rechtsschutz', '2026-12', 'ausgleich', 10000, AN_AUTO);
  const daten = { topf: AUTO, ist: OHNE_IST, bewegungen: bewegungenFuerTopf('auto', [BREMSEN]) };
  assert.deepEqual(zuWenigImTopf(daten, zurueck, '2026-12'), { monat: '2026-12', verfuegbar: CHF(0) });
});

test('Kriterium 7: Ausleihen oder Rechnung bezahlt über dem Stand wird gesperrt', () => {
  const kaution = topf('kaution', { startbetrag: CHF(20000) });
  const daten = { topf: kaution, ist: OHNE_IST, bewegungen: [] };
  const zuViel = bewegung('kaution', '2026-12', 'entnahme', 50000, KONTO);
  assert.deepEqual(zuWenigImTopf(daten, zuViel, '2026-12'), { monat: '2026-12', verfuegbar: CHF(20000) });
  const rechnung = bewegung('kaution', '2026-12', 'auszahlung', 20001);
  assert.deepEqual(zuWenigImTopf(daten, rechnung, '2026-12'), { monat: '2026-12', verfuegbar: CHF(20000) });
  // Genau der Stand geht noch: Der Topf ist dann leer, aber nicht im Minus.
  const genau = bewegung('kaution', '2026-12', 'auszahlung', 20000);
  assert.equal(zuWenigImTopf(daten, genau, '2026-12'), null);
});

test('Sperre: ein späterer Monat, der nicht mehr reicht, zählt (der früheste)', () => {
  // Dezember CHF 300.00, Januar Ist CHF 50.00, Februar Rechnung CHF 300.00.
  const strom = topf('strom', { startbetrag: CHF(30000) });
  const ist = istMap([['2027-01', 5000]]);
  const rechnung = bewegung('strom', '2027-02', 'auszahlung', 30000);
  const daten = { topf: strom, ist, bewegungen: [rechnung] };
  // CHF 100.00 im Dezember reichen dort, fehlen aber im Februar.
  const ausleihen = bewegung('strom', '2026-12', 'entnahme', 10000, ALEX);
  assert.deepEqual(zuWenigImTopf(daten, ausleihen, '2026-12'), { monat: '2027-02', verfuegbar: CHF(5000) });
  // CHF 50.00 reichen bis zum Schluss.
  const wenig = bewegung('strom', '2026-12', 'entnahme', 5000, ALEX);
  assert.equal(zuWenigImTopf(daten, wenig, '2026-12'), null);
});

test('Sperre: ein Minus vor dem Monat der Bewegung zählt nicht für sie', () => {
  // November im Minus (spätere Korrektur), ab Dezember wieder genug.
  const t = topf('t', { startMonat: '2026-11' });
  const ist = istMap([['2026-12', 50000]]);
  const daten = { topf: t, ist, bewegungen: [bewegung('t', '2026-11', 'auszahlung', 1000)] };
  const neu = bewegung('t', '2026-12', 'entnahme', 10000, KONTO);
  assert.equal(zuWenigImTopf(daten, neu, '2026-12'), null);
});

test('Sperre und Hilfe: vor dem Startmonat ist nichts verfügbar, auch bei einer Rückzahlung', () => {
  // Auto startet erst im März 2027 und soll im Januar an Rechtsschutz zurückzahlen.
  const spaet = topf('auto', { startMonat: '2027-03', startbetrag: CHF(50000) });
  const daten = { topf: spaet, ist: OHNE_IST, bewegungen: bewegungenFuerTopf('auto', [BREMSEN]) };
  const zurueck = bewegung('rechtsschutz', '2027-01', 'ausgleich', 1000, AN_AUTO);
  assert.deepEqual(zuWenigImTopf(daten, zurueck, '2027-01'), { monat: '2027-01', verfuegbar: CHF(0) });
  assert.deepEqual(verfuegbarAb(daten, '2027-01', '2027-01'), CHF(0));
  // Ab dem Start zählt der Startbetrag wieder.
  assert.deepEqual(verfuegbarAb(daten, '2027-03', '2027-03'), CHF(50000));
  const imStart = bewegung('rechtsschutz', '2027-03', 'ausgleich', 1000, AN_AUTO);
  assert.equal(zuWenigImTopf(daten, imStart, '2027-03'), null);
});

test('Sperre: Geld hineinlegen wird nie gesperrt, auch nicht bei einem Topf im Minus', () => {
  const t = topf('t', { startschuld: CHF(5000), startschuldner: KONTO });
  const daten = { topf: t, ist: OHNE_IST, bewegungen: [bewegung('t', '2026-12', 'auszahlung', 1000)] };
  const zurueck = bewegung('t', '2026-12', 'ausgleich', 1000, KONTO);
  assert.equal(zuWenigImTopf(daten, zurueck, '2026-12'), null);
});

test('Kriterium 12: ohne die Rückzahlung steigen Stand von Auto und Schuld wieder', () => {
  const autoIst = istMap([['2027-01', 15000]]);
  const zurueck = bewegung('rechtsschutz', '2027-01', 'ausgleich', 15000, AN_AUTO);
  const nachher = [BREMSEN]; // die Rückzahlung ist gelöscht
  assert.deepEqual(standEnde(AUTO, autoIst, bewegungenFuerTopf('auto', [BREMSEN, zurueck]), '2027-01'), CHF(0));
  assert.deepEqual(standEnde(AUTO, autoIst, bewegungenFuerTopf('auto', nachher), '2027-01'), CHF(15000));
  assert.deepEqual(schuldVon(RECHTSSCHUTZ, nachher, AN_AUTO), CHF(20000));
});

test('Schuld je Schuldner: Startschuld zuerst, gleiche Schuldner zusammen, Rechnungen zählen nicht', () => {
  const t = topf('t', { startschuld: CHF(30000), startschuldText: 'Ersatzteile', startschuldner: VELO_REPARATUR });
  const bewegungen = [
    bewegung('t', '2026-12', 'entnahme', 5000, ALEX),
    bewegung('t', '2026-12', 'auszahlung', 9900),
    bewegung('t', '2027-01', 'ausgleich', 10000, { art: 'sonstiges', id: null, text: '  velo-reparatur ' }),
    bewegung('t', '2027-01', 'entnahme', 2000, KONTO),
    bewegung('t', '2027-02', 'ausgleich', 5000, ALEX),
  ];
  assert.deepEqual(schuldJeSchuldner(t, bewegungen), [
    { schuldner: VELO_REPARATUR, betrag: CHF(20000) },
    { schuldner: ALEX, betrag: CHF(0) },
    { schuldner: KONTO, betrag: CHF(2000) },
  ]);
  assert.deepEqual(offeneSchulden(t, bewegungen), [
    { schuldner: VELO_REPARATUR, betrag: CHF(20000) },
    { schuldner: KONTO, betrag: CHF(2000) },
  ]);
  // Die Summe über alle Schuldner ist die interne Schuld (wie Spec 006).
  assert.deepEqual(interneSchuld(t, bewegungen), CHF(22000));
  assert.deepEqual(schuldVon(t, bewegungen, ALEX), CHF(0));
  assert.deepEqual(schuldVon(t, bewegungen, AN_AUTO), CHF(0));
});

test('Schuld je Schuldner: wird negativ, wenn eine Entnahme fehlt (für die Löschprüfung)', () => {
  const t = topf('t');
  const ohneEntnahme = [bewegung('t', '2026-12', 'ausgleich', 3000, ALEX)];
  assert.deepEqual(schuldJeSchuldner(t, ohneEntnahme), [{ schuldner: ALEX, betrag: CHF(-3000) }]);
  assert.deepEqual(offeneSchulden(t, ohneEntnahme), []);
});

test('Ohne Startschuld zählt auch kein Startschuldner', () => {
  const t = topf('t', { startschuldner: ALEX });
  assert.deepEqual(schuldJeSchuldner(t, []), []);
});

test('bewegungenFuerTopf: eigene und Rückzahlungen, keine fremden Bewegungen', () => {
  const eigene = bewegung('auto', '2026-12', 'auszahlung', 1000);
  const zurueck = bewegung('rechtsschutz', '2026-12', 'ausgleich', 1000, AN_AUTO);
  const fremdeEntnahme = bewegung('rechtsschutz', '2026-12', 'entnahme', 1000, AN_AUTO);
  const fremderAusgleich = bewegung('kaution', '2026-12', 'ausgleich', 1000, KONTO);
  const alle = [eigene, zurueck, fremdeEntnahme, fremderAusgleich];
  assert.deepEqual(bewegungenFuerTopf('auto', alle), [eigene, zurueck]);
});

test('Stand: eine Bewegung, die den Topf nicht betrifft, bricht laut ab', () => {
  const fremd = bewegung('kaution', '2026-12', 'entnahme', 1000, KONTO);
  assert.throws(() => standVerlauf(AUTO, OHNE_IST, [fremd], '2026-12'), RangeError);
});

test('Schuldner-Schlüssel: gleiche Schuldner erkennen, ungültige laut ablehnen', () => {
  assert.equal(schuldnerSchluessel(AN_AUTO), 'topf:auto');
  assert.equal(schuldnerSchluessel(ALEX), 'person:alex');
  assert.equal(schuldnerSchluessel(KONTO), 'konto');
  assert.equal(schuldnerSchluessel(VELO_REPARATUR), 'sonstiges:velo-reparatur');
  assert.ok(gleicherSchuldner(VELO_REPARATUR, { art: 'sonstiges', id: null, text: ' VELO-REPARATUR ' }));
  assert.ok(!gleicherSchuldner(ALEX, { art: 'topf', id: 'alex', text: '' }));
  for (const ungueltig of [
    null,
    undefined,
    { art: 'bank', id: null, text: '' },
    { art: 'topf', id: '', text: '' },
    { art: 'person', id: null, text: '' },
    { art: 'sonstiges', id: null, text: '   ' },
  ]) {
    assert.throws(() => schuldnerSchluessel(ungueltig), TypeError);
  }
  // Eine Entnahme ohne Schuldner ist ein Programmfehler.
  assert.throws(() => schuldJeSchuldner(AUTO, [bewegung('auto', '2026-12', 'entnahme', 100)]), TypeError);
});

test('verfuegbarAb: tiefster Stand ab dem Monat, passt zur Sperre', () => {
  // Gleiche Lage wie oben: Dezember CHF 300.00, Januar +50.00, Februar −300.00.
  const strom = topf('strom', { startbetrag: CHF(30000) });
  const daten = {
    topf: strom,
    ist: istMap([['2027-01', 5000]]),
    bewegungen: [bewegung('strom', '2027-02', 'auszahlung', 30000)],
  };
  assert.deepEqual(verfuegbarAb(daten, '2026-12', '2026-12'), CHF(5000));
  assert.deepEqual(verfuegbarAb(daten, '2027-03', '2026-12'), CHF(5000));
  // Vor dem Start gibt es den Topf noch nicht: nichts verfügbar.
  assert.deepEqual(verfuegbarAb(daten, '2026-01', '2026-12'), CHF(0));
  // Genau der verfügbare Betrag geht, ein Rappen mehr nicht.
  const genau = bewegung('strom', '2026-12', 'entnahme', 5000, KONTO);
  const mehr = bewegung('strom', '2026-12', 'entnahme', 5001, KONTO);
  assert.equal(zuWenigImTopf(daten, genau, '2026-12'), null);
  assert.notEqual(zuWenigImTopf(daten, mehr, '2026-12'), null);
  // Ohne Bewegungen ist es der heutige Stand.
  assert.deepEqual(verfuegbarAb({ ...daten, ist: OHNE_IST, bewegungen: [] }, '2026-12', '2026-12'), CHF(30000));
});

// Spec 006b, Teil 4: Seite «Interne Schulden» (Kriterium 1, Abschnitt «Seite «Interne Schulden»»).
test('Interne Schulden (Kriterium 1): nach Schuldner über alle Töpfe, mit Summe', () => {
  const kaution = topf('kaution', { startschuld: CHF(5000), startschuldText: 'Bremsen', startschuldner: AN_AUTO });
  const notgroschen = topf('notgroschen');
  const eintraege = [
    { topf: kaution, bewegungen: [bewegung('kaution', '2026-12', 'entnahme', 2000, KONTO)] },
    {
      topf: notgroschen,
      bewegungen: [
        bewegung('notgroschen', '2026-12', 'entnahme', 3000, ALEX),
        bewegung('notgroschen', '2026-12', 'ausgleich', 3000, ALEX),
        bewegung('notgroschen', '2026-12', 'entnahme', 1000, { art: 'sonstiges', id: null, text: 'Velo-Reparatur ' }),
        bewegung('notgroschen', '2027-01', 'entnahme', 500, VELO_REPARATUR),
      ],
    },
    { topf: RECHTSSCHUTZ, bewegungen: [BREMSEN] },
  ];
  const gruppen = schuldenNachSchuldner(eintraege);
  // Alex hat alles zurückgezahlt und fehlt. «Sonstiges» mit gleichem Text
  // ist derselbe Schuldner. Reihenfolge: wie zuerst vorgekommen.
  assert.deepEqual(
    gruppen.map((g) => [schuldnerSchluessel(g.schuldner), g.summe.rappen, g.an.map((a) => [a.topf.id, a.betrag.rappen])]),
    [
      ['topf:auto', 25000, [['kaution', 5000], ['rechtsschutz', 20000]]],
      ['konto', 2000, [['kaution', 2000]]],
      ['sonstiges:velo-reparatur', 1500, [['notgroschen', 1500]]],
    ],
  );
  // Die Summe aller Gruppen ist die gesamte interne Schuld.
  const summe = gruppen.reduce((s, g) => s + g.summe.rappen, 0);
  assert.equal(summe, interneSchuldGesamt(eintraege).rappen);
});

test('Schulden nach Schuldner: ohne offene Schulden eine leere Liste', () => {
  assert.deepEqual(schuldenNachSchuldner([]), []);
  assert.deepEqual(schuldenNachSchuldner([{ topf: AUTO, bewegungen: [] }]), []);
});

test('Löschsperre: Gläubiger, Schuldner-Topf und Person sind in offener Schuld (Spec 006b, «Löschen»)', () => {
  const kaution = topf('kaution');
  const eintraege = [
    { topf: AUTO, bewegungen: [] },
    {
      topf: kaution,
      bewegungen: [
        bewegung('kaution', '2026-12', 'entnahme', 5000, AN_AUTO),
        bewegung('kaution', '2026-12', 'entnahme', 2000, ALEX),
      ],
    },
    { topf: topf('leer'), bewegungen: [] },
  ];
  // Kaution ist Gläubiger, Auto schuldet, Alex schuldet.
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'kaution' }, eintraege), true);
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'auto' }, eintraege), true);
  assert.equal(inOffenerSchuld({ art: 'person', id: 'alex' }, eintraege), true);
  // Ohne Beteiligung: frei.
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'leer' }, eintraege), false);
  assert.equal(inOffenerSchuld({ art: 'person', id: 'sam' }, eintraege), false);
  // Eine Person mit gleicher ID wie ein Topf zählt nicht als dieser Topf.
  assert.equal(inOffenerSchuld({ art: 'person', id: 'auto' }, eintraege), false);
});

test('Löschsperre: ganz zurückgezahlt ist frei, eine Startschuld zählt', () => {
  const kaution = topf('kaution');
  const zurueck = [
    { topf: AUTO, bewegungen: [] },
    {
      topf: kaution,
      bewegungen: [
        bewegung('kaution', '2026-12', 'entnahme', 5000, AN_AUTO),
        bewegung('kaution', '2027-01', 'ausgleich', 5000, AN_AUTO),
      ],
    },
  ];
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'kaution' }, zurueck), false);
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'auto' }, zurueck), false);

  const mitStart = [
    { topf: topf('velo', { startschuld: CHF(10000), startschuldner: ALEX, startschuldText: 'Brille' }), bewegungen: [] },
  ];
  assert.equal(inOffenerSchuld({ art: 'topf', id: 'velo' }, mitStart), true);
  assert.equal(inOffenerSchuld({ art: 'person', id: 'alex' }, mitStart), true);
});

// Spec 006b, Teil 5a: Detailseite, «Dieser Topf schuldet» (Kriterium 2).
test('Wem ein Topf schuldet: nur offene Schulden bei anderen Töpfen (Kriterium 2)', () => {
  const kaution = topf('kaution');
  const notgroschen = topf('notgroschen');
  const eintraege = [
    { topf: AUTO, bewegungen: [] },
    {
      topf: kaution,
      bewegungen: [
        // Ganz zurückgezahlt: fehlt.
        bewegung('kaution', '2026-12', 'entnahme', 3000, AN_AUTO),
        bewegung('kaution', '2026-12', 'ausgleich', 3000, AN_AUTO),
      ],
    },
    // Eine Person mit gleicher ID wie der Topf zählt nicht.
    { topf: notgroschen, bewegungen: [bewegung('notgroschen', '2026-12', 'entnahme', 1000, { art: 'person', id: 'auto', text: '' })] },
    { topf: RECHTSSCHUTZ, bewegungen: [BREMSEN] },
  ];
  assert.deepEqual(
    schuldetAn('auto', eintraege).map(({ topf: t, betrag }) => [t.id, betrag.rappen]),
    [['rechtsschutz', 20000]],
  );
  // Bei zwei Gläubigern beide, in der gelieferten Reihenfolge.
  eintraege[1].bewegungen.push(bewegung('kaution', '2027-01', 'entnahme', 500, AN_AUTO));
  assert.deepEqual(
    schuldetAn('auto', eintraege).map(({ topf: t, betrag }) => [t.id, betrag.rappen]),
    [['kaution', 500], ['rechtsschutz', 20000]],
  );
  assert.deepEqual(schuldetAn('kaution', eintraege), []);
  assert.deepEqual(schuldetAn('auto', []), []);
});
