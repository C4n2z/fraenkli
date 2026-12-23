// Tests für «Auszahlung/Entnahme/Ausgleich erfassen» (Spec 006, Teil 4a).
// Jeder Test startet die App mit einem frischen Speicher und dem festen
// Datum 10. Mai 2027, damit die Monate der Akzeptanzkriterien (April und
// Mai 2027) im Kopf der Detailseite stehen. Die Nummern beziehen sich auf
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
const RUECKLAGEN = { id: 'p-ruecklagen', name: 'Rücklagen', sollStaende: [monatlich('2027-01', 5000)] };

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

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of [KAUTION, RUECKLAGEN]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id));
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

async function senden(baseUrl, pfad, felder) {
  const res = await fetch(`${baseUrl}${pfad}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
  return { res, body: await res.text() };
}

const standIm = (body) => body.match(/<p class="kopf-zahl">([^<]*)<\/p>/)[1];
const schuldIm = (body) => body.match(/<span>Interne Schuld<\/span> <span class="betrag">([^<]*)<\/span>/)?.[1];

test('Entnahme erfassen: Formular mit Erklärung, Monat ab Start und Pflicht-Begründung', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/entnahme/neu');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Entnahme erfassen – Fränkli<\/title>/);
  assert.match(body, /<h1>Entnahme erfassen<\/h1>\s*<p class="kopf-nebeninfo">Kaution<\/p>/);
  assert.match(body, /<p class="nebentext">Geld aus dem Topf für etwas anderes. Es entsteht eine interne Schuld.<\/p>/);
  assert.match(body, /<form class="formular" method="post" action="\/toepfe\/t-k\/entnahme" novalidate>/);
  // Monat: erst ab dem Startmonat April 2027, Vorgabe Mai 2027.
  assert.match(body, /<select id="feld-monat" name="monat">\s*<option value="2027-04">April 2027<\/option>/);
  assert.match(body, /<option value="2027-05" selected>Mai 2027<\/option>/);
  assert.doesNotMatch(body, /value="2027-03"/);
  assert.match(body, /<label for="feld-betrag">Betrag in CHF<\/label>/);
  assert.match(body, /<label for="feld-text">Wofür\?<\/label>/);
  assert.match(body, /aria-describedby="hilfe-text"/);
  assert.match(
    body,
    /<p class="hilfe" id="hilfe-text">Wofür habt ihr das Geld gebraucht\? Das hilft euch später beim Zurückzahlen.<\/p>/,
  );
  assert.match(body, /<button class="knopf knopf-haupt" type="submit">Speichern<\/button>/);
  assert.match(body, /<a class="link-zurueck" href="\/toepfe\/t-k">Abbrechen<\/a>/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
});

test('Entnahme speichern: Stand und Schuld auf Detailseite und Liste (Kriterium 9)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res } = await senden(baseUrl, '/toepfe/t-k/entnahme', {
    monat: '2027-04',
    betrag: '200',
    text: 'Waschmaschine repariert',
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/toepfe/t-k');
  const [b] = await speicher.bewegungenZuTopf('t-k');
  assert.deepEqual(
    { monat: b.monat, art: b.art, betrag: b.betrag, text: b.text },
    { monat: '2027-04', art: 'entnahme', betrag: CHF(20000), text: 'Waschmaschine repariert' },
  );
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(detail), 'CHF\u00a0800.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0200.00');
  assert.match(detail, /Waschmaschine repariert/);
  assert.match((await seite(baseUrl, '/toepfe')).body, /<p class="kopf-hinweis">Interne Schulden CHF\u00a0200.00<\/p>/);
});

test('Entnahme ohne Begründung oder mit 2 Zeichen: Meldung am Feld, nichts gespeichert (Kriterium 10)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const leer = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: '' });
  assert.equal(leer.res.status, 400);
  assert.match(leer.body, /<title>Fehler: Entnahme erfassen – Fränkli<\/title>/);
  assert.match(leer.body, /<a href="#feld-text">Wofür: Bitte eintragen, wofür ihr das Geld gebraucht habt.<\/a>/);
  assert.match(leer.body, /aria-invalid="true" aria-describedby="fehler-text hilfe-text"/);
  // Eingaben bleiben erhalten.
  assert.match(leer.body, /<option value="2027-04" selected>/);
  assert.match(leer.body, /id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="200"/);
  const kurz = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'ab' });
  assert.equal(kurz.res.status, 400);
  assert.match(kurz.body, /<p class="feld-fehler" id="fehler-text">Bitte mindestens 3 Zeichen eingeben.<\/p>/);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Ausgleich: Hilfe «Offen sind …», Stand und Schuld danach; zu viel → Meldung (Kriterien 11, 12)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Waschmaschine repariert' });
  await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '50', text: '' });
  let detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(detail), 'CHF\u00a0850.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0150.00');

  const formular = (await seite(baseUrl, '/toepfe/t-k/ausgleich/neu')).body;
  assert.match(formular, /<h1>Ausgleich erfassen<\/h1>/);
  assert.match(formular, /Ein Ausgleich legt Geld zurück in den Topf und verkleinert die interne Schuld./);
  assert.match(formular, /aria-describedby="hilfe-betrag"/);
  assert.match(formular, /<p class="hilfe" id="hilfe-betrag">Offen sind CHF\u00a0150.00.<\/p>/);
  assert.match(formular, /<label for="feld-text">Notiz \(optional\)<\/label>/);

  const zuViel = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '200' });
  assert.equal(zuViel.res.status, 400);
  assert.match(zuViel.body, /<p class="feld-fehler" id="fehler-betrag">Offen sind nur CHF\u00a0150.00.<\/p>/);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 2);
  detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(schuldIm(detail), 'CHF\u00a0150.00');
});

test('Ausgleich bei schon offener Schuld beim Start (Kriterium 13)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(
    topf('t-r', 'Rücklagen', RUECKLAGEN.id, {
      startMonat: '2027-05',
      startbetrag: CHF(50000),
      startschuld: CHF(30000),
      startschuldText: 'Möbel vorgestreckt',
    }),
  );
  const { res } = await senden(baseUrl, '/toepfe/t-r/ausgleich', { monat: '2027-05', betrag: '100' });
  assert.equal(res.status, 303);
  const detail = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.equal(standIm(detail), 'CHF\u00a0600.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0200.00');
});

test('Ausgleich ohne offene Schuld: Hinweis statt Formular, POST abgelehnt', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/ausgleich/neu');
  assert.equal(res.status, 200);
  assert.match(body, /<p class="nebentext">Bei diesem Topf ist keine interne Schuld offen.<\/p>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/toepfe\/t-k">Zurück zum Topf<\/a>/);
  assert.doesNotMatch(body, /<form/);
  const post = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '10' });
  assert.equal(post.res.status, 400);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Auszahlung höher als der Stand: gespeichert, danach Minus-Hinweis (Kriterium 5)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const formular = (await seite(baseUrl, '/toepfe/t-k/auszahlung/neu')).body;
  assert.match(formular, /<h1>Auszahlung erfassen<\/h1>/);
  assert.match(formular, /Geld aus dem Topf für seinen Zweck, zum Beispiel die Jahresrechnung./);
  assert.match(formular, /<label for="feld-text">Notiz \(optional\)<\/label>/);
  const { res } = await senden(baseUrl, '/toepfe/t-k/auszahlung', { monat: '2027-04', betrag: '1200', text: '' });
  assert.equal(res.status, 303);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 1);
  const hinweis = /Ende April 2027 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?/;
  assert.match((await seite(baseUrl, '/toepfe/t-k')).body, hinweis);
  assert.match((await seite(baseUrl, '/toepfe')).body, hinweis);
});

test('Monat vor dem Start oder ungültig: Meldung am Feld', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const frueh = await senden(baseUrl, '/toepfe/t-k/auszahlung', { monat: '2027-03', betrag: '10' });
  assert.equal(frueh.res.status, 400);
  assert.match(frueh.body, /<p class="feld-fehler" id="fehler-monat">Bitte einen Monat ab April 2027 wählen.<\/p>/);
  assert.match(frueh.body, /<option value="" selected>Bitte wählen<\/option>/);
  const kaputt = await senden(baseUrl, '/toepfe/t-k/auszahlung', { monat: 'xx', betrag: 'abc' });
  assert.equal(kaputt.res.status, 400);
  assert.match(kaputt.body, /<a href="#feld-monat">Monat: Bitte einen gültigen Monat wählen.<\/a>/);
  assert.match(kaputt.body, /<a href="#feld-betrag">Betrag in CHF: /);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Topf startet später: Vorgabe ist der Startmonat', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'Rücklagen', RUECKLAGEN.id, { startMonat: '2027-08' }));
  const { body } = await seite(baseUrl, '/toepfe/t-r/auszahlung/neu');
  assert.match(body, /<select id="feld-monat" name="monat">\s*<option value="2027-08" selected>August 2027<\/option>/);
});

test('Unbekannte ID oder Art: 404 für GET und POST (Kriterium 18)', async (t) => {
  const { baseUrl } = await starteApp(t);
  assert.equal((await seite(baseUrl, '/toepfe/gibt-es-nicht/entnahme/neu')).res.status, 404);
  assert.equal((await senden(baseUrl, '/toepfe/gibt-es-nicht/entnahme', { monat: '2027-05', betrag: '1', text: 'abc' })).res.status, 404);
  assert.equal((await seite(baseUrl, '/toepfe/t-k/geschenk/neu')).res.status, 404);
  assert.equal((await senden(baseUrl, '/toepfe/t-k/geschenk', { monat: '2027-05', betrag: '1' })).res.status, 404);
});

test('Begründung mit Script wird als Text angezeigt (Kriterium 18)', async (t) => {
  const { baseUrl } = await starteApp(t);
  const boese = '<script>alert(1)</script>';
  // Im Formular nach einem Fehler …
  const fehler = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: 'abc', text: boese });
  assert.doesNotMatch(fehler.body, /<script>alert/);
  assert.match(fehler.body, /value="&lt;script&gt;alert\(1\)&lt;\/script&gt;"/);
  // … und auf der Detailseite nach dem Speichern.
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: '5', text: boese });
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.doesNotMatch(detail, /<script>alert/);
  assert.match(detail, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
