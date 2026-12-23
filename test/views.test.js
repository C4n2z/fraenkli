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
const { zyklusText, anfangsbuchstabe } = require('../src/views/budgetposten');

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

test('zyklusText beschreibt den Zyklus in Alltagssprache', () => {
  assert.equal(zyklusText({ zyklus: 'monatlich', faelligkeitsmonat: null }), 'Jeden Monat');
  assert.equal(zyklusText({ zyklus: 'jaehrlich', faelligkeitsmonat: 3 }), 'Einmal im Jahr, fällig im März');
  assert.equal(zyklusText({ zyklus: 'quartal', faelligkeitsmonat: 2 }), 'Alle 3 Monate, fällig im Februar');
  assert.equal(zyklusText({ zyklus: 'halbjahr', faelligkeitsmonat: 9 }), 'Alle 6 Monate, fällig im September');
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
