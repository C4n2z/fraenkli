// Tests für «Rechnung bezahlt erfassen», «Ausleihen» und «Zurückzahlen» (Spec 006,
// Teil 4a; Wörter, Schuldner und Sperre gegen Minus aus Spec 006b, Teil 2a).
// Jeder Test startet die App mit einem frischen Speicher und dem festen
// Datum 10. Mai 2027, damit die Monate der Akzeptanzkriterien (April und
// Mai 2027) im Kopf der Detailseite stehen. Die Nummern beziehen sich auf
// die Akzeptanzkriterien der Spec. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { betragFormatieren } = require('../src/betrag');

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

// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (id, name, postenId, felder = {}) =>
  einPosten({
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
  // Personen für «Privat …» in der Auswahl «Wer schuldet es zurück?».
  for (const [id, name] of [['p-sam', 'Sam'], ['p-alex', 'Alex']]) {
    await speicher.personSpeichern({ id, name, beitragsStaende: [{ abMonat: '2027-01', betrag: CHF(100000) }] });
  }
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
// Interne Schuld des Topfs laut Karte «Interne Schulden» (Spec 006b, Teil
// 5a): Summe der Zeilen unter «Diesem Topf schulden», oder undefined, wenn
// es diese Gruppe nicht gibt.
const schuldIm = (body) => {
  const gruppe = body.match(/Diesem Topf schulden<\/h2>([\s\S]*?)<\/ul>/)?.[1];
  if (!gruppe) return undefined;
  const rappen = [...gruppe.matchAll(/<span class="betrag">CHF\u00a0([^<]*)<\/span>/g)]
    .map((m) => Number(m[1].replace(/&#39;/g, '').replace(/[^0-9]/g, '')))
    .reduce((s, r) => s + r, 0);
  return betragFormatieren({ rappen, waehrung: 'CHF' });
};
// Schuldner «Gemeinsames Konto» für Entnahmen, die das nicht selbst prüfen.
const KONTO = { schuldner: 'konto' };
// Die Zeile «Beiträge · verplant · Rest» der Monatsansicht Mai 2027.
const budgetZeile = async (baseUrl) =>
  (await seite(baseUrl, '/monat/2027-05')).body.match(/<p class="kopf-budget">.*<\/p>/)[0];

test('Ausleihen: Formular mit Erklärung, Monat ab Start und Pflicht-Begründung', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/toepfe/t-k/entnahme/neu');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Ausleihen – Fränkli<\/title>/);
  assert.match(body, /<h1>Ausleihen<\/h1>\s*<p class="kopf-nebeninfo">Kaution<\/p>/);
  assert.match(body, /<p class="nebentext">Geld aus dem Topf für etwas anderes. Es muss später zurück in den Topf.<\/p>/);
  // Hilfe am Betrag: was ab dem vorgewählten Monat verfügbar ist.
  assert.match(body, /aria-describedby="hilfe-betrag"/);
  assert.match(body, /<p class="hilfe" id="hilfe-betrag">Ab Mai 2027 verfügbar: CHF\u00a01&#39;000.00.<\/p>/);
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

test('Ausleihen: Auswahl «Wer schuldet es zurück?» gruppiert, ohne den Topf selbst (Kriterium 9)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'Rücklagen', RUECKLAGEN.id));
  const { body } = await seite(baseUrl, '/toepfe/t-k/entnahme/neu');
  assert.match(body, /<label for="feld-schuldner">Wer schuldet es zurück\?<\/label>/);
  const auswahl = body.match(/<select id="feld-schuldner" name="schuldner">([\s\S]*?)<\/select>/)[1];
  const optionen = [...auswahl.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(([, w, x]) => `${w}=${x}`);
  assert.deepEqual(optionen, [
    '=Bitte wählen',
    'topf:t-r=Rücklagen',
    'person:p-alex=Privat Alex',
    'person:p-sam=Privat Sam',
    'konto=Gemeinsames Konto',
    'sonstiges=Sonstiges',
  ]);
  assert.match(auswahl, /<option value="" selected>Bitte wählen<\/option>/);
  assert.deepEqual([...auswahl.matchAll(/<optgroup label="([^"]*)">/g)].map((m) => m[1]), ['Töpfe', 'Personen', 'Weitere']);
  assert.match(body, /<label for="feld-schuldnerText">Bei «Sonstiges»: wer\?<\/label>/);
  assert.match(body, /name="schuldnerText" maxlength="50"/);
  assert.match(body, /<p class="hilfe" id="hilfe-schuldnerText">Nur nötig bei «Sonstiges», zum Beispiel Velo-Reparatur.<\/p>/);
});

test('Ausleihen: leere Gruppen entfallen', async (t) => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(KAUTION);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id));
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { body } = await seite(`http://localhost:${server.address().port}`, '/toepfe/t-k/entnahme/neu');
  const auswahl = body.match(/<select id="feld-schuldner" name="schuldner">([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...auswahl.matchAll(/<optgroup label="([^"]*)">/g)].map((m) => m[1]), ['Weitere']);
});

test('Ausleihen speichern: Schuldner, Stand und Schuld auf Detailseite und Liste (Kriterien 1, 9)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'Rücklagen', RUECKLAGEN.id, { startbetrag: CHF(0) }));
  const { res } = await senden(baseUrl, '/toepfe/t-k/entnahme', {
    monat: '2027-04',
    betrag: '200',
    schuldner: 'topf:t-r',
    // Ein Text bei anderer Auswahl als «Sonstiges» wird nicht gespeichert.
    schuldnerText: 'Velo',
    text: 'Waschmaschine repariert',
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/toepfe/t-k');
  const [b] = await speicher.bewegungenZuTopf('t-k');
  assert.deepEqual(
    { monat: b.monat, art: b.art, betrag: b.betrag, text: b.text, schuldner: b.schuldner },
    {
      monat: '2027-04',
      art: 'entnahme',
      betrag: CHF(20000),
      text: 'Waschmaschine repariert',
      schuldner: { art: 'topf', id: 't-r', text: '' },
    },
  );
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(detail), 'CHF\u00a0800.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0200.00');
  assert.match(
    detail,
    /<h3 class="verlauf-monat">April 2027 · Stand [^]*?<\/h3>\s*<ul class="postenliste verlauf-liste">\s*(<li class="verlauf-leer">Kein Ist eingetragen<\/li>\s*)?<li class="posten">\s*<span class="verlauf-kreis verlauf-entnahme" aria-hidden="true">↗︎<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Ausgeliehen<\/span>/,
  );
  assert.match(
    detail,
    /<span class="neben-teil">an Rücklagen<\/span>&nbsp;· <span class="neben-teil">Waschmaschine repariert<\/span>/,
  );
  // Der Schuldner-Topf bleibt bei CHF 0.00 (Kriterium 1).
  assert.equal(standIm((await seite(baseUrl, '/toepfe/t-r')).body), 'CHF\u00a00.00');
  assert.match((await seite(baseUrl, '/toepfe')).body, /<p class="kopf-hinweis"><a class="kopf-link" href="\/toepfe\/schulden">Interne Schulden CHF\u00a0200.00<span aria-hidden="true">\u203a<\/span><\/a><\/p>/);
});

test('Ausleihen an Person, Konto und Sonstiges: Namen in der Liste «Bewegungen»', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const ausleihen = (felder) =>
    senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: '10', text: 'Einkauf', ...felder });
  assert.equal((await ausleihen({ schuldner: 'person:p-alex' })).res.status, 303);
  assert.equal((await ausleihen({ schuldner: 'konto' })).res.status, 303);
  assert.equal((await ausleihen({ schuldner: 'sonstiges', schuldnerText: ' Velo-Reparatur ' })).res.status, 303);
  assert.deepEqual(
    (await speicher.bewegungenZuTopf('t-k')).map((b) => b.schuldner),
    [
      { art: 'person', id: 'p-alex', text: '' },
      { art: 'konto', id: null, text: '' },
      { art: 'sonstiges', id: null, text: 'Velo-Reparatur' },
    ],
  );
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.match(detail, /<span class="neben-teil">an Privat Alex<\/span>/);
  assert.match(detail, /<span class="neben-teil">an Gemeinsames Konto<\/span>/);
  assert.match(detail, /<span class="neben-teil">an Velo-Reparatur \(Sonstiges\)<\/span>/);
});

test('Ausleihen ohne Schuldner, mit eigenem Topf oder «Sonstiges» ohne Text: Meldung am Feld (Kriterium 9)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const ausleihen = (felder) =>
    senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: '10', text: 'Einkauf', ...felder });

  const ohne = await ausleihen({});
  assert.equal(ohne.res.status, 400);
  assert.match(ohne.body, /<a href="#feld-schuldner">Wer schuldet es zurück: Bitte wählen, wer es zurückschuldet.<\/a>/);
  assert.match(ohne.body, /<p class="feld-fehler" id="fehler-schuldner">Bitte wählen, wer es zurückschuldet.<\/p>/);
  assert.match(ohne.body, /<select id="feld-schuldner" name="schuldner" aria-invalid="true" aria-describedby="fehler-schuldner">/);

  // Der Topf selbst und unbekannte IDs gelten als nicht gewählt.
  for (const schuldner of ['topf:t-k', 'topf:gibt-es-nicht', 'person:gibt-es-nicht', 'nachbar']) {
    const { res, body } = await ausleihen({ schuldner });
    assert.equal(res.status, 400, schuldner);
    assert.match(body, /id="fehler-schuldner">Bitte wählen, wer es zurückschuldet./);
  }

  const sonstiges = await ausleihen({ schuldner: 'sonstiges', schuldnerText: '  ' });
  assert.equal(sonstiges.res.status, 400);
  assert.match(
    sonstiges.body,
    /<a href="#feld-schuldnerText">Bei «Sonstiges»: wer: Bitte eintragen, wer es zurückschuldet.<\/a>/,
  );
  // Die Auswahl bleibt erhalten.
  assert.match(sonstiges.body, /<option value="sonstiges" selected>Sonstiges<\/option>/);
  const kurz = await ausleihen({ schuldner: 'sonstiges', schuldnerText: 'ab' });
  assert.match(kurz.body, /id="fehler-schuldnerText">Bitte mindestens 3 Zeichen eingeben./);
  const lang = await ausleihen({ schuldner: 'sonstiges', schuldnerText: 'x'.repeat(51) });
  assert.match(lang.body, /id="fehler-schuldnerText">Bitte höchstens 50 Zeichen eingeben./);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Sperre gegen Minus: Ausleihen und Rechnung bezahlt über dem Stand → nichts gespeichert (Kriterien 7, 15)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  for (const art of ['entnahme', 'auszahlung']) {
    const { res, body } = await senden(baseUrl, `/toepfe/t-k/${art}`, {
      monat: '2027-04',
      betrag: '1200',
      text: 'Waschmaschine repariert',
      ...KONTO,
    });
    assert.equal(res.status, 400, art);
    const meldung = 'Im Topf Kaution liegen Ende April 2027 nur CHF\u00a01&#39;000.00. Fehlt ein Ist\\?';
    assert.match(body, new RegExp(`<a href="#feld-betrag">Betrag in CHF: ${meldung}</a>`));
    assert.match(body, new RegExp(`<p class="feld-fehler" id="fehler-betrag">${meldung}</p>`));
    // Ausweg: Link zur Ist-Seite des genannten Monats.
    assert.match(
      body,
      /<a class="link-neben" href="\/monat\/2027-04\/ist">Ist eintragen<span class="nur-vorlesen"> für April 2027<\/span><span aria-hidden="true">›<\/span><\/a>/,
    );
    // Die Hilfe richtet sich nach dem gewählten Monat.
    assert.match(body, /<p class="hilfe" id="hilfe-betrag">Ab April 2027 verfügbar: CHF\u00a01&#39;000.00.<\/p>/);
    assert.match(body, /value="1200"/);
  }
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
  // Genau der Stand geht.
  assert.equal((await senden(baseUrl, '/toepfe/t-k/auszahlung', { monat: '2027-04', betrag: '1000' })).res.status, 303);
});

test('Sperre: auch ein späterer Monat zählt; anderer Betrag-Fehler ohne «Ist eintragen ›»', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  // Im Juni ist schon eine Rechnung über CHF 900.00 erfasst.
  await speicher.bewegungSpeichern({
    id: 'b-juni',
    topfId: 't-k',
    monat: '2027-06',
    art: 'auszahlung',
    betrag: CHF(90000),
    text: '',
    schuldner: null,
  });
  const formular = (await seite(baseUrl, '/toepfe/t-k/entnahme/neu')).body;
  assert.match(formular, /Ab Mai 2027 verfügbar: CHF\u00a0100.00./);
  const { res, body } = await senden(baseUrl, '/toepfe/t-k/entnahme', {
    monat: '2027-05',
    betrag: '200',
    text: 'Velo',
    ...KONTO,
  });
  assert.equal(res.status, 400);
  assert.match(body, /Im Topf Kaution liegen Ende Juni 2027 nur CHF\u00a0100.00. Fehlt ein Ist\?/);
  assert.match(body, /href="\/monat\/2027-06\/ist"/);
  const kaputt = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: 'abc', text: 'Velo', ...KONTO });
  assert.equal(kaputt.res.status, 400);
  assert.doesNotMatch(kaputt.body, /Ist eintragen/);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 1);
});

test('Ausleihen ohne Begründung oder mit 2 Zeichen: Meldung am Feld, nichts gespeichert (Kriterium 10)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const leer = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: '', ...KONTO });
  assert.equal(leer.res.status, 400);
  assert.match(leer.body, /<title>Fehler: Ausleihen – Fränkli<\/title>/);
  assert.match(leer.body, /<a href="#feld-text">Wofür: Bitte eintragen, wofür ihr das Geld gebraucht habt.<\/a>/);
  assert.match(leer.body, /aria-invalid="true" aria-describedby="fehler-text hilfe-text"/);
  // Eingaben bleiben erhalten.
  assert.match(leer.body, /<option value="2027-04" selected>/);
  assert.match(leer.body, /id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="200"/);
  const kurz = await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'ab', ...KONTO });
  assert.equal(kurz.res.status, 400);
  assert.match(kurz.body, /<p class="feld-fehler" id="fehler-text">Bitte mindestens 3 Zeichen eingeben.<\/p>/);
  assert.deepEqual(await speicher.bewegungenZuTopf('t-k'), []);
});

test('Zurückzahlen: Hilfe «Höchstens …», Stand und Schuld danach; zu viel → Meldung (Kriterien 10, 11, 12)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Waschmaschine repariert', ...KONTO });
  await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '50', text: '', ...KONTO });
  let detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(detail), 'CHF\u00a0850.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0150.00');

  const formular = (await seite(baseUrl, '/toepfe/t-k/ausgleich/neu')).body;
  assert.match(formular, /<h1>Zurückzahlen<\/h1>/);
  assert.match(formular, /<p class="nebentext">Geld kommt zurück in den Topf. Die Schuld wird kleiner.<\/p>/);
  assert.match(formular, /aria-describedby="hilfe-betrag"/);
  // Nur ein Schuldner: vorgew\u00e4hlt, und die Hilfe nennt seinen Betrag.
  assert.match(formular, /<label for="feld-schuldner">Wer zahlt zur\u00fcck\?<\/label>/);
  assert.match(formular, /<option value="konto" selected>Gemeinsames Konto \u00b7 offen CHF\u00a0150.00<\/option>/);
  assert.match(formular, /<p class="hilfe" id="hilfe-betrag">H\u00f6chstens CHF\u00a0150.00.<\/p>/);
  assert.match(formular, /<label for="feld-text">Notiz \(optional\)<\/label>/);

  const zuViel = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '200', ...KONTO });
  assert.equal(zuViel.res.status, 400);
  assert.match(zuViel.body, /<p class="feld-fehler" id="fehler-betrag">Gemeinsames Konto schuldet nur noch CHF\u00a0150.00.<\/p>/);
  const ohne = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '10' });
  assert.equal(ohne.res.status, 400);
  assert.match(ohne.body, /<p class="feld-fehler" id="fehler-schuldner">Bitte w\u00e4hlen, wer zur\u00fcckzahlt.<\/p>/);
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
      startschuldner: { art: 'konto', id: null, text: '' },
      startschuldText: 'Möbel vorgestreckt',
    }),
  );
  const { res } = await senden(baseUrl, '/toepfe/t-r/ausgleich', { monat: '2027-05', betrag: '100', ...KONTO });
  assert.equal(res.status, 303);
  const detail = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.equal(standIm(detail), 'CHF\u00a0600.00');
  assert.equal(schuldIm(detail), 'CHF\u00a0200.00');
});

test('Zur\u00fcckzahlen durch einen anderen Topf: Gl\u00e4ubiger steigt, Zahler sinkt, Budget gleich; L\u00f6schen hebt es auf (Kriterien 3, 12)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'R\u00fccklagen', RUECKLAGEN.id, { startbetrag: CHF(15000) }));
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Bremsen', schuldner: 'topf:t-r' });
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '30', text: 'Kino', schuldner: 'person:p-alex' });
  const budgetVorher = await budgetZeile(baseUrl);

  // Zwei Schuldner: keiner vorgew\u00e4hlt, beide mit Betrag.
  const formular = (await seite(baseUrl, '/toepfe/t-k/ausgleich/neu')).body;
  assert.match(formular, /<option value="" selected>Bitte w\u00e4hlen<\/option>/);
  assert.match(formular, /<option value="topf:t-r">R\u00fccklagen \u00b7 offen CHF\u00a0200.00<\/option>/);
  assert.match(formular, /<option value="person:p-alex">Privat Alex \u00b7 offen CHF\u00a030.00<\/option>/);
  assert.match(formular, /<p class="hilfe" id="hilfe-betrag">H\u00f6chstens der offene Betrag aus der Auswahl oben.<\/p>/);

  const { res } = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '150', schuldner: 'topf:t-r' });
  assert.equal(res.status, 303);
  const kaution = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.equal(standIm(kaution), 'CHF\u00a0920.00');
  assert.equal(schuldIm(kaution), 'CHF\u00a080.00');
  assert.match(kaution, /<span class="neben-teil">von R\u00fccklagen<\/span>/);
  const ruecklagen = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.equal(standIm(ruecklagen), 'CHF\u00a00.00');
  // Beim Zahler: Zeile mit Ziel, \u00abL\u00f6schen \u203a\u00bb f\u00fchrt zum Gl\u00e4ubiger; keine
  // eigene Schuld-Zeile.
  // Spec 006b, Teil 5b: im Monat Mai mit eigenem Symbol (\u21aa); \u00abL\u00f6schen \u203a\u00bb
  // f\u00fchrt mit ?von= zur\u00fcck auf diese Seite.
  assert.match(
    ruecklagen,
    /<h3 class="verlauf-monat">Mai 2027 \u00b7 Stand [^]*?<\/h3>\s*<ul class="postenliste verlauf-liste">\s*(<li class="verlauf-leer">Kein Ist eingetragen<\/li>\s*)?<li class="posten">\s*<span class="verlauf-kreis verlauf-rueckzahlung" aria-hidden="true">\u21aa\ufe0e<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Zur\u00fcckgezahlt an Kaution<\/span> <span class="betrag">CHF\u00a0-150.00<\/span>/,
  );
  const [ausgleich] = (await speicher.bewegungenZuTopf('t-k')).filter((b) => b.art === 'ausgleich');
  assert.match(ruecklagen, new RegExp(`href="/toepfe/t-k/bewegungen/${ausgleich.id}/loeschen\\?von=t-r"`));
  assert.equal(schuldIm(ruecklagen), undefined);
  // Karte «Interne Schulden» beim Zahler (Spec 006b, Teil 5a, Kriterium 2):
  // «Dieser Topf schuldet» mit dem Rest seiner eigenen Schuld, die Zeile führt zum
  // Gläubiger.
  assert.match(
    ruecklagen,
    /<h2 class="karte-titel">Dieser Topf schuldet<\/h2>\s*<ul class="postenliste karte-liste">\s*<li class="posten"><span class="posten-text"><span class="posten-kopf"><a class="posten-name posten-link" href="\/toepfe\/t-k">Kaution<\/a> <span class="betrag">CHF\u00a050.00<span aria-hidden="true">&nbsp;›<\/span><\/span><\/span><\/span><\/li>\s*<\/ul>/,
  );
  // Das Monatsbudget bleibt gleich (kein gemeinsames Konto).
  assert.equal(await budgetZeile(baseUrl), budgetVorher);

  // Kriterium 12: Ausgleich l\u00f6schen \u2192 Stand des Zahlers und Schuld steigen wieder.
  const bestaetigung = (await seite(baseUrl, `/toepfe/t-k/bewegungen/${ausgleich.id}/loeschen`)).body;
  assert.match(bestaetigung, /Zur\u00fcckgezahlt von R\u00fccklagen, Mai 2027, \u00fcber/);
  await senden(baseUrl, `/toepfe/t-k/bewegungen/${ausgleich.id}/loeschen`, {});
  assert.equal(standIm((await seite(baseUrl, '/toepfe/t-r')).body), 'CHF\u00a0150.00');
  assert.equal(schuldIm((await seite(baseUrl, '/toepfe/t-k')).body), 'CHF\u00a0230.00');
});

test('R\u00fcckzahlung l\u00f6schen von der Seite des Zahlers (?von=): R\u00fcckweg, Text und Ziel beim Zahler (Spec 006b, Teil 5b)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'R\u00fccklagen', RUECKLAGEN.id, { startbetrag: CHF(15000) }));
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Bremsen', schuldner: 'topf:t-r' });
  await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '150', schuldner: 'topf:t-r' });
  const [ausgleich] = (await speicher.bewegungenZuTopf('t-k')).filter((b) => b.art === 'ausgleich');
  const adresse = `/toepfe/t-k/bewegungen/${ausgleich.id}/loeschen`;

  // Vorlesetext des Links beim Zahler: Wort mit Ziel, Monat, Betrag.
  const ruecklagen = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.match(
    ruecklagen,
    new RegExp(`href="${adresse}\\?von=t-r"><span class="nur-vorlesen">Zur\u00fcckgezahlt an Kaution, Mai 2027, CHF\u00a0-150.00 </span>L\u00f6schen`),
  );

  const mitVon = (await seite(baseUrl, `${adresse}?von=t-r`)).body;
  assert.match(mitVon, /Zur\u00fcckgezahlt von R\u00fccklagen an Kaution, Mai 2027, \u00fcber <span class="neben-teil">CHF\u00a0150.00<\/span> wird gel\u00f6scht./);
  assert.match(mitVon, new RegExp(`<form method="post" action="${adresse}\\?von=t-r">`));
  assert.match(mitVon, /<a class="link-zurueck" href="\/toepfe\/t-r">Abbrechen<\/a>/);

  // Ein fremder oder unbekannter Topf in ?von= wird ignoriert: alles wie
  // ohne ?von=.
  for (const von of ['t-k', 'unbekannt', 'https://example.org']) {
    const ohne = (await seite(baseUrl, `${adresse}?von=${encodeURIComponent(von)}`)).body;
    assert.match(ohne, /Zur\u00fcckgezahlt von R\u00fccklagen, Mai 2027, \u00fcber/);
    assert.match(ohne, new RegExp(`<form method="post" action="${adresse}">`));
    assert.match(ohne, /<a class="link-zurueck" href="\/toepfe\/t-k">Abbrechen<\/a>/);
  }
  // L\u00f6schen mit ?von=: zur\u00fcck zum Zahler, dessen Stand steigt wieder.
  const { res } = await senden(baseUrl, `${adresse}?von=t-r`, {});
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/toepfe/t-r');
  assert.equal(standIm((await seite(baseUrl, '/toepfe/t-r')).body), 'CHF\u00a0150.00');
});

test('Zur\u00fcckzahlen: Ein schuldender Topf l\u00e4sst sich nicht l\u00f6schen und bleibt w\u00e4hlbar (Spec 006b, \u00abL\u00f6schen\u00bb)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'R\u00fccklagen', RUECKLAGEN.id));
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Bremsen', schuldner: 'topf:t-r' });
  // Bis Teil 3 liess sich der Posten samt Topf l\u00f6schen; jetzt nicht mehr.
  await assert.rejects(speicher.postenLoeschen(RUECKLAGEN.id), RangeError);
  assert.equal((await speicher.topfFinden('t-r')).name, 'R\u00fccklagen');
  const formular = (await seite(baseUrl, '/toepfe/t-k/ausgleich/neu')).body;
  assert.match(formular, /<option value="topf:t-r"/);
  assert.doesNotMatch(formular, /Unbekannt/);
});

test('Zur\u00fcckzahlen: Zahlender Topf hat zu wenig \u2192 nichts gespeichert, Meldung mit Ausweg (Kriterien 4, 15)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'R\u00fccklagen', RUECKLAGEN.id, { startbetrag: CHF(0) }));
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '200', text: 'Bremsen', schuldner: 'topf:t-r' });
  const { res, body } = await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-04', betrag: '100', schuldner: 'topf:t-r' });
  assert.equal(res.status, 400);
  assert.match(body, /<p class="feld-fehler" id="fehler-betrag">Im Topf R\u00fccklagen liegen Ende April 2027 nur CHF\u00a00.00. Fehlt ein Ist\?<\/p>/);
  assert.match(body, /href="\/monat\/2027-04\/ist">Ist eintragen/);
  assert.match(body, /<option value="topf:t-r" selected>/);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 1);
});

test('Zur\u00fcckzahlen: Konto z\u00e4hlt zu \u00abverplant\u00bb, Privat Alex nicht (Kriterien 5, 6)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '100', text: 'M\u00f6bel', ...KONTO });
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-04', betrag: '100', text: 'Kino', schuldner: 'person:p-alex' });
  const vorher = await budgetZeile(baseUrl);
  // Soll von Kaution und R\u00fccklagen: CHF 60.00.
  assert.match(vorher, /verplant CHF\u00a060.00/);
  await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '40', schuldner: 'person:p-alex' });
  assert.equal(await budgetZeile(baseUrl), vorher);
  await senden(baseUrl, '/toepfe/t-k/ausgleich', { monat: '2027-05', betrag: '50', ...KONTO });
  assert.match(await budgetZeile(baseUrl), /verplant CHF\u00a0110.00/);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 4);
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

// Spec 006 Kriterium 5 (Auszahlung über dem Stand wird gespeichert) ist durch
// Spec 006b Kriterium 7 ersetzt (Sperre, siehe oben). Der Minus-Hinweis
// bleibt für spätere Korrekturen: hier ein Ist, das nachträglich gelöscht
// wird (Spec 006b, Kriterium 8).
test('Rechnung bezahlt erfassen: Texte; Ist danach gelöscht → Minus-Hinweis statt Sperre (Kriterium 8)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const formular = (await seite(baseUrl, '/toepfe/t-k/auszahlung/neu')).body;
  assert.match(formular, /<title>Rechnung bezahlt erfassen – Fränkli<\/title>/);
  assert.match(formular, /<h1>Rechnung bezahlt erfassen<\/h1>/);
  assert.match(formular, /<p class="nebentext">Geld aus dem Topf für seine Rechnung.<\/p>/);
  assert.match(formular, /<label for="feld-text">Notiz \(optional\)<\/label>/);
  assert.match(formular, /<p class="hilfe" id="hilfe-betrag">Ab Mai 2027 verfügbar: CHF\u00a01&#39;000.00.<\/p>/);
  assert.doesNotMatch(formular, /feld-schuldner/);
  await speicher.topfIstSetzen('t-k', '2027-04', CHF(20000));
  const { res } = await senden(baseUrl, '/toepfe/t-k/auszahlung', { monat: '2027-04', betrag: '1200', text: '' });
  assert.equal(res.status, 303);
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 1);
  await speicher.topfIstSetzen('t-k', '2027-04', null);
  const hinweis = /Ende April 2027 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?/;
  assert.match((await seite(baseUrl, '/toepfe/t-k')).body, hinweis);
  // In der Liste mit kleinem Kreis (Spec 006b, Teil 5c).
  assert.match(
    (await seite(baseUrl, '/toepfe')).body,
    /<span class="zustand-kreis zustand-minus zustand-klein" aria-hidden="true">–<\/span><span>Ende April 2027 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?/,
  );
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
  await senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: '5', text: boese, ...KONTO });
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.doesNotMatch(detail, /<script>alert/);
  assert.match(detail, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('Schuldner-Namen mit Script werden als Text angezeigt (Spec 006b, Kriterium 16)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.personSpeichern({ id: 'p-x', name: '<script>p()</script>', beitragsStaende: [{ abMonat: '2027-01', betrag: CHF(1) }] });
  await speicher.topfSpeichern(topf('t-r', '<img src=x onerror=t()>', RUECKLAGEN.id));
  const formular = (await seite(baseUrl, '/toepfe/t-k/entnahme/neu')).body;
  assert.doesNotMatch(formular, /<script>p|<img src=x/);
  assert.match(formular, /<option value="person:p-x">Privat &lt;script&gt;p\(\)&lt;\/script&gt;<\/option>/);
  assert.match(formular, /<option value="topf:t-r">&lt;img src=x onerror=t\(\)&gt;<\/option>/);
  const ausleihen = (felder) =>
    senden(baseUrl, '/toepfe/t-k/entnahme', { monat: '2027-05', betrag: '1', text: 'Einkauf', ...felder });
  // Nach einem Fehler bleibt der Text erhalten, escaped.
  const fehler = await ausleihen({ schuldner: 'sonstiges', schuldnerText: '<b' });
  assert.match(fehler.body, /name="schuldnerText" maxlength="50" autocomplete="off" value="&lt;b"/);
  for (const schuldner of ['person:p-x', 'topf:t-r']) assert.equal((await ausleihen({ schuldner })).res.status, 303);
  assert.equal((await ausleihen({ schuldner: 'sonstiges', schuldnerText: '<i>x</i>' })).res.status, 303);
  const detail = (await seite(baseUrl, '/toepfe/t-k')).body;
  assert.doesNotMatch(detail, /<script>p|<img src=x|<i>x/);
  assert.match(detail, /an Privat &lt;script&gt;p\(\)&lt;\/script&gt;/);
  assert.match(detail, /an &lt;img src=x onerror=t\(\)&gt;/);
  assert.match(detail, /an &lt;i&gt;x&lt;\/i&gt; \(Sonstiges\)/);
});

test('Testhilfe schuldIm: summiert die Karte, auch Beträge ab CHF 1000.00', () => {
  const karte = '<h2 class="karte-titel">Diesem Topf schulden</h2><ul>' +
    '<li><span class="betrag">CHF\u00a01&#39;200.00</span></li>' +
    '<li><span class="betrag">CHF\u00a050.00</span></li></ul>';
  assert.equal(schuldIm(karte), betragFormatieren({ rappen: 125000, waehrung: 'CHF' }));
  assert.equal(schuldIm('<p>keine Karte</p>'), undefined);
});
