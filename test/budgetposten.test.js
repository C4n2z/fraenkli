// Tests für src/budgetposten.js: Regeln aus Spec 002 (Kriterien 1, 2, 3, 4
// und 14) und Spec 004 (Rhythmus, Fälligkeit, Ansparen). Nur erfundene
// Testdaten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  sollStandSetzen,
  geltenderSollStand,
  monatsanteil,
  istFaelligkeitsmonat,
  monatsSoll,
  erscheintIn,
  naechsteFaelligkeit,
  geplanteAenderungen,
} = require('../src/budgetposten');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });

// Ein Soll-Stand. Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: chf(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

// Hilfsfunktion: Eingabe wie aus einem Formular, prüfen und Posten anlegen.
function anlegen(eingabe, andere = []) {
  const { werte, fehler } = postenEingabePruefen(eingabe, { andere });
  assert.deepEqual(fehler, {});
  return neuerPosten(werte);
}

// Hilfsfunktion: Posten mit geprüften Werten ändern.
function aendern(posten, eingabe) {
  const { werte, fehler } = postenEingabePruefen(eingabe, { eigeneId: posten.id });
  assert.deepEqual(fehler, {});
  return postenAendern(posten, werte);
}

const mieteEingabe = { name: 'Miete', betrag: "1'500.00", zyklus: 'monatlich', abMonat: '2026-12' };

// Spec 004, Kriterium 1
const rechtsschutzEingabe = {
  name: 'Rechtsschutz',
  betrag: '240',
  zyklus: 'jaehrlich',
  faelligkeitsmonat: '3',
  ansparen: 'ja',
  abMonat: '2027-01',
};

// Soll eines Postens in einem Monat in Rappen, null wenn er nicht erscheint.
const sollRappen = (posten, monat) => monatsSoll(posten, monat)?.rappen ?? null;

// ---------------------------------------------------------------------------
// Eingaben prüfen

test('Gültige Eingabe ergibt bereinigte Werte', () => {
  const { werte, fehler } = postenEingabePruefen({ ...mieteEingabe, name: '  Miete  ' });
  assert.deepEqual(fehler, {});
  assert.deepEqual(werte, {
    name: 'Miete',
    rest: false,
    betrag: chf(150000),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    ansparen: null,
    fest: false,
    abMonat: '2026-12',
  });
});

test('Mit Rhythmus: Fälligkeitsmonat als Zahl, Ansparen als Ja/Nein', () => {
  const an = postenEingabePruefen(rechtsschutzEingabe);
  assert.deepEqual(an.fehler, {});
  assert.equal(an.werte.faelligkeitsmonat, 3);
  assert.equal(an.werte.ansparen, true);

  // Ein Schalter, der aus ist, wird vom Browser nicht mitgeschickt.
  const { ansparen, ...ohneSchalter } = rechtsschutzEingabe;
  assert.equal(ansparen, 'ja');
  assert.equal(postenEingabePruefen(ohneSchalter).werte.ansparen, false);
  // Alles ausser genau 'ja' heisst aus, auch ein doppelt geschicktes Feld.
  for (const wert of ['', 'nein', 'on', ['ja', 'ja']]) {
    assert.equal(postenEingabePruefen({ ...rechtsschutzEingabe, ansparen: wert }).werte.ansparen, false);
  }
});

test('Alle vier Rhythmen sind gültig, andere nicht', () => {
  for (const zyklus of ['monatlich', 'quartal', 'halbjahr', 'jaehrlich']) {
    const { fehler, werte } = postenEingabePruefen({ ...rechtsschutzEingabe, zyklus });
    assert.deepEqual(fehler, {}, zyklus);
    assert.equal(werte.zyklus, zyklus);
  }
  for (const zyklus of [undefined, '', 'woechentlich', 'zweijaehrlich', 'constructor', ['monatlich']]) {
    const { fehler } = postenEingabePruefen({ ...mieteEingabe, zyklus });
    assert.equal(fehler.zyklus, 'Bitte wählen, wie oft der Betrag anfällt.', String(zyklus));
  }
});

test('Spec 004, Kriterium 11: Rhythmus ohne Fälligkeitsmonat ergibt einen Fehler am Feld', () => {
  for (const zyklus of ['quartal', 'halbjahr', 'jaehrlich']) {
    for (const faelligkeitsmonat of [undefined, '', '0', '13', '03', 'März', '1.5', ['3']]) {
      const { fehler } = postenEingabePruefen({ ...rechtsschutzEingabe, zyklus, faelligkeitsmonat });
      assert.deepEqual(Object.keys(fehler), ['faelligkeitsmonat'], `${zyklus} ${faelligkeitsmonat}`);
      assert.equal(fehler.faelligkeitsmonat, 'Bitte den Monat wählen, in dem der Betrag fällig ist.');
    }
  }
  assert.equal(postenEingabePruefen({ ...rechtsschutzEingabe, faelligkeitsmonat: '12' }).werte.faelligkeitsmonat, 12);
});

test('Monatlich ignoriert mitgeschickten Fälligkeitsmonat und Schalter', () => {
  const { werte, fehler } = postenEingabePruefen({ ...mieteEingabe, faelligkeitsmonat: '13', ansparen: 'ja' });
  assert.deepEqual(fehler, {});
  assert.equal(werte.faelligkeitsmonat, null);
  assert.equal(werte.ansparen, null);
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

// ---------------------------------------------------------------------------
// Anlegen und geltender Soll-Stand

test('neuerPosten: zufällige ID, alle vier Werte im ersten Soll-Stand', () => {
  const a = anlegen(mieteEingabe);
  const b = anlegen(rechtsschutzEingabe);
  assert.match(a.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a, { id: a.id, name: 'Miete', sollStaende: [stand('2026-12', 150000, { rest: false, fest: false })] });
  assert.deepEqual(b.sollStaende, [
    stand('2027-01', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true, rest: false, fest: false }),
  ]);
});

test('geltenderSollStand: spätester Stand bis zum Monat, sonst null; liefert eine Kopie', () => {
  const mitRhythmus = stand('2027-04', 200, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: true });
  const posten = { id: 'x', name: 'X', sollStaende: [stand('2027-01', 100), mitRhythmus] };
  assert.equal(geltenderSollStand(posten, '2026-12'), null);
  assert.deepEqual(geltenderSollStand(posten, '2027-03'), stand('2027-01', 100));
  assert.deepEqual(geltenderSollStand(posten, '2027-04'), mitRhythmus);
  geltenderSollStand(posten, '2027-04').betrag.rappen = 1;
  assert.equal(posten.sollStaende[1].betrag.rappen, 200);
});

// ---------------------------------------------------------------------------
// Monatsanteil und Fälligkeitsmonate

test('Monatsanteil: geteilt durch die Monate, aufgerundet auf ganze Rappen', () => {
  assert.deepEqual(monatsanteil(chf(24000), 'jaehrlich'), chf(2000));
  assert.deepEqual(monatsanteil(chf(38000), 'jaehrlich'), chf(3167)); // 31.666… → 31.67
  assert.deepEqual(monatsanteil(chf(10000), 'jaehrlich'), chf(834)); // 8.333… → 8.34
  assert.deepEqual(monatsanteil(chf(12600), 'jaehrlich'), chf(1050)); // 10.50 bleibt
  assert.deepEqual(monatsanteil(chf(25500), 'quartal'), chf(8500));
  assert.deepEqual(monatsanteil(chf(25600), 'quartal'), chf(8534)); // 85.333… → 85.34
  assert.deepEqual(monatsanteil(chf(30001), 'halbjahr'), chf(5001)); // 50.0017 → 50.01
  assert.deepEqual(monatsanteil(chf(1), 'jaehrlich'), chf(1)); // 0.0008 → 0.01
  assert.deepEqual(monatsanteil(chf(100000000), 'jaehrlich'), chf(8333334));
  // Aufrunden heisst: die Monatsanteile decken die Rechnung immer.
  for (const rappen of [1, 99, 10000, 12600, 38000, 100001]) {
    assert.ok(monatsanteil(chf(rappen), 'jaehrlich').rappen * 12 >= rappen);
  }
  // Monatlich bleibt der Betrag genau, auch mit Rappen.
  assert.deepEqual(monatsanteil(chf(2590), 'monatlich'), chf(2590));
  assert.throws(() => monatsanteil(chf(100), 'woechentlich'), RangeError);
});

test('Fälligkeitsmonate im Abstand des Rhythmus', () => {
  const faellig = (zyklus, faelligkeitsmonat) =>
    ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].filter((m) =>
      istFaelligkeitsmonat({ zyklus, faelligkeitsmonat }, `2027-${m}`),
    );
  assert.deepEqual(faellig('quartal', 2), ['02', '05', '08', '11']);
  assert.deepEqual(faellig('quartal', 12), ['03', '06', '09', '12']);
  assert.deepEqual(faellig('halbjahr', 9), ['03', '09']);
  assert.deepEqual(faellig('jaehrlich', 3), ['03']);
  assert.equal(faellig('monatlich', null).length, 12);
});

// ---------------------------------------------------------------------------
// Monats-Soll (Spec 002 und 004)

test('Spec 002, Kriterium 1 / Spec 004, Kriterium 5: monatlich erscheint ab dem Startmonat mit dem Betrag', () => {
  const miete = anlegen(mieteEingabe);
  assert.equal(erscheintIn(miete, '2026-11'), false);
  assert.equal(monatsSoll(miete, '2026-11'), null);
  for (const monat of ['2026-12', '2027-01', '2030-07']) {
    assert.deepEqual(monatsSoll(miete, monat), chf(150000), monat);
  }
  const streaming = anlegen({ ...mieteEingabe, name: 'Streaming', betrag: '25.90' });
  assert.deepEqual(monatsSoll(streaming, '2027-01'), chf(2590)); // nicht gerundet
});

test('Spec 004, Kriterium 1: Rechtsschutz mit Ansparen zeigt jeden Monat CHF 20.00', () => {
  const rechtsschutz = anlegen(rechtsschutzEingabe);
  assert.equal(monatsSoll(rechtsschutz, '2026-12'), null);
  for (const monat of ['2027-01', '2027-02', '2027-03', '2027-04', '2027-12', '2029-06']) {
    assert.deepEqual(monatsSoll(rechtsschutz, monat), chf(2000), monat);
  }
});

test('Spec 004, Kriterium 1: nächste Fälligkeit ab dem Monat, der Monat selbst zählt mit', () => {
  const rechtsschutz = anlegen(rechtsschutzEingabe);
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-01'), '2027-03');
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-03'), '2027-03');
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-04'), '2028-03');
  // Vor dem Start: erste Fälligkeit nach dem Start
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2026-06'), '2027-03');
});

test('Spec 004, Kriterium 2 / Spec 002, Kriterium 2: ohne Ansparen nur im Fälligkeitsmonat, voller Betrag', () => {
  const rechtsschutz = anlegen({ ...rechtsschutzEingabe, ansparen: undefined });
  const monate = ['2026-03', '2027-01', '2027-02', '2027-03', '2027-04', '2028-03'];
  assert.deepEqual(
    monate.filter((m) => erscheintIn(rechtsschutz, m)),
    ['2027-03', '2028-03'],
  );
  assert.deepEqual(monatsSoll(rechtsschutz, '2027-03'), chf(24000));
});

test('Spec 004, Kriterium 3: Strom alle 3 Monate, CHF 85.00 in jedem Monat, fällig Feb/Mai/Aug/Nov', () => {
  const strom = anlegen({ ...rechtsschutzEingabe, name: 'Strom', betrag: '255', zyklus: 'quartal', faelligkeitsmonat: '2' });
  for (const monat of ['2027-01', '2027-02', '2027-07', '2027-12']) {
    assert.deepEqual(monatsSoll(strom, monat), chf(8500), monat);
  }
  assert.equal(naechsteFaelligkeit(strom, '2027-01'), '2027-02');
  assert.equal(naechsteFaelligkeit(strom, '2027-03'), '2027-05');
  assert.equal(naechsteFaelligkeit(strom, '2027-06'), '2027-08');
  assert.equal(naechsteFaelligkeit(strom, '2027-09'), '2027-11');
  assert.equal(naechsteFaelligkeit(strom, '2027-12'), '2028-02');

  const ohne = anlegen({ ...rechtsschutzEingabe, name: 'Strom', betrag: '255', zyklus: 'quartal', faelligkeitsmonat: '2', ansparen: '' });
  const monate = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => `2027-${m}`);
  assert.deepEqual(monate.filter((m) => erscheintIn(ohne, m)), ['2027-02', '2027-05', '2027-08', '2027-11']);
});

test('Halbjahr mit Ansparen: Anteil durch 6', () => {
  const posten = anlegen({ ...rechtsschutzEingabe, name: 'Auto', betrag: '600', zyklus: 'halbjahr', faelligkeitsmonat: '4' });
  assert.deepEqual(monatsSoll(posten, '2027-01'), chf(10000));
  assert.equal(naechsteFaelligkeit(posten, '2027-05'), '2027-10');
});

test('Spec 004, Kriterium 4: Haftpflicht → CHF 8.34, IPTV → CHF 10.50, Rechtsschutz CHF 380.00 → CHF 31.67', () => {
  const haftpflicht = anlegen({ ...rechtsschutzEingabe, name: 'Haftpflicht', betrag: '100' });
  const iptv = anlegen({ ...rechtsschutzEingabe, name: 'IPTV', betrag: '126' });
  const rechtsschutz = anlegen({ ...rechtsschutzEingabe, betrag: '380' });
  assert.deepEqual(monatsSoll(haftpflicht, '2027-05'), chf(834));
  assert.deepEqual(monatsSoll(iptv, '2027-05'), chf(1050));
  assert.deepEqual(monatsSoll(rechtsschutz, '2027-05'), chf(3167));
});

test('Monatlicher Posten hat keine nächste Fälligkeit', () => {
  assert.equal(naechsteFaelligkeit(anlegen(mieteEingabe), '2027-01'), null);
});

// ---------------------------------------------------------------------------
// Soll-Stand ändern (Verlauf ohne Rückwirkung)

test('Spec 004, Kriterium 6: neuer Betrag ab Januar 2028, 2027 bleibt CHF 20.00', () => {
  const rechtsschutz = aendern(anlegen(rechtsschutzEingabe), {
    ...rechtsschutzEingabe,
    betrag: '264',
    abMonat: '2028-01',
  });
  assert.equal(sollRappen(rechtsschutz, '2027-01'), 2000);
  assert.equal(sollRappen(rechtsschutz, '2027-12'), 2000);
  assert.equal(sollRappen(rechtsschutz, '2028-01'), 2200);
  assert.equal(sollRappen(rechtsschutz, '2029-07'), 2200);
});

test('Spec 004, Kriterium 7: Wechsel auf monatlich ab April 2027 wirkt nicht zurück', () => {
  const rechtsschutz = aendern(anlegen(rechtsschutzEingabe), {
    name: 'Rechtsschutz',
    betrag: '20',
    zyklus: 'monatlich',
    abMonat: '2027-04',
  });
  for (const monat of ['2027-01', '2027-02', '2027-03']) {
    assert.equal(sollRappen(rechtsschutz, monat), 2000, monat);
    const geltend = geltenderSollStand(rechtsschutz, monat);
    assert.equal(geltend.zyklus, 'jaehrlich');
    assert.deepEqual(geltend.betrag, chf(24000)); // Anteil von CHF 240.00 jährlich
  }
  assert.equal(sollRappen(rechtsschutz, '2027-04'), 2000);
  assert.equal(geltenderSollStand(rechtsschutz, '2027-04').zyklus, 'monatlich');
  // Ab April keine Fälligkeit mehr; davor noch die im März.
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-04'), null);
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-01'), '2027-03');
});

test('Nächste Fälligkeit rechnet mit dem Soll-Stand, der in jenem Monat gilt', () => {
  // Fälligkeit wechselt ab Juli 2027 von März auf September.
  const rechtsschutz = aendern(anlegen(rechtsschutzEingabe), {
    ...rechtsschutzEingabe,
    faelligkeitsmonat: '9',
    abMonat: '2027-07',
  });
  assert.equal(naechsteFaelligkeit(rechtsschutz, '2027-04'), '2027-09');
  // Umgekehrt: monatlich bis Juni, dann jährlich im März → erst März 2028.
  const miete = aendern(anlegen({ ...mieteEingabe, abMonat: '2027-01' }), {
    ...rechtsschutzEingabe,
    name: 'Miete',
    abMonat: '2027-07',
  });
  assert.equal(naechsteFaelligkeit(miete, '2027-01'), '2028-03');
});

test('Nächste Fälligkeit am Ende des Kalenders stürzt nicht ab', () => {
  const posten = anlegen({ ...rechtsschutzEingabe, abMonat: '9999-01' });
  assert.equal(naechsteFaelligkeit(posten, '9999-02'), '9999-03');
  assert.equal(naechsteFaelligkeit(posten, '9999-04'), null);
});

test('Spec 004, Kriterium 8: Ansparen aus ab Juli 2027 wirkt nicht zurück', () => {
  const rechtsschutz = aendern(anlegen(rechtsschutzEingabe), {
    ...rechtsschutzEingabe,
    ansparen: undefined,
    abMonat: '2027-07',
  });
  for (const monat of ['2027-01', '2027-03', '2027-06']) {
    assert.equal(sollRappen(rechtsschutz, monat), 2000, monat);
  }
  const ab = ['2027-07', '2027-12', '2028-01', '2028-02', '2028-03', '2028-04'];
  assert.deepEqual(ab.filter((m) => erscheintIn(rechtsschutz, m)), ['2028-03']);
  assert.equal(sollRappen(rechtsschutz, '2028-03'), 24000);
});

test('Spec 004, Kriterium 9: gleiche Werte speichern erzeugt keinen neuen Soll-Stand', () => {
  const rechtsschutz = anlegen(rechtsschutzEingabe);
  const gleich = aendern(rechtsschutz, { ...rechtsschutzEingabe, name: 'Rechtsschutz Familie', abMonat: '2027-06' });
  assert.equal(gleich.name, 'Rechtsschutz Familie');
  assert.deepEqual(gleich.sollStaende, rechtsschutz.sollStaende);

  // Jeder der vier Werte allein zählt als Änderung.
  for (const anders of [{ betrag: '241' }, { zyklus: 'halbjahr' }, { faelligkeitsmonat: '4' }, { ansparen: '' }]) {
    const geaendert = aendern(rechtsschutz, { ...rechtsschutzEingabe, ...anders, abMonat: '2027-06' });
    assert.deepEqual(geaendert.sollStaende.map((s) => s.abMonat), ['2027-01', '2027-06'], JSON.stringify(anders));
  }
});

test('Spec 002, Kriterium 14: neues Soll ab April 2027 lässt frühere Monate unverändert', () => {
  const miete = anlegen(mieteEingabe);
  const geaendert = aendern(miete, { ...mieteEingabe, betrag: '1600', abMonat: '2027-04' });

  for (const monat of ['2026-12', '2027-01', '2027-02', '2027-03']) {
    assert.equal(sollRappen(geaendert, monat), 150000, monat);
  }
  assert.equal(sollRappen(geaendert, '2027-04'), 160000);
  assert.equal(sollRappen(geaendert, '2028-01'), 160000);

  // Für die Postenliste im Dezember 2026: geplante Änderung ab April 2027
  assert.deepEqual(geplanteAenderungen(geaendert, '2026-12'), [stand('2027-04', 160000, { rest: false, fest: false })]);
  assert.deepEqual(geplanteAenderungen(geaendert, '2027-04'), []);

  // Der ursprüngliche Posten bleibt unverändert.
  assert.equal(miete.sollStaende.length, 1);
});

test('Neuer Stand dazwischen lässt spätere geplante Stände bestehen', () => {
  let miete = anlegen(mieteEingabe);
  miete = aendern(miete, { ...mieteEingabe, betrag: '1600', abMonat: '2027-04' });
  miete = aendern(miete, { ...mieteEingabe, betrag: '1550', abMonat: '2027-01' });

  assert.equal(sollRappen(miete, '2026-12'), 150000);
  assert.equal(sollRappen(miete, '2027-01'), 155000);
  assert.equal(sollRappen(miete, '2027-03'), 155000);
  assert.equal(sollRappen(miete, '2027-04'), 160000);
});

test('Stand im selben Monat ersetzt den bisherigen Stand', () => {
  const staende = sollStandSetzen(
    [stand('2026-12', 150000), stand('2027-04', 160000)],
    stand('2027-04', 170000, { zyklus: 'quartal', faelligkeitsmonat: 1, ansparen: true }),
  );
  assert.deepEqual(staende, [
    stand('2026-12', 150000),
    stand('2027-04', 170000, { zyklus: 'quartal', faelligkeitsmonat: 1, ansparen: true }),
  ]);
});

test('«Gilt ab» vor dem bisherigen Start verschiebt den Start nach vorne', () => {
  const miete = anlegen(mieteEingabe);
  const geaendert = aendern(miete, { ...mieteEingabe, betrag: '1400', abMonat: '2026-10' });
  assert.deepEqual(geaendert.sollStaende.map((s) => s.abMonat), ['2026-10', '2026-12']);
  assert.equal(erscheintIn(geaendert, '2026-10'), true);
  assert.equal(sollRappen(geaendert, '2026-12'), 150000);
});

test('Rhythmus wechseln: von monatlich zu jährlich ohne Ansparen', () => {
  const streaming = anlegen({ ...mieteEingabe, name: 'Streaming', betrag: '25' });
  const geaendert = aendern(streaming, {
    ...mieteEingabe,
    name: 'Streaming',
    betrag: '25',
    zyklus: 'jaehrlich',
    faelligkeitsmonat: '6',
  });
  assert.equal(geaendert.sollStaende.length, 1); // gleicher Monat: ersetzt
  assert.equal(erscheintIn(geaendert, '2027-05'), false);
  assert.equal(erscheintIn(geaendert, '2027-06'), true);
});

// ---------------------------------------------------------------------------
// Aus Spec 004, Teil 1a: Rhythmus-Posten ohne Ansparen (so, wie sie das
// Formular heute anlegt)

const versicherungEingabe = {
  name: 'Versicherung',
  betrag: '240',
  zyklus: 'jaehrlich',
  faelligkeitsmonat: '3',
  abMonat: '2027-01',
};

test('Ohne Ansparen: Wechsel auf monatlich ab April 2027 wirkt nicht zurück', () => {
  const geaendert = aendern(anlegen(versicherungEingabe), {
    ...versicherungEingabe,
    betrag: '20',
    zyklus: 'monatlich',
    abMonat: '2027-04',
  });
  // Januar bis März 2027 wie bisher: jährlich, nur im März
  assert.deepEqual(
    ['2027-01', '2027-02', '2027-03'].filter((m) => erscheintIn(geaendert, m)),
    ['2027-03'],
  );
  assert.deepEqual(monatsSoll(geaendert, '2027-03'), chf(24000));
  assert.equal(geltenderSollStand(geaendert, '2027-03').zyklus, 'jaehrlich');
  // Ab April 2027 monatlich in jedem Monat
  for (const monat of ['2027-04', '2027-05', '2028-03']) {
    assert.deepEqual(monatsSoll(geaendert, monat), chf(2000), monat);
  }
});

test('Ohne Ansparen: Fälligkeitsmonat ändern ab Juli 2027 wirkt nicht zurück', () => {
  const geaendert = aendern(anlegen(versicherungEingabe), {
    ...versicherungEingabe,
    faelligkeitsmonat: '9',
    abMonat: '2027-07',
  });
  const monate = ['2027-03', '2027-09', '2028-03', '2028-09'];
  assert.deepEqual(monate.filter((m) => erscheintIn(geaendert, m)), ['2027-03', '2027-09', '2028-09']);
});

test('Ohne Ansparen: gleiche Werte erzeugen keinen neuen Soll-Stand, jeder geänderte Wert schon', () => {
  const versicherung = anlegen(versicherungEingabe);
  const unveraendert = aendern(versicherung, { ...versicherungEingabe, name: 'Hausrat', abMonat: '2027-06' });
  assert.equal(unveraendert.name, 'Hausrat');
  assert.deepEqual(unveraendert.sollStaende, versicherung.sollStaende);

  for (const anders of [{ betrag: '241' }, { zyklus: 'monatlich' }, { faelligkeitsmonat: '4' }, { ansparen: 'ja' }]) {
    const geaendert = aendern(versicherung, { ...versicherungEingabe, ...anders, abMonat: '2027-06' });
    assert.deepEqual(geaendert.sollStaende.map((s) => s.abMonat), ['2027-01', '2027-06'], JSON.stringify(anders));
  }
});
