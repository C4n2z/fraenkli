// Tests für src/beitraege.js: Personen und Beiträge (Spec 005, Kriterien 1,
// 4 und die Regeln aus 11). Nur erfundene Testdaten: Alex und Sam.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  personEingabePruefen,
  neuePerson,
  personAendern,
  geltenderBeitragsStand,
  beitragIn,
  gemeinsamerBeitrag,
  geplanteBeitraege,
} = require('../src/beitraege');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });

// Eingabe wie aus dem Formular prüfen und Person anlegen.
function anlegen(eingabe, andere = []) {
  const { werte, fehler } = personEingabePruefen(eingabe, { andere });
  assert.deepEqual(fehler, {});
  return neuePerson(werte);
}

// Person mit geprüften Werten ändern.
function aendern(person, eingabe) {
  const { werte, fehler } = personEingabePruefen(eingabe, { eigeneId: person.id });
  assert.deepEqual(fehler, {});
  return personAendern(person, werte);
}

const ALEX = { name: 'Alex', betrag: "2'800.00", abMonat: '2026-12' };
const SAM = { name: 'Sam', betrag: '2200', abMonat: '2026-12' };

test('Person anlegen: Name, Beitrag und «gilt ab»', () => {
  const alex = anlegen(ALEX);
  assert.match(alex.id, /^[0-9a-f-]{36}$/);
  assert.equal(alex.name, 'Alex');
  assert.deepEqual(alex.beitragsStaende, [{ abMonat: '2026-12', betrag: chf(280000) }]);
});

test('Kriterium 1: Alex und Sam ab Dezember 2026 → gemeinsamer Beitrag CHF 5000.00', () => {
  const personen = [anlegen(ALEX), anlegen(SAM)];
  assert.deepEqual(gemeinsamerBeitrag(personen, '2026-12'), chf(500000));
  assert.deepEqual(gemeinsamerBeitrag(personen, '2027-06'), chf(500000));
});

test('Vor dem ersten Stand zählt eine Person nicht', () => {
  const alex = anlegen(ALEX);
  const sam = anlegen({ ...SAM, abMonat: '2027-02' });
  assert.equal(beitragIn(sam, '2027-01'), null);
  assert.deepEqual(gemeinsamerBeitrag([alex, sam], '2027-01'), chf(280000));
  assert.deepEqual(gemeinsamerBeitrag([alex, sam], '2027-02'), chf(500000));
});

test('Ohne geltenden Stand gibt es keinen gemeinsamen Beitrag (nicht CHF 0.00)', () => {
  assert.equal(gemeinsamerBeitrag([], '2026-12'), null);
  assert.equal(gemeinsamerBeitrag([anlegen(ALEX)], '2026-11'), null);
});

test('CHF 0.00 ist erlaubt und zählt: gemeinsamer Beitrag CHF 0.00', () => {
  const alex = anlegen({ ...ALEX, betrag: '0' });
  assert.deepEqual(beitragIn(alex, '2026-12'), chf(0));
  assert.deepEqual(gemeinsamerBeitrag([alex], '2026-12'), chf(0));
});

test('Kriterium 4: Sam ab April 2027 CHF 2000.00 → ab April CHF 200.00 weniger, März unverändert', () => {
  const alex = anlegen(ALEX);
  const sam = aendern(anlegen(SAM), { ...SAM, betrag: '2000', abMonat: '2027-04' });
  assert.deepEqual(gemeinsamerBeitrag([alex, sam], '2027-03'), chf(500000));
  assert.deepEqual(gemeinsamerBeitrag([alex, sam], '2027-04'), chf(480000));
  assert.deepEqual(geplanteBeitraege(sam, '2026-12'), [{ abMonat: '2027-04', betrag: chf(200000) }]);
  assert.deepEqual(geplanteBeitraege(sam, '2027-04'), []);
});

test('Gleicher Beitrag erzeugt keinen neuen Stand, Umbenennen geht ohne Verlauf', () => {
  const alex = anlegen(ALEX);
  const neu = aendern(alex, { ...ALEX, name: 'Alexa', betrag: '2800', abMonat: '2027-03' });
  assert.equal(neu.name, 'Alexa');
  assert.equal(neu.id, alex.id);
  assert.deepEqual(neu.beitragsStaende, alex.beitragsStaende);
});

test('Gibt es für den Monat schon einen Stand, wird er ersetzt; spätere bleiben', () => {
  let sam = anlegen(SAM);
  sam = aendern(sam, { ...SAM, betrag: '2000', abMonat: '2027-04' });
  sam = aendern(sam, { ...SAM, betrag: '2100', abMonat: '2027-02' });
  sam = aendern(sam, { ...SAM, betrag: '2150', abMonat: '2027-02' });
  assert.deepEqual(sam.beitragsStaende, [
    { abMonat: '2026-12', betrag: chf(220000) },
    { abMonat: '2027-02', betrag: chf(215000) },
    { abMonat: '2027-04', betrag: chf(200000) },
  ]);
});

test('Ändern vor dem ersten Stand legt einen früheren Stand an', () => {
  const sam = aendern(anlegen({ ...SAM, abMonat: '2027-02' }), { ...SAM, abMonat: '2027-01' });
  assert.deepEqual(
    sam.beitragsStaende.map((s) => s.abMonat),
    ['2027-01', '2027-02'],
  );
});

test('personAendern verändert die übergebene Person nicht', () => {
  const sam = anlegen(SAM);
  const kopie = structuredClone(sam);
  const neu = aendern(sam, { ...SAM, betrag: '1', abMonat: '2027-01' });
  assert.deepEqual(sam, kopie);
  neu.beitragsStaende[0].betrag.rappen = 1;
  assert.deepEqual(sam, kopie);
});

test('geltenderBeitragsStand liefert eine Kopie', () => {
  const alex = anlegen(ALEX);
  geltenderBeitragsStand(alex, '2026-12').betrag.rappen = 1;
  assert.deepEqual(beitragIn(alex, '2026-12'), chf(280000));
});

test('Name: leer, zu lang, doppelt (Gross-/Kleinschreibung zählt nicht)', () => {
  const alex = anlegen(ALEX);
  const pruefen = (name, eigeneId = null) =>
    personEingabePruefen({ ...SAM, name }, { andere: [alex], eigeneId }).fehler.name;

  assert.equal(pruefen('   '), 'Bitte einen Namen eingeben.');
  assert.equal(pruefen(undefined), 'Bitte einen Namen eingeben.');
  assert.equal(pruefen('x'.repeat(31)), 'Bitte höchstens 30 Zeichen eingeben.');
  assert.equal(pruefen('x'.repeat(30)), undefined);
  assert.equal(pruefen(' ALEX '), 'Bitte einen anderen Namen wählen: «Alex» gibt es schon.');
  // Die Person selbst zählt beim Ändern nicht als doppelt
  assert.equal(pruefen('alex', alex.id), undefined);
});

test('Name wird ohne Leerzeichen am Rand gespeichert', () => {
  assert.equal(anlegen({ ...SAM, name: '  Sam  ' }).name, 'Sam');
});

test('Betrag: gleiche Formate wie beim Soll, 0 erlaubt, Grenzen mit Meldung', () => {
  const pruefen = (betrag) => personEingabePruefen({ ...SAM, betrag });
  assert.deepEqual(pruefen("1'250,50").werte.betrag, chf(125050));
  assert.deepEqual(pruefen('0.00').werte.betrag, chf(0));
  assert.deepEqual(pruefen("1'000'000.00").werte.betrag, chf(100000000));
  assert.equal(pruefen('').fehler.betrag, 'Bitte einen Betrag eingeben.');
  assert.equal(pruefen('abc').fehler.betrag, "Bitte einen Betrag wie 1'250.50 eingeben.");
  assert.equal(pruefen('-5').fehler.betrag, 'Bitte einen Betrag ohne Minuszeichen eingeben.');
  assert.equal(pruefen('1000000.01').fehler.betrag, "Bitte höchstens CHF\u00a01'000'000.00 eingeben.");
  assert.equal(pruefen(['1', '2']).fehler.betrag, "Bitte einen Betrag wie 1'250.50 eingeben.");
});

test('Gilt ab: nur gültige Monate', () => {
  for (const abMonat of ['', '2026-13', '2026-1', undefined, ['2026-12']]) {
    assert.equal(
      personEingabePruefen({ ...SAM, abMonat }).fehler.abMonat,
      'Bitte einen gültigen Monat wählen.',
      String(abMonat),
    );
  }
});

test('Andere Währung im gemeinsamen Beitrag ist ein lauter Fehler', () => {
  const fremd = { id: 'x', name: 'X', beitragsStaende: [{ abMonat: '2026-12', betrag: { rappen: 1, waehrung: 'EUR' } }] };
  assert.throws(() => gemeinsamerBeitrag([fremd], '2026-12'), RangeError);
});
