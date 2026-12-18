// Tests für die Fehlerbehandlung: 500-Seite ohne interne Details.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { nichtGefunden, fehlerBehandeln, istAnfrageFehler } = require('../src/fehlerbehandlung');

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

// Ein Fehler, wie ihn der Formular-Parser von Express meldet.
function anfrageFehler(status, expose = true) {
  return Object.assign(new Error('interne Meldung'), { status, expose, type: 'test.fehler' });
}

// Ruft fehlerBehandeln mit einer nachgebauten Antwort auf.
function behandle(err) {
  const antwort = {};
  const res = {
    headersSent: false,
    status(s) {
      antwort.status = s;
      return this;
    },
    type() {
      return this;
    },
    send(body) {
      antwort.body = body;
      return this;
    },
  };
  fehlerBehandeln(err, {}, res, () => {});
  return antwort;
}

test('istAnfrageFehler erkennt nur 4xx-Fehler, die gezeigt werden dürfen', () => {
  assert.equal(istAnfrageFehler(anfrageFehler(400)), true);
  assert.equal(istAnfrageFehler(anfrageFehler(413)), true);
  assert.equal(istAnfrageFehler(anfrageFehler(400, false)), false);
  assert.equal(istAnfrageFehler(anfrageFehler(500)), false);
  assert.equal(istAnfrageFehler(new Error('x')), false);
  assert.equal(istAnfrageFehler(null), false);
});

test('Fehler 400 aus dem Parser: Status 400 und ruhige Seite ohne Details', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const { status, body } = behandle(anfrageFehler(400));
  assert.equal(status, 400);
  assert.match(body, /<h1>Das hat nicht geklappt<\/h1>/);
  assert.match(body, /Bitte nochmals versuchen./);
  assert.doesNotMatch(body, /interne Meldung/);
  assert.equal(warn.mock.callCount(), 1);
});

test('Fehler 413 aus dem Parser: Status 413 und Seite «Die Eingabe ist zu gross»', (t) => {
  t.mock.method(console, 'warn', () => {});
  const { status, body } = behandle(anfrageFehler(413));
  assert.equal(status, 413);
  assert.match(body, /<h1>Die Eingabe ist zu gross<\/h1>/);
});

test('Ein 4xx-Fehler ohne expose bleibt ein Serverfehler (500)', (t) => {
  t.mock.method(console, 'error', () => {});
  const { status, body } = behandle(anfrageFehler(400, false));
  assert.equal(status, 500);
  assert.match(body, /<h1>Etwas ist schiefgelaufen<\/h1>/);
});
