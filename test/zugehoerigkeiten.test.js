// Tests für Spec 008, Teil 1: Ein Topf gehört zu einem oder mehreren
// Posten (Zugehörigkeiten), hat ein Ist pro Monat, und eine Auszahlung
// weiss, welche Rechnung sie war. Hier nur Speicher und Hilfsfunktionen;
// die Oberfläche kommt in den nächsten Teilen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleSpeicher } = require('../src/repository/speicher');
const {
  gehoertZuIn,
  teilPostenIds,
  ersterMonatOhnePosten,
  topfInMonat,
  einzigerPostenId,
} = require('../src/toepfe');

const chf = (rappen) => ({ rappen, waehrung: 'CHF' });
const posten = (id, name) => ({
  id,
  name,
  sollStaende: [
    { abMonat: '2026-12', betrag: chf(5000), zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null },
  ],
});
const z = (postenId, abMonat, bisMonat = null) => ({ postenId, abMonat, bisMonat });
const topf = (id, zugehoerigkeiten, felder = {}) => ({
  id,
  name: id,
  zugehoerigkeiten,
  startMonat: '2026-12',
  startbetrag: chf(0),
  zielbetrag: null,
  startschuld: chf(0),
  startschuldText: '',
  startschuldner: null,
  ...felder,
});
const auszahlung = (id, topfId, monat, postenId) => ({
  id,
  topfId,
  monat,
  art: 'auszahlung',
  betrag: chf(1000),
  text: '',
  schuldner: null,
  ...(postenId === undefined ? {} : { postenId }),
});

// Topf «Auto» ab Dezember 2026 mit Versicherung und Vignette, dazu zwei
// freie Posten.
async function speicherMitAuto() {
  const speicher = erstelleSpeicher();
  for (const [id, name] of [
    ['p-vers', 'Autoversicherung'],
    ['p-vign', 'Vignette'],
    ['p-rep', 'Reparaturen'],
    ['p-handy', 'Handy'],
  ]) {
    await speicher.postenSpeichern(posten(id, name));
  }
  await speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-vign', '2026-12')]));
  return speicher;
}

// --- Hilfsfunktionen in src/toepfe.js ---

test('gehoertZuIn und teilPostenIds: ab, bis und offen', () => {
  assert.equal(gehoertZuIn(z('p', '2027-01'), '2026-12'), false);
  assert.equal(gehoertZuIn(z('p', '2027-01'), '2027-01'), true);
  assert.equal(gehoertZuIn(z('p', '2027-01', '2027-02'), '2027-02'), true);
  assert.equal(gehoertZuIn(z('p', '2027-01', '2027-02'), '2027-03'), false);

  const t = topf('t', [z('a', '2026-12', '2027-02'), z('b', '2027-01'), z('a', '2027-05')]);
  assert.deepEqual(teilPostenIds(t, '2026-12'), ['a']);
  assert.deepEqual(teilPostenIds(t, '2027-02'), ['a', 'b']);
  assert.deepEqual(teilPostenIds(t, '2027-03'), ['b']);
  assert.deepEqual(teilPostenIds(t, '2027-06'), ['b', 'a']);
});

test('ersterMonatOhnePosten: Lücke, Ende ohne Nachfolger, kein Posten am Start', () => {
  assert.equal(ersterMonatOhnePosten(topf('t', [z('a', '2026-12')])), null);
  assert.equal(ersterMonatOhnePosten(topf('t', [z('a', '2026-12', '2027-02'), z('b', '2027-03')])), null);
  assert.equal(ersterMonatOhnePosten(topf('t', [z('a', '2026-12', '2027-02'), z('b', '2027-04')])), '2027-03');
  assert.equal(ersterMonatOhnePosten(topf('t', [z('a', '2026-12', '2027-02')])), '2027-03');
  assert.equal(ersterMonatOhnePosten(topf('t', [z('a', '2027-01')])), '2026-12');
});

test('topfInMonat und einzigerPostenId', () => {
  const auto = topf('auto', [z('a', '2026-12', '2027-02'), z('b', '2026-12')]);
  const handy = topf('handy', [z('a', '2027-04')]);
  assert.equal(topfInMonat([auto, handy], 'a', '2027-01').id, 'auto');
  assert.equal(topfInMonat([auto, handy], 'a', '2027-03'), null);
  assert.equal(topfInMonat([auto, handy], 'a', '2027-04').id, 'handy');
  assert.equal(einzigerPostenId(handy), 'a');
  assert.throws(() => einzigerPostenId(auto), RangeError);
});

// --- Zugehörigkeiten im Speicher ---

test('Topf mit mehreren Posten speichern; heraus gehen Kopien, bisMonat ist gesetzt', async () => {
  const speicher = await speicherMitAuto();
  const gespeichert = await speicher.topfFinden('auto');
  assert.deepEqual(gespeichert.zugehoerigkeiten, [z('p-vers', '2026-12'), z('p-vign', '2026-12')]);
  gespeichert.zugehoerigkeiten[0].postenId = 'verändert';
  assert.equal((await speicher.topfFinden('auto')).zugehoerigkeiten[0].postenId, 'p-vers');
  // Fehlt bisMonat, gilt die Zugehörigkeit offen.
  await speicher.topfSpeichern(topf('handy', [{ postenId: 'p-handy', abMonat: '2026-12' }]));
  assert.deepEqual((await speicher.topfFinden('handy')).zugehoerigkeiten, [z('p-handy', '2026-12')]);
  assert.equal((await speicher.topfZuPosten('p-vign')).id, 'auto');
});

test('topfSpeichern lehnt ungültige Zugehörigkeiten ab und speichert nichts', async () => {
  const speicher = await speicherMitAuto();
  const falsch = [
    [[], TypeError],
    [undefined, TypeError],
    [[z('gibt-es-nicht', '2026-12')], RangeError],
    [[z('p-rep', '2026-13')], RangeError],
    [[z('p-rep', '2026-12', '2026-11'), z('p-handy', '2026-12')], RangeError],
    [[z('p-rep', '2026-12', 'bald'), z('p-handy', '2026-12')], RangeError],
    // Der erste Posten gehört ab dem Start dazu.
    [[z('p-rep', '2027-01')], /ab dem Start/],
    // Kriterium 10 im Speicher: ab dem Start jeden Monat ein Posten.
    [[z('p-rep', '2026-12', '2027-02')], /März 2027 keinen Posten/],
    [[z('p-rep', '2026-12', '2027-01'), z('p-handy', '2027-03')], /Februar 2027 keinen Posten/],
    // Derselbe Posten doppelt im selben Monat.
    [[z('p-rep', '2026-12'), z('p-rep', '2027-02')], /doppelt/],
  ];
  for (const [zugehoerigkeiten, fehler] of falsch) {
    await assert.rejects(speicher.topfSpeichern(topf('neu', zugehoerigkeiten)), fehler, JSON.stringify(zugehoerigkeiten));
  }
  assert.equal(await speicher.topfFinden('neu'), null);
});

test('Kriterium 3 im Speicher: ein Posten gehört in einem Monat höchstens zu einem Topf', async () => {
  const speicher = await speicherMitAuto();
  await assert.rejects(speicher.topfSpeichern(topf('neu', [z('p-vign', '2026-12')])), /schon einen Topf/);
  // Nimmt Auto die Vignette ab März heraus, darf ein anderer Topf sie ab
  // März haben, aber nicht vorher.
  await speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-vign', '2026-12', '2027-02')]));
  await assert.rejects(
    speicher.topfSpeichern(topf('neu', [z('p-vign', '2027-02')], { startMonat: '2027-02' })),
    /schon einen Topf/,
  );
  await speicher.topfSpeichern(topf('neu', [z('p-vign', '2027-03')], { startMonat: '2027-03' }));
  assert.equal((await speicher.topfFinden('neu')).zugehoerigkeiten[0].abMonat, '2027-03');
});

test('Kriterium 14 im Speicher: der Restposten wird nie Teil eines Topfs', async () => {
  const speicher = await speicherMitAuto();
  const rest = { abMonat: '2026-12', betrag: null, zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null, rest: true };
  await speicher.postenSpeichern({ ...posten('p-sparen', 'Sparen'), sollStaende: [rest] });
  await assert.rejects(
    speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-sparen', '2027-01')])),
    /den Rest bekommt/,
  );
  assert.equal((await speicher.topfFinden('auto')).zugehoerigkeiten.length, 2);
  // Ein Teil-Posten kann auch nicht nachträglich den Rest bekommen.
  await assert.rejects(speicher.postenSpeichern({ ...posten('p-vign', 'Vignette'), sollStaende: [rest] }), /mit Topf/);
});

// --- Ist pro Topf ---

test('Topf-Ist setzen, löschen und als Verlauf liefern; Monat ab Start', async () => {
  const speicher = await speicherMitAuto();
  await speicher.topfIstSetzen('auto', '2027-01', chf(18334));
  await speicher.topfIstSetzen('auto', '2026-12', chf(18334));
  await speicher.topfIstSetzen('auto', '2027-02', chf(0));
  assert.deepEqual([...(await speicher.topfIstVerlauf('auto')).entries()], [
    ['2026-12', chf(18334)],
    ['2027-01', chf(18334)],
    ['2027-02', chf(0)],
  ]);
  await speicher.topfIstSetzen('auto', '2027-02', null);
  assert.deepEqual([...(await speicher.topfIstVerlauf('auto')).keys()], ['2026-12', '2027-01']);
  assert.deepEqual([...(await speicher.topfIstVerlauf('gibt-es-nicht')).keys()], []);

  await assert.rejects(speicher.topfIstSetzen('gibt-es-nicht', '2026-12', chf(1)), RangeError);
  await assert.rejects(speicher.topfIstSetzen('auto', '2026-11', chf(1)), RangeError);
  await assert.rejects(speicher.topfIstSetzen('auto', '2026-13', chf(1)), RangeError);
  await assert.rejects(speicher.topfIstSetzen('auto', '2026-12', chf(-1)), TypeError);
  await assert.rejects(speicher.topfIstSetzen('auto', '2026-12', { rappen: 1 }), TypeError);
  // Das Ist eines Postens im Topf gehört dem Topf.
  await assert.rejects(speicher.istSetzen('p-vign', '2027-01', chf(1)), /gehört in diesem Monat zum Topf/);
});

test('Ist-Übernahme: ein schon eingetragenes Ist wandert ab dem Start zum Topf, zusammengezählt', async () => {
  const speicher = erstelleSpeicher();
  for (const id of ['p-a', 'p-b']) await speicher.postenSpeichern(posten(id, id));
  await speicher.istSetzen('p-a', '2026-11', chf(1000));
  await speicher.istSetzen('p-a', '2026-12', chf(2000));
  await speicher.istSetzen('p-b', '2026-12', chf(500));
  await speicher.istSetzen('p-b', '2027-01', chf(700));

  await speicher.topfSpeichern(topf('t', [z('p-a', '2026-12'), z('p-b', '2026-12')]));
  // November liegt vor dem Start und bleibt beim Posten.
  assert.deepEqual(await speicher.istFinden('p-a', '2026-11'), chf(1000));
  assert.equal(await speicher.istFinden('p-a', '2026-12'), null);
  assert.equal(await speicher.istFinden('p-b', '2027-01'), null);
  assert.deepEqual([...(await speicher.topfIstVerlauf('t')).entries()], [
    ['2026-12', chf(2500)],
    ['2027-01', chf(700)],
  ]);
});

test('Start ändern: früher holt das Ist des Postens, später gibt es ihm zurück (Kriterium 1)', async () => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(posten('p-a', 'A'));
  await speicher.istSetzen('p-a', '2026-11', chf(1000));
  await speicher.topfSpeichern(topf('t', [z('p-a', '2026-12')]));
  await speicher.topfIstSetzen('t', '2026-12', chf(2000));

  await speicher.topfSpeichern(topf('t', [z('p-a', '2026-11')], { startMonat: '2026-11' }));
  assert.equal(await speicher.istFinden('p-a', '2026-11'), null);
  assert.deepEqual((await speicher.topfIstVerlauf('t')).get('2026-11'), chf(1000));

  await speicher.topfSpeichern(topf('t', [z('p-a', '2027-01')], { startMonat: '2027-01' }));
  assert.deepEqual(await speicher.istFinden('p-a', '2026-11'), chf(1000));
  assert.deepEqual(await speicher.istFinden('p-a', '2026-12'), chf(2000));
  assert.deepEqual([...(await speicher.topfIstVerlauf('t')).keys()], []);
});

test('Start nach hinten mit mehreren Posten im frei gewordenen Monat: abgelehnt, nichts geändert', async () => {
  const speicher = await speicherMitAuto();
  await speicher.topfIstSetzen('auto', '2026-12', chf(5000));
  await assert.rejects(
    speicher.topfSpeichern(topf('auto', [z('p-vers', '2027-01'), z('p-vign', '2027-01')], { startMonat: '2027-01' })),
    /Dezember 2026 lässt sich keinem Posten zurückgeben/,
  );
  assert.equal((await speicher.topfFinden('auto')).startMonat, '2026-12');
  assert.deepEqual((await speicher.topfIstVerlauf('auto')).get('2026-12'), chf(5000));
  assert.equal(await speicher.istFinden('p-vers', '2026-12'), null);
});

test('Kriterium 9 im Speicher: Posten ab März herausnehmen; davor unverändert, ab März eigenes Ist', async () => {
  const speicher = await speicherMitAuto();
  for (const monat of ['2026-12', '2027-01', '2027-02', '2027-03']) {
    await speicher.topfIstSetzen('auto', monat, chf(10000));
  }
  await speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-vign', '2026-12', '2027-02')]));
  // Das Ist des Topfs bleibt in allen Monaten, wie es war.
  assert.equal((await speicher.topfIstVerlauf('auto')).size, 4);
  await assert.rejects(speicher.istSetzen('p-vign', '2027-02', chf(1)), /zum Topf/);
  await speicher.istSetzen('p-vign', '2027-03', chf(4000));
  assert.deepEqual(await speicher.istFinden('p-vign', '2027-03'), chf(4000));
  assert.deepEqual(teilPostenIds(await speicher.topfFinden('auto'), '2027-03'), ['p-vers']);
});

// --- Welche Rechnung? ---

test('Auszahlung: Posten bei genau einem Teil-Posten automatisch, sonst Pflicht und nur Teil-Posten', async () => {
  const speicher = await speicherMitAuto();
  await speicher.postenSpeichern(posten('p-solo', 'Solo'));
  await speicher.topfSpeichern(topf('solo', [z('p-solo', '2026-12')]));
  await speicher.bewegungSpeichern(auszahlung('b1', 'solo', '2027-01'));
  assert.equal((await speicher.bewegungFinden('b1')).postenId, 'p-solo');

  await assert.rejects(speicher.bewegungSpeichern(auszahlung('b2', 'auto', '2027-01')), /welche Rechnung/);
  await assert.rejects(speicher.bewegungSpeichern(auszahlung('b2', 'auto', '2027-01', 'p-rep')), /nicht zum Topf/);
  await speicher.bewegungSpeichern(auszahlung('b2', 'auto', '2027-01', 'p-vign'));
  assert.equal((await speicher.bewegungFinden('b2')).postenId, 'p-vign');

  // Entnahme und Ausgleich gehören zu keinem Posten.
  const entnahme = { ...auszahlung('b3', 'auto', '2027-01', 'p-vign'), art: 'entnahme', schuldner: { art: 'konto', id: null, text: '' } };
  await assert.rejects(speicher.bewegungSpeichern(entnahme), /Nur eine Auszahlung/);
  assert.deepEqual((await speicher.bewegungenAlle()).map((b) => b.id), ['b1', 'b2']);
});

test('Herausnehmen gesperrt, solange danach eine Rechnung für den Posten erfasst ist', async () => {
  const speicher = await speicherMitAuto();
  await speicher.bewegungSpeichern(auszahlung('b1', 'auto', '2027-01', 'p-vign'));
  await assert.rejects(
    speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-vign', '2026-12', '2026-12')])),
    /Januar 2027 ist eine Rechnung/,
  );
  await speicher.topfSpeichern(topf('auto', [z('p-vers', '2026-12'), z('p-vign', '2026-12', '2027-01')]));
  assert.equal((await speicher.topfFinden('auto')).zugehoerigkeiten[1].bisMonat, '2027-01');
});

// --- Löschen (Kriterium 11 im Speicher) ---

test('Teil-Posten löschen: mit Rechnung gesperrt, ohne Rechnung geht es, der Topf bleibt', async () => {
  const speicher = await speicherMitAuto();
  await speicher.topfIstSetzen('auto', '2026-12', chf(5000));
  await speicher.bewegungSpeichern(auszahlung('b1', 'auto', '2027-01', 'p-vign'));
  await assert.rejects(speicher.postenLoeschen('p-vign'), /Rechnungen/);
  assert.equal((await speicher.postenFinden('p-vign')).name, 'Vignette');

  assert.equal(await speicher.postenLoeschen('p-vers'), true);
  assert.equal(await speicher.postenFinden('p-vers'), null);
  const auto = await speicher.topfFinden('auto');
  assert.deepEqual(auto.zugehoerigkeiten, [z('p-vign', '2026-12')]);
  assert.deepEqual((await speicher.topfIstVerlauf('auto')).get('2026-12'), chf(5000));
  assert.deepEqual((await speicher.bewegungenAlle()).map((b) => b.id), ['b1']);

  // Letzter Teil-Posten: wie bisher, der Topf geht mit Ist und Bewegungen mit.
  assert.equal(await speicher.postenLoeschen('p-vign'), true);
  assert.equal(await speicher.topfFinden('auto'), null);
  assert.deepEqual(await speicher.bewegungenAlle(), []);
  assert.deepEqual([...(await speicher.topfIstVerlauf('auto')).keys()], []);
});

test('Teil-Posten löschen gesperrt, wenn der Topf danach einen Monat ohne Posten hätte', async () => {
  const speicher = erstelleSpeicher();
  for (const id of ['p-a', 'p-b']) await speicher.postenSpeichern(posten(id, id));
  await speicher.topfSpeichern(topf('t', [z('p-a', '2026-12'), z('p-b', '2027-02')]));
  await assert.rejects(speicher.postenLoeschen('p-a'), /Monat ohne Posten/);
  assert.equal((await speicher.postenFinden('p-a')).name, 'p-a');
  assert.equal((await speicher.topfFinden('t')).zugehoerigkeiten.length, 2);
});
