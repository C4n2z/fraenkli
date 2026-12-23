// Tests für «Bewegung löschen?» und die Bestätigung «Posten löschen?» mit
// Topf (Spec 006, Teil 4b). Jeder Test startet die App mit einem frischen
// Speicher und dem festen Datum 10. Mai 2027. Die Nummern beziehen sich auf
// die Akzeptanzkriterien der Spec. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2027-05-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const monatlich = (abMonat, rappen) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
});

const KAUTION = { id: 'p-kaution', name: 'Kaution', sollStaende: [monatlich('2027-01', 1000)] };
const MIETE = { id: 'p-miete', name: 'Miete', sollStaende: [monatlich('2027-01', 150000)] };

const topf = (id, name, postenId, felder = {}) => ({
  id,
  name,
  postenId,
  startMonat: '2027-04',
  startbetrag: CHF(100000),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  ...felder,
});
const bewegung = (id, topfId, monat, art, rappen, text = '') => ({
  id,
  topfId,
  monat,
  art,
  betrag: CHF(rappen),
  text,
  // Entnahme und Ausgleich brauchen einen Schuldner (Spec 006b), hier das
  // gemeinsame Konto.
  schuldner: art === 'auszahlung' ? null : { art: 'konto', id: null, text: '' },
});

// Topf «Kaution» mit Entnahme CHF 200.00 (April) und Ausgleich CHF 50.00
// (Mai): Stand Ende Mai CHF 860.00 (mit Ist CHF 10.00 im April), Schuld
// CHF 150.00.
async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of [KAUTION, MIETE]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id));
  await speicher.bewegungSpeichern(bewegung('b-ent', 't-k', '2027-04', 'entnahme', 20000, 'Waschmaschine repariert'));
  await speicher.bewegungSpeichern(bewegung('b-aus', 't-k', '2027-05', 'ausgleich', 5000));
  await speicher.istSetzen(KAUTION.id, '2027-04', CHF(1000));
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

async function absenden(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`, { method: 'POST', redirect: 'manual' });
  return { res, body: await res.text() };
}

const standIm = (body) => body.match(/<p class="kopf-zahl">([^<]*)<\/p>/)[1];
const schuldIm = (body) => body.match(/<span>Interne Schuld<\/span> <span class="betrag">([^<]*)<\/span>/)?.[1];

test('Detailseite: «Löschen ›» je Bewegung mit Vorlese-Text, die Startschuld hat keinen', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const t2 = topf('t-r', 'Rücklagen', MIETE.id, { startschuld: CHF(30000), startschuldner: { art: 'konto', id: null, text: '' }, startschuldText: 'Möbel vorgestreckt' });
  await speicher.topfSpeichern(t2);
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  assert.match(
    body,
    /Waschmaschine repariert<\/span><\/span>\s*<a class="link-neben link-bewegung" href="\/toepfe\/t-k\/bewegungen\/b-ent\/loeschen"><span class="nur-vorlesen">Ausgeliehen April 2027 <\/span>Löschen<span aria-hidden="true">›<\/span><\/a>/,
  );
  assert.match(
    body,
    /href="\/toepfe\/t-k\/bewegungen\/b-aus\/loeschen"><span class="nur-vorlesen">Zurückgezahlt von Gemeinsames Konto Mai 2027 <\/span>Löschen/,
  );
  // Nur die Bewegungen haben einen Link, die Zeile selbst ist keiner.
  assert.equal(body.match(/link-bewegung/g).length, 2);
  assert.doesNotMatch(body, /posten-link/);

  const nurStartschuld = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.match(nurStartschuld, /Schon offen beim Start/);
  assert.doesNotMatch(nurStartschuld, /link-bewegung/);
});

test('Bewegung löschen: Bestätigung, erst POST löscht, Stand stimmt danach (Kriterium 16)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/bewegungen/b-aus/loeschen');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Bewegung löschen\? – Fränkli<\/title>/);
  assert.match(body, /<h1>Bewegung löschen\?<\/h1>\s*<p class="kopf-nebeninfo">Kaution<\/p>/);
  assert.match(
    body,
    /<p>Zurückgezahlt von Gemeinsames Konto, Mai 2027, über <span class="neben-teil">CHF\u00a050.00<\/span> wird gelöscht. Der Stand wird neu berechnet. Das lässt sich nicht rückgängig machen.<\/p>/,
  );
  assert.match(
    body,
    /<form method="post" action="\/toepfe\/t-k\/bewegungen\/b-aus\/loeschen">\s*<button class="knopf knopf-loeschen" type="submit">Ja, Bewegung löschen<\/button>/,
  );
  assert.match(body, /<a class="link-zurueck" href="\/toepfe\/t-k">Abbrechen<\/a>/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
  // Die Bestätigung allein löscht nichts.
  assert.ok(await speicher.bewegungFinden('b-aus'));

  const vorher = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(vorher), 'CHF\u00a0860.00');
  assert.equal(schuldIm(vorher), 'CHF\u00a0150.00');

  const loeschen = await absenden(baseUrl, '/toepfe/t-k/bewegungen/b-aus/loeschen');
  assert.equal(loeschen.res.status, 303);
  assert.equal(loeschen.res.headers.get('location'), '/toepfe/t-k');
  assert.equal(await speicher.bewegungFinden('b-aus'), null);
  // Die Entnahme bleibt.
  assert.ok(await speicher.bewegungFinden('b-ent'));

  const nachher = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(nachher), 'CHF\u00a0810.00');
  assert.equal(schuldIm(nachher), 'CHF\u00a0200.00');
});

test('Entnahme mit Ausgleich: kein Löschknopf, POST löscht nichts (Kriterium 7)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/bewegungen/b-ent/loeschen');
  assert.equal(res.status, 200);
  assert.match(body, /<p class="nebentext">Ausgeliehen, April 2027, über <span class="neben-teil">CHF\u00a0200.00<\/span>.<\/p>/);
  assert.match(body, /<p>Zuerst die Rückzahlung löschen, sonst wäre die Schuld negativ.<\/p>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/toepfe\/t-k">Zurück zum Topf<\/a>/);
  assert.doesNotMatch(body, /knopf-loeschen/);
  assert.doesNotMatch(body, /<form/);

  const versuch = await absenden(baseUrl, '/toepfe/t-k/bewegungen/b-ent/loeschen');
  assert.equal(versuch.res.status, 409);
  assert.match(versuch.body, /Zuerst die Rückzahlung löschen, sonst wäre die Schuld negativ./);
  assert.ok(await speicher.bewegungFinden('b-ent'));

  // Ist der Ausgleich gelöscht, lässt sich auch die Entnahme löschen.
  await absenden(baseUrl, '/toepfe/t-k/bewegungen/b-aus/loeschen');
  const danach = await absenden(baseUrl, '/toepfe/t-k/bewegungen/b-ent/loeschen');
  assert.equal(danach.res.status, 303);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Bewegung löschen: unbekannte oder fremde IDs liefern 404, nichts gelöscht (Kriterium 18)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-m', 'Miete', MIETE.id));
  const pfade = [
    '/toepfe/gibt-es-nicht/bewegungen/b-aus/loeschen',
    '/toepfe/t-k/bewegungen/gibt-es-nicht/loeschen',
    // Die Bewegung gehört zum Topf «Kaution», nicht zu «Miete».
    '/toepfe/t-m/bewegungen/b-aus/loeschen',
  ];
  for (const pfad of pfade) {
    assert.equal((await seite(baseUrl, pfad)).res.status, 404, pfad);
    assert.equal((await absenden(baseUrl, pfad)).res.status, 404, pfad);
  }
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 2);
});

test('Bewegung löschen: Topfname und ID werden escaped (Kriterium 18)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-x', '<script>alert(1)</script>', MIETE.id));
  await speicher.bewegungSpeichern(bewegung('a"b<c', 't-x', '2027-05', 'auszahlung', 1000, '<b>fett</b>'));
  const detail = (await seite(baseUrl, '/toepfe/t-x')).body;
  assert.match(detail, /href="\/toepfe\/t-x\/bewegungen\/a%22b%3Cc\/loeschen"/);
  assert.match(detail, /&lt;b&gt;fett&lt;\/b&gt;/);
  const { res, body } = await seite(baseUrl, `/toepfe/t-x/bewegungen/${encodeURIComponent('a"b<c')}/loeschen`);
  assert.equal(res.status, 200);
  assert.match(body, /<p class="kopf-nebeninfo">&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/p>/);
  assert.match(body, /action="\/toepfe\/t-x\/bewegungen\/a%22b%3Cc\/loeschen"/);
  assert.doesNotMatch(body, /<script>alert/);
});

test('Posten mit Topf löschen: Bestätigung nennt den Topf, danach ist alles weg (Kriterium 17)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/budgetposten/p-kaution/loeschen');
  assert.equal(res.status, 200);
  assert.match(
    body,
    /<p>«Kaution» wird gelöscht, zusammen mit allen eingetragenen Ausgaben. Das lässt sich nicht rückgängig machen.<\/p>\s*<p>Auch der Topf «Kaution» und alle seine Bewegungen werden gelöscht.<\/p>/,
  );

  const loeschen = await absenden(baseUrl, '/budgetposten/p-kaution/loeschen');
  assert.equal(loeschen.res.status, 303);
  assert.equal(await speicher.postenFinden('p-kaution'), null);
  assert.equal(await speicher.topfFinden('t-k'), null);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
  assert.equal(await speicher.bewegungFinden('b-ent'), null);
});

test('Posten ohne Topf löschen: kein Satz zum Topf; Topfname wird escaped', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const ohne = (await seite(baseUrl, '/budgetposten/p-miete/loeschen')).body;
  assert.doesNotMatch(ohne, /Auch der Topf/);

  await speicher.topfSpeichern(topf('t-m', '<i>Miete</i>', MIETE.id));
  const mit = (await seite(baseUrl, '/budgetposten/p-miete/loeschen')).body;
  assert.match(mit, /Auch der Topf «&lt;i&gt;Miete&lt;\/i&gt;» und alle seine Bewegungen werden gelöscht./);
});
