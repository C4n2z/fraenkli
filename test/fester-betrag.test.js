// Tests für Spec 007, Teil 1: Schalter «Fester Betrag jeden Monat» am
// Budgetposten (Regeln, Speicher, Formular, Postenliste). Heute ist der
// 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const {
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  festMoeglich,
  istFestStand,
  sollWerteGleich,
  geltenderSollStand,
} = require('../src/budgetposten');
const { sollStandText, rhythmusTeile } = require('../src/views/budgetposten');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });

// Ein Soll-Stand. Ohne weitere Angaben monatlich und nicht fest.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  fest: false,
  ...felder,
});
const jaehrlich = (ansparen) => ({ zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen });

const spaces = { name: 'Space Ferien', betrag: '150', zyklus: 'monatlich', abMonat: '2026-12' };
const hausrat = { name: 'Hausrat', betrag: '380', zyklus: 'jaehrlich', faelligkeitsmonat: '3', abMonat: '2026-12' };

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

function absenden(baseUrl, adresse, felder) {
  return fetch(`${baseUrl}${adresse}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

// ---------------------------------------------------------------------------
// Regeln (src/budgetposten.js)

test('festMoeglich: monatlich und mit Ansparen ja, ohne Ansparen und beim Rest nein', () => {
  assert.equal(festMoeglich(stand('2026-12', 15000)), true);
  assert.equal(festMoeglich(stand('2026-12', 38000, jaehrlich(true))), true);
  assert.equal(festMoeglich(stand('2026-12', 38000, { zyklus: 'quartal', faelligkeitsmonat: 2, ansparen: true })), true);
  assert.equal(festMoeglich(stand('2026-12', 38000, jaehrlich(false))), false);
  assert.equal(festMoeglich({ ...stand('2026-12', 0), betrag: null, rest: true }), false);
});

test('Kriterium 1: Soll-Stand ohne Feld fest gilt als nicht fest', () => {
  const alt = { abMonat: '2026-01', betrag: CHF(15000), zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null };
  assert.equal(istFestStand(alt), false);
  assert.equal(istFestStand(null), false);
  assert.equal(istFestStand(stand('2026-01', 15000, { fest: true })), true);
});

test('Prüfung: fest nur mit «ja» und nur, wo es möglich ist; nie ein Fehler', () => {
  const pruefen = (eingabe) => postenEingabePruefen(eingabe);
  // Kriterium 2: monatlich mit Schalter an
  assert.equal(pruefen({ ...spaces, fest: 'ja' }).werte.fest, true);
  // Schalter aus wird vom Browser nicht mitgeschickt
  assert.equal(pruefen(spaces).werte.fest, false);
  for (const wert of ['nein', '', ['ja', 'ja']]) {
    assert.equal(pruefen({ ...spaces, fest: wert }).werte.fest, false, String(wert));
  }
  // Kriterium 3: jährlich mit Ansparen
  assert.equal(pruefen({ ...hausrat, ansparen: 'ja', fest: 'ja' }).werte.fest, true);
  // Kriterium 4: jährlich ohne Ansparen, still false
  const ohne = pruefen({ ...hausrat, fest: 'ja' });
  assert.deepEqual(ohne.fehler, {});
  assert.equal(ohne.werte.fest, false);
  // Kriterium 5: Restposten
  const rest = pruefen({ name: 'Lebensmittel', zyklus: 'rest', fest: 'ja', abMonat: '2026-12' });
  assert.deepEqual(rest.fehler, {});
  assert.equal(rest.werte.fest, false);
  // Ungültiger Rhythmus: Fehler beim Rhythmus, fest bleibt false
  const kaputt = pruefen({ ...spaces, zyklus: 'woechentlich', fest: 'ja' });
  assert.ok(kaputt.fehler.zyklus);
  assert.equal(kaputt.werte.fest, false);
});

test('neuerPosten: fest steht im Soll-Stand', () => {
  const { werte } = postenEingabePruefen({ ...spaces, fest: 'ja' });
  assert.deepEqual(neuerPosten(werte).sollStaende, [stand('2026-12', 15000, { fest: true })]);
});

test('sollWerteGleich zählt fest mit, ein fehlendes Feld gilt als false', () => {
  assert.equal(sollWerteGleich(stand('2026-12', 15000), stand('2027-01', 15000, { fest: true })), false);
  const ohneFeld = { ...stand('2026-12', 15000) };
  delete ohneFeld.fest;
  assert.equal(sollWerteGleich(ohneFeld, stand('2027-01', 15000)), true);
});

test('Kriterium 12: fest ab Februar 2027 ausschalten, früher bleibt fest', () => {
  const posten = { id: 'p1', name: 'Space Ferien', sollStaende: [stand('2026-01', 15000, { fest: true })] };
  const { werte, fehler } = postenEingabePruefen({ ...spaces, abMonat: '2027-02' }, { eigeneId: 'p1' });
  assert.deepEqual(fehler, {});
  const geaendert = postenAendern(posten, werte);
  assert.deepEqual(geaendert.sollStaende, [
    stand('2026-01', 15000, { fest: true }),
    stand('2027-02', 15000),
  ]);
  assert.equal(istFestStand(geltenderSollStand(geaendert, '2027-01')), true);
  assert.equal(istFestStand(geltenderSollStand(geaendert, '2027-02')), false);
  // Gleicher Wert nochmals: kein weiterer Soll-Stand
  assert.deepEqual(postenAendern(geaendert, { ...werte, abMonat: '2027-05' }).sollStaende, geaendert.sollStaende);
});

// ---------------------------------------------------------------------------
// Speicher

test('Speicher lehnt fest ab, wo das Soll nicht jeden Monat gleich ist', async () => {
  const speicher = erstelleSpeicher();
  const ohneAnsparen = { id: 'p1', name: 'Hausrat', sollStaende: [stand('2026-12', 38000, { ...jaehrlich(false), fest: true })] };
  await assert.rejects(speicher.postenSpeichern(ohneAnsparen), RangeError);
  const rest = {
    id: 'p2',
    name: 'Lebensmittel',
    sollStaende: [{ ...stand('2026-12', 0), betrag: null, rest: true, fest: true }],
  };
  await assert.rejects(speicher.postenSpeichern(rest), RangeError);
  assert.deepEqual(await speicher.postenAlle(), []);

  // Erlaubt: monatlich und mit Ansparen
  await speicher.postenSpeichern({ id: 'p3', name: 'Space', sollStaende: [stand('2026-12', 15000, { fest: true })] });
  await speicher.postenSpeichern({
    id: 'p4',
    name: 'Hausrat',
    sollStaende: [stand('2026-12', 38000, { ...jaehrlich(true), fest: true })],
  });
  assert.equal((await speicher.postenAlle()).length, 2);
});

// ---------------------------------------------------------------------------
// Formular und Postenliste

test('Formular «neu»: Schalter mit Hilfetext, aus, zwischen Rhythmus-Block und «Gilt ab»', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await (await fetch(`${baseUrl}/budgetposten/neu`)).text();
  assert.match(
    body,
    /<\/fieldset>\s*<div class="feld feld-fester-betrag">\s*<label class="auswahl"><input type="checkbox" name="fest" id="feld-fest" value="ja" aria-describedby="hilfe-fest"> Fester Betrag jeden Monat<\/label>\s*<p class="hilfe" id="hilfe-fest">Zum Beispiel ein Dauerauftrag. Dann kann «Wie geplant übernehmen» den Betrag vorschlagen.<\/p>\s*<\/div>\s*<div class="feld">\s*<label for="feld-abMonat">/,
  );
});

test('Kriterium 2: neuer Posten monatlich mit Schalter an wird fest gespeichert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, '/budgetposten', { ...spaces, fest: 'ja' });
  assert.equal(res.status, 303);
  const [posten] = await speicher.postenAlle();
  assert.deepEqual(posten.sollStaende, [stand('2026-12', 15000, { fest: true })]);
});

test('Kriterien 4 und 5: ohne Ansparen und beim Rest speichert der Server fest: false', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  assert.equal((await absenden(baseUrl, '/budgetposten', { ...hausrat, fest: 'ja' })).status, 303);
  const rest = { name: 'Lebensmittel', zyklus: 'rest', fest: 'ja', abMonat: '2026-12' };
  assert.equal((await absenden(baseUrl, '/budgetposten', rest)).status, 303);
  for (const p of await speicher.postenAlle()) {
    assert.equal(p.sollStaende[0].fest, false, p.name);
  }
});

test('Nach einem Fehler bleibt der Schalter, wie er geschickt wurde', async (t) => {
  const { baseUrl } = await starteApp(t);
  const an = await absenden(baseUrl, '/budgetposten', { ...spaces, betrag: 'abc', fest: 'ja' });
  assert.equal(an.status, 400);
  assert.match(await an.text(), /id="feld-fest" value="ja" checked aria-describedby="hilfe-fest"/);
  const aus = await absenden(baseUrl, '/budgetposten', { ...spaces, betrag: 'abc' });
  assert.match(await aus.text(), /id="feld-fest" value="ja" aria-describedby="hilfe-fest"/);
});

test('Bearbeiten: Schalter zeigt den geltenden Stand, Umschalten gilt ab «Gilt ab»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern({ id: 'p1', name: 'Space Ferien', sollStaende: [stand('2026-01', 15000, { fest: true })] });
  const formular = await (await fetch(`${baseUrl}/budgetposten/p1/bearbeiten`)).text();
  assert.match(formular, /id="feld-fest" value="ja" checked aria-describedby="hilfe-fest"/);

  // Kriterium 12 über das Formular: ab Februar 2027 aus
  const res = await absenden(baseUrl, '/budgetposten/p1', { ...spaces, name: 'Space Ferien', abMonat: '2027-02' });
  assert.equal(res.status, 303);
  const gespeichert = await speicher.postenFinden('p1');
  assert.deepEqual(gespeichert.sollStaende, [stand('2026-01', 15000, { fest: true }), stand('2027-02', 15000)]);

  // Hinweis «Schon geplant» nennt den Stand ohne «fest»; Liste zeigt heute «fest»
  const nochmals = await (await fetch(`${baseUrl}/budgetposten/p1/bearbeiten`)).text();
  assert.match(nochmals, /Schon geplant: ab Februar 2027 CHF 150.00 monatlich\. Diese Änderung bleibt bestehen\./);
  const liste = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(
    liste,
    /<span class="posten-neben"><span class="neben-teil">Monatlich<\/span> · <span class="neben-teil">fest<\/span><\/span>\s*<span class="posten-neben">Ab Februar 2027: CHF 150.00 monatlich<\/span>/,
  );
});

test('Postenliste: «fest» am Ende der Nebenzeile, auch bei jährlich mit Ansparen', () => {
  const p = {
    id: 'p1',
    name: 'Hausrat',
    sollStaende: [stand('2026-01', 38000, { ...jaehrlich(true), fest: true })],
  };
  assert.deepEqual(rhythmusTeile(p, p.sollStaende[0], '2026-12'), [
    'Jährlich',
    'CHF 31.67 pro Monat',
    'fällig im März 2027',
    'fest',
  ]);
  const ohne = { ...p, sollStaende: [stand('2026-01', 15000)] };
  assert.deepEqual(rhythmusTeile(ohne, ohne.sollStaende[0], '2026-12'), ['Monatlich']);
});

test('sollStandText: «, fest» am Ende, sonst unverändert', () => {
  assert.equal(sollStandText(stand('2027-04', 192000, { fest: true })), "CHF 1'920.00 monatlich, fest");
  assert.equal(
    sollStandText(stand('2027-04', 38000, { ...jaehrlich(true), fest: true })),
    'CHF 380.00 jährlich, fällig im März, monatlich ansparen, fest',
  );
  assert.equal(sollStandText(stand('2027-04', 15000)), 'CHF 150.00 monatlich');
});

test('CSS: Schalter nur sichtbar, wenn fest möglich ist', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8').replaceAll('\r\n', '\n');
  assert.match(
    css,
    /\.formular:has\(#zyklus-rest:checked\) \.feld-fester-betrag,\n\.formular:not\(:has\(#zyklus-monatlich:checked\)\):not\(:has\(#feld-ansparen:checked\)\) \.feld-fester-betrag \{\n {2}display: none;\n\}/,
  );
});
