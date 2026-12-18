// Tests für die Fehlerbehandlung: 500-Seite ohne interne Details.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { nichtGefunden, fehlerBehandeln } = require('../src/fehlerbehandlung');

let server;
let baseUrl;

before(async () => {
  // Eine kleine Test-App mit einer Route, die absichtlich abstürzt.
  const app = express();
  app.get('/absturz', () => {
    throw new Error('Geheimes Detail C:\\intern\\pfad');
  });
  app.use(nichtGefunden);
  app.use(fehlerBehandeln);
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('Ein unerwarteter Fehler liefert 500 mit allgemeiner Fehlerseite', async (t) => {
  // Das Log im Test stumm schalten, aber prüfen, dass geloggt wird.
  const log = t.mock.method(console, 'error', () => {});

  const res = await fetch(`${baseUrl}/absturz`);
  assert.equal(res.status, 500);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const body = await res.text();
  assert.match(body, /<h1>Etwas ist schiefgelaufen<\/h1>/);
  assert.match(body, /aria-label="Fränkli"/);
  assert.equal(log.mock.callCount(), 1);
});

test('Die 500-Seite verrät keine internen Details', async (t) => {
  t.mock.method(console, 'error', () => {});

  const body = await (await fetch(`${baseUrl}/absturz`)).text();
  assert.doesNotMatch(body, /Geheimes Detail/);
  assert.doesNotMatch(body, /intern/);
  assert.doesNotMatch(body, /at .*\.js/);
});

test('Ist die Antwort schon begonnen, wird der Fehler an Express weitergegeben', (t) => {
  t.mock.method(console, 'error', () => {});
  const fehler = new Error('zu spät');
  let weitergegeben = null;
  const res = {
    headersSent: true,
    status() {
      throw new Error('status darf nicht aufgerufen werden');
    },
  };

  fehlerBehandeln(fehler, {}, res, (err) => {
    weitergegeben = err;
  });

  assert.equal(weitergegeben, fehler);
});
