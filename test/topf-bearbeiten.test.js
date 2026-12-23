// Tests für «Topf bearbeiten» (Spec 006, Teil 3). Jeder Test startet die
// App mit einem frischen, leeren Speicher und dem festen Datum 10. Dezember
// 2026. Die Nummern beziehen sich auf die
// Akzeptanzkriterien der Spec. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

const KAUTION = { id: 'p-kaution', name: 'Kaution', sollStaende: [stand('2025-01', 1000)] };
const URLAUB = { id: 'p-urlaub', name: 'Urlaub', sollStaende: [stand('2026-12', 20000)] };

const topf = (id, name, postenId, felder = {}) => ({
  id,
  name,
  postenId,
  startMonat: '2026-12',
  startbetrag: CHF(0),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  ...felder,
});
const bewegung = (id, monat, art, rappen, text = '') => ({
  id,
  topfId: 't-k',
  monat,
  art,
  betrag: CHF(rappen),
  text,
  // Eine Entnahme braucht einen Schuldner (Spec 006b), hier das gemeinsame Konto.
  schuldner: art === 'entnahme' ? { art: 'konto', id: null, text: '' } : null,
});

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of [KAUTION, URLAUB]) await speicher.postenSpeichern(p);
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

async function seite(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`);
  return { res, body: await res.text() };
}

function senden(baseUrl, pfad, felder) {
  return fetch(`${baseUrl}${pfad}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

// Gültige Eingaben für «Topf bearbeiten» des Topfs «Kaution».
const KAUTION_FORMULAR = {
  name: 'Kaution',
  startMonat: '2026-11',
  startbetrag: '1000',
  zielbetrag: '',
  startschuld: '300',
  startschuldText: 'Möbel vorgestreckt',
};

test('Unbekannte Topf-ID: 404 für Bearbeiten und Speichern (Kriterium 18)', async (t) => {
  const { baseUrl } = await starteApp(t);
  assert.equal((await seite(baseUrl, '/toepfe/gibt-es-nicht/bearbeiten')).res.status, 404);
  assert.equal((await senden(baseUrl, '/toepfe/gibt-es-nicht', KAUTION_FORMULAR)).status, 404);
});

test('«Topf bearbeiten»: Felder vorbelegt, Posten als Text', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(
    topf('t-k', 'Kaution', KAUTION.id, {
      startbetrag: CHF(100000),
      zielbetrag: CHF(300000),
      startschuld: CHF(30000),
      startschuldText: 'Möbel vorgestreckt',
    }),
  );
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/bearbeiten');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Topf bearbeiten – Fränkli<\/title>/);
  assert.match(body, /<p class="kopf-nebeninfo">Kaution<\/p>/);
  assert.match(body, /<form class="formular" method="post" action="\/toepfe\/t-k" novalidate>/);
  assert.match(body, /<p class="feld-fest">Posten: Kaution<\/p>\s*<p class="hilfe">Der Posten lässt sich nicht ändern.<\/p>/);
  assert.doesNotMatch(body, /name="postenId"/);
  assert.match(body, /name="name"[^>]*value="Kaution"/);
  assert.match(body, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  assert.match(body, /name="startbetrag"[^>]*value="1&#39;000.00"/);
  assert.match(body, /name="zielbetrag"[^>]*value="3&#39;000.00"/);
  assert.match(body, /name="startschuld"[^>]*value="300.00"/);
  assert.match(body, /name="startschuldText"[^>]*value="Möbel vorgestreckt"/);
  assert.match(body, /<a class="link-zurueck" href="\/toepfe\/t-k">Abbrechen<\/a>/);
  // Beim Bearbeiten zählt der Betrag zu Beginn des Startmonats, nicht heute.
  assert.match(body, /<p class="hilfe" id="hilfe-startbetrag">Was zu Beginn des Startmonats im Space lag.<\/p>/);
  assert.doesNotMatch(body, /Was heute schon im Space liegt/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
});

test('«Topf bearbeiten»: speichern führt zur Detailseite, der Posten bleibt', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { zielbetrag: CHF(300000) }));
  const res = await senden(baseUrl, '/toepfe/t-k', {
    ...KAUTION_FORMULAR,
    name: 'Mietkaution',
    postenId: URLAUB.id,
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/toepfe/t-k');
  const gespeichert = await speicher.topfFinden('t-k');
  assert.equal(gespeichert.name, 'Mietkaution');
  assert.equal(gespeichert.postenId, KAUTION.id);
  assert.equal(gespeichert.startMonat, '2026-11');
  assert.deepEqual(gespeichert.startbetrag, CHF(100000));
  assert.deepEqual(gespeichert.startschuld, CHF(30000));
  // Kriterium 8: Zielbetrag entfernt → Art wird Reserve.
  assert.equal(gespeichert.zielbetrag, null);
  assert.match(
    (await seite(baseUrl, '/toepfe')).body,
    /Mietkaution<\/a>[^]*?<span class="neben-teil">Reserve<\/span>/,
  );
});

test('«Topf bearbeiten»: Startmonat hinter eine Bewegung → Meldung, nichts gespeichert (Kriterium 8)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2026-11', startbetrag: CHF(100000) }));
  await speicher.bewegungSpeichern(bewegung('b1', '2026-11', 'entnahme', 20000, 'Waschmaschine repariert'));
  const res = await senden(baseUrl, '/toepfe/t-k', { ...KAUTION_FORMULAR, startMonat: '2026-12', name: 'Neu' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /<title>Fehler: Topf bearbeiten – Fränkli<\/title>/);
  assert.match(body, /<p class="feld-fest">Posten: Kaution<\/p>/);
  assert.match(body, /<p class="feld-fehler" id="fehler-startMonat">Es gibt schon eine Bewegung im November 2026.<\/p>/);
  assert.match(body, /name="name"[^>]*value="Neu"/);
  assert.equal((await speicher.topfFinden('t-k')).name, 'Kaution');
});

test('«Topf bearbeiten»: Schuld darf nicht negativ werden', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(
    topf('t-k', 'Kaution', KAUTION.id, {
      startMonat: '2026-11',
      startschuld: CHF(30000),
      startschuldText: 'Möbel vorgestreckt',
    }),
  );
  await speicher.bewegungSpeichern(bewegung('b1', '2026-12', 'ausgleich', 10000));
  const res = await senden(baseUrl, '/toepfe/t-k', { ...KAUTION_FORMULAR, startschuld: '0' });
  assert.equal(res.status, 400);
  assert.match(
    await res.text(),
    /<p class="feld-fehler" id="fehler-startschuld">So wäre die Schuld negativ: Es sind schon CHF\u00a0100.00 zurückgezahlt.<\/p>/,
  );
  assert.deepEqual((await speicher.topfFinden('t-k')).startschuld, CHF(30000));
});

test('«Topf bearbeiten»: Name mit Script wird als Text angezeigt (Kriterium 18)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', '<script>alert(1)</script>', KAUTION.id));
  const { body } = await seite(baseUrl, '/toepfe/t-k/bearbeiten');
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, /<p class="kopf-nebeninfo">&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/p>/);
});
