// Tests für «Neuer Topf» mit Häkchen für mehrere Posten (Spec 008, Teil 5a).
// Jeder Test startet die App mit einem frischen Speicher und dem festen
// Datum 10. Dezember 2026. Die Nummern beziehen sich auf die
// Akzeptanzkriterien der Spec. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const soll = (rappen, felder = {}) => ({
  abMonat: '2026-12',
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});
const jaehrlich = (faelligkeitsmonat) => ({ zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true });

// Das Beispiel der Spec: Topf «Auto» mit vier Posten.
const AUTOVERSICHERUNG = { id: 'p-av', name: 'Autoversicherung', sollStaende: [soll(120000, jaehrlich(3))] };
const VIGNETTE = { id: 'p-vi', name: 'Vignette', sollStaende: [soll(4000, jaehrlich(1))] };
const AUTOSTEUER = { id: 'p-as', name: 'Autosteuer', sollStaende: [soll(36000, jaehrlich(6))] };
const REPARATUREN = { id: 'p-re', name: 'Reparaturen', sollStaende: [soll(5000)] };
const AUTO_POSTEN = [AUTOVERSICHERUNG, VIGNETTE, AUTOSTEUER, REPARATUREN];

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of AUTO_POSTEN) await speicher.postenSpeichern(p);
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

async function seite(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`);
  assert.equal(res.status, 200, pfad);
  return res.text();
}

// Schickt «Neuer Topf» ab. postenIds wird je Häkchen ein eigenes Feld
// postenId, wie es der Browser macht.
function senden(baseUrl, { postenIds = [], ...felder }) {
  const daten = new URLSearchParams(felder);
  for (const id of postenIds) daten.append('postenId', id);
  return fetch(`${baseUrl}/toepfe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: daten.toString(),
    redirect: 'manual',
  });
}

const AUTO_FELDER = { name: 'Auto', startMonat: '2026-12', startbetrag: '0', startschuld: '0.00', startschuldText: '' };

test('Kriterium 2: Neuer Topf «Auto» mit vier Posten, Soll CHF 183.34', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const antwort = await senden(baseUrl, { ...AUTO_FELDER, postenIds: AUTO_POSTEN.map((p) => p.id) });
  assert.equal(antwort.status, 303);
  assert.equal(antwort.headers.get('location'), '/toepfe');

  const [auto] = await speicher.toepfeAlle();
  assert.equal(auto.name, 'Auto');
  // Alphabetisch wie die Häkchen, alle ab dem Start.
  assert.deepEqual(
    auto.zugehoerigkeiten,
    ['p-as', 'p-av', 'p-re', 'p-vi'].map((postenId) => ({ postenId, abMonat: '2026-12', bisMonat: null })),
  );

  const liste = await seite(baseUrl, '/toepfe');
  assert.match(liste, /4 Posten/);
  const detail = await seite(baseUrl, `/toepfe/${auto.id}`);
  assert.match(detail, /<span class="posten-name">4 Posten<\/span> <span class="betrag">CHF 183.34 im Monat/);

  // Kriterium 3: Danach wird keiner der vier mehr angeboten.
  const neu = await seite(baseUrl, '/toepfe/neu');
  assert.doesNotMatch(neu, /type="checkbox"/);
  assert.match(neu, /Alle Budgetposten haben schon einen Topf/);
});

test('Ohne Häkchen: Meldung am Feld und in der Fehlerbox, nichts gespeichert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const antwort = await senden(baseUrl, AUTO_FELDER);
  assert.equal(antwort.status, 400);
  const body = await antwort.text();
  assert.match(body, /<a href="#feld-postenId">Für welche Posten: Bitte mindestens einen Budgetposten wählen.<\/a>/);
  assert.match(body, /<p class="feld-fehler" id="fehler-postenId">Bitte mindestens einen Budgetposten wählen.<\/p>/);
  assert.deepEqual(await speicher.toepfeAlle(), []);
});

test('Bei einem anderen Fehler bleiben alle gesetzten Häkchen gesetzt', async (t) => {
  const { baseUrl } = await starteApp(t);
  const antwort = await senden(baseUrl, { ...AUTO_FELDER, name: '', postenIds: [VIGNETTE.id, REPARATUREN.id] });
  assert.equal(antwort.status, 400);
  const body = await antwort.text();
  const gesetzt = [...body.matchAll(/value="([^"]+)" checked/g)].map((m) => m[1]);
  assert.deepEqual(gesetzt, [REPARATUREN.id, VIGNETTE.id]);
  assert.doesNotMatch(body, /fehler-postenId/);
});

test('Kriterien 3 und 14: Posten mit Topf oder Restposten trotzdem geschickt → abgelehnt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const lebensmittel = { id: 'p-le', name: 'Lebensmittel', sollStaende: [{ ...soll(0), betrag: null, rest: true }] };
  await speicher.postenSpeichern(lebensmittel);
  assert.equal((await senden(baseUrl, { ...AUTO_FELDER, postenIds: [VIGNETTE.id] })).status, 303);

  for (const fremd of [VIGNETTE.id, lebensmittel.id]) {
    const antwort = await senden(baseUrl, { ...AUTO_FELDER, name: 'Zweiter', postenIds: [REPARATUREN.id, fremd] });
    assert.equal(antwort.status, 400, fremd);
    const body = await antwort.text();
    assert.match(body, /Ein gewählter Posten lässt sich nicht nehmen/);
    // Der gültige bleibt gesetzt, der ungültige wird nicht angeboten.
    assert.match(body, new RegExp(`value="${REPARATUREN.id}" checked`));
    assert.doesNotMatch(body, new RegExp(`value="${fremd}"`));
  }
  assert.equal((await speicher.toepfeAlle()).length, 1);
});

test('Ist im Startmonat zweier Posten: Topf-Ist ist die Summe, der Monat zeigt dieselben Zahlen', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.istSetzen(VIGNETTE.id, '2026-12', CHF(334));
  await speicher.istSetzen(REPARATUREN.id, '2026-12', CHF(5000));
  const kopf = (body) => /<div class="kacheln">[\s\S]*?<\/div>\s*<\/div>/.exec(body)[0];
  const vorher = kopf(await seite(baseUrl, '/monat/2026-12'));
  assert.match(vorher, /CHF 53.34/);

  const antwort = await senden(baseUrl, { ...AUTO_FELDER, postenIds: [VIGNETTE.id, REPARATUREN.id] });
  assert.equal(antwort.status, 303);
  const [auto] = await speicher.toepfeAlle();
  assert.deepEqual([...(await speicher.topfIstVerlauf(auto.id))], [['2026-12', CHF(5334)]]);
  assert.equal(await speicher.istFinden(VIGNETTE.id, '2026-12'), null);
  assert.equal(kopf(await seite(baseUrl, '/monat/2026-12')), vorher);
});

test('Formulargrenze: 100 Felder gehen, mehr lehnt der Server mit 413 ab', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  // 5 Felder plus Häkchen: 95 Häkchen sind 100 Felder.
  const viele = (anzahl) => [VIGNETTE.id, ...Array.from({ length: anzahl - 1 }, (_, i) => `p-x${i}`)];
  const grenze = await senden(baseUrl, { ...AUTO_FELDER, postenIds: viele(95) });
  // Angenommen, aber abgelehnt, weil es die anderen Posten nicht gibt.
  assert.equal(grenze.status, 400);
  const zuViel = await senden(baseUrl, { ...AUTO_FELDER, postenIds: viele(96) });
  assert.equal(zuViel.status, 413);
  assert.deepEqual(await speicher.toepfeAlle(), []);
});
