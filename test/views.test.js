// Tests für die HTML-Bausteine: Escaping, Logo und Seitengerüst.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { escapeHtml } = require('../src/views/html');
const { logo } = require('../src/views/logo');
const { seite } = require('../src/views/layout');

test('escapeHtml ersetzt alle fünf Sonderzeichen', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`),
    '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('escapeHtml macht aus einem Script harmlosen Text', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
});

test('escapeHtml lässt normalen Text unverändert', () => {
  assert.equal(escapeHtml("Miete Zürich 1'500"), 'Miete Zürich 1&#39;500');
  assert.equal(escapeHtml('Lebensmittel'), 'Lebensmittel');
});

test('escapeHtml: null und undefined werden leer, Zahlen zu Text', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(42), '42');
});

test('Logo führt zur Startseite und hat den Alternativtext «Fränkli»', () => {
  const html = logo();
  assert.match(html, /<a class="logo" href="\/" aria-label="Fränkli">/);
  assert.match(html, /<span class="logo-text">Fränkli<\/span>/);
});

test('Logo-Grafik ist für Screenreader versteckt und nicht fokussierbar', () => {
  const html = logo();
  assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
  // Selbst gezeichnet: keine Bilder oder Dateien von aussen.
  assert.doesNotMatch(html, /<img|href="http|src=/);
});

test('Logo-Münze im Fränkli-Look: Babyblau mit «F» in Hauptblau, ohne altes Mittelblau', () => {
  const html = logo();
  assert.match(html, /<circle cx="16" cy="16" r="15" fill="#DBEAFE"\/>/);
  assert.match(html, /<path [^>]*fill="#1E40AF"\/>/);
  assert.doesNotMatch(html, /#2B6CB0/i);
});

test('seite escaped den Titel im Browser-Tab', () => {
  const html = seite({ titel: '<b>Miete</b>', inhalt: '' });
  assert.match(html, /<title>&lt;b&gt;Miete&lt;\/b&gt; – Fränkli<\/title>/);
});

test('seite ohne Titel heisst im Tab nur «Fränkli»', () => {
  const html = seite({ inhalt: '' });
  assert.match(html, /<title>Fränkli<\/title>/);
});

test('seite enthält Sprache, Viewport, Kopfzeile und Inhalt', () => {
  const html = seite({ titel: 'Test', inhalt: '<p>Hallo</p>' });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="de-CH">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<header class="kopfzeile">[\s\S]*aria-label="Fränkli"[\s\S]*<\/header>/);
  assert.match(html, /<main class="inhalt">\s*<p>Hallo<\/p>\s*<\/main>/);
});

test('seite enthält kein Inline-Script und keinen Inline-Style (wegen CSP)', () => {
  const html = seite({ titel: 'Test', inhalt: '' });
  assert.doesNotMatch(html, /<script|<style|\sstyle=/);
});

const { navigation, EINTRAEGE } = require('../src/views/navigation');
const { sollStandText, rechnungText, rhythmusTeile, anfangsbuchstabe } = require('../src/views/budgetposten');

test('Navigation hat höchstens 5 Einträge (Leitsatz 2)', () => {
  assert.ok(EINTRAEGE.length <= 5);
  const html = navigation();
  assert.equal([...html.matchAll(/<li>/g)].length, EINTRAEGE.length);
  assert.doesNotMatch(html, /aria-current/);
});

test('Navigation markiert den aktiven Eintrag mit aria-current', () => {
  const html = navigation('budgetposten');
  assert.match(html, /href="\/budgetposten" aria-current="page"/);
  assert.equal([...html.matchAll(/aria-current/g)].length, 1);
  assert.match(html, /<svg class="nav-symbol"[^>]*aria-hidden="true"/);
});

test('seite mit fehler: true beginnt den Tab-Titel mit «Fehler: »', () => {
  const html = seite({ titel: 'Neuer Budgetposten', inhalt: '', fehler: true });
  assert.match(html, /<title>Fehler: Neuer Budgetposten – Fränkli<\/title>/);
});

test('seite zeigt Titel als h1 und Nebeninfo im Kopfbereich, beides escaped', () => {
  const html = seite({ titel: '<i>x</i>', nebeninfo: '<b>y</b>', inhalt: '' });
  assert.match(html, /<h1>&lt;i&gt;x&lt;\/i&gt;<\/h1>/);
  assert.match(html, /<p class="kopf-nebeninfo">&lt;b&gt;y&lt;\/b&gt;<\/p>/);
});

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const sollStand = (rappen, zyklus, faelligkeitsmonat = null, ansparen = null) => ({
  abMonat: '2026-01',
  betrag: CHF(rappen),
  zyklus,
  faelligkeitsmonat,
  ansparen,
});

test('sollStandText beschreibt einen Soll-Stand in Alltagssprache (Spec 004)', () => {
  assert.equal(sollStandText(sollStand(2000, 'monatlich')), 'CHF\u00a020.00 monatlich');
  assert.equal(
    sollStandText(sollStand(24000, 'jaehrlich', 3, true)),
    'CHF\u00a0240.00 jährlich, fällig im März, monatlich ansparen',
  );
  assert.equal(
    sollStandText(sollStand(120000, 'jaehrlich', 3, false)),
    "CHF\u00a01'200.00 jährlich, fällig im März, ohne Ansparen",
  );
  assert.equal(sollStandText(sollStand(25500, 'quartal', 2, true)), 'CHF\u00a0255.00 alle 3 Monate, fällig im Februar, monatlich ansparen');
  assert.equal(sollStandText(sollStand(30000, 'halbjahr', 9, false)), 'CHF\u00a0300.00 alle 6 Monate, fällig im September, ohne Ansparen');
  assert.throws(() => sollStandText(sollStand(100, 'woechentlich')), RangeError);
});

test('rhythmusTeile: Rhythmus, Monatsanteil oder «ohne Ansparen», nächste Fälligkeit', () => {
  const p = (...staende) => ({ id: 'x', name: 'X', sollStaende: staende });
  assert.deepEqual(rhythmusTeile(p(sollStand(2000, 'monatlich')), sollStand(2000, 'monatlich'), '2026-12'), ['Monatlich']);

  const rechtsschutz = sollStand(24000, 'jaehrlich', 3, true);
  assert.deepEqual(rhythmusTeile(p(rechtsschutz), rechtsschutz, '2026-12'), [
    'Jährlich',
    'CHF\u00a020.00 pro Monat',
    'fällig im März 2027',
  ]);
  // Monatsanteil wird aufgerundet (Kriterium 4): CHF 100.00 jährlich → CHF 8.34
  const haftpflicht = sollStand(10000, 'jaehrlich', 5, true);
  assert.equal(rhythmusTeile(p(haftpflicht), haftpflicht, '2026-12')[1], 'CHF\u00a08.34 pro Monat');

  const ohne = sollStand(120000, 'jaehrlich', 3, false);
  assert.deepEqual(rhythmusTeile(p(ohne), ohne, '2027-04'), ['Jährlich', 'ohne Ansparen', 'fällig im März 2028']);

  // Wird der Posten vor der nächsten Fälligkeit monatlich, gibt es keine
  const wechsel = p(rechtsschutz, { ...sollStand(2000, 'monatlich'), abMonat: '2027-02' });
  assert.deepEqual(rhythmusTeile(wechsel, rechtsschutz, '2026-12'), ['Jährlich', 'CHF\u00a020.00 pro Monat']);
});

test('anfangsbuchstabe nimmt das erste Zeichen gross, auch Umlaut oder Emoji', () => {
  assert.equal(anfangsbuchstabe('miete'), 'M');
  assert.equal(anfangsbuchstabe('übrige'), 'Ü');
  assert.equal(anfangsbuchstabe('🎬 Kino'), '🎬');
});

test('seite mit kopf: eigener Kopfbereich statt Titel, Titel nur im Browser-Tab', () => {
  const html = seite({ titel: 'Dezember 2026', kopf: '<h1 class="monat-titel">Dezember 2026</h1>', inhalt: '' });
  assert.match(html, /<title>Dezember 2026 – Fränkli<\/title>/);
  assert.match(html, /<h1 class="monat-titel">Dezember 2026<\/h1>/);
  assert.equal(html.match(/<h1/g).length, 1);
});

test('rechnungText: Rechnungsbetrag mit Rhythmus im Satz (Spec 004)', () => {
  assert.equal(rechnungText(sollStand(24000, 'jaehrlich', 3, true)), 'CHF\u00a0240.00 jährlich');
  assert.equal(rechnungText(sollStand(25500, 'quartal', 2, true)), 'CHF\u00a0255.00 alle 3 Monate');
  assert.equal(rechnungText(sollStand(30000, 'halbjahr', 6, false)), 'CHF\u00a0300.00 alle 6 Monate');
  assert.equal(rechnungText(sollStand(185000, 'monatlich')), "CHF\u00a01'850.00 monatlich");
});
