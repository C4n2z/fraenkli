// Tests für src/toepfe-eingaben.js (Spec 006, Teil 1b): Eingaben für Töpfe
// und Bewegungen prüfen. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  waehlbarePosten,
  topfEingabePruefen,
  neuerTopf,
  topfAendern,
  bewegungEingabePruefen,
  neueBewegung,
  bewegungLoeschbar,
  schuldnerLesen,
  sperrePruefen,
} = require('../src/toepfe-eingaben');
const { topfArt } = require('../src/toepfe');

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

const rechtsschutz = {
  id: 'p-rs',
  name: 'Rechtsschutz',
  sollStaende: [stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
};
const kaution = { id: 'p-ka', name: 'Kaution', sollStaende: [stand('2026-12', 1000)] };
const lebensmittel = {
  id: 'p-le',
  name: 'Lebensmittel',
  sollStaende: [stand('2026-12', null, { betrag: null, rest: true })],
};

// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
function topf({ postenId = 'p-ka', ...felder } = {}) {
  const t = {
    id: 't-ka',
    name: 'Kaution',
    startMonat: '2026-12',
    startbetrag: CHF(100000),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldner: null,
    startschuldText: '',
    ...felder,
  };
  return { ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] };
}

const KONTO = { art: 'konto', id: null, text: '' };

// Entnahmen und Ausgleiche haben einen Schuldner (Spec 006b), ohne Angabe
// das gemeinsame Konto.
function bewegung(id, monat, art, rappen, text = '', schuldner = art === 'auszahlung' ? null : KONTO) {
  return { id, topfId: 't-ka', monat, art, betrag: CHF(rappen), text, schuldner };
}
const AUTO = { art: 'topf', id: 't-au', text: '' };
const ALEX = { art: 'person', id: 'p-alex', text: '' };
const NAMEN = { toepfe: [{ id: 't-au', name: 'Auto' }], personen: [{ id: 'p-alex', name: 'Alex' }] };

const TOPF_EINGABE = {
  name: 'Kaution',
  postenId: 'p-ka',
  startMonat: '2026-12',
  startbetrag: "1'000.00",
  zielbetrag: '',
  startschuld: '',
  startschuldText: '',
};

test('waehlbarePosten: nur Posten ohne Topf und ohne Restposten (Kriterium 15)', () => {
  const alle = [kaution, lebensmittel, rechtsschutz];
  assert.deepEqual(waehlbarePosten(alle, []).map((p) => p.id), ['p-ka', 'p-rs']);
  assert.deepEqual(waehlbarePosten(alle, [topf()]).map((p) => p.id), ['p-rs']);
});

test('Neuer Topf mit gültigen Eingaben: Werte und angelegter Topf', () => {
  const { werte, fehler } = topfEingabePruefen(TOPF_EINGABE, { waehlbar: [kaution] });
  assert.deepEqual(fehler, {});
  const neu = neuerTopf(werte);
  assert.equal(typeof neu.id, 'string');
  assert.deepEqual({ ...neu, id: 't-ka' }, topf());
});

test('Startbetrag CHF 0.00 ist erlaubt, leer nicht', () => {
  const null0 = topfEingabePruefen({ ...TOPF_EINGABE, startbetrag: '0' }, { waehlbar: [kaution] });
  assert.deepEqual(null0.fehler, {});
  assert.deepEqual(null0.werte.startbetrag, CHF(0));

  const leer = topfEingabePruefen({ ...TOPF_EINGABE, startbetrag: ' ' }, { waehlbar: [kaution] });
  assert.equal(leer.fehler.startbetrag, 'Bitte einen Betrag eingeben.');
});

test('Name: Pflicht, höchstens 30 Zeichen, nicht doppelt (ohne Gross-/Kleinschreibung)', () => {
  const pruefen = (name, optionen = {}) =>
    topfEingabePruefen({ ...TOPF_EINGABE, name }, { waehlbar: [kaution], ...optionen }).fehler.name;
  assert.equal(pruefen('  '), 'Bitte einen Namen eingeben.');
  assert.equal(pruefen('x'.repeat(31)), 'Bitte höchstens 30 Zeichen eingeben.');
  assert.equal(pruefen('x'.repeat(30)), undefined);
  assert.equal(
    pruefen('KAUTION', { andere: [topf()] }),
    'Bitte einen anderen Namen wählen: «Kaution» gibt es schon.',
  );
  // Beim Ändern zählt der Topf selbst nicht als doppelt.
  assert.equal(pruefen('KAUTION', { andere: [topf()], topf: topf() }), undefined);
});

// Spec 008, Teil 5a: Häkchen statt Auswahlliste. Ein Posten, der nicht
// angeboten wird, macht die ganze Auswahl ungültig (Kriterien 3 und 14).
test('Posten: nur aus der Auswahl; Restposten und Posten mit Topf werden abgelehnt', () => {
  const keiner = 'Bitte mindestens einen Budgetposten wählen.';
  const nichtWaehlbar =
    'Ein gewählter Posten lässt sich nicht nehmen: Er hat schon einen Topf oder bekommt den Rest. Bitte die Auswahl prüfen.';
  const mit = (postenId) =>
    topfEingabePruefen(
      { ...TOPF_EINGABE, postenId },
      { waehlbar: waehlbarePosten([kaution, rechtsschutz, lebensmittel], [topf()]) },
    );
  assert.equal(mit('p-le').fehler.postenId, nichtWaehlbar, 'Restposten');
  assert.equal(mit('p-ka').fehler.postenId, nichtWaehlbar, 'hat schon einen Topf');
  assert.equal(mit('p-unbekannt').fehler.postenId, nichtWaehlbar, 'unbekannt');
  assert.equal(mit(undefined).fehler.postenId, keiner);
  assert.equal(mit('').fehler.postenId, keiner);
  assert.equal(mit([]).fehler.postenId, keiner);
  assert.equal(mit(['p-ka', 'p-ka']).fehler.postenId, nichtWaehlbar, 'Feld doppelt geschickt');
  // Ein gültiger und ein ungültiger: abgelehnt, der gültige bleibt gewählt.
  const gemischt = mit(['p-rs', 'p-ka']);
  assert.equal(gemischt.fehler.postenId, nichtWaehlbar);
  assert.deepEqual(gemischt.werte.postenIds, ['p-rs']);
});

test('Posten: ein Häkchen als Text, mehrere als Liste, doppelte zählen einmal', () => {
  const waehlbar = [kaution, rechtsschutz];
  const mit = (postenId) => topfEingabePruefen({ ...TOPF_EINGABE, postenId }, { waehlbar });
  assert.deepEqual(mit('p-rs').fehler, {});
  assert.deepEqual(mit('p-rs').werte.postenIds, ['p-rs']);
  // Reihenfolge wie die Auswahl (alphabetisch), nicht wie geschickt.
  const zwei = mit(['p-rs', 'p-ka', 'p-rs']);
  assert.deepEqual(zwei.fehler, {});
  assert.deepEqual(zwei.werte.postenIds, ['p-ka', 'p-rs']);
});

test('Neuer Topf mit mehreren Posten: alle gehören ab dem Start dazu (Spec 008)', () => {
  const { werte, fehler } = topfEingabePruefen(
    { ...TOPF_EINGABE, postenId: ['p-ka', 'p-rs'], startMonat: '2027-01' },
    { waehlbar: [kaution, rechtsschutz] },
  );
  assert.deepEqual(fehler, {});
  assert.deepEqual(neuerTopf(werte).zugehoerigkeiten, [
    { postenId: 'p-ka', abMonat: '2027-01', bisMonat: null },
    { postenId: 'p-rs', abMonat: '2027-01', bisMonat: null },
  ]);
});

test('Topf bearbeiten: Posten lässt sich nicht ändern (Kriterium 8)', () => {
  const { werte, fehler } = topfEingabePruefen(
    { ...TOPF_EINGABE, postenId: 'p-rs', name: 'Kaution neu' },
    { andere: [topf()], topf: topf() },
  );
  assert.deepEqual(fehler, {});
  const geaendert = topfAendern(topf(), werte);
  assert.equal(geaendert.id, 't-ka');
  assert.deepEqual(geaendert.zugehoerigkeiten, [{ postenId: 'p-ka', abMonat: '2026-12', bisMonat: null }]);
  assert.equal(geaendert.name, 'Kaution neu');
});

test('Topf bearbeiten: Startmonat hinter eine Bewegung → Meldung (Kriterium 8)', () => {
  const bewegungen = [bewegung('b1', '2027-01', 'auszahlung', 5000)];
  const pruefen = (startMonat) =>
    topfEingabePruefen({ ...TOPF_EINGABE, startMonat }, { andere: [topf()], topf: topf(), bewegungen })
      .fehler.startMonat;
  assert.equal(pruefen('2027-02'), 'Es gibt schon eine Bewegung im Januar 2027.');
  assert.equal(pruefen('2027-01'), undefined, 'gleicher Monat ist erlaubt');
  assert.equal(pruefen('2027-13'), 'Bitte einen gültigen Monat wählen.');
});

test('Zielbetrag: leer heisst kein Sparziel; entfernen macht den Topf zur Reserve (Kriterium 8)', () => {
  const sparziel = topf({ zielbetrag: CHF(300000) });
  assert.equal(topfArt(sparziel, [kaution], '2026-12'), 'sparziel');

  const { werte, fehler } = topfEingabePruefen(TOPF_EINGABE, { andere: [sparziel], topf: sparziel });
  assert.deepEqual(fehler, {});
  assert.equal(werte.zielbetrag, null);
  assert.equal(topfArt(topfAendern(sparziel, werte), [kaution], '2026-12'), 'reserve');

  const mitZiel = topfEingabePruefen({ ...TOPF_EINGABE, zielbetrag: "3'000" }, { waehlbar: [kaution] });
  assert.deepEqual(mitZiel.werte.zielbetrag, CHF(300000));

  // Ein Ziel von 0 ist kein Sparziel (sonst würde der Fortschritt durch 0 teilen).
  const null0 = topfEingabePruefen({ ...TOPF_EINGABE, zielbetrag: '0' }, { waehlbar: [kaution] });
  assert.equal(null0.fehler.zielbetrag, 'Bitte einen Betrag grösser als 0 eingeben.');
});

test('Schon offene Schuld: Vorgabe CHF 0.00, mit Betrag ist die Begründung Pflicht (Kriterium 13)', () => {
  const ohne = topfEingabePruefen(TOPF_EINGABE, { waehlbar: [kaution] });
  assert.deepEqual(ohne.werte.startschuld, CHF(0));
  assert.equal(ohne.werte.startschuldText, '');

  const pruefen = (startschuldText) =>
    topfEingabePruefen({ ...TOPF_EINGABE, startschuld: '300', startschuldner: 'konto', startschuldText }, { waehlbar: [kaution] });
  assert.equal(pruefen('').fehler.startschuldText, 'Bitte eintragen, wofür das Geld genommen wurde.');
  assert.equal(pruefen('ab').fehler.startschuldText, 'Bitte mindestens 3 Zeichen eingeben.');
  assert.equal(pruefen('x'.repeat(201)).fehler.startschuldText, 'Bitte höchstens 200 Zeichen eingeben.');

  const gut = pruefen('  Möbel vorgestreckt ');
  assert.deepEqual(gut.fehler, {});
  assert.deepEqual(gut.werte.startschuld, CHF(30000));
  assert.equal(gut.werte.startschuldText, 'Möbel vorgestreckt');
  assert.deepEqual(gut.werte.startschuldner, KONTO);

  // Ohne Schuld wird ein mitgeschickter Text nicht gespeichert.
  const nurText = topfEingabePruefen({ ...TOPF_EINGABE, startschuldText: 'egal' }, { waehlbar: [kaution] });
  assert.deepEqual(nurText.fehler, {});
  assert.equal(nurText.werte.startschuldText, '');

  assert.equal(
    topfEingabePruefen({ ...TOPF_EINGABE, startschuld: '-5' }, { waehlbar: [kaution] }).fehler.startschuld,
    'Bitte einen Betrag ohne Minuszeichen eingeben.',
  );
});

test('Schon offene Schuld: Wer schuldet es zurück? ist Pflicht (Spec 006b, Kriterium 13)', () => {
  const auto = { ...topf({ id: 't-au', name: 'Auto' }) };
  const alex = { id: 'pe-alex', name: 'Alex' };
  const optionen = { waehlbar: [kaution], andere: [auto], personen: [alex] };
  const pruefen = (startschuldner, startschuldnerText = '') =>
    topfEingabePruefen(
      { ...TOPF_EINGABE, name: 'Rücklagen', startschuld: '300', startschuldner, startschuldnerText, startschuldText: 'Bremsen' },
      optionen,
    );

  // Ohne Auswahl, unbekannt oder unsinnig: Meldung am Feld.
  for (const wert of [undefined, '', 'topf:t-unbekannt', 'person:pe-unbekannt', 'egal']) {
    const r = pruefen(wert);
    assert.equal(r.fehler.startschuldner, 'Bitte wählen, wer es zurückschuldet.');
    assert.equal(r.werte.startschuldner, null);
  }

  // Beim Anlegen sind alle Töpfe wählbar, dazu Personen, Konto und Sonstiges.
  assert.deepEqual(pruefen('topf:t-au').werte.startschuldner, { art: 'topf', id: 't-au', text: '' });
  assert.deepEqual(pruefen('person:pe-alex').werte.startschuldner, { art: 'person', id: 'pe-alex', text: '' });
  assert.deepEqual(pruefen('konto').fehler, {});

  // «Sonstiges» braucht einen Text mit 3 bis 50 Zeichen.
  assert.equal(pruefen('sonstiges').fehler.startschuldnerText, 'Bitte eintragen, wer es zurückschuldet.');
  assert.equal(pruefen('sonstiges', 'ab').fehler.startschuldnerText, 'Bitte mindestens 3 Zeichen eingeben.');
  assert.equal(pruefen('sonstiges', 'x'.repeat(51)).fehler.startschuldnerText, 'Bitte höchstens 50 Zeichen eingeben.');
  assert.deepEqual(pruefen('sonstiges', ' Velo-Reparatur ').werte.startschuldner, {
    art: 'sonstiges',
    id: null,
    text: 'Velo-Reparatur',
  });
  // Ein Text bei anderer Auswahl zählt nicht.
  assert.deepEqual(pruefen('konto', 'egal').werte.startschuldner, KONTO);

  // Ohne Schuld wird eine Auswahl nicht gespeichert, ohne Meldung.
  const ohne = topfEingabePruefen({ ...TOPF_EINGABE, startschuldner: 'konto' }, optionen);
  assert.deepEqual(ohne.fehler, {});
  assert.equal(ohne.werte.startschuldner, null);
  assert.equal(neuerTopf(ohne.werte).startschuldner, null);
});

test('Topf bearbeiten: Der Topf ist nicht sein eigener Schuldner (Kriterium 9)', () => {
  const kautionTopf = topf();
  const auto = topf({ id: 't-au', name: 'Auto' });
  const pruefen = (startschuldner) =>
    topfEingabePruefen(
      { ...TOPF_EINGABE, startschuld: '300', startschuldner, startschuldText: 'Bremsen' },
      { andere: [kautionTopf, auto], topf: kautionTopf },
    );
  assert.equal(pruefen('topf:t-ka').fehler.startschuldner, 'Bitte wählen, wer es zurückschuldet.');
  const gut = pruefen('topf:t-au');
  assert.deepEqual(gut.fehler, {});
  assert.deepEqual(topfAendern(kautionTopf, gut.werte).startschuldner, { art: 'topf', id: 't-au', text: '' });
});

test('Topf bearbeiten: Die Schuld darf nicht negativ werden', () => {
  const mitSchuld = topf({ startschuld: CHF(30000), startschuldner: KONTO, startschuldText: 'Möbel vorgestreckt' });
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 5000, 'Velo'),
    bewegung('b2', '2027-05', 'ausgleich', 15000),
  ];
  const pruefen = (startschuld) =>
    topfEingabePruefen(
      { ...TOPF_EINGABE, startschuld, startschuldner: 'konto', startschuldText: 'Möbel vorgestreckt' },
      { andere: [mitSchuld], topf: mitSchuld, bewegungen },
    ).fehler.startschuld;
  // Ausgleich 150 − Entnahme 50: Von der Startschuld sind 100 zurückgezahlt.
  assert.equal(pruefen('99.99'), 'So wäre die Schuld von Gemeinsames Konto negativ: Es sind schon CHF\u00a0100.00 zurückgezahlt.');
  assert.equal(pruefen('100'), undefined);
});

test('Topf bearbeiten: Die Schuld wird je Schuldner geprüft (Spec 006b)', () => {
  // Startschuld CHF 100.00 bei Auto, Auto hat sie zurückgezahlt. Dazu eine
  // offene Entnahme an Alex über CHF 200.00: Insgesamt bliebe die Schuld
  // positiv, aber für Auto wäre sie negativ, wenn der Schuldner wechselt.
  const auto = topf({ id: 't-au', name: 'Auto', postenId: 'p-au' });
  const mitSchuld = topf({ startschuld: CHF(10000), startschuldner: AUTO, startschuldText: 'Bremsen' });
  const bewegungen = [
    bewegung('b1', '2027-04', 'ausgleich', 10000, '', AUTO),
    bewegung('b2', '2027-04', 'entnahme', 20000, 'Velo', ALEX),
  ];
  const pruefen = (startschuldner) =>
    topfEingabePruefen(
      { ...TOPF_EINGABE, startschuld: '100', startschuldner, startschuldText: 'Bremsen' },
      { andere: [mitSchuld, auto], personen: NAMEN.personen, topf: mitSchuld, bewegungen },
    ).fehler.startschuld;
  assert.equal(pruefen('topf:t-au'), undefined);
  assert.equal(pruefen('person:p-alex'), 'So wäre die Schuld von Auto negativ: Es sind schon CHF 100.00 zurückgezahlt.');
});

test('Bewegung: gültige Entnahme mit Schuldner wird angelegt (Kriterium 9)', () => {
  const { werte, fehler } = bewegungEingabePruefen(
    'entnahme',
    { monat: '2027-04', betrag: '200', text: ' Waschmaschine repariert ', schuldner: 'konto' },
    { topf: topf() },
  );
  assert.deepEqual(fehler, {});
  const neu = neueBewegung('t-ka', werte);
  assert.equal(typeof neu.id, 'string');
  assert.deepEqual(
    { ...neu, id: 'b1' },
    { ...bewegung('b1', '2027-04', 'entnahme', 20000, 'Waschmaschine repariert'), schuldner: KONTO },
  );
});

test('Bewegung: Auszahlung hat keinen Schuldner, auch wenn einer mitkommt', () => {
  const { werte, fehler } = bewegungEingabePruefen(
    'auszahlung',
    { monat: '2027-04', betrag: '1', schuldner: 'konto' },
    { topf: topf() },
  );
  assert.deepEqual(fehler, {});
  assert.equal(neueBewegung('t-ka', werte).schuldner, null);
});

test('Zurückzahlen: nur ein Schuldner mit offener Schuld, gespeichert wie bei der Schuld (Kriterium 10)', () => {
  const mitSchuld = topf({ startschuld: CHF(5000), startschuldner: KONTO, startschuldText: 'Möbel' });
  const sonstiges = { art: 'sonstiges', id: null, text: 'Vereinskasse' };
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 20000, 'Bremsen', AUTO),
    bewegung('b2', '2027-04', 'entnahme', 3000, 'Ausflug', sonstiges),
    bewegung('b3', '2027-04', 'entnahme', 1000, 'Kino', ALEX),
    bewegung('b4', '2027-04', 'ausgleich', 1000, '', ALEX),
  ];
  const pruefen = (schuldner, betrag = '10') =>
    bewegungEingabePruefen(
      'ausgleich',
      { monat: '2027-05', betrag, schuldner },
      { topf: mitSchuld, bewegungen, ...NAMEN },
    );
  const auto = pruefen('topf:t-au');
  assert.deepEqual(auto.fehler, {});
  assert.deepEqual(neueBewegung('t-ka', auto.werte).schuldner, AUTO);
  assert.deepEqual(pruefen('konto').werte.schuldner, KONTO);
  // «Sonstiges» kommt über den Schlüssel, ohne Gross-/Kleinschreibung.
  assert.deepEqual(pruefen('sonstiges:vereinskasse').werte.schuldner, sonstiges);
  // Alex hat alles zurückgezahlt, der Topf selbst schuldet nie; Unbekanntes
  // oder eine Liste gilt als nicht gewählt.
  for (const auswahl of ['person:p-alex', 'topf:t-ka', 'topf:gibt-es-nicht', 'sonstiges', '', undefined, ['konto']]) {
    assert.equal(pruefen(auswahl).fehler.schuldner, 'Bitte wählen, wer zurückzahlt.', String(auswahl));
    assert.equal(pruefen(auswahl).werte.schuldner, null, String(auswahl));
  }
});

test('schuldnerLesen: Topf, Person, Konto, Sonstiges; eigener Topf und Unbekanntes nicht (Kriterium 9)', () => {
  const kontext = { topf: topf(), toepfe: [topf(), { id: 't-auto', name: 'Auto' }], personen: [{ id: 'p-alex', name: 'Alex' }] };
  const lesen = (auswahl, text) => schuldnerLesen(auswahl, text, kontext);
  assert.deepEqual(lesen('topf:t-auto', 'egal'), { schuldner: { art: 'topf', id: 't-auto', text: '' }, fehler: {} });
  assert.deepEqual(lesen('person:p-alex'), { schuldner: { art: 'person', id: 'p-alex', text: '' }, fehler: {} });
  assert.deepEqual(lesen('konto'), { schuldner: KONTO, fehler: {} });
  assert.deepEqual(lesen('sonstiges', '  Velo-Reparatur '), {
    schuldner: { art: 'sonstiges', id: null, text: 'Velo-Reparatur' },
    fehler: {},
  });
  const nicht = { schuldner: null, fehler: { schuldner: 'Bitte wählen, wer es zurückschuldet.' } };
  for (const auswahl of [undefined, '', ['konto', 'konto'], 'topf:t-ka', 'topf:gibt-es-nicht', 'person:', 'topf', 'nachbar']) {
    assert.deepEqual(lesen(auswahl), nicht, String(auswahl));
  }
  assert.deepEqual(lesen('sonstiges', ' '), { schuldner: null, fehler: { schuldnerText: 'Bitte eintragen, wer es zurückschuldet.' } });
  assert.equal(lesen('sonstiges', 'ab').fehler.schuldnerText, 'Bitte mindestens 3 Zeichen eingeben.');
  assert.equal(lesen('sonstiges', 'x'.repeat(51)).fehler.schuldnerText, 'Bitte höchstens 50 Zeichen eingeben.');
  assert.deepEqual(lesen('sonstiges', 'x'.repeat(50)).fehler, {});
});

test('sperrePruefen: Meldung mit Monat, wenn es nicht reicht (Kriterium 7)', () => {
  const daten = { topf: topf(), ist: new Map(), bewegungen: [] };
  const werte = (art, rappen, monat = '2027-04') => ({ art, monat, betrag: CHF(rappen) });
  assert.equal(sperrePruefen(werte('auszahlung', 100000), daten, '2027-04'), null);
  assert.deepEqual(sperrePruefen(werte('entnahme', 100001), daten, '2027-04'), {
    monat: '2027-04',
    meldung: "Im Topf Kaution liegen Ende April 2027 nur CHF\u00a01'000.00. Fehlt ein Ist?",
  });
  // Ein Ausgleich legt Geld hinein: nie gesperrt.
  assert.equal(sperrePruefen(werte('ausgleich', 999999), daten, '2027-04'), null);
});

test('sperrePruefen: Topf schon im Minus → Meldung nennt CHF 0.00 wie die Hilfe', () => {
  // Eine Rechnung über CHF 1'200.00 ist schon erfasst, der Stand Ende April
  // 2027 wäre CHF -200.00 (zum Beispiel nach einem gelöschten Ist).
  const alt = { id: 'b-alt', topfId: 't-ka', monat: '2027-04', art: 'auszahlung', betrag: CHF(120000), text: '', schuldner: null };
  const daten = { topf: topf(), ist: new Map(), bewegungen: [alt] };
  const sperre = sperrePruefen({ art: 'auszahlung', monat: '2027-04', betrag: CHF(1000) }, daten, '2027-04');
  assert.equal(sperre.meldung, 'Im Topf Kaution liegen Ende April 2027 nur CHF 0.00. Fehlt ein Ist?');
});

test('Bewegung: Entnahme ohne Begründung oder mit 2 Zeichen → Meldung am Feld (Kriterium 10)', () => {
  const pruefen = (text) =>
    bewegungEingabePruefen('entnahme', { monat: '2027-04', betrag: '200', text }, { topf: topf() }).fehler.text;
  assert.equal(pruefen(''), 'Bitte eintragen, wofür ihr das Geld gebraucht habt.');
  assert.equal(pruefen(undefined), 'Bitte eintragen, wofür ihr das Geld gebraucht habt.');
  assert.equal(pruefen('ab'), 'Bitte mindestens 3 Zeichen eingeben.');
  assert.equal(pruefen('x'.repeat(201)), 'Bitte höchstens 200 Zeichen eingeben.');
  assert.equal(pruefen('abc'), undefined);
});

test('Bewegung: Notiz bei Auszahlung und Ausgleich ist freiwillig, höchstens 200 Zeichen', () => {
  const pruefen = (text) =>
    bewegungEingabePruefen('auszahlung', { monat: '2027-03', betrag: '240', text }, { topf: topf() }).fehler.text;
  assert.equal(pruefen(''), undefined);
  assert.equal(pruefen('ab'), undefined);
  assert.equal(pruefen('x'.repeat(201)), 'Bitte höchstens 200 Zeichen eingeben.');
});

test('Bewegung: Betrag grösser als 0, höchstens CHF 1\'000\'000.00; Monat ab Start', () => {
  const pruefen = (eingabe) =>
    bewegungEingabePruefen('auszahlung', { monat: '2027-03', betrag: '240', ...eingabe }, { topf: topf() }).fehler;
  assert.equal(pruefen({ betrag: '0' }).betrag, 'Bitte einen Betrag grösser als 0 eingeben.');
  assert.equal(pruefen({ betrag: '1000000.01' }).betrag, "Bitte höchstens CHF\u00a01'000'000.00 eingeben.");
  assert.equal(pruefen({ monat: '2026-11' }).monat, 'Bitte einen Monat ab Dezember 2026 wählen.');
  assert.equal(pruefen({ monat: 'heute' }).monat, 'Bitte einen gültigen Monat wählen.');
  assert.deepEqual(pruefen({ monat: '2026-12' }), {});
});

test('Bewegung: Ausgleich höchstens so gross wie die offene Schuld (Kriterium 12)', () => {
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 20000, 'Waschmaschine repariert'),
    bewegung('b2', '2027-05', 'ausgleich', 5000),
  ];
  const pruefen = (betrag, schuldner = 'konto') =>
    bewegungEingabePruefen('ausgleich', { monat: '2027-06', betrag, schuldner }, { topf: topf(), bewegungen, ...NAMEN })
      .fehler.betrag;
  assert.equal(pruefen('200'), 'Gemeinsames Konto schuldet nur noch CHF\u00a0150.00.');
  assert.equal(pruefen('150'), undefined);
});

test('Zur\u00fcckzahlen: Betrag h\u00f6chstens die Schuld dieses Schuldners (Kriterium 10)', () => {
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 20000, 'Bremsen', AUTO),
    bewegung('b2', '2027-04', 'entnahme', 5000, 'Kino', ALEX),
  ];
  const pruefen = (betrag, schuldner) =>
    bewegungEingabePruefen('ausgleich', { monat: '2027-06', betrag, schuldner }, { topf: topf(), bewegungen, ...NAMEN })
      .fehler.betrag;
  // Insgesamt sind CHF 250.00 offen, bei Alex nur CHF 50.00.
  assert.equal(pruefen('60', 'person:p-alex'), 'Privat Alex schuldet nur noch CHF\u00a050.00.');
  assert.equal(pruefen('50', 'person:p-alex'), undefined);
  assert.equal(pruefen('200', 'topf:t-au'), undefined);
});

test('Bewegung: unbekannte Art ist ein Programmfehler', () => {
  assert.throws(() => bewegungEingabePruefen('einzahlung', {}, { topf: topf() }), RangeError);
});

test('bewegungLoeschbar: Entnahme mit schon erfasstem Ausgleich nicht (Kriterium 7)', () => {
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 20000, 'Waschmaschine repariert'),
    bewegung('b2', '2027-05', 'ausgleich', 5000),
    bewegung('b3', '2027-06', 'auszahlung', 1000),
  ];
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b1'), false);
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b2'), true);
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b3'), true);
  // Deckt die Startschuld den Ausgleich, geht es.
  assert.equal(bewegungLoeschbar(topf({ startschuld: CHF(5000), startschuldner: KONTO }), bewegungen, 'b1'), true);
});

test('bewegungLoeschbar: je Schuldner geprüft (Spec 006b, «Löschen»)', () => {
  // Auto schuldet CHF 200.00. Alex hat CHF 100.00 ausgeliehen und CHF 50.00
  // zurückgezahlt. Ohne die Entnahme von Alex wäre seine Schuld negativ,
  // obwohl die ganze Schuld positiv bliebe.
  const bewegungen = [
    bewegung('b1', '2027-04', 'entnahme', 20000, 'Bremsen', AUTO),
    bewegung('b2', '2027-04', 'entnahme', 10000, 'Kino', ALEX),
    bewegung('b3', '2027-05', 'ausgleich', 5000, '', ALEX),
  ];
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b2'), false);
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b1'), true);
  // Ein Ausgleich lässt sich immer löschen.
  assert.equal(bewegungLoeschbar(topf(), bewegungen, 'b3'), true);
});

test('sperrePruefen: Rückzahlung durch einen anderen Topf prüft dessen Stand (Kriterium 4)', () => {
  // Auto hat CHF 0.00 und zahlt in die Kaution zurück: gesperrt mit dem
  // Namen von Auto.
  const auto = topf({ id: 't-au', name: 'Auto', postenId: 'p-au', startbetrag: CHF(0) });
  const daten = { topf: auto, ist: new Map(), bewegungen: [] };
  const werte = { art: 'ausgleich', monat: '2027-04', betrag: CHF(10000), schuldner: AUTO };
  assert.deepEqual(sperrePruefen(werte, daten, '2027-04', 't-ka'), {
    monat: '2027-04',
    meldung: 'Im Topf Auto liegen Ende April 2027 nur CHF 0.00. Fehlt ein Ist?',
  });
  const genug = { ...daten, topf: { ...auto, startbetrag: CHF(10000) } };
  assert.equal(sperrePruefen(werte, genug, '2027-04', 't-ka'), null);
});
