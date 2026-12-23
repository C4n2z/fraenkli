// Tests für die Seite «Beiträge» (Spec 005, Teil 1b): Liste mit Summe und
// der Link von der Seite «Budgetposten». Die Formulare folgen in Teil 1c.
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Personen wie in der Spec: Alex und Sam.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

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

async function seite(baseUrl, pfad = '/beitraege') {
  const res = await fetch(`${baseUrl}${pfad}`);
  return { res, body: await res.text() };
}

const ALEX = { id: 'alex-1', name: 'Alex', beitragsStaende: [stand('2026-12', 280000)] };
const SAM = {
  id: 'sam-1',
  name: 'Sam',
  beitragsStaende: [stand('2026-12', 220000), stand('2027-04', 200000)],
};

test('Leere Seite «Beiträge»: Hauptknopf, Admin-Hinweis, Hinweis, keine Summe', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl);
  assert.equal(res.status, 200);
  assert.match(body, /<title>Beiträge – Fränkli<\/title>/);
  assert.match(body, /<h1>Beiträge<\/h1>\s*<p class="kopf-nebeninfo">Stand Dezember 2026<\/p>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/beitraege\/neu">[\s\S]*Person hinzufügen<\/a>/);
  assert.match(body, /<p class="nebentext">Admin-Bereich: Später nur für dich sichtbar.<\/p>/);
  assert.match(body, /Noch keine Personen. Lege mit dem Knopf oben an, wer aufs gemeinsame Konto einzahlt./);
  // Zuerst der Hauptknopf, dann der Admin-Hinweis
  assert.ok(body.indexOf('Person hinzufügen') < body.indexOf('Admin-Bereich'));
  assert.doesNotMatch(body, /Gemeinsamer Beitrag/);
  // Kein Eintrag in der Navigation, keiner ist aktiv
  assert.doesNotMatch(body, /aria-current/);
  assert.doesNotMatch(body, /class="nav-link" href="\/beitraege"/);
});

test('Kriterium 1: Liste mit Beiträgen, geplanter Änderung und Summe CHF 5\'000.00', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(SAM);
  await speicher.personSpeichern(ALEX);
  const { body } = await seite(baseUrl);
  // Alphabetisch, Name ist Link zum Bearbeiten, Beitrag rechts
  assert.match(
    body,
    /<span class="kreis" aria-hidden="true">A<\/span>[\s\S]*<a class="posten-name posten-link" href="\/beitraege\/alex-1\/bearbeiten">Alex<\/a> <span class="betrag">CHF\u00a02&#39;800.00<\/span>/,
  );
  assert.match(
    body,
    /href="\/beitraege\/sam-1\/bearbeiten">Sam<\/a> <span class="betrag">CHF\u00a02&#39;200.00<\/span><\/span>\s*<span class="posten-neben">Ab April 2027: CHF\u00a02&#39;000.00<\/span>/,
  );
  assert.ok(body.indexOf('>Alex<') < body.indexOf('>Sam<'));
  // Summe nach der Liste
  assert.match(
    body,
    /<\/ul>\s*<p class="summenzeile"><span>Gemeinsamer Beitrag<\/span> <span class="betrag">CHF\u00a05&#39;000.00<\/span><\/p>/,
  );
  assert.doesNotMatch(body, /Noch keine Personen/);
});

test('Person, die erst später startet: kein Betrag rechts, «Startet im …», nicht in der Summe', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  await speicher.personSpeichern({
    id: 'sam-1',
    name: 'Sam',
    beitragsStaende: [stand('2027-02', 100000), stand('2027-06', 150000)],
  });
  const { body } = await seite(baseUrl);
  assert.match(
    body,
    /href="\/beitraege\/sam-1\/bearbeiten">Sam<\/a><\/span>\s*<span class="posten-neben">Startet im Februar 2027: CHF\u00a01&#39;000.00<\/span>\s*<span class="posten-neben">Ab Juni 2027: CHF\u00a01&#39;500.00<\/span>/,
  );
  assert.match(body, /Gemeinsamer Beitrag<\/span> <span class="betrag">CHF\u00a02&#39;800.00</);
});

test('Zahlt im Monat niemand ein, entfällt die Summenzeile', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern({ ...SAM, beitragsStaende: [stand('2027-04', 200000)] });
  const { body } = await seite(baseUrl);
  assert.match(body, /Startet im April 2027/);
  assert.doesNotMatch(body, /Gemeinsamer Beitrag/);
});

test('Zahlen alle CHF 0.00 ein, zeigt die Summe CHF 0.00', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern({ ...ALEX, beitragsStaende: [stand('2026-12', 0)] });
  const { body } = await seite(baseUrl);
  assert.match(body, /Alex<\/a> <span class="betrag">CHF\u00a00.00<\/span>/);
  assert.match(body, /Gemeinsamer Beitrag<\/span> <span class="betrag">CHF\u00a00.00</);
});

test('Kriterium 11: Name mit Script erscheint als Text, ID wird kodiert und escaped', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern({ ...ALEX, id: 'a"b<c', name: '<script>alert(1)</script>' });
  const { body } = await seite(baseUrl);
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, />&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/a>/);
  assert.match(body, /href="\/beitraege\/a%22b%3Cc\/bearbeiten"/);
  assert.doesNotMatch(body, /a"b<c/);
});

test('Kriterium 11: unbekannte Adressen unter /beitraege liefern 404', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern(ALEX);
  for (const pfad of ['/beitraege/gibt-es-nicht', '/beitraege/gibt-es-nicht/bearbeiten']) {
    const { res } = await seite(baseUrl, pfad);
    assert.equal(res.status, 404, pfad);
  }
});

test('Seite «Beiträge» hat die Sicherheits-Header', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res } = await seite(baseUrl);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('Seite «Budgetposten» hat den zurückhaltenden Link «Beiträge» nach dem Hauptknopf', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { body } = await seite(baseUrl, '/budgetposten');
  assert.match(
    body,
    /<p class="nebentext nebentext-link">Wer wie viel einzahlt: <a class="link-neben" href="\/beitraege">Beiträge<span aria-hidden="true">›<\/span><\/a><\/p>/,
  );
  assert.ok(body.indexOf('Neuer Budgetposten</a>') < body.indexOf('Wer wie viel einzahlt'));
});
