// Tests für Spec 008, Teil 4b: «Welche Rechnung?» beim Erfassen einer
// bezahlten Rechnung in einem Topf mit mehreren Posten (Kriterium 6).
// Heute ist der 10. Dezember 2026. Beispiel wie in der Spec («Auto»), alle
// Zahlen erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rechnungsAuswahl } = require('../src/toepfe');
const { bewegungEingabePruefen, neueBewegung } = require('../src/toepfe-eingaben');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (rappen, felder = {}) => ({
  abMonat: '2026-01',
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  fest: true,
  ...felder,
});
const posten = (id, name, s) => ({ id, name, sollStaende: [s] });
const jaehrlich = (id, name, rappen, faelligkeitsmonat) =>
  posten(id, name, stand(rappen, { zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true }));

const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3);
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1);
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6);
const REPARATUREN = posten('r', 'Reparaturen', stand(5000));
// Kommt erst ab März 2027 zum Topf (Spec: Hinzufügen ab einem Monat).
const PARKPLATZ = posten('p', 'Parkplatz', stand(8000));
const MIETE = posten('m', 'Miete', stand(150000));
const ALLE = [STEUER, VERSICHERUNG, MIETE, PARKPLATZ, REPARATUREN, VIGNETTE];

const dazu = (postenId, abMonat = '2026-12') => ({ postenId, abMonat, bisMonat: null });
const topf = (id, name, zugehoerigkeiten) => ({
  id,
  name,
  startMonat: '2026-12',
  startbetrag: CHF(40000),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  startschuldner: null,
  zugehoerigkeiten,
});
const AUTO = topf('t-auto', 'Auto', [dazu('v'), dazu('g'), dazu('s'), dazu('r'), dazu('p', '2027-03')]);
// Ein Topf mit einem Posten: Formular wie bisher.
const WOHNEN = topf('t-wohnen', 'Wohnen', [dazu('m')]);

// Die Vignette 2027 ist schon im Dezember bezahlt (früh bezahlt).
const VIGNETTE_BEZAHLT = {
  id: 'b-vignette',
  topfId: 't-auto',
  monat: '2026-12',
  art: 'auszahlung',
  betrag: CHF(4000),
  text: 'Vignette 2027',
  schuldner: null,
  postenId: 'g',
};

// --- Regel: rechnungsAuswahl ---

test('rechnungsAuswahl: alle Posten des Topfs alphabetisch mit nächster offener Fälligkeit', () => {
  const auswahl = rechnungsAuswahl({ topf: AUTO, postenListe: ALLE, bewegungen: [VIGNETTE_BEZAHLT] }, '2026-12');
  assert.deepEqual(
    auswahl.map((e) => [e.posten.name, e.rechnung, e.faellig]),
    [
      ['Autosteuer', true, '2027-06'],
      ['Autoversicherung', true, '2027-03'],
      // Gehört erst ab März 2027 dazu, steht trotzdem in der Auswahl
      // (ohne JavaScript); der Server prüft den Monat.
      ['Parkplatz', false, null],
      ['Reparaturen', false, null],
      // Januar 2027 ist bezahlt (Kriterium 7).
      ['Vignette', true, '2028-01'],
    ],
  );
});

test('rechnungsAuswahl: Topf mit einem Posten hat keine Auswahl', () => {
  assert.deepEqual(rechnungsAuswahl({ topf: WOHNEN, postenListe: ALLE, bewegungen: [] }, '2026-12'), []);
});

// --- Prüfung: bewegungEingabePruefen ---

const pruefen = (eingabe, t = AUTO) =>
  bewegungEingabePruefen('auszahlung', { betrag: '40', text: '', ...eingabe }, { topf: t, postenListe: ALLE });

test('Welche Rechnung? Ohne Wahl bei mehreren Posten: Fehler (Kriterium 6)', () => {
  const { fehler, werte } = pruefen({ monat: '2027-01', postenId: '' });
  assert.equal(fehler.postenId, 'Bitte wählen, welche Rechnung es war.');
  assert.equal(werte.postenId, null);
});

test('Welche Rechnung? Fehlendes Feld und doppelt geschicktes Feld gelten als nicht gewählt', () => {
  assert.ok(pruefen({ monat: '2027-01' }).fehler.postenId);
  assert.ok(pruefen({ monat: '2027-01', postenId: ['v', 'g'] }).fehler.postenId);
});

test('Welche Rechnung? Gültige Wahl ergibt postenId', () => {
  const { fehler, werte } = pruefen({ monat: '2027-01', postenId: 'v' });
  assert.deepEqual(fehler, {});
  assert.equal(werte.postenId, 'v');
  assert.equal(neueBewegung(AUTO.id, werte).postenId, 'v');
});

test('Welche Rechnung? Posten, der im Monat nicht dazugehört: Fehler mit Name und Monat', () => {
  const { fehler } = pruefen({ monat: '2027-01', postenId: 'p' });
  assert.equal(
    fehler.postenId,
    'Parkplatz gehört im Januar 2027 nicht zum Topf. Bitte eine andere Rechnung oder einen anderen Monat wählen.',
  );
  // Ab März 2027 gehört er dazu.
  assert.deepEqual(pruefen({ monat: '2027-03', postenId: 'p' }).fehler, {});
});

test('Welche Rechnung? Fremder Posten gilt als nicht gewählt', () => {
  assert.equal(pruefen({ monat: '2027-01', postenId: 'm' }).fehler.postenId, 'Bitte wählen, welche Rechnung es war.');
});

test('Welche Rechnung? Topf mit einem Posten: ohne Wahl kein Fehler, der Speicher setzt ihn', () => {
  const { fehler, werte } = pruefen({ monat: '2027-01' }, WOHNEN);
  assert.deepEqual(fehler, {});
  assert.equal(werte.postenId, null);
  assert.equal('postenId' in neueBewegung(WOHNEN.id, werte), false);
});

test('Welche Rechnung? Ungültiger Monat: nur der Monat-Fehler, ausser die Wahl fehlt', () => {
  assert.equal(pruefen({ monat: '2026-11', postenId: 'v' }).fehler.postenId, undefined);
  assert.ok(pruefen({ monat: '2026-11', postenId: '' }).fehler.postenId);
});

test('Ausleihen und Zurückzahlen haben nie einen Posten', () => {
  const { werte } = bewegungEingabePruefen(
    'entnahme',
    { monat: '2026-12', betrag: '40', text: 'Velo', schuldner: 'konto', postenId: 'v' },
    { topf: AUTO, postenListe: ALLE },
  );
  assert.equal('postenId' in werte, false);
  assert.equal('postenId' in neueBewegung(AUTO.id, werte), false);
});

// --- Seiten ---

async function speicherMitAuto() {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(AUTO);
  await speicher.topfSpeichern(WOHNEN);
  await speicher.topfIstSetzen(AUTO.id, '2026-12', CHF(10000));
  await speicher.bewegungSpeichern(VIGNETTE_BEZAHLT);
  return speicher;
}

async function starteApp(t, speicher) {
  const app = erstelleApp({ speicher, jetzt: () => new Date('2026-12-10T12:00:00Z') });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function senden(basis, pfad, felder) {
  const antwort = await fetch(`${basis}${pfad}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
  return { status: antwort.status, html: await antwort.text(), ort: antwort.headers.get('location') };
}

test('Formular bei Auto: «Welche Rechnung?» zuerst, «Bitte wählen» vorgewählt', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const html = await (await fetch(`${basis}/toepfe/${AUTO.id}/auszahlung/neu`)).text();
  assert.ok(html.includes('<label for="feld-postenId">Welche Rechnung?</label>'));
  assert.ok(html.includes('<option value="" selected>Bitte wählen</option>'));
  for (const text of [
    'Autosteuer · fällig Juni 2027',
    'Autoversicherung · fällig März 2027',
    'Reparaturen · ohne Fälligkeit',
    'Vignette · fällig Januar 2028',
  ]) {
    assert.ok(html.includes(`>${text}</option>`), text);
  }
  assert.ok(html.indexOf('feld-postenId') < html.indexOf('feld-monat'));
});

test('Formular bei einem Topf mit einem Posten: kein Feld «Welche Rechnung?»', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const html = await (await fetch(`${basis}/toepfe/${WOHNEN.id}/auszahlung/neu`)).text();
  assert.equal(html.includes('Welche Rechnung?'), false);
});

test('Ohne Wahl: 400 mit Meldung, nichts gespeichert (Kriterium 6)', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const { status, html } = await senden(basis, `/toepfe/${AUTO.id}/auszahlung`, { monat: '2027-01', betrag: '40' });
  assert.equal(status, 400);
  assert.ok(html.includes('Bitte wählen, welche Rechnung es war.'));
  assert.ok(html.includes('href="#feld-postenId"'));
  assert.ok(html.includes('id="feld-postenId" name="postenId" aria-invalid="true"'));
  assert.equal((await speicher.bewegungenZuTopf(AUTO.id)).length, 1);
});

test('Nach einem Fehler bleibt die Wahl erhalten', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await senden(basis, `/toepfe/${AUTO.id}/auszahlung`, {
    monat: '2027-01',
    betrag: '',
    postenId: 'v',
  });
  assert.equal(status, 400);
  assert.ok(html.includes('<option value="v" selected>Autoversicherung'));
  assert.ok(html.includes('<option value="">Bitte wählen</option>'));
});

test('Mit Wahl: gespeichert mit Posten, Verlauf nennt ihn, nächste Fälligkeit rückt nach (Kriterium 7)', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const { status, ort } = await senden(basis, `/toepfe/${AUTO.id}/auszahlung`, {
    monat: '2026-12',
    betrag: '360',
    postenId: 's',
  });
  assert.equal(status, 303);
  assert.equal(ort, `/toepfe/${AUTO.id}`);
  const neu = (await speicher.bewegungenZuTopf(AUTO.id)).find((b) => b.id !== VIGNETTE_BEZAHLT.id);
  assert.equal(neu.postenId, 's');
  const html = await (await fetch(`${basis}/toepfe/${AUTO.id}`)).text();
  assert.ok(html.includes('Rechnung bezahlt · Autosteuer'));
  const formular = await (await fetch(`${basis}/toepfe/${AUTO.id}/auszahlung/neu`)).text();
  assert.ok(formular.includes('>Autosteuer · fällig Juni 2028</option>'));
});

test('Topf mit einem Posten: Rechnung ohne Feld gespeichert, Posten automatisch', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  await speicher.topfIstSetzen(WOHNEN.id, '2026-12', CHF(150000));
  const { status } = await senden(basis, `/toepfe/${WOHNEN.id}/auszahlung`, { monat: '2026-12', betrag: '100' });
  assert.equal(status, 303);
  const [bewegung] = await speicher.bewegungenZuTopf(WOHNEN.id);
  assert.equal(bewegung.postenId, 'm');
});

test('Option «keine Fälligkeit offen»: Rechnungs-Teil, der vor seiner Fälligkeit herausgenommen wird', () => {
  const { seiteBewegungNeu } = require('../src/views/toepfe');
  // Die Autoversicherung gehört nur bis Februar 2027 dazu, ihre Rechnung
  // im März 2027 gehört nicht mehr zum Topf.
  const kurz = topf('t-kurz', 'Auto', [{ postenId: 'v', abMonat: '2026-12', bisMonat: '2027-02' }, dazu('r')]);
  const rechnungen = rechnungsAuswahl({ topf: kurz, postenListe: ALLE, bewegungen: [] }, '2026-12');
  const html = seiteBewegungNeu({ topf: kurz, art: 'auszahlung', heute: '2026-12', rechnungen });
  assert.ok(html.includes('>Autoversicherung · keine Fälligkeit offen</option>'));
  assert.ok(html.includes('>Reparaturen · ohne Fälligkeit</option>'));
});
