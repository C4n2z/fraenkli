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
