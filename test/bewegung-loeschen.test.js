// Tests für «Bewegung löschen?» und die Bestätigung «Posten löschen?» mit
// Topf (Spec 006, Teil 4b). Jeder Test startet die App mit einem frischen
// Speicher und dem festen Datum 10. Mai 2027. Die Nummern beziehen sich auf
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
const MIETE = { id: 'p-miete', name: 'Miete', sollStaende: [monatlich('2027-01', 150000)] };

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
  await speicher.topfIstSetzen('t-k', '2027-04', CHF(1000));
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

test('Detailseite: «Löschen ›» je Bewegung mit Vorlese-Text, die Startschuld hat keinen', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const t2 = topf('t-r', 'Rücklagen', MIETE.id, { startschuld: CHF(30000), startschuldner: { art: 'konto', id: null, text: '' }, startschuldText: 'Möbel vorgestreckt' });
  await speicher.topfSpeichern(t2);
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  assert.match(
    body,
    /Waschmaschine repariert<\/span><\/span>\s*<a class="link-neben link-bewegung" href="\/toepfe\/t-k\/bewegungen\/b-ent\/loeschen"><span class="nur-vorlesen">Ausgeliehen an Gemeinsames Konto, April 2027, CHF -200.00 <\/span>Löschen<span aria-hidden="true">›<\/span><\/a>/,
  );
  assert.match(
    body,
    /href="\/toepfe\/t-k\/bewegungen\/b-aus\/loeschen"><span class="nur-vorlesen">Zurückgezahlt von Gemeinsames Konto, Mai 2027, CHF \+50.00 <\/span>Löschen/,
  );
  // Nur die Bewegungen haben einen Link, die Zeile selbst ist keiner; auch
  // «Eingezahlt» (April) nicht.
  assert.equal(body.match(/link-bewegung/g).length, 2);
  assert.match(body, /<span class="posten-name">Eingezahlt<\/span> <span class="betrag">CHF \+10.00<\/span><\/span>\s*<\/span>/);
  assert.doesNotMatch(body, /posten-link/);

  const nurStartschuld = (await seite(baseUrl, '/toepfe/t-r')).body;
  assert.match(nurStartschuld, /Schon offen beim Start/);
  assert.doesNotMatch(nurStartschuld, /link-bewegung/);
});

test('Detailseite: zwei Ausleihen im selben Monat haben verschiedene Vorlesetexte (Leitsatz 3)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const zweite = { ...bewegung('b-zwei', 't-k', '2027-04', 'entnahme', 3000, 'Kino'), schuldner: { art: 'sonstiges', id: null, text: '<b>Verein</b>' } };
  await speicher.bewegungSpeichern(zweite);
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  const texte = [...body.matchAll(/<span class="nur-vorlesen">([^<]*) <\/span>Löschen/g)].map((m) => m[1]);
  assert.deepEqual(texte, [
    'Zurückgezahlt von Gemeinsames Konto, Mai 2027, CHF +50.00',
    'Ausgeliehen an Gemeinsames Konto, April 2027, CHF -200.00',
    'Ausgeliehen an &lt;b&gt;Verein&lt;/b&gt; (Sonstiges), April 2027, CHF -30.00',
  ]);
  // Der Name in der Nebenzeile ist ebenfalls escaped.
  assert.match(body, /<span class="neben-teil">an &lt;b&gt;Verein&lt;\/b&gt; \(Sonstiges\)<\/span>/);
  assert.doesNotMatch(body, /<b>Verein/);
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
  // Schuld ganz zurückgezahlt, sonst gilt die Löschsperre (Spec 006b).
  await speicher.bewegungSpeichern(bewegung('b-aus2', 't-k', '2027-05', 'ausgleich', 15000));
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

// Löschsperre für Posten (Spec 006b, «Löschen», Kriterium 11).
const gesperrtSatz = /<p>«Kaution» lässt sich noch nicht löschen.<\/p>\s*<p>Zuerst die offenen Schulden zurückzahlen oder löschen.<\/p>\s*<a class="knopf knopf-haupt" href="\/toepfe\/schulden">Interne Schulden ansehen<\/a>\s*<a class="link-zurueck" href="\/budgetposten\/p-kaution\/bearbeiten">Zurück zum Posten<\/a>/;

test('Posten löschen gesperrt: Topf hat offene Schulden → Hinweis mit Link, POST 409 löscht nichts (Kriterium 11)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl, '/budgetposten/p-kaution/loeschen');
  assert.equal(res.status, 200);
  assert.match(body, /<h1>Posten löschen\?<\/h1>/);
  assert.match(body, gesperrtSatz);
  assert.doesNotMatch(body, /<form/);
  assert.doesNotMatch(body, /knopf-loeschen/);

  const loeschen = await absenden(baseUrl, '/budgetposten/p-kaution/loeschen');
  assert.equal(loeschen.res.status, 409);
  assert.match(loeschen.body, gesperrtSatz);
  assert.equal((await speicher.postenFinden('p-kaution')).name, 'Kaution');
  assert.equal((await speicher.topfFinden('t-k')).name, 'Kaution');
  assert.equal((await speicher.bewegungenZuTopf('t-k')).length, 2);
  assert.deepEqual((await speicher.topfIstVerlauf('t-k')).get('2027-04'), CHF(1000));
});

test('Posten löschen gesperrt: Topf schuldet einem anderen Topf; zurückgezahlt geht es wieder', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-m', 'Miete', MIETE.id));
  const SCHULDNER_KAUTION = { art: 'topf', id: 't-k', text: '' };
  // Kaution schuldet Miete CHF 100.00; ihre eigene Schuld beim Konto ist
  // vorher zurückgezahlt.
  await speicher.bewegungSpeichern(bewegung('b-aus2', 't-k', '2027-05', 'ausgleich', 15000));
  await speicher.bewegungSpeichern({ ...bewegung('b-m', 't-m', '2027-05', 'entnahme', 10000, 'Umzug'), schuldner: SCHULDNER_KAUTION });

  assert.match((await seite(baseUrl, '/budgetposten/p-kaution/loeschen')).body, gesperrtSatz);
  assert.equal((await absenden(baseUrl, '/budgetposten/p-kaution/loeschen')).res.status, 409);
  assert.equal((await speicher.topfFinden('t-k')).name, 'Kaution');

  // Kaution zahlt Miete zurück: jetzt lässt sich Kaution löschen.
  await speicher.bewegungSpeichern({ ...bewegung('b-m2', 't-m', '2027-05', 'ausgleich', 10000), schuldner: SCHULDNER_KAUTION });
  const frei = (await seite(baseUrl, '/budgetposten/p-kaution/loeschen')).body;
  assert.match(frei, /Ja, Posten löschen/);
  assert.equal((await absenden(baseUrl, '/budgetposten/p-kaution/loeschen')).res.status, 303);
  assert.equal(await speicher.topfFinden('t-k'), null);
});

test('Posten löschen gesperrt: Name wird escaped (Kriterium 16)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.postenSpeichern({ ...KAUTION, name: '<script>alert(1)</script>' });
  const { body } = await seite(baseUrl, '/budgetposten/p-kaution/loeschen');
  assert.match(body, /<p>«&lt;script&gt;alert\(1\)&lt;\/script&gt;» lässt sich noch nicht löschen.<\/p>/);
  assert.doesNotMatch(body, /<script>alert/);
});

test('Testhilfe schuldIm: summiert die Karte, auch Beträge ab CHF 1000.00', () => {
  const karte = '<h2 class="karte-titel">Diesem Topf schulden</h2><ul>' +
    '<li><span class="betrag">CHF\u00a01&#39;200.00</span></li>' +
    '<li><span class="betrag">CHF\u00a050.00</span></li></ul>';
  assert.equal(schuldIm(karte), betragFormatieren({ rappen: 125000, waehrung: 'CHF' }));
  assert.equal(schuldIm('<p>keine Karte</p>'), undefined);
});
