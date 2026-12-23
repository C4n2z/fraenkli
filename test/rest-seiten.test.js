// Tests für den Restposten auf den Seiten (Spec 005, Teil 2): Postenliste,
// Monatsansicht (mit Kopfzeile «Beiträge …» und Fehlbetrag aus Teil 3b),
// «Ausgaben eintragen» und Formular «bearbeiten». Die Seiten zeigen den Rest
// und stürzen mit einem Restposten nie ab.
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
});
const restStand = (abMonat) => ({
  abMonat,
  betrag: null,
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: true,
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

// Miete CHF 2'000.00, Lebensmittel bekommt den Rest. Mit beitraege: Alex
// CHF 2'800.00 und Sam CHF 2'200.00 ab Dezember 2026.
async function datenAnlegen(speicher, { beitraege = true, lebensmittel = [restStand('2026-12')] } = {}) {
  await speicher.postenSpeichern({ id: 'miete', name: 'Miete', sollStaende: [stand('2026-12', 200000)] });
  await speicher.postenSpeichern({ id: 'leben', name: 'Lebensmittel', sollStaende: lebensmittel });
  if (beitraege) {
    for (const [id, name, rappen] of [['alex', 'Alex', 280000], ['sam', 'Sam', 220000]]) {
      await speicher.personSpeichern({ id, name, beitragsStaende: [{ abMonat: '2026-12', betrag: CHF(rappen) }] });
    }
  }
}

async function text(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`);
  assert.equal(res.status, 200, pfad);
  return res.text();
}

// Die Zeile (li) eines Postens.
function zeile(body, name) {
  const treffer = [...body.matchAll(/<li class="posten[^"]*">[\s\S]*?<\/li>/g)].find((t) =>
    t[0].includes(`>${name}<`),
  );
  assert.ok(treffer, `Zeile für ${name}`);
  return treffer[0];
}

test('Postenliste: Restposten mit «Bekommt den Rest» und ohne Betrag', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const body = await text(baseUrl, '/budgetposten');
  const lebensmittel = zeile(body, 'Lebensmittel');
  assert.match(lebensmittel, /<span class="neben-teil">Bekommt den Rest<\/span>/);
  assert.doesNotMatch(lebensmittel, /class="betrag"/);
  assert.match(zeile(body, 'Miete'), /<span class="betrag">CHF\u00a02&#39;000\.00<\/span>/);
});

test('Postenliste: geplanter Wechsel «Ab Februar 2027: bekommt den Rest» und späterer Start', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher, { lebensmittel: [stand('2026-12', 90000), restStand('2027-02')] });
  await speicher.postenSpeichern({ id: 'urlaub', name: 'Urlaub', sollStaende: [restStand('2027-03')] });
  const body = await text(baseUrl, '/budgetposten');
  const lebensmittel = zeile(body, 'Lebensmittel');
  assert.match(lebensmittel, /<span class="betrag">CHF\u00a0900\.00<\/span>/);
  assert.match(lebensmittel, /Ab Februar 2027: bekommt den Rest/);
  const urlaub = zeile(body, 'Urlaub');
  assert.match(urlaub, /Startet im März 2027/);
  assert.match(urlaub, /Bekommt den Rest/);
  assert.doesNotMatch(urlaub, /class="betrag"/);
});

test('Kriterium 2: Monatsansicht zeigt beim Restposten Übrig = Rest, Geplant = Beitrag', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const body = await text(baseUrl, '/monat/2026-12');
  assert.match(zeile(body, 'Lebensmittel'), /Übrig: <\/span>CHF\u00a03&#39;000\.00/);
  assert.match(body, /Geplant<\/span>\s*<span class="kachel-betrag">CHF\u00a05&#39;000\.00/);
});

test('Kriterium 7: ohne Beiträge zeigt der Restposten «–» und «Noch keine Beiträge erfasst», keine Kopfzeile', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher, { beitraege: false });
  const body = await text(baseUrl, '/monat/2026-12');
  const lebensmittel = zeile(body, 'Lebensmittel');
  assert.match(lebensmittel, /Übrig: <\/span><span aria-hidden="true">–<\/span><span class="nur-vorlesen">kein Rest berechnet<\/span>/);
  assert.match(
    lebensmittel,
    /<span class="neben-teil">Noch keine Beiträge erfasst<\/span>&nbsp;· <span class="neben-teil neben-ziel">Beiträge erfassen<span aria-hidden="true"> ›<\/span><\/span>/,
  );
  assert.doesNotMatch(lebensmittel, / von /);
  // Die ganze Zeile führt zur Seite «Beiträge», kein zweiter Link.
  assert.match(lebensmittel, /href="\/beitraege">Lebensmittel<span class="nur-vorlesen">, Beiträge erfassen<\/span><\/a>/);
  assert.equal(lebensmittel.match(/<a /g).length, 1);
  assert.match(lebensmittel, /<rect class="balken-voll" width="0%"/);
  assert.match(lebensmittel, /<span class="neben-teil">Bekommt den Rest<\/span>/);
  // Andere Posten führen weiter zu «Ausgaben eintragen».
  assert.match(zeile(body, 'Miete'), /, Ausgaben eintragen<\/span>/);
  assert.match(body, /Geplant<\/span>\s*<span class="kachel-betrag">CHF\u00a02&#39;000\.00/);
  assert.doesNotMatch(body, /kopf-budget/);
  assert.doesNotMatch(body, /kopf-fehlbetrag/);
});

test('Restposten ohne Beiträge, aber mit Ist: das Ausgegebene bleibt sichtbar', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher, { beitraege: false });
  await speicher.istSetzen('leben', '2026-12', CHF(60000));
  const lebensmittel = zeile(await text(baseUrl, '/monat/2026-12'), 'Lebensmittel');
  assert.match(
    lebensmittel,
    /<span class="neben-teil">Ausgegeben CHF\u00a0600\.00<\/span>&nbsp;· <span class="neben-teil">Noch keine Beiträge erfasst<\/span>/,
  );
});

test('Kriterium 2: Kopfzeile «Beiträge · verplant · Rest» ist ein Link zur Seite «Beiträge»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const rhythmus = (zyklus, faelligkeitsmonat) => ({ zyklus, faelligkeitsmonat, ansparen: true });
  await speicher.postenSpeichern({
    id: 'recht',
    name: 'Rechtsschutz',
    sollStaende: [{ ...stand('2026-12', 24000), ...rhythmus('jaehrlich', 3) }],
  });
  await speicher.postenSpeichern({
    id: 'strom',
    name: 'Strom',
    sollStaende: [{ ...stand('2026-12', 25500), ...rhythmus('quartal', 2) }],
  });
  const body = await text(baseUrl, '/monat/2026-12');
  assert.match(
    body,
    /<\/div>\s*<p class="kopf-budget"><a class="kopf-budget-link" href="\/beitraege"><span class="neben-teil">Beiträge CHF\u00a05&#39;000\.00<\/span>&nbsp;· <span class="neben-teil">verplant CHF\u00a02&#39;105\.00<\/span>&nbsp;· <span class="neben-teil">Rest CHF\u00a02&#39;895\.00<\/span><span aria-hidden="true"> ›<\/span><\/a><\/p>/,
  );
  assert.doesNotMatch(body, /kopf-fehlbetrag/);
  const lebensmittel = zeile(body, 'Lebensmittel');
  assert.match(lebensmittel, /Übrig: <\/span>CHF\u00a02&#39;895\.00/);
  assert.match(lebensmittel, / von CHF\u00a02&#39;895\.00/);
  assert.match(lebensmittel, /<span class="neben-teil">Bekommt den Rest<\/span>/);
  assert.match(lebensmittel, /, Ausgaben eintragen<\/span>/);
});

test('Kopfzeile «Beiträge …» auch in einem Monat ohne Restposten', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher, { lebensmittel: [stand('2026-12', 90000)] });
  const body = await text(baseUrl, '/monat/2026-12');
  assert.match(
    body,
    /Beiträge CHF\u00a05&#39;000\.00<\/span>&nbsp;· <span class="neben-teil">verplant CHF\u00a02&#39;900\.00<\/span>&nbsp;· <span class="neben-teil">Rest CHF\u00a02&#39;100\.00/,
  );
  assert.doesNotMatch(zeile(body, 'Lebensmittel'), /Bekommt den Rest/);
});

test('Kriterium 5: Fehlbetrag genau einmal im Kopf, Restposten Soll CHF 0.00 und Übrig CHF -600.00', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  await speicher.postenSpeichern({ id: 'miete', name: 'Miete', sollStaende: [stand('2026-12', 560500)] });
  await speicher.istSetzen('leben', '2026-12', CHF(60000));
  const body = await text(baseUrl, '/monat/2026-12');
  assert.equal(body.match(/mehr verplant als eingezahlt/g).length, 1);
  assert.match(
    body,
    /<span class="neben-teil">Rest CHF\u00a00\.00<\/span><span aria-hidden="true"> ›<\/span><\/a><\/p>\s*<p class="kopf-fehlbetrag">Ihr habt CHF\u00a0605\.00 mehr verplant als eingezahlt\.<\/p>/,
  );
  const lebensmittel = zeile(body, 'Lebensmittel');
  assert.match(lebensmittel, /<li class="posten posten-ueberschritten">/);
  assert.match(lebensmittel, /Übrig: <\/span>CHF\u00a0-600\.00/);
  assert.match(lebensmittel, /CHF\u00a0600\.00 von CHF\u00a00\.00 · überschritten/);
  assert.doesNotMatch(body, /CHF\u00a0-605/);
});

test('Ist-Seite: Hilfetext «Geplant: … (Rest)», ohne Beiträge «noch kein Rest berechnet»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const mit = await text(baseUrl, '/monat/2026-12/ist');
  assert.match(mit, /id="hilfe-ist-leben">Geplant: CHF\u00a03&#39;000\.00 \(Rest\)<\/p>/);

  const ohne = await starteApp(t);
  await datenAnlegen(ohne.speicher, { beitraege: false });
  const body = await text(ohne.baseUrl, '/monat/2026-12/ist');
  assert.match(body, /id="hilfe-ist-leben">Geplant: noch kein Rest berechnet<\/p>/);
});

test('Kriterium 10: Ist beim Restposten speichern → Übrig = Rest minus Ist', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const res = await fetch(`${baseUrl}/monat/2026-12/ist`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ 'ist-leben': '600' }).toString(),
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  assert.deepEqual(await speicher.istFinden('leben', '2026-12'), CHF(60000));
  const body = await text(baseUrl, '/monat/2026-12');
  assert.match(zeile(body, 'Lebensmittel'), /Übrig: <\/span>CHF\u00a02&#39;400\.00/);
});

test('Formular «bearbeiten» eines Restpostens öffnet ohne Betrag und nennt den geplanten Wechsel', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await datenAnlegen(speicher);
  const body = await text(baseUrl, '/budgetposten/leben/bearbeiten');
  assert.match(body, /id="feld-betrag" name="betrag"[^>]*value=""/);
  // Seit Teil 3a: «Bekommt den Rest» ist gewählt, kein anderer Knopf.
  assert.match(body, /id="zyklus-rest" value="rest" checked aria-describedby="hilfe-rest"/);
  assert.equal(body.match(/ checked/g).length, 2, 'nur «Bekommt den Rest» und «Monatlich ansparen»');

  await speicher.postenSpeichern({
    id: 'leben',
    name: 'Lebensmittel',
    sollStaende: [stand('2026-12', 90000), restStand('2027-02')],
  });
  const geplant = await text(baseUrl, '/budgetposten/leben/bearbeiten');
  assert.match(geplant, /Schon geplant: ab Februar 2027 bekommt den Rest\. Diese Änderung bleibt bestehen\./);
});
