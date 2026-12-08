// Tests für Spec 001 (Akzeptanzkriterien 3 bis 5).
// Ausführen mit: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');

let server;
let baseUrl;

before(async () => {
  // Port 0: Das Betriebssystem wählt einen freien Port.
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET / liefert eine HTML-Seite mit der Überschrift «Fränkli»', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.match(body, /<h1>Fränkli<\/h1>/);
});

test('GET /health liefert {"status":"ok"}', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await res.json(), { status: 'kaputt' });
});

test('Unbekannte Adresse liefert 404', async () => {
  const res = await fetch(`${baseUrl}/gibt-es-nicht`);
  assert.equal(res.status, 404);
});
