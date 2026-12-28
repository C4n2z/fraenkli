// Tests für die Seite «Interne Schulden» (Spec 006b, Teil 4) und den Link
// dorthin auf «Töpfe». Jeder Test startet die App mit einem frischen,
// leeren Speicher und dem festen Datum 10. Dezember 2026. Alle Daten sind
// erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });

async function starteApp(t) {
  const speicher = erstelleSpeicher();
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

const posten = (id, name) => ({
  id,
  name,
  sollStaende: [
    { abMonat: '2026-12', betrag: CHF(1000), zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null },
  ],
});
// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (id, name, felder = {}) =>
  einPosten({
    id,
    name,
    postenId: `p-${id}`,
    startMonat: '2026-12',
    startbetrag: CHF(100000),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldner: null,
    startschuldText: '',
    ...felder,
  });
let naechsteId = 0;
const entnahme = (topfId, rappen, schuldner) => ({
  id: `b${(naechsteId += 1)}`,
  topfId,
  monat: '2026-12',
  art: 'entnahme',
  betrag: CHF(rappen),
  text: 'Bremsen',
  schuldner,
});

const KONTO = { art: 'konto', id: null, text: '' };
const AN_AUTO = { art: 'topf', id: 'auto', text: '' };

// Auto schuldet Rechtsschutz CHF 200.00 und Kaution CHF 50.00 (Beispiel
// der Spec), das Konto schuldet Kaution CHF 80.00, Alex schuldet Auto
// CHF 30.00 schon beim Start.
async function beispielSpeichern(speicher) {
  await speicher.personSpeichern({
    id: 'alex',
    name: 'Alex',
    beitragsStaende: [{ abMonat: '2026-12', betrag: CHF(100000) }],
  });
  for (const [id, name] of [['auto', 'Auto'], ['kaution', 'Kaution'], ['rechtsschutz', 'Rechtsschutz']]) {
    await speicher.postenSpeichern(posten(`p-${id}`, name));
  }
  await speicher.topfSpeichern(topf('kaution', 'Kaution'));
  await speicher.topfSpeichern(topf('rechtsschutz', 'Rechtsschutz'));
  await speicher.topfSpeichern(
    topf('auto', 'Auto', {
      startschuld: CHF(3000),
      startschuldner: { art: 'person', id: 'alex', text: '' },
      startschuldText: 'Velo',
    }),
  );
  await speicher.bewegungSpeichern(entnahme('rechtsschutz', 20000, AN_AUTO));
  await speicher.bewegungSpeichern(entnahme('kaution', 5000, AN_AUTO));
  await speicher.bewegungSpeichern(entnahme('kaution', 8000, KONTO));
}

test('Seite «Interne Schulden» (Kriterium 1): nach Schuldner gruppiert, alphabetisch, Summe stimmt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await beispielSpeichern(speicher);
  const { res, body } = await seite(baseUrl, '/toepfe/schulden');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Interne Schulden – Fränkli<\/title>/);
  // Kopf: 200 + 50 + 80 + 30 = 360
  assert.match(
    body,
    /<h1>Interne Schulden<\/h1>\s*<div class="kopf-stand">\s*<p class="kopf-zahl-titel">Offen insgesamt<\/p>\s*<p class="kopf-zahl">CHF 360.00<\/p>/,
  );
  assert.match(body, /Tippe auf einen Topf, um dort zurückzuzahlen./);
  // Gruppen alphabetisch nach angezeigtem Namen
  const koepfe = [...body.matchAll(/<h2 class="schuldner-kopf"><span class="posten-name">([^<]+)<\/span> <span class="betrag">([^<]+)<\/span><\/h2>/g)].map(
    (m) => [m[1], m[2]],
  );
  assert.deepEqual(koepfe, [
    ['Auto schuldet', 'CHF 250.00'],
    ['Gemeinsames Konto schuldet', 'CHF 80.00'],
    ['Privat Alex schuldet', 'CHF 30.00'],
  ]);
  // Gruppe mit zwei Gläubigern: Summe = Zeilen, jede Zeile ein Link zum Topf
  const auto = body.slice(body.indexOf('Auto schuldet'), body.indexOf('Gemeinsames Konto schuldet'));
  const zeilen = [...auto.matchAll(/<a class="posten-name posten-link" href="([^"]+)">([^<]+)<\/a> <span class="betrag">([^<]+)</g)].map(
    (m) => [m[1], m[2], m[3]],
  );
  assert.deepEqual(zeilen, [
    ['/toepfe/kaution', 'an Kaution', 'CHF 50.00'],
    ['/toepfe/rechtsschutz', 'an Rechtsschutz', 'CHF 200.00'],
  ]);
  assert.match(body, /<a class="link-zurueck" href="\/toepfe">Zurück zu den Töpfen<\/a>/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
});

test('Leere Seite: ruhiger Satz ohne Zahl im Kopf', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/schulden');
  assert.equal(res.status, 200);
  assert.match(body, /<h1>Interne Schulden<\/h1>/);
  assert.doesNotMatch(body, /kopf-zahl/);
  assert.match(body, /<p class="nebentext">Keine internen Schulden.<\/p>/);
  assert.match(body, /Zurück zu den Töpfen/);
});

test('Zurückgezahlte Schulden fehlen, die Seite rechnet neu', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await beispielSpeichern(speicher);
  await speicher.bewegungSpeichern({
    id: 'r1',
    topfId: 'kaution',
    monat: '2026-12',
    art: 'ausgleich',
    betrag: CHF(8000),
    text: '',
    schuldner: KONTO,
  });
  const { body } = await seite(baseUrl, '/toepfe/schulden');
  assert.doesNotMatch(body, /Gemeinsames Konto schuldet/);
  assert.match(body, /<p class="kopf-zahl">CHF 280.00<\/p>/);
});

test('Kriterium 16: Namen mit Script werden als Text angezeigt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('p-x', 'X'));
  await speicher.topfSpeichern(topf('x', '<script>alert(1)</script>'));
  await speicher.bewegungSpeichern(
    entnahme('x', 1000, { art: 'sonstiges', id: null, text: '<img src=x onerror=alert(1)>' }),
  );
  const { body } = await seite(baseUrl, '/toepfe/schulden');
  assert.doesNotMatch(body, /<script>alert/);
  assert.doesNotMatch(body, /<img src=x/);
  assert.match(body, /an &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(body, /&lt;img src=x onerror=alert\(1\)&gt; \(Sonstiges\) schuldet/);
});

test('«Töpfe»: «Interne Schulden» im Kopf ist ein Link, nur wenn es Schulden gibt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('p-kaution', 'Kaution'));
  await speicher.topfSpeichern(topf('kaution', 'Kaution'));
  let { body } = await seite(baseUrl, '/toepfe');
  assert.doesNotMatch(body, /\/toepfe\/schulden/);
  await speicher.bewegungSpeichern(entnahme('kaution', 8000, KONTO));
  ({ body } = await seite(baseUrl, '/toepfe'));
  assert.match(
    body,
    /<p class="kopf-hinweis"><a class="kopf-link" href="\/toepfe\/schulden">Interne Schulden CHF 80.00<span aria-hidden="true">›<\/span><\/a><\/p>/,
  );
});
