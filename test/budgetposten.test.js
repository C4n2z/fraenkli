// Tests für src/budgetposten.js (Spec 002, Regeln und Akzeptanzkriterien
// 1, 2, 3, 4 und 14). Nur erfundene Testdaten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  sollStandSetzen,
  sollIn,
  erscheintIn,
  geplanteAenderungen,
} = require('../src/budgetposten');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });

// Hilfsfunktion: Eingabe wie aus einem Formular, prüfen und Posten anlegen.
function anlegen(eingabe, andere = []) {
  const { werte, fehler } = postenEingabePruefen(eingabe, { andere });
  assert.deepEqual(fehler, {});
  return neuerPosten(werte);
}

const mieteEingabe = { name: 'Miete', betrag: "1'500.00", zyklus: 'monatlich', abMonat: '2026-12' };

test('Gültige Eingabe ergibt bereinigte Werte', () => {
  const { werte, fehler } = postenEingabePruefen({ ...mieteEingabe, name: '  Miete  ' });
  assert.deepEqual(fehler, {});
  assert.deepEqual(werte, {
    name: 'Miete',
    betrag: chf(150000),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    abMonat: '2026-12',
  });
});

test('neuerPosten erzeugt eine zufällige ID und einen ersten Soll-Stand', () => {
  const a = anlegen(mieteEingabe);
  const b = anlegen({ ...mieteEingabe, name: 'Streaming' });
  assert.match(a.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a.sollStaende, [{ abMonat: '2026-12', betrag: chf(150000) }]);
});

test('Kriterium 1: monatlicher Posten erscheint ab dem Startmonat, nicht davor', () => {
  const miete = anlegen(mieteEingabe);
  assert.equal(erscheintIn(miete, '2026-11'), false);
  assert.equal(erscheintIn(miete, '2026-12'), true);
  assert.equal(erscheintIn(miete, '2027-01'), true);
  assert.equal(erscheintIn(miete, '2030-07'), true);
  assert.equal(sollIn(miete, '2026-11'), null);
  assert.deepEqual(sollIn(miete, '2026-12'), chf(150000));
});

test('Kriterium 2: jährlicher Posten erscheint nur im Fälligkeitsmonat, ab dem Startjahr', () => {
  const versicherung = anlegen({
    name: 'Versicherung',
    betrag: '600',
    zyklus: 'jaehrlich',
    faelligkeitsmonat: '3',
    abMonat: '2027-01',
  });
  assert.equal(versicherung.faelligkeitsmonat, 3);
  assert.equal(erscheintIn(versicherung, '2026-03'), false);
  assert.equal(erscheintIn(versicherung, '2027-01'), false);
  assert.equal(erscheintIn(versicherung, '2027-02'), false);
  assert.equal(erscheintIn(versicherung, '2027-03'), true);
  assert.equal(erscheintIn(versicherung, '2027-04'), false);
  assert.equal(erscheintIn(versicherung, '2028-03'), true);
});

test('Kriterium 3: doppelter Name wird abgelehnt, auch in anderer Schreibweise', () => {
  const miete = anlegen(mieteEingabe);
  for (const name of ['Miete', 'miete', ' MIETE ']) {
    const { fehler } = postenEingabePruefen({ ...mieteEingabe, name }, { andere: [miete] });
    assert.equal(fehler.name, 'Bitte einen anderen Namen wählen: «Miete» gibt es schon.', name);
  }
});

test('Kriterium 3: beim Ändern zählt der eigene Name nicht als doppelt', () => {
  const miete = anlegen(mieteEingabe);
  const streaming = anlegen({ ...mieteEingabe, name: 'Streaming', betrag: '25' }, [miete]);
  const andere = [miete, streaming];

  const eigen = postenEingabePruefen({ ...mieteEingabe, name: 'MIETE' }, { andere, eigeneId: miete.id });
  assert.deepEqual(eigen.fehler, {});

  const fremd = postenEingabePruefen({ ...mieteEingabe, name: 'streaming' }, { andere, eigeneId: miete.id });
  assert.match(fremd.fehler.name, /«Streaming» gibt es schon/);
});

test('Name ist Pflicht und höchstens 50 Zeichen lang (nach Trimmen)', () => {
  assert.equal(postenEingabePruefen({ ...mieteEingabe, name: '   ' }).fehler.name, 'Bitte einen Namen eingeben.');
  assert.equal(postenEingabePruefen({ ...mieteEingabe, name: undefined }).fehler.name, 'Bitte einen Namen eingeben.');
  assert.deepEqual(postenEingabePruefen({ ...mieteEingabe, name: ` ${'a'.repeat(50)} ` }).fehler, {});
  assert.equal(
    postenEingabePruefen({ ...mieteEingabe, name: 'a'.repeat(51) }).fehler.name,
    'Bitte höchstens 50 Zeichen eingeben.',
  );
});

test('Kriterium 4: ungültige Beträge ergeben einen Fehler am Feld «betrag»', () => {
  for (const betrag of ['abc', '0', '-5', '12.345', '1000000.01']) {
    const { fehler } = postenEingabePruefen({ ...mieteEingabe, betrag });
    assert.deepEqual(Object.keys(fehler), ['betrag'], betrag);
  }
});

test('Zyklus muss monatlich oder jaehrlich sein', () => {
  for (const zyklus of [undefined, '', 'woechentlich', ['monatlich']]) {
    const { fehler } = postenEingabePruefen({ ...mieteEingabe, zyklus });
    assert.equal(fehler.zyklus, 'Bitte wählen, wie oft der Betrag anfällt.');
  }
});

test('Jährlich braucht einen Fälligkeitsmonat 1–12', () => {
  const basis = { ...mieteEingabe, zyklus: 'jaehrlich' };
  for (const faelligkeitsmonat of [undefined, '', '0', '13', '03', 'März', '1.5']) {
    const { fehler } = postenEingabePruefen({ ...basis, faelligkeitsmonat });
    assert.equal(fehler.faelligkeitsmonat, 'Bitte den Monat wählen, in dem der Betrag fällig ist.', String(faelligkeitsmonat));
  }
  assert.equal(postenEingabePruefen({ ...basis, faelligkeitsmonat: '12' }).werte.faelligkeitsmonat, 12);
});

test('Monatlich ignoriert einen mitgeschickten Fälligkeitsmonat', () => {
  const { werte, fehler } = postenEingabePruefen({ ...mieteEingabe, faelligkeitsmonat: '13' });
  assert.deepEqual(fehler, {});
  assert.equal(werte.faelligkeitsmonat, null);
});

test('«Gilt ab» muss ein gültiger Monat sein', () => {
  for (const abMonat of [undefined, '', '2026-13', '2026-1']) {
    const { fehler } = postenEingabePruefen({ ...mieteEingabe, abMonat });
    assert.equal(fehler.abMonat, 'Bitte einen gültigen Monat wählen.');
  }
});

test('Mehrere Fehler werden gleichzeitig gemeldet', () => {
  const { fehler } = postenEingabePruefen({});
  assert.deepEqual(Object.keys(fehler).sort(), ['abMonat', 'betrag', 'name', 'zyklus']);
});

test('Kriterium 14: neues Soll ab April 2027 lässt frühere Monate unverändert', () => {
  const miete = anlegen(mieteEingabe);
  const geaendert = postenAendern(miete, {
    name: 'Miete',
    betrag: chf(160000),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    abMonat: '2027-04',
  });

  for (const monat of ['2026-12', '2027-01', '2027-02', '2027-03']) {
    assert.deepEqual(sollIn(geaendert, monat), chf(150000), monat);
  }
  assert.deepEqual(sollIn(geaendert, '2027-04'), chf(160000));
  assert.deepEqual(sollIn(geaendert, '2028-01'), chf(160000));

  // Für die Postenliste im Dezember 2026: geplante Änderung ab April 2027
  assert.deepEqual(geplanteAenderungen(geaendert, '2026-12'), [{ abMonat: '2027-04', betrag: chf(160000) }]);
  assert.deepEqual(geplanteAenderungen(geaendert, '2027-04'), []);

  // Der ursprüngliche Posten bleibt unverändert.
  assert.equal(miete.sollStaende.length, 1);
});

test('Gleicher Betrag wie bisher ändert den Soll-Verlauf nicht', () => {
  const miete = anlegen(mieteEingabe);
  const geaendert = postenAendern(miete, {
    name: 'Wohnung',
    betrag: chf(150000),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    abMonat: '2027-02',
  });
  assert.equal(geaendert.name, 'Wohnung');
  assert.deepEqual(geaendert.sollStaende, miete.sollStaende);
});

test('Neues Soll dazwischen lässt spätere geplante Stände bestehen', () => {
  let miete = anlegen(mieteEingabe);
  const werte = { name: 'Miete', zyklus: 'monatlich', faelligkeitsmonat: null };
  miete = postenAendern(miete, { ...werte, betrag: chf(160000), abMonat: '2027-04' });
  miete = postenAendern(miete, { ...werte, betrag: chf(155000), abMonat: '2027-01' });

  assert.deepEqual(sollIn(miete, '2026-12'), chf(150000));
  assert.deepEqual(sollIn(miete, '2027-01'), chf(155000));
  assert.deepEqual(sollIn(miete, '2027-03'), chf(155000));
  assert.deepEqual(sollIn(miete, '2027-04'), chf(160000));
});

test('Soll im selben Monat ersetzt den bisherigen Stand', () => {
  const staende = sollStandSetzen(
    [{ abMonat: '2026-12', betrag: chf(150000) }, { abMonat: '2027-04', betrag: chf(160000) }],
    '2027-04',
    chf(170000),
  );
  assert.deepEqual(staende, [
    { abMonat: '2026-12', betrag: chf(150000) },
    { abMonat: '2027-04', betrag: chf(170000) },
  ]);
});

test('«Gilt ab» vor dem bisherigen Start verschiebt den Start nach vorne', () => {
  const miete = anlegen(mieteEingabe);
  const geaendert = postenAendern(miete, {
    name: 'Miete',
    betrag: chf(140000),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    abMonat: '2026-10',
  });
  assert.deepEqual(geaendert.sollStaende.map((s) => s.abMonat), ['2026-10', '2026-12']);
  assert.equal(erscheintIn(geaendert, '2026-10'), true);
  assert.deepEqual(sollIn(geaendert, '2026-12'), chf(150000));
});

test('Zyklus wechseln: von monatlich zu jährlich', () => {
  const streaming = anlegen({ ...mieteEingabe, name: 'Streaming', betrag: '25' });
  const geaendert = postenAendern(streaming, {
    name: 'Streaming',
    betrag: chf(2500),
    zyklus: 'jaehrlich',
    faelligkeitsmonat: 6,
    abMonat: '2026-12',
  });
  assert.equal(erscheintIn(geaendert, '2027-05'), false);
  assert.equal(erscheintIn(geaendert, '2027-06'), true);
});
