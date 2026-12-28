// Tests für die Wahl «Bekommt den Rest» im Formular der Budgetposten
// (Spec 005, Teil 3a): Prüfung der Eingabe, Speichern über die Formulare
// «neu» und «bearbeiten», nur ein Restposten (Kriterium 8) und der Wechsel
// zum Rest ab einem Monat (Kriterium 9).
// Die App-Tests starten mit einem frischen, leeren Speicher und dem festen
// Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { postenEingabePruefen, neuerPosten } = require('../src/budgetposten');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  fest: false,
});
const restStand = (abMonat) => ({
  abMonat,
  betrag: null,
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: true,
  fest: false,
});

const MELDUNG_ZWEITER = 'Nur ein Posten kann den Rest bekommen. Das ist schon «Lebensmittel».';
const restEingabe = { name: 'Lebensmittel', zyklus: 'rest', abMonat: '2026-12' };
const lebensmittel = { id: 'leben', name: 'Lebensmittel', sollStaende: [restStand('2026-12')] };

// --- Regeln ---------------------------------------------------------------

test('«Bekommt den Rest» braucht keinen Betrag und keine Fälligkeit', () => {
  const { werte, fehler } = postenEingabePruefen(restEingabe);
  assert.deepEqual(fehler, {});
  assert.equal(werte.rest, true);
  assert.equal(werte.betrag, null);
  assert.equal(werte.zyklus, 'monatlich');
  assert.deepEqual(neuerPosten(werte).sollStaende, [restStand('2026-12')]);
});

test('Mitgeschickter Betrag, Fälligkeit und Ansparen zählen beim Rest nicht', () => {
  const { werte, fehler } = postenEingabePruefen({
    ...restEingabe,
    betrag: 'abc',
    faelligkeitsmonat: '13',
    ansparen: 'ja',
  });
  assert.deepEqual(fehler, {});
  assert.equal(werte.betrag, null);
  assert.equal(werte.faelligkeitsmonat, null);
  assert.equal(werte.ansparen, null);
});

test('Die anderen Rhythmen bekommen nie den Rest', () => {
  for (const zyklus of ['monatlich', 'quartal', 'halbjahr', 'jaehrlich']) {
    const { werte } = postenEingabePruefen({
      name: 'Strom',
      betrag: '255',
      zyklus,
      faelligkeitsmonat: '2',
      abMonat: '2026-12',
    });
    assert.equal(werte.rest, false, zyklus);
  }
  // Eine Liste (Feld doppelt geschickt) ist nie «Bekommt den Rest».
  const { werte, fehler } = postenEingabePruefen({ ...restEingabe, zyklus: ['rest', 'rest'] });
  assert.equal(werte.rest, false);
  assert.equal(fehler.zyklus, 'Bitte wählen, wie oft der Betrag anfällt.');
});

test('Ein zweiter Restposten wird abgelehnt, der Posten selbst zählt nicht', () => {
  const zweiter = postenEingabePruefen({ ...restEingabe, name: 'Urlaub' }, { andere: [lebensmittel] });
  assert.deepEqual(zweiter.fehler, { zyklus: MELDUNG_ZWEITER });

  const selbst = postenEingabePruefen(restEingabe, { andere: [lebensmittel], eigeneId: 'leben' });
  assert.deepEqual(selbst.fehler, {});

  // Auch ein Posten, der den Rest erst später bekommt, zählt schon.
  const spaeter = { ...lebensmittel, sollStaende: [stand('2026-12', 90000), restStand('2027-02')] };
  const mitSpaeter = postenEingabePruefen({ ...restEingabe, name: 'Urlaub' }, { andere: [spaeter] });
  assert.deepEqual(mitSpaeter.fehler, { zyklus: MELDUNG_ZWEITER });
});

// --- Seiten ---------------------------------------------------------------

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

function senden(baseUrl, pfad, felder) {
  return fetch(`${baseUrl}${pfad}`, {
    method: 'POST',
    body: new URLSearchParams(felder),
    redirect: 'manual',
  });
}

async function text(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`);
  assert.equal(res.status, 200, pfad);
  return res.text();
}

async function beitraegeAnlegen(speicher) {
  for (const [id, name, rappen] of [['alex', 'Alex', 280000], ['sam', 'Sam', 220000]]) {
    await speicher.personSpeichern({ id, name, beitragsStaende: [{ abMonat: '2026-12', betrag: CHF(rappen) }] });
  }
}

test('Formular «neu» hat die fünfte Wahl mit Hilfetext nur an diesem Knopf', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await text(baseUrl, '/budgetposten/neu');
  assert.match(
    body,
    /<input type="radio" name="zyklus" id="zyklus-rest" value="rest" aria-describedby="hilfe-rest"> Bekommt den Rest<\/label>/,
  );
  assert.match(
    body,
    /<p class="hilfe hilfe-auswahl" id="hilfe-rest">Fränkli rechnet: Beiträge minus alle anderen Posten\. Gedacht für Lebensmittel\. Posten ohne monatliches Ansparen machen den Rest in ihrem Fälligkeitsmonat kleiner\.<\/p>/,
  );
  assert.match(body, /id="zyklus-monatlich" value="monatlich" checked>/);
  assert.equal(body.match(/hilfe-rest"/g).length, 2, 'Hilfe nur am fünften Knopf');
  assert.match(body, /<div class="feld feld-betrag">/);
});

test('Betrag und Rhythmus-Block verschwinden bei «Bekommt den Rest» (nur CSS)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
  assert.match(
    css,
    /\.formular:has\(#zyklus-rest:checked\) \.feld-betrag,\s*\.formular:has\(#zyklus-rest:checked\) \.feld-rhythmus \{\s*display: none;/,
  );
});

test('Neuer Restposten wird ohne Betrag gespeichert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await senden(baseUrl, '/budgetposten', { ...restEingabe, betrag: '999' });
  assert.equal(res.status, 303);
  const [gespeichert] = await speicher.postenAlle();
  assert.equal(gespeichert.name, 'Lebensmittel');
  assert.deepEqual(gespeichert.sollStaende, [restStand('2026-12')]);
});

test('Kriterium 8: zweiter Restposten zeigt die Meldung am Feld, nichts gespeichert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(lebensmittel);
  const res = await senden(baseUrl, '/budgetposten', { ...restEingabe, name: 'Urlaub' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /<p class="feld-fehler" id="fehler-zyklus">Nur ein Posten kann den Rest bekommen\. Das ist schon «Lebensmittel»\.<\/p>/);
  // Die Fehlerbox springt zum Knopf «Bekommt den Rest», der gewählt bleibt.
  assert.match(body, /<a href="#zyklus-rest">Wie oft\?: Nur ein Posten/);
  assert.match(body, /id="zyklus-rest" value="rest" checked aria-invalid="true" aria-describedby="fehler-zyklus hilfe-rest"/);
  // Die Meldung steht direkt nach dem Hilfetext des fünften Knopfs.
  assert.match(body, /id="hilfe-rest">[^<]*<\/p>\s*<p class="feld-fehler" id="fehler-zyklus">/);
  assert.deepEqual((await speicher.postenAlle()).map((p) => p.name), ['Lebensmittel']);

  // Ein bestehender Posten kann auch nicht zum zweiten Restposten werden.
  await speicher.postenSpeichern({ id: 'miete', name: 'Miete', sollStaende: [stand('2026-12', 200000)] });
  const aendern = await senden(baseUrl, '/budgetposten/miete', { ...restEingabe, name: 'Miete' });
  assert.equal(aendern.status, 400);
  assert.match(await aendern.text(), /Das ist schon «Lebensmittel»\./);
  assert.deepEqual((await speicher.postenFinden('miete')).sollStaende, [stand('2026-12', 200000)]);
});

test('Kriterium 9: fest bis Januar 2027, ab Februar 2027 «Bekommt den Rest»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await beitraegeAnlegen(speicher);
  await speicher.postenSpeichern({ id: 'miete', name: 'Miete', sollStaende: [stand('2026-12', 200000)] });
  await speicher.postenSpeichern({ id: 'leben', name: 'Lebensmittel', sollStaende: [stand('2026-12', 90000)] });

  const res = await senden(baseUrl, '/budgetposten/leben', { ...restEingabe, abMonat: '2027-02' });
  assert.equal(res.status, 303);
  assert.deepEqual((await speicher.postenFinden('leben')).sollStaende, [
    stand('2026-12', 90000),
    restStand('2027-02'),
  ]);

  const januar = await text(baseUrl, '/monat/2027-01/ist');
  assert.match(januar, /Geplant: CHF\u00a0900\.00</);
  const februar = await text(baseUrl, '/monat/2027-02/ist');
  assert.match(februar, /Geplant: CHF\u00a03&#39;000\.00 \(Rest\)/);
});

test('Wechsel weg vom Rest: ab Juni 2027 wieder ein fester Betrag', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(lebensmittel);
  const res = await senden(baseUrl, '/budgetposten/leben', {
    name: 'Lebensmittel',
    zyklus: 'monatlich',
    betrag: '800',
    abMonat: '2027-06',
  });
  assert.equal(res.status, 303);
  assert.deepEqual((await speicher.postenFinden('leben')).sollStaende, [
    restStand('2026-12'),
    stand('2027-06', 80000),
  ]);

  // Speichern ohne Änderung erzeugt keinen neuen Stand.
  await senden(baseUrl, '/budgetposten/leben', restEingabe);
  assert.equal((await speicher.postenFinden('leben')).sollStaende.length, 2);
});

test('Ein Posten mit Topf kann nicht den Rest bekommen (Spec 006)', () => {
  const { fehler } = postenEingabePruefen(restEingabe, { eigeneId: 'p-rs', topfName: 'Rechtsschutz' });
  assert.equal(
    fehler.zyklus,
    'Ein Posten mit Topf kann nicht den Rest bekommen. Zu diesem Posten gehört der Topf «Rechtsschutz».',
  );
  // Ohne «Bekommt den Rest» stört der Topf nicht.
  const monatlich = postenEingabePruefen(
    { ...restEingabe, zyklus: 'monatlich', betrag: '20' },
    { eigeneId: 'p-rs', topfName: 'Rechtsschutz' },
  );
  assert.deepEqual(monatlich.fehler, {});
});

test('Posten mit Topf auf «Bekommt den Rest» ändern → 400, nichts gespeichert (Spec 006)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const rechtsschutz = { id: 'p-rs', name: 'Rechtsschutz', sollStaende: [stand('2026-12', 2000)] };
  await speicher.postenSpeichern(rechtsschutz);
  await speicher.topfSpeichern({
    id: 't-rs',
    name: 'Rechtsschutz',
    zugehoerigkeiten: [{ postenId: 'p-rs', abMonat: '2026-12', bisMonat: null }],
    startMonat: '2026-12',
    startbetrag: { rappen: 0, waehrung: 'CHF' },
    zielbetrag: null,
    startschuld: { rappen: 0, waehrung: 'CHF' },
    startschuldText: '',
  });

  const res = await senden(baseUrl, '/budgetposten/p-rs', { ...restEingabe, name: 'Rechtsschutz' });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /Ein Posten mit Topf kann nicht den Rest bekommen\. Zu diesem Posten gehört der Topf «Rechtsschutz»\./);
  assert.deepEqual(await speicher.postenFinden('p-rs'), rechtsschutz);
});
