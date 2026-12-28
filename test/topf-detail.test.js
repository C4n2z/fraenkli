// Tests für die Detailseite eines Topfs (Spec 006, Teil 3b). «Topf
// bearbeiten» steht in topf-bearbeiten.test.js. Jeder Test startet die App
// mit einem frischen, leeren Speicher und dem festen Datum 10. Dezember
// 2026. Die Nummern beziehen sich auf die Akzeptanzkriterien der Spec. Alle
// Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

const RECHTSSCHUTZ = {
  id: 'p-rechtsschutz',
  name: 'Rechtsschutz',
  sollStaende: [stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
};
const KAUTION = { id: 'p-kaution', name: 'Kaution', sollStaende: [stand('2025-01', 1000)] };
const URLAUB = { id: 'p-urlaub', name: 'Urlaub', sollStaende: [stand('2026-12', 20000)] };

// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (id, name, postenId, felder = {}) =>
  einPosten({
    id,
    name,
    postenId,
    startMonat: '2026-12',
    startbetrag: CHF(0),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldText: '',
    ...felder,
  });
const bewegung = (id, monat, art, rappen, text = '') => ({
  id,
  topfId: 't-k',
  monat,
  art,
  betrag: CHF(rappen),
  text,
  // Entnahme und Ausgleich brauchen einen Schuldner (Spec 006b), hier das
  // gemeinsame Konto.
  schuldner: art === 'auszahlung' ? null : { art: 'konto', id: null, text: '' },
});

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of [RECHTSSCHUTZ, KAUTION, URLAUB]) await speicher.postenSpeichern(p);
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

test('Detailseite Rechnung: Kopf mit Art, Posten, Stand, «fehlen» und Vorschlag (Kriterium 2)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'Rechtsschutz', RECHTSSCHUTZ.id));
  const { res, body } = await seite(baseUrl, '/toepfe/t-r');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Rechtsschutz – Fränkli<\/title>/);
  assert.match(body, /<h1>Rechtsschutz<\/h1>/);
  assert.match(body, /<span class="neben-teil">Rechnung<\/span>&nbsp;· <span class="neben-teil">Posten «Rechtsschutz»<\/span>/);
  assert.match(body, /<p class="kopf-zahl-titel">Stand Ende Dezember 2026<\/p>\s*<p class="kopf-zahl">CHF\u00a00.00<\/p>/);
  assert.match(
    body,
    /<p class="zustand-chip"><span class="zustand-kreis zustand-fehlt" aria-hidden="true">◔<\/span><span>Bis März 2027 fehlen CHF\u00a0160.00<\/span><\/p>\s*<p class="kopf-hinweis">Zum Beispiel in den nächsten 4 Monaten je CHF\u00a040.00 mehr einzahlen.<\/p>/,
  );
  // Spec 006b, Teil 5a: Zustand als Chip (◔), der Vorschlag direkt darunter.
  // Hauptaktion bei Art Rechnung «Rechnung bezahlt erfassen» (Leitsatz 14); die übrigen Aktionen treten
  // als Links zurück. Ohne Schuld kein «Ausgleich erfassen». «Töpfe» ist aktiv.
  assert.match(
    body,
    /<a class="knopf knopf-haupt" href="\/toepfe\/t-r\/auszahlung\/neu"><span class="knopf-plus" aria-hidden="true">\+<\/span>Rechnung bezahlt erfassen<\/a>/,
  );
  assert.equal((body.match(/knopf-haupt/g) || []).length, 1);
  assert.match(body, /<a class="link-neben" href="\/toepfe\/t-r\/entnahme\/neu">Ausleihen<span aria-hidden="true">›<\/span><\/a>/);
  assert.match(body, /<a class="link-neben" href="\/toepfe\/t-r\/bearbeiten">Topf bearbeiten<span aria-hidden="true">›<\/span><\/a>/);
  assert.doesNotMatch(body, /Zurückzahlen/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
  // Ohne Entnahme, Ausgleich oder Startschuld: keine Karte «Interne
  // Schulden», keine Bewegungen.
  assert.doesNotMatch(body, /schulden-karte|Interne Schuld/);
  // Spec 006b, Teil 5b: nur noch ein Bereich «Verlauf», nach Monat. Ohne
  // Ist steht ruhig «Kein Ist eingetragen», ohne Bewegung kein «Löschen ›».
  assert.doesNotMatch(body, /<h2 class="zwischentitel">Bewegungen<\/h2>/);
  assert.equal((body.match(/<h2 class="zwischentitel">Verlauf<\/h2>/g) || []).length, 1);
  assert.match(
    body,
    /<h3 class="verlauf-monat">Dezember 2026 · Stand <span class="neben-teil">CHF 0.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="verlauf-leer">Kein Ist eingetragen<\/li>\s*<\/ul>/,
  );
  assert.doesNotMatch(body, /link-bewegung|verlauf-mehr|Schon offen beim Start/);
});

test('Detailseite: «Reicht bis» (Kriterium 3) und Sparziel-Fortschritt (Kriterium 14)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-r', 'Rechtsschutz', RECHTSSCHUTZ.id, { startbetrag: CHF(20000) }));
  await speicher.topfSpeichern(
    topf('t-u', 'Urlaub', URLAUB.id, { startbetrag: CHF(80000), zielbetrag: CHF(300000) }),
  );
  await speicher.topfIstSetzen('t-u', '2026-12', CHF(20000));
  assert.match(
    (await seite(baseUrl, '/toepfe/t-r')).body,
    /<p class="zustand-chip"><span class="zustand-kreis zustand-reicht" aria-hidden="true">●<\/span><span>Reicht bis März 2027<\/span><\/p>/,
  );
  const { body } = await seite(baseUrl, '/toepfe/t-u');
  assert.match(body, /<span class="neben-teil">Sparziel<\/span>/);
  assert.match(
    body,
    /<p class="zustand-chip"><span class="zustand-kreis zustand-sparziel" aria-hidden="true">◎<\/span><span>CHF\u00a01&#39;000.00 von CHF\u00a03&#39;000.00 gespart \(33 %\)<\/span><\/p>/,
  );
  // Sparziel (Spec 006b, Leitsatz 14): Hauptknopf «Ausleihen», kein Link
  // «Rechnung bezahlt».
  assert.match(
    body,
    /<a class="knopf knopf-haupt" href="\/toepfe\/t-u\/entnahme\/neu"><span class="knopf-plus" aria-hidden="true">\+<\/span>Ausleihen<\/a>/,
  );
  assert.equal((body.match(/knopf-haupt/g) || []).length, 1);
  assert.doesNotMatch(body, /auszahlung\/neu|Rechnung bezahlt erfassen/);
  // Das Ist steht im Verlauf als \u00abEingezahlt\u00bb mit gr\u00fcnem Pfeil, ohne
  // \u00abL\u00f6schen \u203a\u00bb (das Ist \u00e4ndert man auf der Seite \u00abIst\u00bb).
  assert.match(
    body,
    /<h3 class="verlauf-monat">Dezember 2026 \u00b7 Stand <span class="neben-teil">CHF\u00a01&#39;000.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="posten">\s*<span class="verlauf-kreis verlauf-eingezahlt" aria-hidden="true">\u2193\ufe0e<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Eingezahlt<\/span> <span class="betrag">CHF\u00a0\+200.00<\/span><\/span>\s*<\/span>\s*<\/li>\s*<\/ul>/,
  );
  assert.doesNotMatch(body, /Kein Ist eingetragen|link-bewegung/);
});

test('Detailseite Reserve: Schuld, Startschuld, Bewegungen und Minus-Hinweis (Kriterien 5, 13)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(
    topf('t-k', 'Kaution', KAUTION.id, {
      startMonat: '2026-11',
      startbetrag: CHF(10000),
      startschuld: CHF(30000),
      startschuldner: { art: 'konto', id: null, text: '' },
      startschuldText: 'Möbel vorgestreckt',
    }),
  );
  await speicher.bewegungSpeichern(bewegung('b1', '2026-11', 'entnahme', 20000, 'Waschmaschine repariert'));
  await speicher.bewegungSpeichern(bewegung('b2', '2026-12', 'ausgleich', 5000));
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  // Stand Ende November CHF -100.00, Ende Dezember CHF -50.00.
  assert.match(body, /<p class="kopf-zahl">CHF\u00a0-50.00<\/p>/);
  assert.match(
    body,
    /<p class="zustand-chip"><span class="zustand-kreis zustand-minus" aria-hidden="true">–<\/span><span>Ende November 2026 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?<\/span><\/p>/,
  );
  // Reserve (Spec 006b, Leitsatz 14): Hauptknopf «Ausleihen», mit offener
  // Schuld «Zurückzahlen ›», kein «Rechnung bezahlt».
  assert.match(
    body,
    /<a class="knopf knopf-haupt" href="\/toepfe\/t-k\/entnahme\/neu"><span class="knopf-plus" aria-hidden="true">\+<\/span>Ausleihen<\/a>\s*<ul class="aktionen-neben">\s*<li><a class="link-neben" href="\/toepfe\/t-k\/ausgleich\/neu">Zurückzahlen<span aria-hidden="true">›<\/span><\/a><\/li>\s*<li><a class="link-neben" href="\/toepfe\/t-k\/bearbeiten">Topf bearbeiten/,
  );
  assert.equal((body.match(/knopf-haupt/g) || []).length, 1);
  assert.doesNotMatch(body, /auszahlung\/neu/);
  // Karte «Interne Schulden» vor dem Hauptknopf (Spec 006b, Kriterium 2):
  // Startschuld und Ausleihen desselben Schuldners in einer Zeile
  // (300 + 200 − 50). Die alte Zeile «Interne Schuld» gibt es nicht mehr.
  assert.match(
    body,
    /<section class="schulden-karte">\s*<h2 class="karte-titel">Diesem Topf schulden<\/h2>\s*<ul class="postenliste karte-liste">\s*<li class="posten"><span class="posten-text"><span class="posten-kopf"><span class="posten-name">Gemeinsames Konto<\/span> <span class="betrag">CHF\u00a0450.00<\/span><\/span><\/span><\/li>\s*<\/ul>\s*<a class="link-neben" href="\/toepfe\/schulden">Alle internen Schulden<span aria-hidden="true">›<\/span><\/a>\s*<\/section>\s*<a class="knopf knopf-haupt"/,
  );
  assert.doesNotMatch(body, /Dieser Topf schuldet|summenzeile/);
  // Verlauf nach Monat (Spec 006b, Teil 5b), neueste zuerst. Ohne Ist
  // zuerst «Kein Ist eingetragen», dann die Bewegungen mit Kreis, Wort,
  // Betrag, Nebenzeile und «Löschen ›». Ein negativer Stand ist rötlich.
  assert.match(
    body,
    /<h3 class="verlauf-monat">Dezember 2026 · Stand <span class="neben-teil betrag-minus">CHF -50.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="verlauf-leer">Kein Ist eingetragen<\/li>\s*<li class="posten">\s*<span class="verlauf-kreis verlauf-ausgleich" aria-hidden="true">↩︎<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Zurückgezahlt<\/span> <span class="betrag">CHF \+50.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">von Gemeinsames Konto<\/span><\/span>\s*<a class="link-neben link-bewegung" href="\/toepfe\/t-k\/bewegungen\/b2\/loeschen">[^]*?<\/a>\s*<\/span>\s*<\/li>\s*<\/ul>/,
  );
  assert.match(
    body,
    /<h3 class="verlauf-monat">November 2026 · Stand <span class="neben-teil betrag-minus">CHF -100.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="verlauf-leer">Kein Ist eingetragen<\/li>\s*<li class="posten">\s*<span class="verlauf-kreis verlauf-entnahme" aria-hidden="true">↗︎<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Ausgeliehen<\/span> <span class="betrag">CHF -200.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">an Gemeinsames Konto<\/span>&nbsp;· <span class="neben-teil">Waschmaschine repariert<\/span><\/span>/,
  );
  const dezember = body.indexOf('Dezember 2026 · Stand');
  const november = body.indexOf('November 2026 · Stand');
  assert.ok(dezember > 0 && november > dezember);
  // Startmonat sichtbar: zuletzt die ruhige Zeile «Schon offen beim Start»,
  // ohne Kreis und ohne «Löschen ›».
  assert.match(
    body,
    /<ul class="postenliste verlauf-liste verlauf-ende">\s*<li class="posten verlauf-start">\s*<span class="verlauf-punkt" aria-hidden="true">•<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Schon offen beim Start<\/span> <span class="betrag">CHF 300.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">an Gemeinsames Konto<\/span>&nbsp;· <span class="neben-teil">Möbel vorgestreckt<\/span><\/span>\s*<\/span>\s*<\/li>\s*<\/ul>/,
  );
  assert.ok(body.indexOf('Schon offen beim Start') > november);
  assert.doesNotMatch(body, /verlauf-mehr/);
});

test('Detailseite: Verlauf zeigt höchstens die letzten 12 Monate, dann «Ältere Monate zeigen ›»', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(
    topf('t-k', 'Kaution', KAUTION.id, {
      startMonat: '2025-03',
      startschuld: CHF(1000),
      startschuldner: { art: 'konto', id: null, text: '' },
      startschuldText: 'Vorschuss',
    }),
  );
  // Jeden Monat ein Ist, damit kein Monat leer ist (leere Monate würden
  // zusammengefasst, Teil 5c).
  for (let m = new Date(Date.UTC(2025, 2)); m <= new Date(Date.UTC(2026, 11)); m.setUTCMonth(m.getUTCMonth() + 1)) {
    await speicher.topfIstSetzen('t-k', m.toISOString().slice(0, 7), CHF(1000));
  }
  const monateIn = (body) => [...body.matchAll(/<h3 class="verlauf-monat">([^<]+ \d{4}) · Stand/g)].map((m) => m[1]);
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  const monate = monateIn(body);
  assert.equal(monate.length, 12);
  assert.equal(monate[0], 'Dezember 2026');
  assert.equal(monate.at(-1), 'Januar 2026');
  assert.match(
    body,
    /<a class="link-neben verlauf-mehr" href="\/toepfe\/t-k\?verlauf=alle">Ältere Monate zeigen<span aria-hidden="true">›<\/span><\/a>/,
  );
  // Der Startmonat ist nicht sichtbar, also auch nicht «Schon offen beim
  // Start» (die Karte «Interne Schulden» zeigt die Schuld trotzdem).
  assert.doesNotMatch(body, /Schon offen beim Start/);

  // ?verlauf=alle: alle Monate bis zum Start, kein Link mehr, die
  // Startschuld als letzte Zeile.
  const alle = (await seite(baseUrl, '/toepfe/t-k?verlauf=alle')).body;
  const alleMonate = monateIn(alle);
  assert.equal(alleMonate.length, 22);
  assert.equal(alleMonate.at(-1), 'März 2025');
  assert.doesNotMatch(alle, /verlauf-mehr/);
  assert.match(alle, /Schon offen beim Start/);
  // Ein anderer Wert wird ignoriert.
  assert.equal(monateIn((await seite(baseUrl, '/toepfe/t-k?verlauf=ALLE')).body).length, 12);
});

// Spec 006b, Teil 5c (Annahme von Can, 23.12.2026): aufeinanderfolgende
// Monate ohne Ist und ohne Bewegung stehen als eine Gruppe.
test('Detailseite: leere Monate hintereinander werden zu einer Gruppe zusammengefasst', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2026-06', startbetrag: CHF(30000) }));
  await speicher.topfIstSetzen('t-k', '2026-06', CHF(7000));
  await speicher.topfIstSetzen('t-k', '2026-12', CHF(15000));
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  const koepfe = [...body.matchAll(/<h3 class="verlauf-monat">([^<]+) · Stand/g)].map((m) => m[1]);
  assert.deepEqual(koepfe, ['Dezember 2026', 'Juli bis November 2026', 'Juni 2026']);
  assert.match(
    body,
    /<h3 class="verlauf-monat">Juli bis November 2026 · Stand <span class="neben-teil">CHF 370.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="verlauf-leer">In diesen Monaten kein Ist eingetragen<\/li>\s*<\/ul>/,
  );
  assert.doesNotMatch(body, /<li class="verlauf-leer">Kein Ist eingetragen/);
});

test('leereMonateZusammenfassen: Einzelmonat bleibt, Jahreswechsel, Bewegung unterbricht', () => {
  const { leereMonateZusammenfassen } = require('../src/views/toepfe');
  const m = (monat, felder = {}) => ({ monat, einzahlung: null, bewegungen: [], stand: CHF(500), ...felder });
  // Neueste oben. Februar 2026 bis Dezember 2025 leer; November 2025 mit
  // einer Rückzahlung an einen anderen Topf (nicht leer); Oktober 2025 leer
  // und allein.
  const monate = [
    m('2026-03', { einzahlung: CHF(100) }),
    m('2026-02'),
    m('2026-01'),
    m('2025-12'),
    m('2025-11', { bewegungen: [{ id: 'r1' }] }),
    m('2025-10'),
  ];
  const ergebnis = leereMonateZusammenfassen(monate, '2026-03');
  assert.equal(ergebnis.length, 4);
  assert.equal(ergebnis[0], monate[0]);
  assert.deepEqual(ergebnis[1], { von: '2025-12', bis: '2026-02', stand: CHF(500) });
  assert.equal(ergebnis[2], monate[4]);
  assert.equal(ergebnis[3], monate[5]);
  // Spätere Monate zählen nicht als leer.
  assert.equal(leereMonateZusammenfassen([m('2027-02'), m('2027-01')], '2026-12').length, 2);
});

test('Detailseite: Gruppe über den Jahreswechsel heisst «Dezember 2025 bis Februar 2026»', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2025-11' }));
  for (const monat of ['2025-11', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']) {
    await speicher.topfIstSetzen('t-k', monat, CHF(1000));
  }
  // Dezember 2025 liegt vor den letzten 12 Monaten, darum ?verlauf=alle.
  const { body } = await seite(baseUrl, '/toepfe/t-k?verlauf=alle');
  assert.match(body, /<h3 class="verlauf-monat">Dezember 2025 bis Februar 2026 · Stand /);
});

test('Detailseite: spätere Bewegungen stehen schon im Verlauf, leere spätere Monate nicht', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startbetrag: CHF(100000) }));
  await speicher.bewegungSpeichern(bewegung('b1', '2027-03', 'auszahlung', 25500, 'Rechnung März'));
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  const monate = [...body.matchAll(/<h3 class="verlauf-monat">([^<]+ \d{4}) · Stand/g)].map((m) => m[1]);
  assert.deepEqual(monate, ['März 2027', 'Dezember 2026']);
  // Im späteren Monat kein «Kein Ist eingetragen» (das Ist kann noch kommen).
  assert.match(
    body,
    /März 2027 · Stand <span class="neben-teil">CHF 745.00<\/span><\/h3>\s*<ul class="postenliste verlauf-liste">\s*<li class="posten">\s*<span class="verlauf-kreis verlauf-auszahlung" aria-hidden="true">✓︎<\/span>\s*<span class="posten-text">\s*<span class="posten-kopf"><span class="posten-name">Rechnung bezahlt<\/span> <span class="betrag">CHF -255.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Rechnung März<\/span><\/span>/,
  );
});

test('Detailseite: Topf startet später, ohne Stand und ohne Verlauf', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2027-02' }));
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  assert.match(body, /<p class="kopf-nebeninfo">Startet im Februar 2027<\/p>/);
  assert.doesNotMatch(body, /kopf-zahl|zustand-chip/);
  // Vor dem Start lässt sich nichts erfassen: einziger Knopf «Topf
  // bearbeiten», keine weiteren Links (Spec 006b, Teil 5a).
  assert.match(body, /<a class="knopf knopf-haupt" href="\/toepfe\/t-k\/bearbeiten">Topf bearbeiten<\/a>/);
  assert.equal((body.match(/knopf-haupt/g) || []).length, 1);
  assert.doesNotMatch(body, /aktionen-neben|entnahme\/neu|auszahlung\/neu/);
  assert.match(body, /<p class="nebentext">Der Verlauf beginnt im Februar 2027.<\/p>/);
  assert.doesNotMatch(body, /<h2 class="zwischentitel">Verlauf<\/h2>/);
});

test('Detailseite: Name und Texte mit Script werden als Text angezeigt (Kriterium 18)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', '<script>alert(1)</script>', KAUTION.id));
  await speicher.bewegungSpeichern(bewegung('b1', '2026-12', 'entnahme', 500, '<img src=x onerror=alert(2)>'));
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  assert.doesNotMatch(body, /<script>alert|<img src=x/);
  assert.match(body, /<h1>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/h1>/);
  assert.match(body, /&lt;img src=x onerror=alert\(2\)&gt;/);
});

test('Unbekannte Topf-ID: 404 für die Detailseite (Kriterium 18)', async (t) => {
  const { baseUrl } = await starteApp(t);
  assert.equal((await seite(baseUrl, '/toepfe/gibt-es-nicht')).res.status, 404);
});

test('Detailseite Rechnung mit Schuld: «Zurückzahlen ›», Karte mit Namen als Text (Spec 006b, Kriterien 2, 16)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-k', 'Rechtsschutz', RECHTSSCHUTZ.id, { startbetrag: CHF(30000) }));
  await speicher.topfSpeichern(topf('t-a', '<b>Auto</b>', KAUTION.id));
  await speicher.bewegungSpeichern({
    ...bewegung('b1', '2026-12', 'entnahme', 20000, 'Bremsen'),
    schuldner: { art: 'topf', id: 't-a', text: '' },
  });
  await speicher.bewegungSpeichern({
    ...bewegung('b2', '2026-12', 'entnahme', 1000),
    schuldner: { art: 'sonstiges', id: null, text: '<i>Verein</i>' },
  });
  const { body } = await seite(baseUrl, '/toepfe/t-k');
  // Rechnung: Hauptknopf bleibt «Rechnung bezahlt erfassen», darunter
  // «Ausleihen ›», «Zurückzahlen ›» und «Topf bearbeiten ›».
  assert.equal((body.match(/knopf-haupt/g) || []).length, 1);
  const links = [...body.matchAll(/<li><a class="link-neben" href="\/toepfe\/t-k\/([a-z/]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, ['entnahme/neu', 'ausgleich/neu', 'bearbeiten']);
  // Karte beim Gläubiger: beide Schuldner, Namen escaped.
  assert.doesNotMatch(body, /<b>Auto|<i>Verein/);
  assert.match(body, /<span class="posten-name">&lt;b&gt;Auto&lt;\/b&gt;<\/span> <span class="betrag">CHF\u00a0200.00<\/span>/);
  assert.match(body, /<span class="posten-name">&lt;i&gt;Verein&lt;\/i&gt; \(Sonstiges\)<\/span> <span class="betrag">CHF\u00a010.00<\/span>/);
  // Beim Schuldner: «Dieser Topf schuldet Rechtsschutz CHF 200.00».
  const auto = (await seite(baseUrl, '/toepfe/t-a')).body;
  assert.match(auto, /Dieser Topf schuldet<\/h2>[\s\S]*?href="\/toepfe\/t-k">Rechtsschutz<\/a> <span class="betrag">CHF\u00a0200.00/);
  assert.doesNotMatch(auto, /Diesem Topf schulden/);
});
