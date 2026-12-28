// Tests für Spec 008, Teil 3: Ein Topf mit mehreren Teil-Posten ist in der
// Monatsansicht und auf «Ausgaben eintragen» eine Zeile, mit «Wie geplant
// übernehmen» (Spec 007). Zuerst die reinen Funktionen, dann Server und
// Seiten. Heute ist der 10. Dezember 2026. Beispiel wie in der Spec
// («Auto»), alle Zahlen erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { monatsUebersicht } = require('../src/monatsansicht');
const { istEingabePruefen, wieGeplantVorschlagen, markiertLesen, hatFesteBetraege } = require('../src/ist');
const { teilPostenIds } = require('../src/toepfe');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const NBSP = ' ';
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
const jaehrlich = (id, name, rappen, faelligkeitsmonat, felder = {}) =>
  posten(id, name, stand(rappen, { zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: true, ...felder }));

// Spec 008, Beispiel: Topf «Auto» ab Dezember 2026, Soll CHF 183.34.
const VERSICHERUNG = jaehrlich('v', 'Autoversicherung', 120000, 3); // 100.00
const VIGNETTE = jaehrlich('g', 'Vignette', 4000, 1); // 3.34
const STEUER = jaehrlich('s', 'Autosteuer', 36000, 6); // 30.00
const REPARATUREN = posten('r', 'Reparaturen', stand(5000)); // 50.00
const ABO = posten('a', 'Abo', stand(2000));
const MIETE = posten('m', 'Miete', stand(150000));
// Alphabetisch, wie der Speicher sie liefert.
const ALLE = [ABO, STEUER, VERSICHERUNG, MIETE, REPARATUREN, VIGNETTE];

const dazu = (postenId, bisMonat = null) => ({ postenId, abMonat: '2026-12', bisMonat });
const auto = (zugehoerigkeiten = [dazu('v'), dazu('g'), dazu('s'), dazu('r')]) => ({
  id: 't-auto',
  name: 'Auto',
  startMonat: '2026-12',
  startbetrag: CHF(0),
  zielbetrag: null,
  startschuld: CHF(0),
  startschuldText: '',
  zugehoerigkeiten,
});

// Einträge, wie src/app.js sie baut: nur für Teil-Posten des Monats.
function eintraege(topf, monat) {
  const eintrag = { topf, zusammenfassung: { gestartet: true } };
  return new Map(teilPostenIds(topf, monat).map((id) => [id, eintrag]));
}

function uebersicht(topf, monat, { ist = [], topfIst = null, allePosten = ALLE } = {}) {
  return monatsUebersicht(allePosten, new Map(ist), monat, {
    toepfe: eintraege(topf, monat),
    istJeTopf: topfIst ? new Map([[topf.id, topfIst]]) : new Map(),
  });
}

test('Kriterien 2 und 5: eine Topf-Zeile «Auto» mit Soll, Ist und Übrig des Topfs', () => {
  const { zeilen, summe } = uebersicht(auto(), '2026-12', { topfIst: CHF(10000) });
  assert.deepEqual(
    zeilen.map((z) => z.name),
    ['Abo', 'Auto', 'Miete'],
  );
  const topf = zeilen[1];
  assert.equal(topf.art, 'topf');
  assert.equal(topf.schluessel, 'topf-t-auto');
  assert.deepEqual(topf.soll, CHF(18334));
  assert.deepEqual(topf.ist, CHF(10000));
  assert.deepEqual(topf.uebrig, CHF(8334));
  assert.equal(topf.ueberschritten, false);
  assert.equal(topf.posten, null);
  assert.equal(topf.stand, null);
  assert.deepEqual(
    topf.teile.map((z) => z.posten.name),
    ['Autosteuer', 'Autoversicherung', 'Reparaturen', 'Vignette'],
  );
  // Die Summen bleiben gleich wie mit einer Zeile pro Posten.
  const ohneTopf = monatsUebersicht(ALLE, new Map(), '2026-12');
  assert.deepEqual(summe.soll, ohneTopf.summe.soll);
  assert.deepEqual(summe.ist, CHF(10000));
  // Postenzeilen haben ihren Schlüssel und keine Teile.
  assert.equal(zeilen[0].art, 'posten');
  assert.equal(zeilen[0].schluessel, 'a');
  assert.equal(zeilen[0].teile, null);
});

test('Topf-Zeile ohne Ist und mit überschrittenem Soll', () => {
  const ohne = uebersicht(auto(), '2026-12').zeilen[1];
  assert.equal(ohne.ist, null);
  assert.deepEqual(ohne.uebrig, CHF(18334));
  assert.equal(ohne.anteil, 0);
  const drueber = uebersicht(auto(), '2026-12', { topfIst: CHF(20000) }).zeilen[1];
  assert.equal(drueber.ueberschritten, true);
  assert.equal(drueber.anteil, 1);
});

test('Topf-Zeile ganz am Ende, wenn ihr Name nach allen Posten kommt', () => {
  const topf = { ...auto(), name: 'Zweitwagen' };
  const { zeilen } = uebersicht(topf, '2026-12');
  assert.deepEqual(
    zeilen.map((z) => z.name),
    ['Abo', 'Miete', 'Zweitwagen'],
  );
});

test('Kriterium 9: herausgenommener Posten ist danach wieder eine eigene Zeile', () => {
  const topf = auto([dazu('v'), dazu('g'), dazu('s'), dazu('r', '2027-02')]);
  const februar = uebersicht(topf, '2027-02').zeilen;
  assert.equal(februar.find((z) => z.name === 'Auto').teile.length, 4);
  const maerz = uebersicht(topf, '2027-03', { ist: [['r', CHF(4500)]], topfIst: CHF(13334) }).zeilen;
  const auto3 = maerz.find((z) => z.name === 'Auto');
  assert.deepEqual(auto3.soll, CHF(13334));
  assert.equal(auto3.teile.length, 3);
  const reparaturen = maerz.find((z) => z.name === 'Reparaturen');
  assert.equal(reparaturen.art, 'posten');
  assert.deepEqual(reparaturen.ist, CHF(4500));
  assert.equal(reparaturen.topf, null);
});

test('Ein Topf, der nur noch einen Teil-Posten hat, ist wieder eine Postenzeile', () => {
  const topf = auto([dazu('v'), dazu('r', '2027-02')]);
  assert.ok(uebersicht(topf, '2027-02').zeilen.some((z) => z.art === 'topf'));
  const maerz = uebersicht(topf, '2027-03', { ist: [['v', CHF(10000)]] }).zeilen;
  assert.equal(maerz.some((z) => z.art === 'topf'), false);
  const versicherung = maerz.find((z) => z.name === 'Autoversicherung');
  assert.equal(versicherung.topf.topf.id, 't-auto');
  assert.deepEqual(versicherung.ist, CHF(10000));
});

test('Topf-Zeile nur, wenn ein Teil-Posten im Monat erscheint', () => {
  const spaeter = (id, name) => ({ id, name, sollStaende: [{ ...stand(1000), abMonat: '2027-06' }] });
  const nurSpaeter = [spaeter('x', 'Neu A'), spaeter('y', 'Neu B')];
  const topf = auto([dazu('x'), dazu('y')]);
  const { zeilen } = uebersicht(topf, '2026-12', { allePosten: nurSpaeter, topfIst: CHF(500) });
  assert.deepEqual(zeilen, []);
});

// ---------------------------------------------------------------------------
// src/ist.js mit Topf-Zeilen

const zeilenAuto = (allePosten = ALLE, monat = '2026-12') =>
  monatsUebersicht(allePosten, new Map(), monat, { toepfe: eintraege(auto(), monat) }).zeilen;
const schluesselListe = (zeilen) => zeilen.map((z) => ({ id: z.schluessel }));

test('Kriterium 4: ein Feld für den Topf, keins für die Teil-Posten', () => {
  const zeilen = zeilenAuto();
  const { werte, fehler } = istEingabePruefen(schluesselListe(zeilen), {
    'ist-topf-t-auto': '183.34',
    'ist-v': '100',
    'ist-a': '',
  });
  assert.deepEqual(fehler, {});
  assert.deepEqual([...werte.keys()].sort(), ['a', 'topf-t-auto']);
  assert.deepEqual(werte.get('topf-t-auto'), CHF(18334));
  assert.equal(werte.get('a'), null);
  const falsch = istEingabePruefen(schluesselListe(zeilen), { 'ist-topf-t-auto': 'abc' });
  assert.ok(falsch.fehler['topf-t-auto']);
  assert.equal(falsch.werte.size, 0);
});

test('Kriterium 12: alle Teil-Posten fest → Soll des Topfs vorgeschlagen', () => {
  const zeilen = zeilenAuto();
  const { vorschlaege, festAnzahl, teilweiseFest } = wieGeplantVorschlagen(zeilen, {});
  assert.deepEqual(vorschlaege.get('topf-t-auto'), CHF(18334));
  assert.equal(festAnzahl, 3); // Abo, Auto, Miete
  assert.equal(teilweiseFest, 0);
  assert.equal(hatFesteBetraege(zeilen.filter((z) => z.art === 'topf')), true);
  // Marke nur, solange das Feld genau das Soll enthält.
  assert.deepEqual([...markiertLesen(zeilen, { 'topf-t-auto': '183.34' }, 'topf-t-auto')], ['topf-t-auto']);
  assert.equal(markiertLesen(zeilen, { 'topf-t-auto': '180' }, 'topf-t-auto').size, 0);
});

test('Kriterium 12: ein Teil-Posten nicht fest → Topf-Zeile bleibt leer', () => {
  const nichtFest = posten('r', 'Reparaturen', stand(5000, { fest: false }));
  const allePosten = ALLE.map((p) => (p.id === 'r' ? nichtFest : p));
  const zeilen = zeilenAuto(allePosten);
  const topfZeilen = zeilen.filter((z) => z.art === 'topf');
  const { vorschlaege, festAnzahl, teilweiseFest } = wieGeplantVorschlagen(topfZeilen, {});
  assert.equal(vorschlaege.size, 0);
  assert.equal(festAnzahl, 0);
  assert.equal(teilweiseFest, 1);
  assert.equal(hatFesteBetraege(topfZeilen), false);
  assert.equal(markiertLesen(zeilen, { 'topf-t-auto': '183.34' }, 'topf-t-auto').size, 0);
  // Die anderen festen Posten werden weiter vorgeschlagen.
  assert.deepEqual([...wieGeplantVorschlagen(zeilen, {}).vorschlaege.keys()], ['a', 'm']);
});

// ---------------------------------------------------------------------------
// Server und Seiten

const HEUTE = new Date('2026-12-10T12:00:00Z');

async function starteApp(t, allePosten = ALLE) {
  const speicher = erstelleSpeicher();
  for (const p of allePosten) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(auto());
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

async function seite(baseUrl, pfad, status = 200) {
  const res = await fetch(`${baseUrl}${pfad}`);
  assert.equal(res.status, status, pfad);
  return res.text();
}

function absenden(baseUrl, adresse, felder) {
  return fetch(`${baseUrl}${adresse}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

// Die Zeile (li) mit diesem Namen in der Monatsansicht.
function zeile(html, name) {
  const treffer = [...html.matchAll(/<li class="posten[^"]*">[\s\S]*?<\/li>/g)].find((t) =>
    t[0].includes(`">${name}<span class="nur-vorlesen">, Ausgaben eintragen</span></a>`),
  );
  return treffer ? treffer[0] : null;
}

test('Kriterium 5: Monatsansicht zeigt eine Zeile «Auto» mit den Namen der Teil-Posten', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.topfIstSetzen('t-auto', '2026-12', CHF(10000));
  const html = await seite(baseUrl, '/monat/2026-12');
  const auto = zeile(html, 'Auto');
  assert.ok(auto, 'Zeile Auto');
  assert.match(auto, /href="\/monat\/2026-12\/ist#feld-ist-topf-t-auto"/);
  assert.match(auto, />A<\/span>/);
  assert.ok(auto.includes(`CHF${NBSP}83.34`));
  assert.ok(auto.includes(`CHF${NBSP}100.00 von CHF${NBSP}183.34`));
  assert.ok(
    auto.includes(
      '<span class="nur-vorlesen">Posten: </span><span class="neben-teil">Autosteuer</span>',
    ),
  );
  assert.match(auto, /Reparaturen<\/span>.*Vignette<\/span>/);
  assert.match(auto, /Im Topf: /);
  // Keine eigene Zeile und keine Rechnungs-Nebenzeile für die Teil-Posten.
  for (const name of ['Autosteuer', 'Autoversicherung', 'Reparaturen', 'Vignette']) {
    assert.equal(zeile(html, name), null, name);
  }
  assert.doesNotMatch(auto, /jährlich/);
  // Die Summe «Geplant» zählt das Soll des Topfs (= die Teil-Posten).
  assert.ok(html.includes(`CHF${NBSP}1&#39;703.34`));
});

test('Diesen Monat fällig: auch für die Topf-Zeile', async (t) => {
  const { baseUrl } = await starteApp(t);
  const html = await seite(baseUrl, '/monat/2027-01');
  assert.match(html, /Auto: Rechnung bezahlt erfassen/);
  assert.match(html, /href="\/toepfe\/t-auto\/auszahlung\/neu\?monat=2027-01"/);
});

test('Kriterium 4: «Ausgaben eintragen» zeigt «Auto (4 Posten)» mit Soll CHF 183.34', async (t) => {
  const { baseUrl } = await starteApp(t);
  const html = await seite(baseUrl, '/monat/2026-12/ist');
  assert.match(
    html,
    /<label class="ist-name" for="feld-ist-topf-t-auto">Auto \(4 Posten\)<span class="nur-vorlesen">, ausgegeben in CHF<\/span><\/label>/,
  );
  assert.match(html, /name="ist-topf-t-auto"/);
  assert.ok(html.includes(`<p class="hilfe" id="hilfe-ist-topf-t-auto">Geplant: CHF${NBSP}183.34</p>`));
  assert.match(html, /id="hilfe-topf-topf-t-auto"><span class="neben-teil">Im Topf: /);
  for (const id of ['v', 'g', 's', 'r']) assert.doesNotMatch(html, new RegExp(`name="ist-${id}"`));
  assert.match(html, /name="ist-a"/);
});

test('Speichern legt das Ist beim Topf ab; Fehler speichert nichts', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const fehler = await absenden(baseUrl, '/monat/2026-12/ist', { 'ist-topf-t-auto': 'abc', 'ist-a': '20' });
  assert.equal(fehler.status, 400);
  const html = await fehler.text();
  assert.match(html, /<a href="#feld-ist-topf-t-auto">Auto \(4 Posten\): /);
  assert.equal((await speicher.topfIstVerlauf('t-auto')).size, 0);
  assert.equal(await speicher.istFinden('a', '2026-12'), null);

  const gut = await absenden(baseUrl, '/monat/2026-12/ist', {
    'ist-topf-t-auto': '183.34',
    'ist-a': '20',
    // Ein Feld für einen Teil-Posten gibt es nicht; es wird ignoriert.
    'ist-v': '100',
  });
  assert.equal(gut.status, 303);
  assert.deepEqual((await speicher.topfIstVerlauf('t-auto')).get('2026-12'), CHF(18334));
  assert.deepEqual(await speicher.istFinden('a', '2026-12'), CHF(2000));
  const monat = await seite(baseUrl, '/monat/2026-12');
  assert.ok(zeile(monat, 'Auto').includes(`CHF${NBSP}183.34 von CHF${NBSP}183.34`));

  // Leeres Feld löscht das Ist des Topfs.
  await absenden(baseUrl, '/monat/2026-12/ist', { 'ist-topf-t-auto': '' });
  assert.equal((await speicher.topfIstVerlauf('t-auto')).size, 0);
});

test('Kriterium 12 auf der Seite: Vorschlag mit Marke, teilweise fest bleibt leer', async (t) => {
  const voll = await starteApp(t);
  const vorschlag = await absenden(voll.baseUrl, '/monat/2026-12/ist', {
    aktion: 'vorschlag',
    'ist-topf-t-auto': '',
  });
  assert.equal(vorschlag.status, 200);
  const html = await vorschlag.text();
  assert.match(html, /name="ist-topf-t-auto"[^>]*value="183.34"/);
  assert.match(html, /id="marke-ist-topf-t-auto"/);
  assert.match(html, /name="vorgeschlagen" value="[^"]*topf-t-auto/);

  const nichtFest = posten('r', 'Reparaturen', stand(5000, { fest: false }));
  const nurAuto = [STEUER, VERSICHERUNG, nichtFest, VIGNETTE];
  const teilweise = await starteApp(t, nurAuto);
  const leer = await (
    await absenden(teilweise.baseUrl, '/monat/2026-12/ist', { aktion: 'vorschlag', 'ist-topf-t-auto': '' })
  ).text();
  assert.match(leer, /name="ist-topf-t-auto"[^>]*value=""/);
  assert.match(leer, /Nichts eingesetzt\. Ein Topf wird nur vorgefüllt, wenn alle seine Posten einen festen Betrag haben\./);
  // Ohne andere feste Posten gibt es den Knopf gar nicht.
  const ohneKnopf = await seite(teilweise.baseUrl, '/monat/2026-12/ist');
  assert.doesNotMatch(ohneKnopf, /Wie geplant übernehmen/);
});
