// Tests für Spec 008, Teil 5b: «Posten hinzufügen oder herausnehmen» ab
// einem Monat (Kriterien 9 und 10). Heute ist der 10. Dezember 2026. Die
// Nummern beziehen sich auf die Akzeptanzkriterien der Spec. Alle Daten
// sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zugehoerigkeitenAb, topfSoll } = require('../src/toepfe');
const { postenAenderungPruefen, postenZumAendern } = require('../src/toepfe-eingaben');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (rappen, felder = {}) => ({
  abMonat: '2026-01',
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  fest: false,
  ...felder,
});
const posten = (id, name, s) => ({ id, name, sollStaende: [s] });
const jaehrlich = (id, name, rappen, faelligkeitsmonat) =>
  posten(id, name, stand(rappen, { zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true }));

// Das Beispiel der Spec: Topf «Auto» ab Dezember 2026 mit vier Posten.
const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3);
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1);
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6);
const REPARATUREN = posten('r', 'Reparaturen', stand(5000));
const KINO = posten('k', 'Kino', stand(3000));
const MIETE = posten('m', 'Miete', stand(150000));
const REST = posten('x', 'Sparen', stand(0, { rest: true, betrag: null }));
const ALLE = [STEUER, VERSICHERUNG, KINO, MIETE, REPARATUREN, REST, VIGNETTE];

const dazu = (postenId, abMonat = '2026-12', bisMonat = null) => ({ postenId, abMonat, bisMonat });
const topf = (id, name, zugehoerigkeiten, felder = {}) => ({
  id,
  name,
  startMonat: '2026-12',
  startbetrag: CHF(0),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  startschuldner: null,
  zugehoerigkeiten,
  ...felder,
});
const AUTO = topf('t-auto', 'Auto', [dazu('v'), dazu('g'), dazu('s'), dazu('r')]);
const WOHNEN = topf('t-wohnen', 'Wohnen', [dazu('m')]);
const VIGNETTE_BEZAHLT = {
  id: 'b-vignette',
  topfId: AUTO.id,
  monat: '2027-01',
  art: 'auszahlung',
  betrag: CHF(4000),
  text: '',
  schuldner: null,
  postenId: 'g',
};

async function speicherMitAuto() {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(AUTO);
  await speicher.topfSpeichern(WOHNEN);
  return speicher;
}

async function starteApp(t, speicher) {
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://localhost:${server.address().port}`;
}

async function holen(basis, pfad) {
  const res = await fetch(`${basis}${pfad}`);
  return { status: res.status, html: await res.text() };
}

// Schickt das Formular ab; jedes Häkchen ist ein eigenes Feld postenId.
function senden(basis, topfId, abMonat, postenIds) {
  const daten = new URLSearchParams({ abMonat });
  for (const id of postenIds) daten.append('postenId', id);
  return fetch(`${basis}/toepfe/${topfId}/posten`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: daten.toString(),
    redirect: 'manual',
  });
}

// --- Regel: zugehoerigkeitenAb ---

test('zugehoerigkeitenAb: Posten ab März herausnehmen, davor bleibt alles', () => {
  assert.deepEqual(zugehoerigkeitenAb(AUTO, '2027-03', ['v', 's', 'r']), [
    dazu('v'),
    dazu('g', '2026-12', '2027-02'),
    dazu('s'),
    dazu('r'),
  ]);
});

test('zugehoerigkeitenAb: Posten hinzufügen, die anderen laufen ohne Stückeln weiter', () => {
  assert.deepEqual(zugehoerigkeitenAb(WOHNEN, '2027-02', ['m', 'k']), [dazu('m'), dazu('k', '2027-02')]);
});

test('zugehoerigkeitenAb: ab dem Start fällt eine Zugehörigkeit ganz weg', () => {
  assert.deepEqual(zugehoerigkeitenAb(AUTO, '2026-12', ['v']), [dazu('v')]);
});

test('zugehoerigkeitenAb: eine geplante spätere Änderung wird ersetzt', () => {
  const geplant = topf('t', 'T', [dazu('m'), dazu('g', '2026-12', '2027-04'), dazu('k', '2027-06')]);
  // Ab März: Vignette weiter offen, Kino nicht mehr geplant.
  assert.deepEqual(zugehoerigkeitenAb(geplant, '2027-03', ['m', 'g']), [dazu('m'), dazu('g')]);
});

test('zugehoerigkeitenAb: endet genau im Vormonat und wieder gewählt → läuft weiter', () => {
  const t = topf('t', 'T', [dazu('m'), dazu('g', '2026-12', '2027-02')]);
  assert.deepEqual(zugehoerigkeitenAb(t, '2027-03', ['m', 'g']), [dazu('m'), dazu('g')]);
  // Früher herausgenommen: bleibt, und ab dem Monat kommt ein neues Stück dazu.
  const frueh = topf('t', 'T', [dazu('m'), dazu('g', '2026-12', '2026-12')]);
  assert.deepEqual(zugehoerigkeitenAb(frueh, '2027-03', ['m', 'g']), [
    dazu('m'),
    dazu('g', '2026-12', '2026-12'),
    dazu('g', '2027-03'),
  ]);
});

// --- Eingaben ---

const kontext = (felder = {}) => ({
  topf: AUTO,
  postenListe: ALLE,
  toepfe: [AUTO, WOHNEN],
  bewegungen: [],
  heute: '2026-12',
  ...felder,
});

test('postenAenderungPruefen: gültige Auswahl', () => {
  const { werte, fehler } = postenAenderungPruefen({ abMonat: '2027-03', postenId: ['v', 's', 'r', 'k'] }, kontext());
  assert.deepEqual(fehler, {});
  // Reihenfolge wie die Posten (alphabetisch), jeder einmal.
  assert.deepEqual(werte, { abMonat: '2027-03', postenIds: ['s', 'v', 'k', 'r'] });
});

test('postenAenderungPruefen: kein Häkchen (Kriterium 10)', () => {
  const { fehler } = postenAenderungPruefen({ abMonat: '2027-03' }, kontext());
  assert.equal(
    fehler.postenId,
    'Bitte mindestens einen Posten wählen. Ein Topf gehört immer zu mindestens einem Budgetposten.',
  );
});

test('postenAenderungPruefen: Restposten, Posten aus anderem Topf, unbekannt (Kriterien 3, 14)', () => {
  for (const fremd of ['x', 'm', 'gibt-es-nicht']) {
    const { werte, fehler } = postenAenderungPruefen({ abMonat: '2027-03', postenId: ['v', fremd] }, kontext());
    assert.match(fehler.postenId, /Ein gewählter Posten lässt sich nicht nehmen/, fremd);
    assert.deepEqual(werte.postenIds, ['v']);
  }
});

test('postenAenderungPruefen: Monat vor heute oder vor dem Start', () => {
  assert.equal(
    postenAenderungPruefen({ abMonat: '2026-11', postenId: 'v' }, kontext()).fehler.abMonat,
    'Bitte einen Monat ab Dezember 2026 wählen.',
  );
  assert.equal(
    postenAenderungPruefen({ abMonat: 'quatsch', postenId: 'v' }, kontext()).fehler.abMonat,
    'Bitte einen Monat ab Dezember 2026 wählen.',
  );
  const spaeter = { ...AUTO, startMonat: '2027-04', zugehoerigkeiten: AUTO.zugehoerigkeiten.map((z) => ({ ...z, abMonat: '2027-04' })) };
  assert.equal(
    postenAenderungPruefen({ abMonat: '2027-01', postenId: 'v' }, kontext({ topf: spaeter, toepfe: [spaeter] })).fehler.abMonat,
    'Bitte einen Monat ab April 2027 wählen.',
  );
});

test('postenAenderungPruefen: erfasste Rechnung ab dem Monat für einen herausgenommenen Posten', () => {
  const k = kontext({ bewegungen: [VIGNETTE_BEZAHLT] });
  assert.equal(
    postenAenderungPruefen({ abMonat: '2026-12', postenId: ['v', 's', 'r'] }, k).fehler.abMonat,
    'Im Januar 2027 ist eine bezahlte Rechnung für Vignette erfasst. Bitte einen späteren Monat wählen oder die Rechnung zuerst im Verlauf des Topfs löschen.',
  );
  // Ab Februar geht es: Die Rechnung im Januar bleibt bei der Vignette.
  assert.deepEqual(postenAenderungPruefen({ abMonat: '2027-02', postenId: ['v', 's', 'r'] }, k).fehler, {});
});

test('postenZumAendern: Teil-Posten zuerst, dann die übrigen, mit geplanten Änderungen', () => {
  const geplant = { ...AUTO, zugehoerigkeiten: [dazu('v'), dazu('g', '2026-12', '2027-02'), dazu('k', '2027-04')] };
  const liste = postenZumAendern(geplant, ALLE, [geplant, WOHNEN], '2026-12');
  assert.deepEqual(
    liste.map((e) => [e.posten.name, e.gewaehlt, e.neben]),
    [
      ['Autoversicherung', true, null],
      ['Vignette', true, 'bis Februar 2027'],
      ['Autosteuer', false, null],
      ['Kino', false, 'geplant ab April 2027'],
      ['Reparaturen', false, null],
    ],
  );
});

// --- Seiten ---

test('Formular: geplante Änderung als leiser Zusatz hinter dem Namen', async (t) => {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-h', 'Handy', [dazu('m', '2026-12', '2027-02'), dazu('k', '2027-03')]));
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/toepfe/t-h/posten');
  assert.match(html, /value="m" checked[^>]*> <span>Miete <span class="auswahl-neben">· bis Februar 2027<\/span><\/span>/);
  assert.match(html, /value="k"[^>]*> <span>Kino <span class="auswahl-neben">· geplant ab März 2027<\/span><\/span>/);
});

test('Formular: Monat, Häkchen gesetzt für die vier Posten, freie leer, kein Restposten', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await holen(basis, `/toepfe/${AUTO.id}/posten`);
  assert.equal(status, 200);
  assert.match(html, /<title>Posten hinzufügen oder herausnehmen – Fränkli<\/title>/);
  assert.match(html, /<p class="kopf-nebeninfo">Auto<\/p>/);
  assert.match(html, /<label for="feld-abMonat">Ab welchem Monat\?<\/label>/);
  // Ohne Rückwirkung: kein Monat vor heute.
  assert.ok(!html.includes('value="2026-11"'));
  assert.match(html, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  assert.ok(html.includes('Die Häkchen zeigen den Stand im Dezember 2026.'));
  assert.ok(html.includes('<legend>Welche Posten gehören ab dann dazu?</legend>'));
  const haekchen = [...html.matchAll(/value="([^"]+)"( checked)?[^>]*> <span>([^<]+)<\/span>/g)].map((m) => [
    m[3],
    Boolean(m[2]),
  ]);
  assert.deepEqual(haekchen, [
    ['Autosteuer', true],
    ['Autoversicherung', true],
    ['Reparaturen', true],
    ['Vignette', true],
    ['Kino', false],
  ]);
  assert.ok(html.includes(`<a class="link-zurueck" href="/toepfe/${AUTO.id}/bearbeiten">Abbrechen</a>`));
});

test('Kriterium 9: Vignette ab März herausnehmen', async (t) => {
  const speicher = await speicherMitAuto();
  await speicher.topfIstSetzen(AUTO.id, '2027-02', CHF(18334));
  const basis = await starteApp(t, speicher);
  const antwort = await senden(basis, AUTO.id, '2027-03', ['v', 's', 'r']);
  assert.equal(antwort.status, 303);
  assert.equal(antwort.headers.get('location'), `/toepfe/${AUTO.id}`);

  const auto = await speicher.topfFinden(AUTO.id);
  // Dezember bis Februar unverändert, ab März sinkt das Soll.
  assert.deepEqual(topfSoll(auto, ALLE, '2027-02'), CHF(18334));
  assert.deepEqual(topfSoll(auto, ALLE, '2027-03'), CHF(18000));
  assert.deepEqual((await speicher.topfIstVerlauf(AUTO.id)).get('2027-02'), CHF(18334));

  // Ab März ist die Vignette wieder normal, mit eigenem Ist.
  const { html: februar } = await holen(basis, '/monat/2027-02/ist');
  assert.ok(!februar.includes('id="feld-ist-g"'));
  const { html: maerz } = await holen(basis, '/monat/2027-03/ist');
  assert.ok(maerz.includes('id="feld-ist-g"'));
  assert.ok(maerz.includes('Auto (3 Posten)'));
  await speicher.istSetzen('g', '2027-03', CHF(334));
  assert.deepEqual(await speicher.istFinden('g', '2027-03'), CHF(334));
});

test('Kriterium 10: Den letzten Posten kann man nicht herausnehmen', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const antwort = await senden(basis, WOHNEN.id, '2027-03', []);
  assert.equal(antwort.status, 400);
  const html = await antwort.text();
  assert.match(html, /<title>Fehler: Posten hinzufügen oder herausnehmen – Fränkli<\/title>/);
  assert.ok(html.includes('Ein Topf gehört immer zu mindestens einem Budgetposten.'));
  assert.ok(html.includes('<option value="2027-03" selected>März 2027</option>'));
  // Nach dem Fehler zeigen die Häkchen die eigene Auswahl, nicht den Stand.
  assert.ok(html.includes('<p class="hilfe" id="hilfe-abMonat">Frühere Monate bleiben, wie sie sind.</p>'));
  assert.deepEqual((await speicher.topfFinden(WOHNEN.id)).zugehoerigkeiten, WOHNEN.zugehoerigkeiten);
});

test('Hinzufügen: das Ist des Postens im Monat geht an den Topf', async (t) => {
  const speicher = await speicherMitAuto();
  await speicher.istSetzen('k', '2026-12', CHF(3000));
  await speicher.topfIstSetzen(WOHNEN.id, '2026-12', CHF(150000));
  const basis = await starteApp(t, speicher);
  assert.equal((await senden(basis, WOHNEN.id, '2026-12', ['m', 'k'])).status, 303);
  assert.deepEqual((await speicher.topfIstVerlauf(WOHNEN.id)).get('2026-12'), CHF(153000));
  assert.equal(await speicher.istFinden('k', '2026-12'), null);
});

test('Fehler: Rechnung erfasst, Häkchen bleiben gesetzt, nichts gespeichert', async (t) => {
  const speicher = await speicherMitAuto();
  await speicher.bewegungSpeichern(VIGNETTE_BEZAHLT);
  const basis = await starteApp(t, speicher);
  const antwort = await senden(basis, AUTO.id, '2026-12', ['v', 'r', 'k']);
  assert.equal(antwort.status, 400);
  const html = await antwort.text();
  assert.ok(html.includes('<a href="#feld-abMonat">Ab welchem Monat: Im Januar 2027 ist eine bezahlte Rechnung'));
  assert.match(html, /value="k" checked[^>]*> <span>Kino<\/span>/);
  assert.match(html, /value="g"[^>]*> <span>Vignette<\/span>/);
  assert.doesNotMatch(html, /value="g" checked/);
  assert.deepEqual((await speicher.topfFinden(AUTO.id)).zugehoerigkeiten, AUTO.zugehoerigkeiten);
});

test('Unbekannter Topf → 404', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  assert.equal((await holen(basis, '/toepfe/gibt-es-nicht/posten')).status, 404);
  const daten = new URLSearchParams({ abMonat: '2026-12', postenId: 'v' });
  const antwort = await fetch(`${basis}/toepfe/gibt-es-nicht/posten`, { method: 'POST', body: daten });
  assert.equal(antwort.status, 404);
});

test('«Posten löschen?»: Lücke ab heute → Knopf zum Formular, Lücke davor → Topf ansehen', async (t) => {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  // Kino bis Februar 2027, Miete ab März 2027; Start im November 2026.
  await speicher.topfSpeichern(
    topf('t-h', 'Handy', [dazu('k', '2026-11', '2027-02'), dazu('m', '2027-03')], { startMonat: '2026-11' }),
  );
  const basis = await starteApp(t, speicher);
  const { html: miete } = await holen(basis, '/budgetposten/m/loeschen');
  assert.ok(miete.includes('im März 2027 keinen Posten'));
  assert.ok(miete.includes('href="/toepfe/t-h/posten">Posten im Topf Handy ändern</a>'));
  const { html: kino } = await holen(basis, '/budgetposten/k/loeschen');
  assert.ok(kino.includes('im November 2026 keinen Posten'));
  // Keine Anleitung, die sich nicht befolgen lässt.
  assert.ok(kino.includes('Der November 2026 ist vorbei, dort lässt sich der Topf nicht mehr ändern. Darum bleibt Kino.'));
  assert.ok(!kino.includes('Zuerst einen anderen Posten'));
  assert.ok(miete.includes('Zuerst einen anderen Posten ab März 2027 zum Topf «Handy» nehmen.'));
  assert.ok(kino.includes('href="/toepfe/t-h">Topf Handy ansehen</a>'));
});
