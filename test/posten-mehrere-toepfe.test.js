// Tests für Spec 008, Teil 5c-1: Ein Posten, der nacheinander zu zwei
// Töpfen gehört (Entscheid von Can, 28.12.2026), lässt sich löschen. Jeder
// Topf wird geprüft und behandelt wie bisher ein einzelner.
// Heute ist der 10. Dezember 2026. Alle Namen und Zahlen erfunden.
//
// Beispiel: «Handy-Gerät» gehört von Dezember 2026 bis Februar 2027 zum
// Topf «Handy» (dort bleibt «Handy-Tarif»), ab März 2027 zum Topf
// «Elektronik».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const posten = (id, name, sollStaende = [{ abMonat: '2026-01', betrag: CHF(4000), zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null }]) => ({
  id,
  name,
  sollStaende,
});
const dazu = (postenId, abMonat, bisMonat = null) => ({ postenId, abMonat, bisMonat });
const topf = (id, name, startMonat, zugehoerigkeiten) => ({
  id,
  name,
  startMonat,
  startbetrag: CHF(0),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  startschuldner: null,
  zugehoerigkeiten,
});

const GERAET = posten('h', 'Handy-Gerät');
const TARIF = posten('t', 'Handy-Tarif');
const KABEL = posten('k', 'Kabel');
const HANDY = topf('t-handy', 'Handy', '2026-12', [dazu('h', '2026-12', '2027-02'), dazu('t', '2026-12')]);
const ELEKTRONIK = topf('t-elektro', 'Elektronik', '2027-03', [dazu('h', '2027-03')]);

const bewegung = (id, topfId, monat, felder = {}) => ({
  id,
  topfId,
  monat,
  art: 'auszahlung',
  betrag: CHF(2000),
  text: '',
  schuldner: null,
  ...felder,
});

async function speicherMitZweiToepfen() {
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  // Absichtlich zuerst der spätere Topf: Die Reihenfolge kommt von den Monaten.
  await speicher.topfSpeichern(ELEKTRONIK);
  await speicher.topfSpeichern(HANDY);
  await speicher.topfIstSetzen(ELEKTRONIK.id, '2027-03', CHF(4000));
  await speicher.bewegungSpeichern(bewegung('b-e', ELEKTRONIK.id, '2027-03'));
  return speicher;
}

// --- Speicher ---

test('toepfeZuPosten: alle Töpfe nacheinander, in der Reihenfolge, in der der Posten dazukam', async () => {
  const speicher = await speicherMitZweiToepfen();
  assert.deepEqual((await speicher.toepfeZuPosten('h')).map((t) => t.id), ['t-handy', 't-elektro']);
  assert.deepEqual((await speicher.toepfeZuPosten('t')).map((t) => t.id), ['t-handy']);
  assert.deepEqual(await speicher.toepfeZuPosten('k'), []);
  // Heraus gehen Kopien.
  (await speicher.toepfeZuPosten('h'))[0].name = 'Anders';
  assert.equal((await speicher.topfFinden('t-handy')).name, 'Handy');
});

test('toepfeZuPosten: zählt der erste Monat des Postens, nicht der Start des Topfs', async () => {
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  // Beide Töpfe starten im Dezember. «Zubehör» (Name nach «Akku») hat das
  // Gerät nur im Dezember, «Akku» ab Januar.
  await speicher.topfSpeichern(topf('z', 'Zubehör', '2026-12', [dazu('h', '2026-12', '2026-12'), dazu('t', '2026-12')]));
  await speicher.topfSpeichern(topf('a', 'Akku', '2026-12', [dazu('k', '2026-12'), dazu('h', '2027-01')]));
  assert.deepEqual((await speicher.toepfeZuPosten('h')).map((t) => t.id), ['z', 'a']);
});

test('Posten in zwei Töpfen löschen: der eine bleibt, der andere geht mit Ist und Bewegungen', async () => {
  const speicher = await speicherMitZweiToepfen();
  assert.equal(await speicher.postenLoeschen('h'), true);
  assert.equal(await speicher.postenFinden('h'), null);
  // Handy bleibt mit dem Tarif.
  assert.deepEqual((await speicher.topfFinden('t-handy')).zugehoerigkeiten, [dazu('t', '2026-12')]);
  // Elektronik hatte nur das Gerät: weg, samt Ist und Bewegungen.
  assert.equal(await speicher.topfFinden('t-elektro'), null);
  assert.equal(await speicher.bewegungFinden('b-e'), null);
  assert.deepEqual([...(await speicher.topfIstVerlauf('t-elektro')).keys()], []);
  // Kein Topf verweist mehr auf den gelöschten Posten.
  for (const t of await speicher.toepfeAlle()) {
    assert.equal(t.zugehoerigkeiten.some((z) => z.postenId === 'h'), false);
  }
});

test('Posten in zwei Töpfen löschen: beide bleiben, wenn beide andere Posten haben', async () => {
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(HANDY);
  await speicher.topfSpeichern({ ...ELEKTRONIK, zugehoerigkeiten: [dazu('k', '2027-03'), dazu('h', '2027-03')] });
  assert.equal(await speicher.postenLoeschen('h'), true);
  assert.deepEqual((await speicher.topfFinden('t-handy')).zugehoerigkeiten, [dazu('t', '2026-12')]);
  assert.deepEqual((await speicher.topfFinden('t-elektro')).zugehoerigkeiten, [dazu('k', '2027-03')]);
});

test('Sperre im zweiten Topf (Rechnung): nichts gelöscht, auch der erste Topf unverändert', async () => {
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(HANDY);
  await speicher.topfSpeichern({ ...ELEKTRONIK, zugehoerigkeiten: [dazu('k', '2027-03'), dazu('h', '2027-03')] });
  await speicher.bewegungSpeichern(bewegung('b-r', ELEKTRONIK.id, '2027-04', { art: 'auszahlung', text: '', postenId: 'h' }));
  await assert.rejects(speicher.postenLoeschen('h'), RangeError);
  assert.equal((await speicher.postenFinden('h')).name, 'Handy-Gerät');
  assert.deepEqual((await speicher.topfFinden('t-handy')).zugehoerigkeiten, HANDY.zugehoerigkeiten);
  assert.equal((await speicher.topfFinden('t-elektro')).zugehoerigkeiten.length, 2);
});

test('Sperre im zweiten Topf (offene Schulden des Topfs, der mitginge): nichts gelöscht', async () => {
  const speicher = await speicherMitZweiToepfen();
  await speicher.bewegungSpeichern(
    bewegung('b-s', ELEKTRONIK.id, '2027-03', { art: 'entnahme', text: 'Ausgeliehen', schuldner: { art: 'konto', id: null, text: '' }}),
  );
  await assert.rejects(speicher.postenLoeschen('h'), RangeError);
  assert.equal((await speicher.postenFinden('h')).name, 'Handy-Gerät');
  assert.deepEqual((await speicher.topfFinden('t-handy')).zugehoerigkeiten, HANDY.zugehoerigkeiten);
  assert.ok(await speicher.topfFinden('t-elektro'));
});

// --- Seiten ---

async function starteApp(t, speicher) {
  const app = erstelleApp({ speicher, jetzt: () => new Date('2026-12-10T12:00:00Z') });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function holen(basis, pfad) {
  const antwort = await fetch(`${basis}${pfad}`);
  return { status: antwort.status, html: await antwort.text() };
}

async function senden(basis, pfad, felder = {}) {
  const antwort = await fetch(`${basis}${pfad}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
  });
  return { status: antwort.status, html: await antwort.text() };
}

test('«Posten löschen?» nennt jeden Topf in Reihenfolge, Löschen geht', async (t) => {
  const speicher = await speicherMitZweiToepfen();
  const basis = await starteApp(t, speicher);
  const { status, html } = await holen(basis, '/budgetposten/h/loeschen');
  assert.equal(status, 200);
  const bleibt =
    'Der Topf «Handy» bleibt mit seinem Stand und seinen Bewegungen. Sein Soll ist danach ohne Handy-Gerät, auch in früheren Monaten.';
  const geht = 'Auch der Topf «Elektronik» und alle seine Bewegungen werden gelöscht.';
  assert.ok(html.includes(bleibt));
  assert.ok(html.includes(geht));
  assert.ok(html.indexOf(bleibt) < html.indexOf(geht));
  assert.ok(html.includes('Ja, Posten löschen'));

  assert.equal((await senden(basis, '/budgetposten/h/loeschen')).status, 303);
  assert.equal(await speicher.postenFinden('h'), null);
  assert.equal(await speicher.topfFinden('t-elektro'), null);
  assert.ok(await speicher.topfFinden('t-handy'));
});

test('«Posten löschen?»: Sperre im zweiten Topf nennt diesen Topf, POST → 409', async (t) => {
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(HANDY);
  await speicher.topfSpeichern({ ...ELEKTRONIK, zugehoerigkeiten: [dazu('k', '2027-03'), dazu('h', '2027-03')] });
  await speicher.bewegungSpeichern(bewegung('b-r', ELEKTRONIK.id, '2027-04', { art: 'auszahlung', text: '', postenId: 'h' }));
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten/h/loeschen');
  assert.ok(html.includes('«Handy-Gerät» lässt sich noch nicht löschen.'));
  assert.ok(html.includes('Im Topf «Elektronik» ist eine bezahlte Rechnung für Handy-Gerät erfasst.'));
  assert.ok(html.includes('href="/toepfe/t-elektro?verlauf=alle">Topf Elektronik ansehen</a>'));
  assert.equal(html.includes('Ja, Posten löschen'), false);
  assert.equal(html.includes('«Handy»'), false);

  const antwort = await senden(basis, '/budgetposten/h/loeschen');
  assert.equal(antwort.status, 409);
  assert.equal((await speicher.postenFinden('h')).name, 'Handy-Gerät');
  assert.deepEqual((await speicher.topfFinden('t-handy')).zugehoerigkeiten, HANDY.zugehoerigkeiten);
});

test('«Posten löschen?»: Sperre im ersten Topf hat Vorrang (Lücke vor heute im ersten)', async (t) => {
  // Ohne Gerät hätte «Handy» im Dezember 2026 keinen Posten (Tarif erst ab
  // Januar), dazu sperren offene Schulden in «Elektronik»: gezeigt wird der
  // erste Topf.
  const speicher = erstelleSpeicher();
  for (const p of [GERAET, TARIF, KABEL]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-handy', 'Handy', '2026-12', [dazu('h', '2026-12', '2027-02'), dazu('t', '2027-01')]));
  await speicher.topfSpeichern(ELEKTRONIK);
  await speicher.bewegungSpeichern(
    bewegung('b-s', ELEKTRONIK.id, '2027-03', { art: 'entnahme', text: 'Ausgeliehen', schuldner: { art: 'konto', id: null, text: '' }}),
  );
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten/h/loeschen');
  assert.ok(html.includes('Ohne Handy-Gerät hätte der Topf «Handy» im Dezember 2026 keinen Posten.'));
  assert.equal(html.includes('Interne Schulden ansehen'), false);
});

test('«Budgetposten bearbeiten»: Rest-Meldung nennt den jüngsten Topf', async (t) => {
  const speicher = await speicherMitZweiToepfen();
  const basis = await starteApp(t, speicher);
  const { status, html } = await senden(basis, '/budgetposten/h', { name: 'Handy-Gerät', zyklus: 'rest', abMonat: '2026-12' });
  assert.equal(status, 400);
  assert.ok(html.includes('Zu diesem Posten gehört der Topf «Elektronik».'));
});
