// Tests für «Ausgaben eintragen» (Spec 002, Teil B2): Formular, Speichern,
// Fehler und die Wirkung auf die Monatsansicht.
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
// Ein Soll-Stand (Spec 004). Ohne weitere Angaben monatlich.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

function posten(id, name, felder = {}) {
  return {
    id,
    name,
    sollStaende: [stand('2026-12', 60000)],
    ...felder,
  };
}

// Schickt das Formular ab, ohne Umleitungen zu folgen.
function abschicken(baseUrl, monat, felder) {
  return fetch(`${baseUrl}/monat/${monat}/ist`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

async function formular(baseUrl, monat) {
  const res = await fetch(`${baseUrl}/monat/${monat}/ist`);
  assert.equal(res.status, 200);
  return res.text();
}

test('Formular: ein beschriftetes Feld pro Posten des Monats, alphabetisch, mit Soll', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete', { sollStaende: [stand('2026-12', 150000)] }));
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.postenSpeichern(
    posten('v', 'Versicherung', { sollStaende: [stand('2026-12', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false })] }),
  );
  const body = await formular(baseUrl, '2026-12');

  assert.match(body, /<title>Ausgaben eintragen – Fränkli<\/title>/);
  assert.match(body, /<h1>Ausgaben eintragen<\/h1>/);
  assert.match(body, /<p class="kopf-nebeninfo">Dezember 2026<\/p>/);
  assert.match(body, /<a class="nav-link" href="\/" aria-current="page">/);
  assert.match(body, /<form class="ist-formular" method="post" action="\/monat\/2026-12\/ist" novalidate>/);

  const labels = [...body.matchAll(/<label class="ist-name" for="feld-ist-(\w+)">([^<]*)</g)].map((t) => [t[1], t[2]]);
  assert.deepEqual(labels, [['l', 'Lebensmittel'], ['m', 'Miete']]);

  assert.match(
    body,
    /<input type="text" id="feld-ist-m" name="ist-m" inputmode="decimal" autocomplete="off" value="" aria-describedby="hilfe-ist-m">/,
  );
  assert.match(body, /<p class="hilfe" id="hilfe-ist-m">Geplant: CHF\u00a01&#39;500.00<\/p>/);
  assert.match(body, /, ausgegeben in CHF<\/span><\/label>/);
  assert.match(body, /<div class="speichern-leiste">\s*<button class="knopf knopf-haupt" type="submit">Speichern<\/button>/);
  assert.match(body, /<a class="link-zurueck" href="\/monat\/2026-12">Abbrechen<\/a>/);
});

test('Formular zeigt ein gespeichertes Ist ohne Währung', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.istSetzen('l', '2026-12', CHF(64500));
  assert.match(await formular(baseUrl, '2026-12'), /name="ist-l" inputmode="decimal" autocomplete="off" value="645.00"/);
});

test('Kriterium 5: Ist CHF 645.00 bei Soll CHF 600.00 zeigt CHF -45.00, November bleibt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel', { sollStaende: [stand('2026-11', 60000)] }));

  const res = await abschicken(baseUrl, '2026-12', { 'ist-l': '645' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/monat/2026-12');
  assert.deepEqual(await speicher.istFinden('l', '2026-12'), CHF(64500));
  assert.equal(await speicher.istFinden('l', '2026-11'), null);

  const dezember = await (await fetch(`${baseUrl}/monat/2026-12`)).text();
  assert.match(dezember, /<li class="posten posten-ueberschritten">/);
  assert.match(dezember, /CHF\u00a0-45.00/);
  const november = await (await fetch(`${baseUrl}/monat/2026-11`)).text();
  assert.doesNotMatch(november, /posten-ueberschritten/);
  assert.match(november, /noch nichts eingetragen/);
});

test('Kriterium 7: leeres Feld setzt den Monat zurück auf «–»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.istSetzen('l', '2026-12', CHF(64500));

  const res = await abschicken(baseUrl, '2026-12', { 'ist-l': '' });
  assert.equal(res.status, 303);
  assert.equal(await speicher.istFinden('l', '2026-12'), null);
  const body = await (await fetch(`${baseUrl}/monat/2026-12`)).text();
  assert.match(body, /<span aria-hidden="true">–<\/span><span class="nur-vorlesen">noch nichts eingetragen<\/span>/);
});

test('Kriterium 6: nach dem Eintragen stimmen die Summen im Kopf', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.postenSpeichern(posten('s', 'Streaming', { sollStaende: [stand('2026-12', 2500)] }));
  await abschicken(baseUrl, '2026-12', { 'ist-l': '645', 'ist-s': '0' });
  const body = await (await fetch(`${baseUrl}/monat/2026-12`)).text();
  assert.match(body, /<p class="kopf-zahl">CHF\u00a0-20.00<\/p>/);
  assert.match(body, /Geplant<\/span>\s*<span class="kachel-betrag">CHF\u00a0625.00</);
  assert.match(body, /Ausgegeben<\/span>\s*<span class="kachel-betrag">CHF\u00a0645.00</);
});

test('Fehler: 400, nichts gespeichert, Eingaben bleiben, Meldung am Feld und in der Fehlerbox', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.postenSpeichern(posten('m', 'Miete'));
  await speicher.istSetzen('m', '2026-12', CHF(1000));

  const res = await abschicken(baseUrl, '2026-12', { 'ist-l': '12.345', 'ist-m': '50' });
  assert.equal(res.status, 400);
  const body = await res.text();

  // Alles oder nichts: auch das gültige Feld wurde nicht gespeichert.
  assert.deepEqual(await speicher.istFinden('m', '2026-12'), CHF(1000));
  assert.equal(await speicher.istFinden('l', '2026-12'), null);

  assert.match(body, /<title>Fehler: Ausgaben eintragen – Fränkli<\/title>/);
  assert.match(body, /value="12.345" aria-invalid="true" aria-describedby="fehler-ist-l hilfe-ist-l">/);
  assert.match(body, /name="ist-m" inputmode="decimal" autocomplete="off" value="50" aria-describedby="hilfe-ist-m">/);
  assert.match(body, /<p class="feld-fehler" id="fehler-ist-l">Bitte höchstens zwei Stellen nach dem Komma eingeben.<\/p>/);
  assert.match(
    body,
    /<li><a href="#feld-ist-l">Lebensmittel: Bitte höchstens zwei Stellen nach dem Komma eingeben.<\/a><\/li>/,
  );
});

test('Ungültige Beträge werden abgelehnt (abc, -5, über CHF 1\'000\'000.00)', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  for (const wert of ['abc', '-5', '1000000.01']) {
    const res = await abschicken(baseUrl, '2026-12', { 'ist-l': wert });
    assert.equal(res.status, 400, wert);
  }
  assert.equal(await speicher.istFinden('l', '2026-12'), null);
});

test('Fehlendes Feld bleibt unverändert; Posten, die im Monat nicht erscheinen, bekommen kein Ist', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.postenSpeichern(posten('m', 'Miete'));
  await speicher.postenSpeichern(posten('v', 'Versicherung', { sollStaende: [stand('2026-12', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false })] }));
  await speicher.istSetzen('m', '2026-12', CHF(1000));

  const res = await abschicken(baseUrl, '2026-12', { 'ist-l': '5', 'ist-v': '600', 'ist-fremd': '1' });
  assert.equal(res.status, 303);
  assert.deepEqual(await speicher.istFinden('l', '2026-12'), CHF(500));
  assert.deepEqual(await speicher.istFinden('m', '2026-12'), CHF(1000));
  assert.equal(await speicher.istFinden('v', '2026-12'), null);
});

test('Kriterium 10: ungültiger Monat liefert 404, auch beim Speichern', async (t) => {
  const { baseUrl } = await starteApp(t);
  for (const monat of ['2026-13', 'abc']) {
    assert.equal((await fetch(`${baseUrl}/monat/${monat}/ist`)).status, 404, monat);
    assert.equal((await abschicken(baseUrl, monat, { x: '1' })).status, 404, monat);
  }
});

test('Ohne Posten im Monat: Hinweis und Hauptknopf «Neuer Budgetposten»', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await formular(baseUrl, '2026-12');
  assert.match(body, /In diesem Monat gibt es keine Budgetposten./);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/budgetposten\/neu">/);
  assert.doesNotMatch(body, /<form/);
});

test('Kriterium 9: Name mit Script erscheint im Formular und in der Fehlerbox als Text', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('x', '<script>alert(1)</script>'));
  const res = await abschicken(baseUrl, '2026-12', { 'ist-x': '<b>' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.doesNotMatch(body, /<script>alert/);
  assert.doesNotMatch(body, /<b>/);
  assert.match(body, /value="&lt;b&gt;"/);
  assert.match(body, /<a href="#feld-ist-x">&lt;script&gt;alert\(1\)&lt;\/script&gt;: /);
});

// Echte IDs wie in neuerPosten (randomUUID), damit die Feldnamen so lang
// sind wie im Betrieb.
async function vielePosten(speicher, anzahl) {
  const ids = [];
  for (let i = 0; i < anzahl; i += 1) {
    const id = randomUUID();
    ids.push(id);
    await speicher.postenSpeichern(posten(id, `Posten ${String(i + 1).padStart(2, '0')}`));
  }
  return ids;
}

test('50 Posten: Formular mit 50 Feldern, Speichern mit dem längsten Betrag klappt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const ids = await vielePosten(speicher, 50);

  const body = await formular(baseUrl, '2026-12');
  assert.equal([...body.matchAll(/<input type="text" id="feld-ist-/g)].length, 50);

  const felder = Object.fromEntries(ids.map((id) => [`ist-${id}`, "1'000'000.00"]));
  const res = await abschicken(baseUrl, '2026-12', felder);
  assert.equal(res.status, 303);
  for (const id of ids) {
    assert.deepEqual(await speicher.istFinden(id, '2026-12'), CHF(100000000));
  }
});

test('Grenze: 200 Felder werden angenommen, 201 mit 413 abgelehnt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const ids = await vielePosten(speicher, 201);
  const felder = (anzahl) => Object.fromEntries(ids.slice(0, anzahl).map((id) => [`ist-${id}`, "1'000'000.00"]));

  assert.equal((await abschicken(baseUrl, '2026-12', felder(200))).status, 303);

  const res = await abschicken(baseUrl, '2026-12', felder(201));
  assert.equal(res.status, 413);
  assert.equal(await speicher.istFinden(ids[200], '2026-12'), null);
});

test('Grenze: 200 Felder mit dem längsten gültigen Betrag passen in 20 KB', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const ids = await vielePosten(speicher, 200);
  // 20 Zeichen, so lang wie betragLesen höchstens erlaubt.
  const laengster = "0'000'001'000'000.00";
  assert.equal(laengster.length, 20);
  const felder = Object.fromEntries(ids.map((id) => [`ist-${id}`, laengster]));

  assert.equal((await abschicken(baseUrl, '2026-12', felder)).status, 303);
  assert.deepEqual(await speicher.istFinden(ids[199], '2026-12'), CHF(100000000));
});

test('Zu grosses Formular wird mit 413 abgelehnt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  const res = await abschicken(baseUrl, '2026-12', { 'ist-l': '1', fuell: 'x'.repeat(21 * 1024) });
  assert.equal(res.status, 413);
  assert.equal(await speicher.istFinden('l', '2026-12'), null);
});

test('CSS: Speichern-Leiste bleibt stehen, Felder verschwinden beim Tabben nicht dahinter', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(css, /--leiste-hoehe: 77px;/);
  assert.match(css, /\.speichern-leiste \{[^}]*position: sticky;[^}]*height: var\(--leiste-hoehe\);/);
  assert.match(css, /html:has\(\.speichern-leiste\) \{[^}]*scroll-padding-bottom: calc\(var\(--nav-hoehe\) \+ var\(--leiste-hoehe\)/);
  assert.match(css, /\.feld-betrag-rahmen input \{[^}]*scroll-margin-bottom: calc\(var\(--nav-hoehe\) \+ var\(--leiste-hoehe\)/);
});

test('CSS: «CHF» und Betragsfeld überlappen nicht, auch nicht mit Fokus', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  // Nebeneinander mit festem Abstand, das Feld nimmt nur den Restplatz.
  assert.match(css, /\.feld-betrag-rahmen \{[^}]*display: flex;[^}]*gap: 0\.25rem;/);
  assert.match(css, /\.feld-betrag-rahmen input \{[^}]*flex: 1 1 0;[^}]*min-width: 0;/);
  // Ohne :has: Ring nach innen, also nie über «CHF».
  assert.match(css, /\.feld-betrag-rahmen input:focus-visible \{[^}]*outline-offset: -3px;/);
  // Mit :has: Ring um den ganzen Rahmen, am Feld selbst keiner.
  assert.match(css, /\.feld-betrag-rahmen:has\(input:focus-visible\) \{[^}]*outline: 3px solid var\(--hauptblau\);[^}]*outline-offset: 2px;/);
  assert.match(css, /\.feld-betrag-rahmen:has\(input:focus-visible\) input:focus-visible \{[^}]*outline: none;/);
  // Kein nach aussen versetzter Ring mehr direkt am Feld.
  assert.doesNotMatch(css, /\.feld-betrag-rahmen input\[aria-invalid='true'\]:focus-visible/);
  // Die Fokusregel steht nach der Fehlerregel, damit Blau gewinnt.
  const fehlerIndex = css.indexOf(".feld-betrag-rahmen input[aria-invalid='true'] {");
  const fokusIndex = css.indexOf('.feld-betrag-rahmen input:focus-visible {');
  assert.ok(fehlerIndex >= 0, 'Fehlerregel am Betragsfeld fehlt');
  assert.ok(fokusIndex >= 0, 'Fokusregel am Betragsfeld fehlt');
  assert.ok(fokusIndex > fehlerIndex, 'Fokusregel muss nach der Fehlerregel stehen');
});

test('Spec 004: Hilfetext nennt bei «ansparen» den Anteil, sonst nur das Geplante', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('r', 'Rechtsschutz', {
      sollStaende: [stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
    }),
  );
  await speicher.postenSpeichern(
    posten('v', 'Versicherung', {
      sollStaende: [stand('2026-12', 120000, { zyklus: 'jaehrlich', faelligkeitsmonat: 12, ansparen: false })],
    }),
  );
  await speicher.postenSpeichern(posten('m', 'Miete'));
  const body = await formular(baseUrl, '2026-12');

  assert.match(
    body,
    /<p class="hilfe" id="hilfe-ist-r"><span class="neben-teil">Geplant: CHF\u00a020.00<\/span> <span class="neben-teil">\(Anteil von CHF\u00a0240.00 jährlich\)<\/span><\/p>/,
  );
  assert.match(body, /<p class="hilfe" id="hilfe-ist-v">Geplant: CHF\u00a01&#39;200.00<\/p>/);
  assert.match(body, /<p class="hilfe" id="hilfe-ist-m">Geplant: CHF\u00a0600.00<\/p>/);
  // Der Hilfetext bleibt am Feld.
  assert.match(body, /id="feld-ist-r"[^>]*aria-describedby="hilfe-ist-r"/);
});
