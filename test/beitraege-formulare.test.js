// Tests für die Formulare «Person hinzufügen» und «Person bearbeiten»
// (Spec 005, Teil 1c): Felder, Speichern, Fehler, Escaping, 404.
// Die Liste «Beiträge» prüft test/beitraege-seiten.test.js.
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Personen wie in der Spec: Alex und Sam.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { personAbMonat } = require('../src/views/beitraege');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen) => ({ abMonat, betrag: CHF(rappen) });

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

// Schickt ein Formular ab, ohne Umleitungen zu folgen.
function absenden(baseUrl, pfad, felder) {
  return fetch(`${baseUrl}${pfad}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

const ALEX = { id: 'alex-1', name: 'Alex', beitragsStaende: [stand('2026-12', 280000)] };
const SAM = {
  id: 'sam-1',
  name: 'Sam',
  beitragsStaende: [stand('2026-12', 220000), stand('2027-04', 200000)],
};

test('Formular «Person hinzufügen»: beschriftete Felder, Hilfetexte, Vorgabe aktueller Monat', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/beitraege/neu`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<h1>Person hinzufügen<\/h1>/);
  assert.match(body, /<form class="formular" method="post" action="\/beitraege" novalidate>/);
  assert.match(body, /<label for="feld-name">Name<\/label>\s*<input type="text" id="feld-name" name="name" maxlength="30"/);
  assert.match(body, /<label for="feld-betrag">Beitrag pro Monat in CHF<\/label>/);
  assert.match(body, /aria-describedby="hilfe-betrag"/);
  assert.match(body, /id="hilfe-betrag">z. B. 2'800.00. Bei CHF\u00a00.00 zahlt die Person in diesem Monat nichts ein.<\/p>/);
  assert.match(body, /<label for="feld-abMonat">Gilt ab<\/label>/);
  assert.match(body, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  assert.match(body, /id="hilfe-abMonat">Vorher zählt die Person nicht.<\/p>/);
  assert.match(body, /<button class="knopf knopf-haupt" type="submit">Speichern<\/button>/);
  assert.match(body, /<a class="link-zurueck" href="\/beitraege">Abbrechen<\/a>/);
  assert.doesNotMatch(body, /fehlerbox|hilfe-geplant|löschen/i);
});

test('Kriterium 11: Person anlegen speichert und leitet zur Liste', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, '/beitraege', { name: '  Alex ', betrag: "2'800", abMonat: '2026-12' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/beitraege');
  const [alex] = await speicher.personenAlle();
  assert.equal(alex.name, 'Alex');
  assert.deepEqual(alex.beitragsStaende, [stand('2026-12', 280000)]);
});

test('Kriterium 11: CHF 0.00 ist als Beitrag erlaubt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, '/beitraege', { name: 'Sam', betrag: '0', abMonat: '2026-12' });
  assert.equal(res.status, 303);
  const [sam] = await speicher.personenAlle();
  assert.deepEqual(sam.beitragsStaende, [stand('2026-12', 0)]);
});

test('Kriterium 11: Fehler im Formular: Fehlerbox, Meldung am Feld, Eingaben bleiben, nichts gespeichert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, '/beitraege', { name: '', betrag: 'abc', abMonat: '2026-13' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /<title>Fehler: Person hinzufügen – Fränkli<\/title>/);
  assert.match(body, /<div class="fehlerbox">/);
  assert.match(body, /<a href="#feld-name">Name: Bitte einen Namen eingeben.<\/a>/);
  assert.match(body, /<a href="#feld-betrag">Beitrag pro Monat in CHF: /);
  assert.match(body, /<a href="#feld-abMonat">Gilt ab: Bitte einen gültigen Monat wählen.<\/a>/);
  assert.match(body, /id="feld-name"[^>]*aria-invalid="true" aria-describedby="fehler-name"/);
  assert.match(body, /id="feld-betrag"[^>]*value="abc" aria-invalid="true" aria-describedby="fehler-betrag hilfe-betrag"/);
  assert.match(body, /<p class="feld-fehler" id="fehler-betrag">/);
  assert.match(body, /<option value="" selected>Bitte wählen<\/option>/);
  assert.deepEqual(await speicher.personenAlle(), []);
});

test('Kriterium 11: doppelter Name wird abgelehnt (ohne Gross-/Kleinschreibung)', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  const res = await absenden(baseUrl, '/beitraege', { name: 'alex', betrag: '100', abMonat: '2026-12' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /id="fehler-name">Bitte einen anderen Namen wählen: «Alex» gibt es schon.<\/p>/);
  assert.equal((await speicher.personenAlle()).length, 1);
});

test('Kriterium 11: Name mit Script erscheint als Text, in Liste, Formular und Fehler', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await absenden(baseUrl, '/beitraege', { name: '<script>alert(1)</script>', betrag: '1', abMonat: '2026-12' });
  const [person] = await speicher.personenAlle();
  for (const pfad of ['/beitraege', `/beitraege/${person.id}/bearbeiten`]) {
    const body = await (await fetch(`${baseUrl}${pfad}`)).text();
    assert.doesNotMatch(body, /<script>alert/, pfad);
    assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/, pfad);
  }
  const fehler = await (await absenden(baseUrl, '/beitraege', { name: '"><script>x</script>', betrag: 'abc' })).text();
  assert.doesNotMatch(fehler, /<script>x/);
  assert.match(fehler, /value="&quot;&gt;&lt;script&gt;x&lt;\/script&gt;"/);
});

test('ID mit Sonderzeichen wird in Adressen kodiert und escaped', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern({ ...ALEX, id: 'a"b<c' });
  const liste = await (await fetch(`${baseUrl}/beitraege`)).text();
  assert.match(liste, /href="\/beitraege\/a%22b%3Cc\/bearbeiten"/);
  const formular = await (await fetch(`${baseUrl}/beitraege/a%22b%3Cc/bearbeiten`)).text();
  assert.match(formular, /action="\/beitraege\/a%22b%3Cc"/);
  assert.doesNotMatch(formular, /a"b<c/);
});

test('Formular «Person bearbeiten»: Werte der Person, Hinweis auf geplante Änderung', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(SAM);
  const res = await fetch(`${baseUrl}/beitraege/sam-1/bearbeiten`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<h1>Sam<\/h1>\s*<p class="kopf-nebeninfo">Person bearbeiten<\/p>/);
  assert.match(body, /<form class="formular" method="post" action="\/beitraege\/sam-1" novalidate>/);
  assert.match(body, /id="feld-name"[^>]*value="Sam"/);
  assert.match(body, /id="feld-betrag"[^>]*value="2&#39;200.00"/);
  assert.match(body, /<option value="2026-12" selected>/);
  assert.match(body, /id="hilfe-abMonat">Frühere Monate behalten ihren bisherigen Beitrag.<\/p>/);
  assert.match(body, /aria-describedby="hilfe-abMonat hilfe-geplant"/);
  assert.match(
    body,
    /id="hilfe-geplant">Schon geplant: ab April 2027 CHF\u00a02&#39;000.00. Diese Änderung bleibt bestehen.<\/p>/,
  );
  // Kein Löschen (nicht im Umfang)
  assert.doesNotMatch(body, /löschen/i);
});

test('Ohne geplante Änderung kein Hinweis «Schon geplant»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  const body = await (await fetch(`${baseUrl}/beitraege/alex-1/bearbeiten`)).text();
  assert.doesNotMatch(body, /hilfe-geplant/);
});

test('personAbMonat: aktueller Monat, oder der erste Monat einer Person, die später startet', () => {
  assert.equal(personAbMonat(ALEX, '2026-12'), '2026-12');
  assert.equal(personAbMonat(ALEX, '2027-03'), '2027-03');
  assert.equal(personAbMonat({ beitragsStaende: [stand('2027-02', 1)] }, '2026-12'), '2027-02');
});

test('Kriterium 11: umbenennen ändert nur den Namen', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(SAM);
  const res = await absenden(baseUrl, '/beitraege/sam-1', { name: 'Samira', betrag: "2'200.00", abMonat: '2026-12' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/beitraege');
  const sam = await speicher.personFinden('sam-1');
  assert.equal(sam.name, 'Samira');
  assert.deepEqual(sam.beitragsStaende, SAM.beitragsStaende);
});

test('Kriterium 11: Beitrag ab Monat ändern behält frühere Monate und geplante Stände', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(SAM);
  await absenden(baseUrl, '/beitraege/sam-1', { name: 'Sam', betrag: '2300', abMonat: '2027-02' });
  const sam = await speicher.personFinden('sam-1');
  assert.deepEqual(sam.beitragsStaende, [
    stand('2026-12', 220000),
    stand('2027-02', 230000),
    stand('2027-04', 200000),
  ]);
});

test('Bearbeiten: eigener Name ist kein Doppel, fremder schon; Fehler zeigt Eingaben und Hinweis', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  await speicher.personSpeichern(SAM);
  const ok = await absenden(baseUrl, '/beitraege/sam-1', { name: 'SAM', betrag: '2200', abMonat: '2026-12' });
  assert.equal(ok.status, 303);

  const res = await absenden(baseUrl, '/beitraege/sam-1', { name: 'Alex', betrag: '-5', abMonat: '2026-12' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /<title>Fehler: SAM – Fränkli<\/title>/);
  assert.match(body, /id="fehler-name">Bitte einen anderen Namen wählen: «Alex» gibt es schon.<\/p>/);
  assert.match(body, /id="feld-betrag"[^>]*value="-5" aria-invalid="true"/);
  assert.match(body, /id="hilfe-geplant">Schon geplant: ab April 2027/);
  assert.equal((await speicher.personFinden('sam-1')).name, 'SAM');
});

test('Kriterium 11: unbekannte ID liefert 404 und speichert nichts', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  const antworten = [
    await fetch(`${baseUrl}/beitraege/gibt-es-nicht/bearbeiten`),
    await fetch(`${baseUrl}/beitraege/gibt-es-nicht`),
    await absenden(baseUrl, '/beitraege/gibt-es-nicht', { name: 'Neu', betrag: '1', abMonat: '2026-12' }),
  ];
  for (const res of antworten) {
    assert.equal(res.status, 404, res.url);
    await res.text();
  }
  assert.equal((await speicher.personenAlle()).length, 1);
});

test('Formulare «Person» haben die Sicherheits-Header', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  for (const pfad of ['/beitraege/neu', '/beitraege/alex-1/bearbeiten']) {
    const res = await fetch(`${baseUrl}${pfad}`);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/, pfad);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', pfad);
    await res.text();
  }
});

test('Zu grosses Formular liefert 413 mit ruhiger Seite, nichts gespeichert (neu und bearbeiten)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  for (const pfad of ['/beitraege', '/beitraege/alex-1']) {
    const res = await absenden(baseUrl, pfad, { name: 'x'.repeat(20000), betrag: '1', abMonat: '2026-12' });
    assert.equal(res.status, 413, pfad);
    const body = await res.text();
    assert.match(body, /<h1>Die Eingabe ist zu gross<\/h1>/, pfad);
    assert.doesNotMatch(body, /too large|entity|Error/i, pfad);
  }
  assert.deepEqual(await speicher.personenAlle(), [ALEX]);
});

test('Formular mit zu vielen Feldern liefert 413 (neu und bearbeiten)', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  const felder = {};
  for (let i = 0; i < 25; i += 1) felder[`f${i}`] = '1';
  for (const pfad of ['/beitraege', '/beitraege/alex-1']) {
    const res = await absenden(baseUrl, pfad, felder);
    assert.equal(res.status, 413, pfad);
    await res.text();
  }
  assert.deepEqual(await speicher.personenAlle(), [ALEX]);
});

test('beitraegeRouten ohne formularGrenzen bricht beim Start ab', () => {
  const { beitraegeRouten } = require('../src/beitraege-routen');
  assert.throws(
    () => beitraegeRouten({ speicher: erstelleSpeicher(), jetzt: () => HEUTE }),
    /braucht formularGrenzen/,
  );
});
