// Tests für src/budgetposten.js (Spec 002, Regeln und Akzeptanzkriterien
// 1, 2, 3, 4 und 14; Spec 004: Rhythmus und Fälligkeit im Soll-Stand).
// Nur erfundene Testdaten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  sollStandSetzen,
  geltenderSollStand,
  sollIn,
  erscheintIn,
  geplanteAenderungen,
} = require('../src/budgetposten');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });

// Ein Soll-Stand (Spec 004). Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: chf(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ...felder,
});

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
  assert.deepEqual(a, { id: a.id, name: 'Miete', sollStaende: [stand('2026-12', 150000)] });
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
  assert.deepEqual(versicherung.sollStaende, [
    stand('2027-01', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3 }),
  ]);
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
  assert.deepEqual(geplanteAenderungen(geaendert, '2026-12'), [stand('2027-04', 160000)]);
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
    [stand('2026-12', 150000), stand('2027-04', 160000)],
    stand('2027-04', 170000, { zyklus: 'jaehrlich', faelligkeitsmonat: 5 }),
  );
  assert.deepEqual(staende, [
    stand('2026-12', 150000),
    stand('2027-04', 170000, { zyklus: 'jaehrlich', faelligkeitsmonat: 5 }),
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

// ---------------------------------------------------------------------------
// Spec 004: Rhythmus und Fälligkeitsmonat gehören zum Soll-Stand

const versicherungEingabe = {
  name: 'Versicherung',
  betrag: '240',
  zyklus: 'jaehrlich',
  faelligkeitsmonat: '3',
  abMonat: '2027-01',
};

test('geltenderSollStand: spätester Stand bis zum Monat, sonst null; liefert eine Kopie', () => {
  const posten = { id: 'x', name: 'X', sollStaende: [stand('2027-01', 100), stand('2027-04', 200)] };
  assert.equal(geltenderSollStand(posten, '2026-12'), null);
  assert.deepEqual(geltenderSollStand(posten, '2027-03'), stand('2027-01', 100));
  assert.deepEqual(geltenderSollStand(posten, '2027-04'), stand('2027-04', 200));
  geltenderSollStand(posten, '2027-04').betrag.rappen = 1;
  assert.equal(posten.sollStaende[1].betrag.rappen, 200);
});

test('Rhythmus-Wechsel auf monatlich ab April 2027 wirkt nicht zurück', () => {
  const versicherung = anlegen(versicherungEingabe);
  const { werte } = postenEingabePruefen({ ...versicherungEingabe, betrag: '20', zyklus: 'monatlich', abMonat: '2027-04' });
  const geaendert = postenAendern(versicherung, werte);

  // Januar bis März 2027 wie bisher: jährlich, nur im März
  assert.deepEqual(
    ['2027-01', '2027-02', '2027-03'].filter((m) => erscheintIn(geaendert, m)),
    ['2027-03'],
  );
  assert.deepEqual(sollIn(geaendert, '2027-03'), chf(24000));
  assert.equal(geltenderSollStand(geaendert, '2027-03').zyklus, 'jaehrlich');
  // Ab April 2027 monatlich in jedem Monat
  for (const monat of ['2027-04', '2027-05', '2028-03']) {
    assert.equal(erscheintIn(geaendert, monat), true, monat);
    assert.deepEqual(sollIn(geaendert, monat), chf(2000), monat);
  }
});

test('Fälligkeitsmonat ändern ab Juli 2027 wirkt nicht zurück', () => {
  const versicherung = anlegen(versicherungEingabe);
  const { werte } = postenEingabePruefen({ ...versicherungEingabe, faelligkeitsmonat: '9', abMonat: '2027-07' });
  const geaendert = postenAendern(versicherung, werte);
  const monate = ['2027-03', '2027-09', '2028-03', '2028-09'];
  assert.deepEqual(monate.filter((m) => erscheintIn(geaendert, m)), ['2027-03', '2027-09', '2028-09']);
});

test('Gleiche Werte erzeugen keinen neuen Soll-Stand, jeder geänderte Wert schon', () => {
  const versicherung = anlegen(versicherungEingabe);
  const gleich = postenEingabePruefen({ ...versicherungEingabe, name: 'Hausrat', abMonat: '2027-06' }).werte;
  const unveraendert = postenAendern(versicherung, gleich);
  assert.equal(unveraendert.name, 'Hausrat');
  assert.deepEqual(unveraendert.sollStaende, versicherung.sollStaende);

  for (const anders of [{ betrag: '241' }, { zyklus: 'monatlich' }, { faelligkeitsmonat: '4' }]) {
    const { werte } = postenEingabePruefen({ ...versicherungEingabe, ...anders, abMonat: '2027-06' });
    const geaendert = postenAendern(versicherung, werte);
    assert.deepEqual(geaendert.sollStaende.map((s) => s.abMonat), ['2027-01', '2027-06'], JSON.stringify(anders));
  }
});
