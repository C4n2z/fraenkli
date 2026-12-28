// Tests für src/repository/speicher.js (Spec 002, «Speicher» und
// Akzeptanzkriterium 8). Jeder Test bekommt einen frischen Speicher.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleSpeicher } = require('../src/repository/speicher');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });
// Ein Soll-Stand (Spec 004). Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: chf(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

function posten(id, name) {
  return {
    id,
    name,
    sollStaende: [stand('2026-12', 60000)],
  };
}

test('Ein neuer Speicher ist leer', async () => {
  const speicher = erstelleSpeicher();
  assert.deepEqual(await speicher.postenAlle(), []);
  assert.equal(await speicher.postenFinden('gibt-es-nicht'), null);
});

test('Gespeicherte Posten lassen sich finden und ersetzen', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Miete'));
  assert.equal((await speicher.postenFinden('p1')).name, 'Miete');

  await speicher.postenSpeichern({ ...posten('p1', 'Wohnung') });
  assert.equal((await speicher.postenFinden('p1')).name, 'Wohnung');
  assert.equal((await speicher.postenAlle()).length, 1);
});

test('postenAlle sortiert alphabetisch, ohne Gross-/Kleinschreibung', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Versicherung'));
  await speicher.postenSpeichern(posten('p2', 'lebensmittel'));
  await speicher.postenSpeichern(posten('p3', 'Miete'));
  await speicher.postenSpeichern(posten('p4', 'Ärztin'));
  const namen = (await speicher.postenAlle()).map((p) => p.name);
  assert.deepEqual(namen, ['Ärztin', 'lebensmittel', 'Miete', 'Versicherung']);
});

test('Geliefertes Objekt ändern ändert den Speicher nicht', async () => {
  const speicher = erstelleSpeicher();
  const original = posten('p1', 'Miete');
  await speicher.postenSpeichern(original);
  original.name = 'Verändert';
  original.sollStaende[0].betrag.rappen = 1;

  const gefunden = await speicher.postenFinden('p1');
  gefunden.name = 'Auch verändert';
  (await speicher.postenAlle())[0].sollStaende.push(stand('2030-01', 1));

  const nochmals = await speicher.postenFinden('p1');
  assert.equal(nochmals.name, 'Miete');
  assert.deepEqual(nochmals.sollStaende, [stand('2026-12', 60000)]);
});

test('postenSpeichern verlangt eine ID', async () => {
  const speicher = erstelleSpeicher();
  await assert.rejects(speicher.postenSpeichern({ name: 'Miete' }), TypeError);
  await assert.rejects(speicher.postenSpeichern(null), TypeError);
});

test('Ist setzen, finden und mit null löschen', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Lebensmittel'));
  assert.equal(await speicher.istFinden('p1', '2026-12'), null);

  await speicher.istSetzen('p1', '2026-12', chf(64500));
  assert.deepEqual(await speicher.istFinden('p1', '2026-12'), chf(64500));
  assert.equal(await speicher.istFinden('p1', '2026-11'), null);

  await speicher.istSetzen('p1', '2026-12', chf(0));
  assert.deepEqual(await speicher.istFinden('p1', '2026-12'), chf(0));

  await speicher.istSetzen('p1', '2026-12', null);
  assert.equal(await speicher.istFinden('p1', '2026-12'), null);
});

test('istSetzen lehnt unbekannte Posten und ungültige Monate ab', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Lebensmittel'));
  await assert.rejects(speicher.istSetzen('gibt-es-nicht', '2026-12', chf(100)), RangeError);
  await assert.rejects(speicher.istSetzen('p1', '2026-13', chf(100)), RangeError);
});

test('istSetzen lehnt ungültige Beträge ab und speichert nichts', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Lebensmittel'));
  const ungueltig = [
    undefined,
    {},
    'CHF 5',
    { rappen: -1, waehrung: 'CHF' },
    { rappen: 1.5, waehrung: 'CHF' },
    { rappen: 100 },
    { rappen: 100, waehrung: '' },
  ];
  for (const betrag of ungueltig) {
    await assert.rejects(speicher.istSetzen('p1', '2026-12', betrag), TypeError, JSON.stringify(betrag));
  }
  assert.equal(await speicher.istFinden('p1', '2026-12'), null);
});

test('Kriterium 8: Löschen entfernt den Posten und alle seine Ist-Einträge', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Lebensmittel'));
  await speicher.postenSpeichern(posten('p2', 'Streaming'));
  await speicher.istSetzen('p1', '2026-12', chf(64500));
  await speicher.istSetzen('p1', '2027-01', chf(58000));
  await speicher.istSetzen('p2', '2026-12', chf(2500));

  assert.equal(await speicher.postenLoeschen('p1'), true);

  assert.equal(await speicher.postenFinden('p1'), null);
  assert.equal(await speicher.istFinden('p1', '2026-12'), null);
  assert.equal(await speicher.istFinden('p1', '2027-01'), null);
  // Der andere Posten und sein Ist bleiben.
  assert.equal((await speicher.postenFinden('p2')).name, 'Streaming');
  assert.deepEqual(await speicher.istFinden('p2', '2026-12'), chf(2500));

  // Ein neu angelegter Posten mit derselben ID erbt keine alten Ist-Einträge.
  await speicher.postenSpeichern(posten('p1', 'Lebensmittel'));
  assert.equal(await speicher.istFinden('p1', '2026-12'), null);
});

test('Löschen eines unbekannten Postens gibt false zurück', async () => {
  const speicher = erstelleSpeicher();
  assert.equal(await speicher.postenLoeschen('gibt-es-nicht'), false);
});

test('Zwei Speicher teilen keine Daten', async () => {
  const a = erstelleSpeicher();
  const b = erstelleSpeicher();
  await a.postenSpeichern(posten('p1', 'Miete'));
  assert.deepEqual(await b.postenAlle(), []);
});

// Spec 005: Personen mit Beiträgen.
function person(id, name, rappen = 280000) {
  return { id, name, beitragsStaende: [{ abMonat: '2026-12', betrag: chf(rappen) }] };
}

test('Personen: leer, speichern, finden, ersetzen', async () => {
  const speicher = erstelleSpeicher();
  assert.deepEqual(await speicher.personenAlle(), []);
  assert.equal(await speicher.personFinden('gibt-es-nicht'), null);

  await speicher.personSpeichern(person('a1', 'Alex'));
  assert.equal((await speicher.personFinden('a1')).name, 'Alex');
  await speicher.personSpeichern(person('a1', 'Alexa'));
  assert.equal((await speicher.personFinden('a1')).name, 'Alexa');
  assert.equal((await speicher.personenAlle()).length, 1);
  // Personen und Posten sind getrennt
  assert.deepEqual(await speicher.postenAlle(), []);
});

test('personenAlle sortiert alphabetisch, ohne Gross-/Kleinschreibung', async () => {
  const speicher = erstelleSpeicher();
  await speicher.personSpeichern(person('s1', 'Sam'));
  await speicher.personSpeichern(person('a1', 'alex'));
  assert.deepEqual((await speicher.personenAlle()).map((p) => p.name), ['alex', 'Sam']);
});

test('Personen: hinein und heraus gehen Kopien', async () => {
  const speicher = erstelleSpeicher();
  const original = person('a1', 'Alex');
  await speicher.personSpeichern(original);
  original.beitragsStaende[0].betrag.rappen = 1;
  const gefunden = await speicher.personFinden('a1');
  gefunden.beitragsStaende[0].betrag.rappen = 2;
  (await speicher.personenAlle())[0].name = 'Verändert';
  assert.deepEqual(await speicher.personFinden('a1'), person('a1', 'Alex'));
});

test('personSpeichern lehnt Personen ohne ID oder ohne Beitragsstand ab', async () => {
  const speicher = erstelleSpeicher();
  await assert.rejects(speicher.personSpeichern({ name: 'Alex', beitragsStaende: [] }), TypeError);
  await assert.rejects(speicher.personSpeichern({ id: '', name: 'Alex' }), TypeError);
  await assert.rejects(speicher.personSpeichern({ id: 'a1', name: 'Alex', beitragsStaende: [] }), TypeError);
  await assert.rejects(speicher.personSpeichern(null), TypeError);
});

// Töpfe und Bewegungen (Spec 006, Teil 1b).
// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten (ausser die
// Zugehörigkeiten stehen in felder).
function topf(id, postenId, felder = {}) {
  const t = {
    id,
    name: 'Kaution',
    startMonat: '2026-12',
    startbetrag: chf(100000),
    zielbetrag: null,
    startschuld: chf(0),
    startschuldText: '',
    ...felder,
  };
  return { zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }], ...t };
}

function bewegung(id, topfId, monat, art = 'auszahlung', rappen = 5000, schuldner = undefined) {
  // Entnahme und Ausgleich brauchen einen Schuldner (Spec 006b), sonst keiner.
  const standard = art === 'auszahlung' ? null : { art: 'konto', id: null, text: '' };
  return { id, topfId, monat, art, betrag: chf(rappen), text: '', schuldner: schuldner === undefined ? standard : schuldner };
}

test('Töpfe speichern, finden, nach Name sortieren, per Posten finden', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  assert.deepEqual(await speicher.toepfeAlle(), []);
  await speicher.topfSpeichern(topf('t1', 'p1', { name: 'kaution' }));
  await speicher.topfSpeichern(topf('t2', 'p2', { name: 'Auto' }));

  assert.deepEqual((await speicher.toepfeAlle()).map((t) => t.name), ['Auto', 'kaution']);
  assert.deepEqual((await speicher.topfFinden('t1')).zugehoerigkeiten, [
    { postenId: 'p1', abMonat: '2026-12', bisMonat: null },
  ]);
  assert.equal(await speicher.topfFinden('gibt-es-nicht'), null);
  assert.deepEqual((await speicher.toepfeZuPosten('p2')).map((t) => t.id), ['t2']);
  assert.deepEqual(await speicher.toepfeZuPosten('gibt-es-nicht'), []);

  // Ersetzen mit gleicher ID.
  await speicher.topfSpeichern(topf('t1', 'p1', { name: 'Reserve' }));
  assert.equal((await speicher.topfFinden('t1')).name, 'Reserve');
  assert.equal((await speicher.toepfeAlle()).length, 2);
});

test('topfSpeichern: Posten muss es geben und hat höchstens einen Topf (Kriterium 15)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await assert.rejects(speicher.topfSpeichern(topf('', 'p1')), TypeError);
  await assert.rejects(speicher.topfSpeichern(topf('t1', 'gibt-es-nicht')), RangeError);
  await assert.rejects(speicher.topfSpeichern(topf('t1', 'p1', { startMonat: '2026-13' })), RangeError);
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await assert.rejects(speicher.topfSpeichern(topf('t2', 'p1')), /schon einen Topf/);
});

test('Bewegungen speichern, nach Monat liefern, finden und löschen', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-04'));
  await speicher.bewegungSpeichern(bewegung('b2', 't1', '2027-01'));
  await speicher.bewegungSpeichern(bewegung('b3', 't1', '2027-04', 'entnahme'));

  assert.deepEqual((await speicher.bewegungenZuTopf('t1')).map((b) => b.id), ['b2', 'b1', 'b3']);
  assert.deepEqual(await speicher.bewegungenZuTopf('anderer'), []);
  assert.equal((await speicher.bewegungenAlle()).length, 3);
  assert.equal((await speicher.bewegungFinden('b3')).art, 'entnahme');
  assert.equal(await speicher.bewegungFinden('gibt-es-nicht'), null);

  assert.equal(await speicher.bewegungLoeschen('b1'), true);
  assert.equal(await speicher.bewegungLoeschen('b1'), false);
  assert.deepEqual((await speicher.bewegungenZuTopf('t1')).map((b) => b.id), ['b2', 'b3']);
});

test('bewegungSpeichern: Topf muss es geben, Monat ab Start, Betrag > 0', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await assert.rejects(speicher.bewegungSpeichern(bewegung('', 't1', '2027-01')), TypeError);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 'gibt-es-nicht', '2027-01')), RangeError);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 't1', '2026-11')), RangeError);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', 'entnahme', 0)), TypeError);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', 'entnahme', 1.5)), TypeError);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', 'Auszahlung')), /Ungültige Art/);
  await assert.rejects(speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', null)), /Ungültige Art/);
  assert.deepEqual(await speicher.bewegungenAlle(), []);
});

test('bewegungSpeichern: Schuldner Pflicht bei Entnahme, nie bei Auszahlung (Spec 006b)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await speicher.topfSpeichern(topf('t2', 'p2', { name: 'Auto' }));
  await speicher.personSpeichern({ id: 'alex', name: 'Alex', beitragsStaende: [{ abMonat: '2026-12', betrag: chf(1000) }] });
  const entnahme = (id, schuldner) => bewegung(id, 't1', '2027-01', 'entnahme', 5000, schuldner);

  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', null)), /brauchen einen Schuldner/);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'topf', id: 't1', text: '' })), RangeError);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'topf', id: 'gibt-es-nicht', text: '' })), RangeError);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'person', id: 'gibt-es-nicht', text: '' })), RangeError);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'sonstiges', id: null, text: ' ab ' })), TypeError);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'sonstiges', id: null, text: 'x'.repeat(51) })), TypeError);
  await assert.rejects(speicher.bewegungSpeichern(entnahme('b1', { art: 'nachbar', id: null, text: '' })), TypeError);
  const konto = { art: 'konto', id: null, text: '' };
  await assert.rejects(
    speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', 'auszahlung', 5000, konto)),
    /keinen Schuldner/,
  );
  assert.deepEqual(await speicher.bewegungenAlle(), []);

  await speicher.bewegungSpeichern(entnahme('b1', { art: 'topf', id: 't2', text: '' }));
  await speicher.bewegungSpeichern(entnahme('b2', { art: 'person', id: 'alex', text: '' }));
  await speicher.bewegungSpeichern(entnahme('b3', { art: 'sonstiges', id: null, text: 'Velo-Reparatur' }));
  await speicher.bewegungSpeichern(entnahme('b4', konto));
  // Auch ein Ausgleich braucht einen Schuldner (Teil 2c).
  await assert.rejects(
    speicher.bewegungSpeichern(bewegung('b5', 't1', '2027-02', 'ausgleich', 1000, null)),
    /brauchen einen Schuldner/,
  );
  await speicher.bewegungSpeichern(bewegung('b5', 't1', '2027-02', 'ausgleich', 1000, { art: 'topf', id: 't2', text: '' }));
  await speicher.bewegungSpeichern(bewegung('b6', 't2', '2026-12', 'auszahlung', 1000));
  assert.deepEqual((await speicher.bewegungFinden('b1')).schuldner, { art: 'topf', id: 't2', text: '' });
  // bewegungenAlle ist nach Monat sortiert, im selben Monat wie erfasst.
  const alle = await speicher.bewegungenAlle();
  assert.deepEqual(alle.map((b) => b.id), ['b6', 'b1', 'b2', 'b3', 'b4', 'b5']);
});

// Ein Posten, der ab Dezember 2026 den Rest bekommt (Spec 005).
const restStand = () => stand('2026-12', 0, { betrag: null, rest: true });

test('topfSpeichern: Startschuldner Pflicht bei Startschuld, sonst keiner (Spec 006b)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  await speicher.personSpeichern({ id: 'a1', name: 'Alex', beitragsStaende: [{ abMonat: '2026-01', betrag: chf(100) }] });
  await speicher.topfSpeichern(topf('t2', 'p2', { name: 'Auto' }));
  const mitSchuld = (startschuldner) =>
    topf('t1', 'p1', { startschuld: chf(30000), startschuldText: 'Bremsen', startschuldner });

  // Mit Startschuld braucht es einen gültigen Schuldner.
  await assert.rejects(speicher.topfSpeichern(mitSchuld(null)), TypeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld(undefined)), TypeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld({ art: 'topf', id: 't1', text: '' })), RangeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld({ art: 'topf', id: 'gibt-es-nicht', text: '' })), RangeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld({ art: 'person', id: 'gibt-es-nicht', text: '' })), RangeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld({ art: 'sonstiges', id: null, text: 'ab' })), TypeError);
  await assert.rejects(speicher.topfSpeichern(mitSchuld({ art: 'unbekannt', id: null, text: '' })), TypeError);
  assert.equal(await speicher.topfFinden('t1'), null);

  for (const s of [
    { art: 'topf', id: 't2', text: '' },
    { art: 'person', id: 'a1', text: '' },
    { art: 'konto', id: null, text: '' },
    { art: 'sonstiges', id: null, text: 'Velo-Reparatur' },
  ]) {
    await speicher.topfSpeichern(mitSchuld(s));
    assert.deepEqual((await speicher.topfFinden('t1')).startschuldner, s);
  }

  // Ohne Startschuld gibt es keinen Startschuldner.
  await assert.rejects(
    speicher.topfSpeichern(topf('t1', 'p1', { startschuldner: { art: 'konto', id: null, text: '' } })),
    TypeError,
  );
  await speicher.topfSpeichern(topf('t1', 'p1', { startschuldner: null }));
  assert.equal((await speicher.topfFinden('t1')).startschuldner, null);
});

// Die frühere Regel «Der Posten eines Topfs lässt sich nicht ändern» gilt
// seit Spec 008 nicht mehr: Posten kommen dazu oder fallen weg. Die neuen
// Regeln prüfen die Tests «Zugehörigkeiten» weiter unten.
test('topfSpeichern: kein Topf beim Restposten, Start nicht nach erster Bewegung', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern({ ...posten('p-rest', 'Sparen'), sollStaende: [restStand()] });
  await assert.rejects(speicher.topfSpeichern(topf('t0', 'p-rest')), /den Rest bekommt/);

  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  await speicher.topfSpeichern(topf('t1', 'p1'));

  await speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-03'));
  await assert.rejects(
    speicher.topfSpeichern(topf('t1', 'p1', { startMonat: '2027-04' })),
    /nach der ersten Bewegung/,
  );
  await speicher.topfSpeichern(topf('t1', 'p1', { startMonat: '2027-03' }));
  assert.equal((await speicher.topfFinden('t1')).startMonat, '2027-03');
  assert.equal(await speicher.topfFinden('t0'), null);
});

test('postenSpeichern: ein Posten mit Topf kann nicht den Rest bekommen (Kriterium 15)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await assert.rejects(
    speicher.postenSpeichern({ ...posten('p1', 'Kaution'), sollStaende: [restStand()] }),
    /mit Topf/,
  );
  assert.equal((await speicher.postenFinden('p1')).sollStaende[0].rest, undefined);
});

test('Töpfe und Bewegungen: hinein und heraus gehen Kopien', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  const original = topf('t1', 'p1');
  await speicher.topfSpeichern(original);
  original.startbetrag.rappen = 1;
  const b = bewegung('b1', 't1', '2027-01');
  await speicher.bewegungSpeichern(b);
  b.betrag.rappen = 1;

  (await speicher.topfFinden('t1')).name = 'Verändert';
  (await speicher.bewegungenZuTopf('t1'))[0].betrag.rappen = 2;
  assert.equal((await speicher.topfFinden('t1')).startbetrag.rappen, 100000);
  assert.equal((await speicher.topfFinden('t1')).name, 'Kaution');
  assert.equal((await speicher.bewegungFinden('b1')).betrag.rappen, 5000);
});

test('istVerlauf: alle Ist-Einträge eines Postens, ältester Monat zuerst', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Rechtsschutz'));
  await speicher.postenSpeichern(posten('p2', 'Miete'));
  await speicher.istSetzen('p1', '2027-02', chf(2000));
  await speicher.istSetzen('p1', '2026-12', chf(2000));
  await speicher.istSetzen('p2', '2027-01', chf(150000));
  await speicher.istSetzen('p1', '2027-01', chf(0));

  const verlauf = await speicher.istVerlauf('p1');
  assert.deepEqual([...verlauf.keys()], ['2026-12', '2027-01', '2027-02']);
  assert.deepEqual(verlauf.get('2027-01'), chf(0));
  assert.deepEqual([...(await speicher.istVerlauf('gibt-es-nicht')).keys()], []);

  verlauf.get('2026-12').rappen = 1;
  assert.deepEqual(await speicher.istFinden('p1', '2026-12'), chf(2000));
});

test('Posten löschen löscht auch seinen Topf und alle Bewegungen (Kriterium 17)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await speicher.topfSpeichern(topf('t2', 'p2', { name: 'Auto' }));
  await speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01'));
  await speicher.bewegungSpeichern(bewegung('b2', 't2', '2027-01'));

  assert.equal(await speicher.postenLoeschen('p1'), true);
  assert.equal(await speicher.topfFinden('t1'), null);
  assert.equal(await speicher.bewegungFinden('b1'), null);
  // Der andere Topf bleibt.
  assert.equal((await speicher.topfFinden('t2')).name, 'Auto');
  assert.deepEqual((await speicher.bewegungenAlle()).map((b) => b.id), ['b2']);
});

// Löschsperren (Spec 006b, «Löschen», Kriterium 11).
const AN_P2_TOPF = { art: 'topf', id: 't2', text: '' };

test('Posten löschen: nichts gelöscht, solange sein Topf Gläubiger oder Schuldner ist', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.postenSpeichern(posten('p2', 'Auto'));
  await speicher.topfSpeichern(topf('t1', 'p1'));
  await speicher.topfSpeichern(topf('t2', 'p2', { name: 'Auto' }));
  // Auto (t2) schuldet Kaution (t1) CHF 200.00.
  await speicher.bewegungSpeichern(bewegung('b1', 't1', '2027-01', 'entnahme', 20000, AN_P2_TOPF));

  await assert.rejects(speicher.postenLoeschen('p1'), RangeError);
  await assert.rejects(speicher.postenLoeschen('p2'), RangeError);
  assert.equal((await speicher.postenFinden('p1')).name, 'Kaution');
  assert.equal((await speicher.topfFinden('t2')).name, 'Auto');
  assert.deepEqual((await speicher.bewegungenAlle()).map((b) => b.id), ['b1']);

  // Ganz zurückgezahlt: beide lassen sich löschen.
  await speicher.bewegungSpeichern(bewegung('b2', 't1', '2027-02', 'ausgleich', 20000, AN_P2_TOPF));
  assert.equal(await speicher.postenLoeschen('p2'), true);
  assert.equal(await speicher.postenLoeschen('p1'), true);
});

test('Person löschen: unbekannt false, mit offener Schuld abgelehnt, sonst gelöscht', async () => {
  const speicher = erstelleSpeicher();
  await speicher.personSpeichern(person('alex', 'Alex'));
  await speicher.personSpeichern(person('sam', 'Sam'));
  await speicher.postenSpeichern(posten('p1', 'Kaution'));
  await speicher.topfSpeichern(
    topf('t1', 'p1', {
      startschuld: chf(10000),
      startschuldText: 'Brille',
      startschuldner: { art: 'person', id: 'alex', text: '' },
    }),
  );

  assert.equal(await speicher.personLoeschen('gibt-es-nicht'), false);
  await assert.rejects(speicher.personLoeschen('alex'), RangeError);
  assert.equal((await speicher.personFinden('alex')).name, 'Alex');
  assert.equal(await speicher.personLoeschen('sam'), true);
  assert.equal(await speicher.personFinden('sam'), null);
  assert.deepEqual((await speicher.personenAlle()).map((p) => p.id), ['alex']);
});
