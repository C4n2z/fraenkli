// Tests für die Monatsansicht als Seite (Spec 002, Teil B1).
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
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

async function seite(baseUrl, monat) {
  const res = await fetch(`${baseUrl}/monat/${monat}`);
  assert.equal(res.status, 200, monat);
  return res.text();
}

// Die Postennamen, die eine Monatsseite zeigt, in ihrer Reihenfolge.
function namen(body) {
  return [...body.matchAll(/<a class="posten-name posten-link" href="[^"]*">([^<]*)<span/g)].map((t) => t[1]);
}

// Die Zeile (li) eines Postens.
function zeile(body, name) {
  const treffer = [...body.matchAll(/<li class="posten[^"]*">[\s\S]*?<\/li>/g)].find((t) =>
    t[0].includes(`">${name}<span class="nur-vorlesen">, Ausgaben eintragen</span></a>`),
  );
  assert.ok(treffer, `Zeile für ${name}`);
  return treffer[0];
}

test('Kriterium 12: / leitet auf den aktuellen Monat um, ohne Zwischenspeichern', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/monat/2026-12');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('Kriterium 12: /health funktioniert unverändert', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/health`);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('Kriterium 10: ungültiger Monat in der Adresse liefert 404', async (t) => {
  const { baseUrl } = await starteApp(t);
  for (const monat of ['2026-13', '2026-00', '2026-1', 'abc', '0999-12', '2026-12-01']) {
    const res = await fetch(`${baseUrl}/monat/${monat}`);
    assert.equal(res.status, 404, monat);
  }
});

test('Kopfbereich: Monat als Überschrift, Tab-Titel, Übersicht aktiv', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await seite(baseUrl, '2026-12');
  assert.match(body, /<title>Dezember 2026 – Fränkli<\/title>/);
  assert.match(body, /<h1 class="monat-titel">Dezember 2026<\/h1>/);
  assert.equal(body.match(/<h1/g).length, 1);
  assert.match(body, /<a class="nav-link" href="\/" aria-current="page">/);
  assert.match(body, /<a class="logo" href="\/" aria-label="Fränkli">/); // Kriterium 15
});

test('Kriterium 11: von Dezember 2026 zum Folgemonat Januar 2027 und zurück', async (t) => {
  const { baseUrl } = await starteApp(t);
  const dezember = await seite(baseUrl, '2026-12');
  assert.match(dezember, /<a class="blaettern" href="\/monat\/2027-01" aria-label="Folgemonat: Januar 2027">/);
  assert.match(dezember, /<a class="blaettern" href="\/monat\/2026-11" aria-label="Vormonat: November 2026">/);
  const januar = await seite(baseUrl, '2027-01');
  assert.match(januar, /<a class="blaettern" href="\/monat\/2026-12" aria-label="Vormonat: Dezember 2026">/);
});

test('Blättern am Rand: kein Link, nur ein versteckter Platzhalter', async (t) => {
  const { baseUrl } = await starteApp(t);
  const ende = await seite(baseUrl, '9999-12');
  assert.doesNotMatch(ende, /Folgemonat/);
  assert.match(ende, /<span class="blaettern" aria-hidden="true"><\/span>/);
  const anfang = await seite(baseUrl, '1000-01');
  assert.doesNotMatch(anfang, /Vormonat/);
  assert.match(anfang, /aria-label="Folgemonat: Februar 1000"/);
});

test('Kriterium 1: Posten erscheint ab Dezember 2026, nicht im November', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete', { sollStaende: [stand('2026-12', 150000)] }));
  assert.deepEqual(namen(await seite(baseUrl, '2026-11')), []);
  assert.deepEqual(namen(await seite(baseUrl, '2026-12')), ['Miete']);
  assert.deepEqual(namen(await seite(baseUrl, '2027-06')), ['Miete']);
});

test('Kriterium 2: jährlicher Posten nur im Fälligkeitsmonat, ab 2027', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('v', 'Versicherung', {
      sollStaende: [stand('2027-01', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false })],
    }),
  );
  assert.deepEqual(namen(await seite(baseUrl, '2027-02')), []);
  assert.deepEqual(namen(await seite(baseUrl, '2027-03')), ['Versicherung']);
  assert.deepEqual(namen(await seite(baseUrl, '2028-03')), ['Versicherung']);
  assert.deepEqual(namen(await seite(baseUrl, '2026-03')), []);
});

test('Posten stehen alphabetisch', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  for (const [id, name] of [['s', 'Streaming'], ['m', 'Miete'], ['l', 'lebensmittel']]) {
    await speicher.postenSpeichern(posten(id, name));
  }
  assert.deepEqual(namen(await seite(baseUrl, '2026-12')), ['lebensmittel', 'Miete', 'Streaming']);
});

test('Kriterium 5: Ist über dem Soll zeigt CHF -45.00 und markiert ruhig; November bleibt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel', { sollStaende: [stand('2026-11', 60000)] }));
  await speicher.istSetzen('l', '2026-12', CHF(64500));

  const dezember = zeile(await seite(baseUrl, '2026-12'), 'Lebensmittel');
  assert.match(dezember, /<li class="posten posten-ueberschritten">/);
  assert.match(dezember, /<span class="betrag"><span class="nur-vorlesen">Übrig: <\/span>CHF\u00a0-45.00<\/span>/);
  assert.match(dezember, /CHF\u00a0645.00 von CHF\u00a0600.00 · überschritten/);
  assert.match(dezember, /<rect class="balken-voll" width="100%"/);
  assert.doesNotMatch(dezember, /!/);

  const november = zeile(await seite(baseUrl, '2026-11'), 'Lebensmittel');
  assert.match(november, /<li class="posten">/);
  assert.match(november, /Übrig: <\/span>CHF\u00a0600.00<\/span>/);
});

test('Ohne Ist steht «–», Übrig ist das Soll und der Balken ist leer', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete', { sollStaende: [stand('2026-12', 150000)] }));
  const z = zeile(await seite(baseUrl, '2026-12'), 'Miete');
  assert.match(z, /Übrig: <\/span>CHF\u00a01&#39;500.00<\/span>/);
  assert.match(z, /<span aria-hidden="true">–<\/span><span class="nur-vorlesen">noch nichts eingetragen<\/span> von CHF\u00a01&#39;500.00/);
  assert.match(z, /<rect class="balken-voll" width="0%"/);
});

test('Balken zeigt den Anteil Ist am Soll', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.istSetzen('l', '2026-12', CHF(20000)); // 200 von 600
  const z = zeile(await seite(baseUrl, '2026-12'), 'Lebensmittel');
  assert.match(z, /<rect class="balken-voll" width="33.3%"/);
  assert.match(z, /<svg class="balken"[^>]*aria-hidden="true"/);
});

test('Kriterium 6 und 13: Summen im Kopf stimmen und sind im Format CHF 1\'250.50', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.postenSpeichern(posten('m', 'Miete', { sollStaende: [stand('2026-12', 150000)] }));
  await speicher.postenSpeichern(posten('s', 'Streaming', { sollStaende: [stand('2026-12', 2550)] }));
  await speicher.istSetzen('l', '2026-12', CHF(64500));
  await speicher.istSetzen('s', '2026-12', CHF(2550));

  const body = await seite(baseUrl, '2026-12');
  // Soll 600 + 1500 + 25.50 = 2125.50; Ist 645 + 25.50 = 670.50; Übrig 1455.00
  assert.match(body, /<p class="kopf-zahl">CHF\u00a01&#39;455.00<\/p>/);
  assert.match(body, /<span class="kachel-titel">Geplant<\/span>\s*<span class="kachel-betrag">CHF\u00a02&#39;125.50<\/span>/);
  assert.match(body, /<span class="kachel-titel">Ausgegeben<\/span>\s*<span class="kachel-betrag">CHF\u00a0670.50<\/span>/);
  assert.doesNotMatch(body, /kopf-hinweis/);
});

test('Monat insgesamt überschritten: Minus und ruhiger Hinweis unter der grossen Zahl', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('l', 'Lebensmittel'));
  await speicher.istSetzen('l', '2026-12', CHF(64500));
  const body = await seite(baseUrl, '2026-12');
  assert.match(body, /<p class="kopf-zahl">CHF\u00a0-45.00<\/p>\s*<p class="kopf-hinweis">überschritten<\/p>/);
});

test('Kriterium 14: geändertes Soll erscheint erst ab April 2027', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('m', 'Miete', {
      sollStaende: [
        stand('2026-12', 150000),
        stand('2027-04', 160000),
      ],
    }),
  );
  for (const monat of ['2026-12', '2027-01', '2027-03']) {
    assert.match(zeile(await seite(baseUrl, monat), 'Miete'), /von CHF\u00a01&#39;500.00/, monat);
  }
  for (const monat of ['2027-04', '2027-12']) {
    assert.match(zeile(await seite(baseUrl, monat), 'Miete'), /von CHF\u00a01&#39;600.00/, monat);
  }
});

test('Kriterium 9: Name mit Script wird als Text angezeigt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('x', '<script>alert(1)</script>'));
  const body = await seite(baseUrl, '2026-12');
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, /">&lt;script&gt;alert\(1\)&lt;\/script&gt;<span class="nur-vorlesen">/);
});

test('Leerer Monat: Hauptknopf «Neuer Budgetposten», Hinweis und Summen CHF 0.00', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await seite(baseUrl, '2026-12');
  assert.match(body, /<a class="knopf knopf-haupt" href="\/budgetposten\/neu">/);
  assert.match(body, /In diesem Monat gibt es keine Budgetposten./);
  assert.match(body, /<p class="kopf-zahl">CHF\u00a00.00<\/p>/);
  assert.doesNotMatch(body, /spaltenkopf/);
});

test('Mit Posten: Hauptknopf «Ausgaben eintragen» führt zum Formular des Monats', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete'));
  const body = await seite(baseUrl, '2026-12');
  assert.match(
    body,
    /<a class="knopf knopf-haupt" href="\/monat\/2026-12\/ist"><span class="knopf-plus" aria-hidden="true">\+<\/span>Ausgaben eintragen<\/a>/,
  );
  assert.doesNotMatch(body, /href="\/budgetposten\/neu"/);
});

test('Zeilen sind antippbar: der Name führt direkt zum Feld des Postens', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete'));
  const z = zeile(await seite(baseUrl, '2026-12'), 'Miete');
  assert.match(
    z,
    /<a class="posten-name posten-link" href="\/monat\/2026-12\/ist#feld-ist-m">Miete<span class="nur-vorlesen">, Ausgaben eintragen<\/span><\/a>/,
  );
  // Nur ein Link pro Zeile.
  assert.equal(z.match(/<a /g).length, 1);
});

// Spec 004: Nebeninfo zu Rechnung und Fälligkeit
const RECHTSSCHUTZ_JAEHRLICH = { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true };

// Die Nebenzeilen einer Postenzeile, ohne HTML. Das geschützte Leerzeichen
// vor dem «·» zählt als gewöhnliches Leerzeichen (so liest man es).
function nebenzeilen(z) {
  return [...z.matchAll(/<span class="posten-neben">([\s\S]*?)<\/span>\n/g)].map((t) =>
    t[1]
      .replace(/<span class="nur-vorlesen">[^<]*<\/span>/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' '),
  );
}

test('Spec 004, Kriterium 1: Nebeninfo «fällig im …» und im Fälligkeitsmonat «Rechnung diesen Monat fällig»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('r', 'Rechtsschutz', { sollStaende: [stand('2027-01', 24000, RECHTSSCHUTZ_JAEHRLICH)] }),
  );
  const januar = zeile(await seite(baseUrl, '2027-01'), 'Rechtsschutz');
  assert.match(januar, /von CHF\u00a020.00/);
  assert.deepEqual(nebenzeilen(januar), [
    '– von CHF\u00a020.00',
    'CHF\u00a0240.00 jährlich · fällig im März 2027',
  ]);
  // Jeder Teil bleibt ganz; Screenreader hören, worum es geht.
  assert.match(
    januar,
    /<span class="posten-neben"><span class="nur-vorlesen">Rechnung: <\/span><span class="neben-teil">CHF\u00a0240.00 jährlich<\/span>&nbsp;· <span class="neben-teil">fällig im März 2027<\/span><\/span>/,
  );

  const maerz = zeile(await seite(baseUrl, '2027-03'), 'Rechtsschutz');
  assert.equal(nebenzeilen(maerz)[1], 'CHF\u00a0240.00 jährlich · Rechnung diesen Monat fällig');
  const april = zeile(await seite(baseUrl, '2027-04'), 'Rechtsschutz');
  assert.equal(nebenzeilen(april)[1], 'CHF\u00a0240.00 jährlich · fällig im März 2028');
});

test('Spec 004, Kriterium 2: ohne Ansparen nur im März, mit vollem Betrag und Nebeninfo', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('r', 'Rechtsschutz', {
      sollStaende: [stand('2027-01', 24000, { ...RECHTSSCHUTZ_JAEHRLICH, ansparen: false })],
    }),
  );
  assert.deepEqual(namen(await seite(baseUrl, '2027-02')), []);
  const maerz = zeile(await seite(baseUrl, '2027-03'), 'Rechtsschutz');
  assert.match(maerz, /von CHF\u00a0240.00/);
  assert.equal(nebenzeilen(maerz)[1], 'CHF\u00a0240.00 jährlich · Rechnung diesen Monat fällig');
});

test('Spec 004, Kriterium 3: alle 3 Monate mit Anteil CHF 85.00', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten('s', 'Strom', {
      sollStaende: [stand('2027-01', 25500, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: true })],
    }),
  );
  const maerz = zeile(await seite(baseUrl, '2027-03'), 'Strom');
  assert.match(maerz, /von CHF\u00a085.00/);
  assert.equal(nebenzeilen(maerz)[1], 'CHF\u00a0255.00 alle 3 Monate · fällig im Mai 2027');
});

test('Spec 004, Kriterium 5 und 7: monatliche Posten ohne Nebeninfo, auch nach einem Wechsel', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten('m', 'Miete'));
  await speicher.postenSpeichern(
    posten('r', 'Rechtsschutz', {
      sollStaende: [stand('2027-01', 24000, RECHTSSCHUTZ_JAEHRLICH), stand('2027-04', 2000)],
    }),
  );
  assert.equal(nebenzeilen(zeile(await seite(baseUrl, '2026-12'), 'Miete')).length, 1);

  const maerz = zeile(await seite(baseUrl, '2027-03'), 'Rechtsschutz');
  assert.equal(nebenzeilen(maerz)[1], 'CHF\u00a0240.00 jährlich · Rechnung diesen Monat fällig');
  const april = zeile(await seite(baseUrl, '2027-04'), 'Rechtsschutz');
  assert.match(april, /von CHF\u00a020.00/);
  assert.equal(nebenzeilen(april).length, 1);
  assert.doesNotMatch(april, /fällig|Rechnung/);
});
