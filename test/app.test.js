// Tests für die App als Ganzes: Startseite (Umleitung auf den Monat), /health, 404, Sicherheits-Header,
// Kopfzeile mit Logo (Spec 002, Kriterium 15) und CSS.
// Ausführen mit: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

let server;
let baseUrl;

before(async () => {
  const app = erstelleApp({ speicher: erstelleSpeicher() });
  // Port 0: Das Betriebssystem wählt einen freien Port.
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// Prüft, dass eine Seite die Kopfzeile mit dem Logo hat (Kriterium 15):
// Link auf die Startseite mit dem Alternativtext «Fränkli».
function pruefeKopfzeile(body) {
  assert.match(body, /<header class="kopfzeile">/);
  assert.match(body, /<a class="logo" href="\/" aria-label="Fränkli">/);
  assert.match(body, /<svg[^>]*aria-hidden="true"/);
}

test('GET / führt (nach der Umleitung) zur Monatsansicht als HTML-Seite', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.url, /\/monat\/\d{4}-\d{2}$/);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.match(body, /<h1 class="monat-titel">/);
});

test('GET /health liefert {"status":"ok"}', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('Unbekannte Adresse liefert 404', async () => {
  const res = await fetch(`${baseUrl}/gibt-es-nicht`);
  assert.equal(res.status, 404);
});

test('404-Seite ist eine verständliche HTML-Seite mit Weg zur Startseite', async () => {
  const res = await fetch(`${baseUrl}/gibt-es-nicht`);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.match(body, /<h1>Seite nicht gefunden<\/h1>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/">Zur Startseite<\/a>/);
});

test('Kriterium 15: Startseite und 404-Seite zeigen die Kopfzeile mit Logo', async () => {
  for (const adresse of ['/', '/gibt-es-nicht']) {
    const body = await (await fetch(`${baseUrl}${adresse}`)).text();
    pruefeKopfzeile(body);
  }
});

test('Sicherheits-Header stehen auf Seiten, 404 und /health', async () => {
  for (const adresse of ['/', '/gibt-es-nicht', '/health']) {
    const res = await fetch(`${baseUrl}${adresse}`);
    assert.equal(
      res.headers.get('content-security-policy'),
      "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      adresse,
    );
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', adresse);
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer', adresse);
    assert.equal(res.headers.get('x-powered-by'), null, adresse);
  }
});

test('Seiten binden das CSS ein, und es ist erreichbar', async () => {
  const body = await (await fetch(`${baseUrl}/`)).text();
  assert.match(body, /<link rel="stylesheet" href="\/static\/style.css">/);

  const res = await fetch(`${baseUrl}/static/style.css`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/css/);
});

test('Der Ordner /static selbst wird nicht als Seite ausgeliefert', async () => {
  const res = await fetch(`${baseUrl}/static/`);
  assert.equal(res.status, 404);
});

test('erstelleApp verlangt einen Speicher', () => {
  assert.throws(() => erstelleApp(), TypeError);
  assert.throws(() => erstelleApp({}), TypeError);
});

test('erstelleApp verlangt für jetzt eine Funktion', () => {
  assert.throws(
    () => erstelleApp({ speicher: erstelleSpeicher(), jetzt: new Date() }),
    TypeError,
  );
});

test('Startseite (Monatsansicht) hat einen Hauptknopf und «Übersicht» ist aktiv (Leitsatz 1)', async () => {
  const body = await (await fetch(`${baseUrl}/`)).text();
  assert.match(body, /<a class="knopf knopf-haupt" href="\/budgetposten\/neu">/);
  assert.match(body, /<a class="nav-link" href="\/" aria-current="page">/);
});

test('Jede Seite hat die Navigation, die 404-Seite ohne aktiven Eintrag', async () => {
  for (const adresse of ['/', '/budgetposten', '/budgetposten/neu', '/gibt-es-nicht']) {
    const body = await (await fetch(`${baseUrl}${adresse}`)).text();
    assert.match(body, /<nav class="navigation" aria-label="Hauptnavigation">/, adresse);
    pruefeKopfzeile(body); // Kriterium 15
  }
  const body404 = await (await fetch(`${baseUrl}/gibt-es-nicht`)).text();
  assert.doesNotMatch(body404, /aria-current/);
});

test('Sicherheits-Header stehen auch auf den Seiten der Budgetposten', async () => {
  for (const adresse of ['/budgetposten', '/budgetposten/neu']) {
    const res = await fetch(`${baseUrl}${adresse}`);
    assert.match(res.headers.get('content-security-policy'), /form-action 'self'/, adresse);
  }
});
