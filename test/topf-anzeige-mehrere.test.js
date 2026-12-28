// Tests für Spec 008, Teil 4a: Ein Topf mit mehreren Posten auf der Liste
// «Töpfe», der Detailseite, im Verlauf, bei «Topf bearbeiten» und «Bewegung
// löschen?». Dazu die Texte zu «Reicht es?» mit Posten-Namen. Heute ist der
// 10. Dezember 2026. Beispiel wie in der Spec («Auto»), alle Zahlen erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { topfTeile, topfZusammenfassung } = require('../src/toepfe');
const { topfTexte, reichtText, bezahltText } = require('../src/views/toepfe');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const NBSP = ' ';
const chf = (text) => `CHF${NBSP}${text}`;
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

// Spec 008, Beispiel: Soll CHF 183.34 (100.00 + 3.34 + 30.00 + 50.00).
const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3);
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1);
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6);
const REPARATUREN = posten('r', 'Reparaturen', stand(5000));
const ALLE = [STEUER, VERSICHERUNG, REPARATUREN, VIGNETTE];

const dazu = (postenId) => ({ postenId, abMonat: '2026-12', bisMonat: null });
const AUTO = {
  id: 't-auto',
  name: 'Auto',
  startMonat: '2026-12',
  startbetrag: CHF(40000),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  startschuldner: null,
  zugehoerigkeiten: [dazu('v'), dazu('g'), dazu('s'), dazu('r')],
};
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
const DATEN = {
  topf: AUTO,
  postenListe: ALLE,
  ist: new Map([['2026-12', CHF(10000)]]),
  bewegungen: [VIGNETTE_BEZAHLT],
};

// --- Regeln ---

test('topfTeile: Teil-Posten alphabetisch mit Monatsanteil und nächster offener Fälligkeit (Kriterien 2, 7)', () => {
  const { teile, summe } = topfTeile(DATEN, '2026-12');
  assert.deepEqual(
    teile.map((t) => [t.posten.name, t.soll.rappen, t.rechnung, t.faellig]),
    [
      ['Autosteuer', 3000, true, '2027-06'],
      ['Autoversicherung', 10000, true, '2027-03'],
      ['Reparaturen', 5000, false, null],
      // Januar 2027 ist bezahlt, darum die nächste: Januar 2028.
      ['Vignette', 334, true, '2028-01'],
    ],
  );
  assert.deepEqual(summe, CHF(18334));
});

test('topfTeile: vor dem Start gelten die Teil-Posten des Startmonats', () => {
  const spaeter = { ...AUTO, startMonat: '2027-02', zugehoerigkeiten: [{ ...dazu('v'), abMonat: '2027-02' }] };
  const { teile, summe } = topfTeile({ ...DATEN, topf: spaeter, bewegungen: [] }, '2026-12');
  assert.deepEqual(teile.map((t) => t.posten.name), ['Autoversicherung']);
  assert.deepEqual(summe, CHF(10000));
});

test('topfZusammenfassung: mehrere Posten, Anzahl und Name der Rechnung bei «Reicht es?» (Kriterium 8)', () => {
  const z = topfZusammenfassung(DATEN, '2026-12');
  assert.equal(z.anzahlPosten, 4);
  assert.equal(z.mehrere, true);
  assert.deepEqual(z.stand, CHF(46000));
  assert.equal(z.reicht.faellig, '2027-03');
  assert.equal(z.reichtName, 'Autoversicherung');
  assert.deepEqual(z.reicht.fehlt, CHF(18998));
  // Ein Topf mit einem Posten zählt nicht als «mehrere».
  const einer = { ...AUTO, zugehoerigkeiten: [dazu('v')] };
  const z1 = topfZusammenfassung({ ...DATEN, topf: einer, bewegungen: [] }, '2026-12');
  assert.equal(z1.anzahlPosten, 1);
  assert.equal(z1.mehrere, false);
});

// --- Texte ---

// Eine Zusammenfassung von Hand, nur mit dem, was die Texte brauchen.
function zusammenfassung(felder) {
  return {
    stand: CHF(46000),
    monat: '2027-01',
    bezahlt: true,
    reicht: { faellig: '2027-03', reicht: false, fehlt: CHF(18998) },
    reichtName: 'Autoversicherung',
    rechnungenJetzt: [{ postenId: 'g', name: 'Vignette', rechnung: CHF(4000), bezahlt: true }],
    mehrere: true,
    anzahlPosten: 4,
    ...felder,
  };
}

test('Texte: mit mehreren Posten steht der Posten bei «fehlen», «Reicht bis» und «bezahlt»', () => {
  assert.equal(reichtText(zusammenfassung()), `Bis März 2027 fehlen ${chf('189.98')} für Autoversicherung`);
  const reicht = zusammenfassung({ reicht: { faellig: '2027-03', reicht: true, fehlt: null } });
  assert.equal(reichtText(reicht), 'Reicht bis März 2027 für Autoversicherung');
  assert.equal(bezahltText(zusammenfassung()), 'Vignette Januar 2027 bezahlt');
  const zwei = zusammenfassung({
    rechnungenJetzt: [
      { postenId: 'g', name: 'Vignette', rechnung: CHF(4000), bezahlt: true },
      { postenId: 's', name: 'Autosteuer', rechnung: CHF(36000), bezahlt: true },
    ],
  });
  assert.equal(bezahltText(zwei), 'Autosteuer und Vignette Januar 2027 bezahlt');
  // Mit einem Posten bleibt es wie bisher.
  const einer = zusammenfassung({ mehrere: false, anzahlPosten: 1 });
  assert.equal(reichtText(einer), `Bis März 2027 fehlen ${chf('189.98')}`);
  assert.equal(bezahltText(einer), 'Rechnung Januar 2027 bezahlt');
});

test('Vorrang: mit mehreren Posten verdeckt «bezahlt» nicht, dass Geld fehlt; mit einem Posten wie bisher', () => {
  const [, mehrere] = topfTexte(zusammenfassung());
  assert.deepEqual(mehrere, {
    zustand: 'fehlt',
    text: `Bis März 2027 fehlen ${chf('189.98')} für Autoversicherung`,
  });
  const [, einer] = topfTexte(zusammenfassung({ mehrere: false, anzahlPosten: 1 }));
  assert.deepEqual(einer, { zustand: 'bezahlt', text: 'Rechnung Januar 2027 bezahlt' });
  // Reicht es, zeigt auch der Topf mit mehreren Posten «bezahlt».
  const [, gedeckt] = topfTexte(zusammenfassung({ reicht: { faellig: '2027-03', reicht: true, fehlt: null } }));
  assert.deepEqual(gedeckt, { zustand: 'bezahlt', text: 'Vignette Januar 2027 bezahlt' });
});

// --- Seiten ---

async function speicherMitAuto() {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(AUTO);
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

async function seite(basis, pfad) {
  const antwort = await fetch(`${basis}${pfad}`);
  return { status: antwort.status, html: await antwort.text() };
}

test('Liste «Töpfe»: «Rechnung · 4 Posten» und «fehlen … für Autoversicherung» (Kriterium 8)', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await seite(basis, '/toepfe');
  assert.equal(status, 200);
  assert.ok(html.includes('Rechnung</span>&nbsp;· <span class="neben-teil">4 Posten</span>'));
  assert.ok(html.includes(`Bis März 2027 fehlen ${chf('189.98')} für Autoversicherung`));
});

test('Detailseite: Kopf «4 Posten», Karte «Posten in diesem Topf» mit Summe (Kriterien 2, 7)', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await seite(basis, `/toepfe/${AUTO.id}`);
  assert.equal(status, 200);
  assert.ok(html.includes('<span class="neben-teil">4 Posten</span>'));
  assert.ok(!html.includes('Posten «'));
  assert.ok(html.includes(`Bis März 2027 fehlen ${chf('189.98')} für Autoversicherung`));
  assert.ok(html.includes('<h2 class="karte-titel">Posten in diesem Topf</h2>'));
  const karte = html.slice(html.indexOf('Posten in diesem Topf'), html.indexOf('</section>', html.indexOf('Posten in diesem Topf')));
  const namen = [...karte.matchAll(/<span class="posten-name">([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(namen, ['4 Posten', 'Autosteuer', 'Autoversicherung', 'Reparaturen', 'Vignette', 'Zusammen im Monat']);
  // Zugeklappt eine Zeile mit der Summe; aufklappen geht ohne JavaScript.
  assert.ok(karte.includes('<details class="posten-karte-details">'));
  assert.ok(karte.includes(`<span class="betrag">${chf('183.34')} im Monat<span class="posten-karte-pfeil" aria-hidden="true">›</span></span></summary>`));
  assert.ok(!html.includes('<script'));
  assert.ok(karte.includes('&nbsp;· <span class="neben-teil">fällig Juni 2027</span>'));
  assert.ok(karte.includes('&nbsp;· <span class="neben-teil">ohne Fälligkeit</span>'));
  assert.ok(karte.includes('&nbsp;· <span class="neben-teil">fällig Januar 2028</span>'));
  assert.ok(karte.includes(`<span class="betrag">${chf('3.34')}</span>`));
  assert.ok(karte.includes(`Zusammen im Monat</span> <span class="betrag">${chf('183.34')}</span>`));
  // Die Karte kommt vor dem Hauptknopf, die Zeilen sind keine Links.
  assert.ok(html.indexOf('Posten in diesem Topf') < html.indexOf('Rechnung bezahlt erfassen'));
  assert.ok(!karte.includes('<a '));
});

test('Detailseite: Verlauf zeigt «Rechnung bezahlt · Vignette», auch im Vorlesetext von «Löschen ›»', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { html } = await seite(basis, `/toepfe/${AUTO.id}`);
  assert.ok(html.includes('<span class="posten-name">Rechnung bezahlt · Vignette</span>'));
  assert.ok(html.includes('<span class="nur-vorlesen">Rechnung bezahlt · Vignette, Dezember 2026,'));
});

test('Detailseite mit einem Posten: keine Karte, Posten im Kopf wie bisher (Kriterium 1)', async (t) => {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern({ ...AUTO, zugehoerigkeiten: [dazu('v')] });
  const basis = await starteApp(t, speicher);
  const { html } = await seite(basis, `/toepfe/${AUTO.id}`);
  assert.ok(html.includes('Posten «Autoversicherung»'));
  assert.ok(!html.includes('Posten in diesem Topf'));
});

test('«Topf bearbeiten»: alle Posten als fester Text', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await seite(basis, `/toepfe/${AUTO.id}/bearbeiten`);
  assert.equal(status, 200);
  assert.ok(html.includes('Posten: Autosteuer, Autoversicherung, Reparaturen, Vignette'));
  assert.ok(html.includes('Die Posten lassen sich nicht ändern.'));
});

test('«Bewegung löschen?» nennt den Posten der Rechnung', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { status, html } = await seite(basis, `/toepfe/${AUTO.id}/bewegungen/${VIGNETTE_BEZAHLT.id}/loeschen`);
  assert.equal(status, 200);
  assert.ok(html.includes('Rechnung bezahlt · Vignette, Dezember 2026, über'));
});

test('Rechnung bezahlt erfassen bei mehreren Posten: ruhige Meldung am Monat, nichts gespeichert (bis Teil 4b)', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const antwort = await fetch(`${basis}/toepfe/${AUTO.id}/auszahlung`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ monat: '2027-01', betrag: '40', text: '' }).toString(),
    redirect: 'manual',
  });
  assert.equal(antwort.status, 400);
  const html = await antwort.text();
  assert.ok(html.includes('In diesem Monat gehören mehrere Posten zum Topf.'));
  assert.ok(html.includes('aria-invalid="true"'));
  assert.equal((await speicher.bewegungenZuTopf(AUTO.id)).length, 1);
});
