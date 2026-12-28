// Tests für Spec 008, Teil 4c: Budgetposten-Seiten für Teil-Posten.
// «Im Topf Auto» in der Postenliste, Löschen eines Teil-Postens
// (Kriterium 11), «fällig im …» ohne schon bezahlte Rechnungen.
// Heute ist der 10. Dezember 2026. Beispiel wie in der Spec («Auto»), alle
// Zahlen erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { naechsteUnbezahlteFaelligkeit, postenLoeschFolgen, rechnungsAuswahl, topfTeile } = require('../src/toepfe');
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
  fest: false,
  ...felder,
});
const posten = (id, name, s) => ({ id, name, sollStaende: [s] });
const jaehrlich = (id, name, rappen, faelligkeitsmonat, felder = {}) =>
  posten(id, name, stand(rappen, { zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true, ...felder }));

const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3);
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1);
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6);
const REPARATUREN = posten('r', 'Reparaturen', stand(5000));
const MIETE = posten('m', 'Miete', stand(150000));
const KINO = posten('k', 'Kino', stand(3000));
const ALLE = [STEUER, VERSICHERUNG, KINO, MIETE, REPARATUREN, VIGNETTE];

const dazu = (postenId, abMonat = '2026-12', bisMonat = null) => ({ postenId, abMonat, bisMonat });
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
const AUTO = topf('t-auto', 'Auto', [dazu('v'), dazu('g'), dazu('s'), dazu('r')]);
// Ein Topf mit einem Posten.
const WOHNEN = topf('t-wohnen', 'Wohnen', [dazu('m')]);

const auszahlung = (id, monat, postenId, topfId = AUTO.id) => ({
  id,
  topfId,
  monat,
  art: 'auszahlung',
  betrag: CHF(4000),
  text: '',
  schuldner: null,
  postenId,
});
// Die Vignette 2027 ist schon im Dezember bezahlt (früh bezahlt).
const VIGNETTE_BEZAHLT = auszahlung('b-vignette', '2026-12', 'g');

// --- Regel: naechsteUnbezahlteFaelligkeit ---

test('naechsteUnbezahlteFaelligkeit: ohne Topf nach Kalender', () => {
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, [], '2026-12'), '2027-01');
  assert.equal(naechsteUnbezahlteFaelligkeit(REPARATUREN, [], '2026-12'), null);
});

test('naechsteUnbezahlteFaelligkeit: früh bezahlte Rechnung wird übersprungen', () => {
  const toepfe = [{ topf: AUTO, bewegungen: [VIGNETTE_BEZAHLT] }];
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, toepfe, '2026-12'), '2028-01');
  // Andere Posten im selben Topf: unverändert.
  assert.equal(naechsteUnbezahlteFaelligkeit(VERSICHERUNG, toepfe, '2026-12'), '2027-03');
  // Ohne Bewegungen gilt der Kalender.
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, [{ topf: AUTO, bewegungen: [] }], '2026-12'), '2027-01');
});

test('naechsteUnbezahlteFaelligkeit: im Fälligkeitsmonat bezahlt → nächstes Jahr', () => {
  const toepfe = [{ topf: AUTO, bewegungen: [auszahlung('b1', '2027-01', 'g')] }];
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, toepfe, '2027-01'), '2028-01');
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, toepfe, '2026-12'), '2028-01');
});

test('naechsteUnbezahlteFaelligkeit: gehört der Posten dann nicht mehr zum Topf, gilt der Kalender', () => {
  const kurz = topf('t-kurz', 'Kurz', [dazu('v'), dazu('g', '2026-12', '2027-06')]);
  const toepfe = [{ topf: kurz, bewegungen: [auszahlung('b1', '2027-01', 'g', kurz.id)] }];
  // Januar 2027 bezahlt; im Januar 2028 gehört die Vignette nicht mehr dazu.
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, toepfe, '2026-12'), '2028-01');
  const ohneZahlung = [{ topf: topf('t-x', 'X', [dazu('v'), dazu('g', '2026-12', '2026-12')]), bewegungen: [] }];
  assert.equal(naechsteUnbezahlteFaelligkeit(VIGNETTE, ohneZahlung, '2026-12'), '2027-01');
});

// --- Regel: postenLoeschFolgen ---

test('postenLoeschFolgen: letzter Posten → Topf geht mit', () => {
  assert.deepEqual(postenLoeschFolgen(WOHNEN, 'm', []), { topfBleibt: false, rechnungen: 0, luecke: null });
});

test('postenLoeschFolgen: Teil-Posten ohne Rechnung → Topf bleibt, keine Sperre', () => {
  assert.deepEqual(postenLoeschFolgen(AUTO, 'r', [VIGNETTE_BEZAHLT]), { topfBleibt: true, rechnungen: 0, luecke: null });
});

test('postenLoeschFolgen: zählt die Rechnungen des Postens (nur Auszahlungen dieses Topfs)', () => {
  const bewegungen = [
    VIGNETTE_BEZAHLT,
    auszahlung('b2', '2027-12', 'g'),
    auszahlung('b3', '2027-03', 'v'),
    { ...auszahlung('b4', '2026-12', 'g'), topfId: 'anderer' },
    { ...auszahlung('b5', '2026-12', null), art: 'entnahme' },
  ];
  assert.equal(postenLoeschFolgen(AUTO, 'g', bewegungen).rechnungen, 2);
});

test('postenLoeschFolgen: Monat ohne Posten danach', () => {
  const t = topf('t', 'T', [dazu('a'), dazu('b', '2027-02')]);
  assert.equal(postenLoeschFolgen(t, 'a', []).luecke, '2026-12');
  assert.equal(postenLoeschFolgen(t, 'b', []).luecke, null);
});

// --- Randfall «ohne Fälligkeit» (aus Teil 4b) ---

test('Jährlicher Posten mit späterem Start zählt als Rechnung, nicht «ohne Fälligkeit»', () => {
  const garage = jaehrlich('p', 'Garage', 24000, 5, { abMonat: '2027-03' });
  const t = topf('t-auto2', 'Auto', [dazu('v'), dazu('p')]);
  const daten = { topf: t, postenListe: [VERSICHERUNG, garage], bewegungen: [] };
  const eintrag = rechnungsAuswahl(daten, '2026-12').find((e) => e.posten.id === 'p');
  assert.deepEqual([eintrag.rechnung, eintrag.faellig], [true, '2027-05']);
  const teil = topfTeile(daten, '2026-12').teile.find((e) => e.posten.id === 'p');
  assert.deepEqual([teil.rechnung, teil.faellig], [true, '2027-05']);
  // Ein monatlicher Posten bleibt «ohne Fälligkeit».
  const r = rechnungsAuswahl({ ...daten, topf: AUTO, postenListe: ALLE }, '2026-12').find((e) => e.posten.id === 'r');
  assert.equal(r.rechnung, false);
});

// --- Seiten ---

async function speicherMitAuto() {
  const speicher = erstelleSpeicher();
  for (const p of ALLE) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(AUTO);
  await speicher.topfSpeichern(WOHNEN);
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

async function holen(basis, pfad) {
  const antwort = await fetch(`${basis}${pfad}`);
  return { status: antwort.status, html: await antwort.text() };
}

async function senden(basis, pfad) {
  const antwort = await fetch(`${basis}${pfad}`, { method: 'POST', redirect: 'manual' });
  return { status: antwort.status, html: await antwort.text(), ort: antwort.headers.get('location') };
}

// Die Zeile eines Postens in der Postenliste.
function zeileVon(html, name) {
  const zeile = html.split('<li class="posten">').find((teil) => teil.includes(`>${name}</a>`));
  assert.ok(zeile, name);
  return zeile.split('</li>')[0];
}

test('Postenliste: «Im Topf …» bei Teil-Posten, auch bei einem Topf mit einem Posten', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { html } = await holen(basis, '/budgetposten');
  for (const name of ['Autosteuer', 'Autoversicherung', 'Reparaturen', 'Vignette']) {
    assert.ok(zeileVon(html, name).includes('<span class="posten-neben">Im Topf Auto</span>'), name);
  }
  assert.ok(zeileVon(html, 'Miete').includes('<span class="posten-neben">Im Topf Wohnen</span>'));
  assert.equal(zeileVon(html, 'Kino').includes('Im Topf'), false);
  // Direkt unter der Rhythmus-Zeile.
  const vignette = zeileVon(html, 'Vignette');
  assert.ok(vignette.indexOf('fällig im') < vignette.indexOf('Im Topf Auto'));
});

test('Postenliste: Vignette zeigt die nächste offene Fälligkeit (Januar 2028)', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { html } = await holen(basis, '/budgetposten');
  assert.ok(zeileVon(html, 'Vignette').includes('fällig im Januar 2028'));
  assert.ok(zeileVon(html, 'Autoversicherung').includes('fällig im März 2027'));
});

test('Postenliste: Topfname wird escaped', async (t) => {
  const speicher = await speicherMitAuto();
  await speicher.topfSpeichern({ ...WOHNEN, name: '<b>Wohnen</b>' });
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten');
  assert.ok(html.includes('Im Topf &lt;b&gt;Wohnen&lt;/b&gt;'));
  assert.equal(html.includes('<b>Wohnen</b>'), false);
});

test('Monatsansicht: im Fälligkeitsmonat einer bezahlten Rechnung steht die nächste Fälligkeit', async (t) => {
  const speicher = erstelleSpeicher();
  const haftpflicht = jaehrlich('h', 'Haftpflicht', 24000, 3);
  await speicher.postenSpeichern(haftpflicht);
  const haft = topf('t-haft', 'Haftpflicht', [dazu('h')]);
  await speicher.topfSpeichern(haft);
  await speicher.bewegungSpeichern({ ...auszahlung('b1', '2027-03', 'h', haft.id), betrag: CHF(24000) });
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/monat/2027-03');
  assert.ok(html.includes('fällig im März 2028'));
  assert.ok(html.includes(' März 2027 bezahlt'));
  assert.equal(html.includes('Rechnung diesen Monat fällig'), false);
  // Ohne Zahlung wie bisher.
  const { html: februar } = await holen(basis, '/monat/2027-02');
  assert.ok(februar.includes('fällig im März 2028'));
});

test('Löschen: Teil-Posten ohne Rechnung, der Topf bleibt (Kriterium 11)', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const { status, html } = await holen(basis, '/budgetposten/r/loeschen');
  assert.equal(status, 200);
  assert.ok(html.includes('«Reparaturen» wird gelöscht'));
  assert.ok(
    html.includes(
      'Der Topf «Auto» bleibt mit seinem Stand und seinen Bewegungen. Sein Soll ist danach ohne Reparaturen, auch in früheren Monaten.',
    ),
  );
  assert.equal(html.includes('Auch der Topf'), false);
  assert.ok(html.includes('Ja, Posten löschen'));

  const antwort = await senden(basis, '/budgetposten/r/loeschen');
  assert.equal(antwort.status, 303);
  assert.equal(await speicher.postenFinden('r'), null);
  const auto = await speicher.topfFinden(AUTO.id);
  assert.deepEqual(
    auto.zugehoerigkeiten.map((z) => z.postenId),
    ['v', 'g', 's'],
  );
  assert.equal((await speicher.bewegungenZuTopf(AUTO.id)).length, 1);
});

test('Löschen: Teil-Posten mit erfasster Rechnung gesperrt, mit Weg zum Topf (Kriterium 11)', async (t) => {
  const speicher = await speicherMitAuto();
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten/g/loeschen');
  assert.ok(html.includes('«Vignette» lässt sich noch nicht löschen.'));
  assert.ok(html.includes('Im Topf «Auto» ist eine bezahlte Rechnung für Vignette erfasst.'));
  assert.ok(html.includes('Zuerst diese Rechnung im Verlauf des Topfs löschen.'));
  assert.ok(html.includes(`<a class="knopf knopf-haupt" href="/toepfe/${AUTO.id}?verlauf=alle">Topf Auto ansehen</a>`));
  assert.ok(html.includes('Zurück zum Posten'));
  assert.equal(html.includes('Ja, Posten löschen'), false);

  const antwort = await senden(basis, '/budgetposten/g/loeschen');
  assert.equal(antwort.status, 409);
  assert.ok(antwort.html.includes('lässt sich noch nicht löschen'));
  assert.equal((await speicher.postenFinden('g')).name, 'Vignette');
});

test('Löschen: bei mehreren Rechnungen steht die Anzahl', async (t) => {
  const speicher = await speicherMitAuto();
  await speicher.bewegungSpeichern(auszahlung('b2', '2027-12', 'g'));
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten/g/loeschen');
  assert.ok(html.includes('Im Topf «Auto» sind 2 bezahlte Rechnungen für Vignette erfasst.'));
  assert.ok(html.includes('Zuerst diese Rechnungen im Verlauf des Topfs löschen.'));
});

test('Löschen: Topf hätte einen Monat ohne Posten → 409 mit Meldung, kein Serverfehler', async (t) => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(VIGNETTE);
  await speicher.postenSpeichern(REPARATUREN);
  await speicher.topfSpeichern(topf('t-l', 'Auto', [dazu('g'), dazu('r', '2027-02')]));
  const basis = await starteApp(t, speicher);
  const { html } = await holen(basis, '/budgetposten/g/loeschen');
  assert.ok(html.includes('Ohne Vignette hätte der Topf «Auto» im Dezember 2026 keinen Posten.'));
  assert.ok(html.includes('Zuerst einen anderen Posten ab Dezember 2026 zum Topf «Auto» nehmen.'));
  // Die Lücke liegt ab heute: Der Knopf führt zum Formular (Spec 008, Teil 5b).
  assert.ok(html.includes('href="/toepfe/t-l/posten">Posten im Topf Auto ändern</a>'));
  const antwort = await senden(basis, '/budgetposten/g/loeschen');
  assert.equal(antwort.status, 409);
  assert.equal((await speicher.postenFinden('g')).name, 'Vignette');
});

test('Löschen: Schulden des Topfs sperren nur den letzten Posten', async (t) => {
  const speicher = await speicherMitAuto();
  const schuld = {
    id: 'b-schuld',
    topfId: AUTO.id,
    monat: '2026-12',
    art: 'entnahme',
    betrag: CHF(5000),
    text: 'Ausgeliehen',
    schuldner: { art: 'konto', id: null, text: '' },
  };
  await speicher.bewegungSpeichern(schuld);
  await speicher.bewegungSpeichern({ ...schuld, id: 'b-schuld-w', topfId: WOHNEN.id });
  const basis = await starteApp(t, speicher);
  // Auto bleibt mit seiner Schuld: Reparaturen lässt sich löschen.
  assert.equal((await senden(basis, '/budgetposten/r/loeschen')).status, 303);
  assert.ok(await speicher.topfFinden(AUTO.id));
  // Wohnen würde mitgelöscht: wie bisher gesperrt.
  const { status, html } = await senden(basis, '/budgetposten/m/loeschen');
  assert.equal(status, 409);
  assert.ok(html.includes('Zuerst die offenen Schulden zurückzahlen oder löschen.'));
  assert.ok(html.includes('Interne Schulden ansehen'));
});

test('Löschen: letzter Posten eines Topfs wie bisher mit Topf', async (t) => {
  const basis = await starteApp(t, await speicherMitAuto());
  const { html } = await holen(basis, '/budgetposten/m/loeschen');
  assert.ok(html.includes('Auch der Topf «Wohnen» und alle seine Bewegungen werden gelöscht.'));
  const ohne = await holen(basis, '/budgetposten/k/loeschen');
  assert.equal(ohne.html.includes('Topf'), false);
});
