// Tests für Spec 007, Teil 2: «Wie geplant übernehmen» auf der Seite
// «Ausgaben eintragen». Zuerst die reine Funktion wieGeplantVorschlagen
// (src/ist.js), dann Server und Seite. Heute ist der 10. Dezember 2026.
// Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { wieGeplantVorschlagen, markiertLesen, hatFesteBetraege } = require('../src/ist');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { monatsUebersicht } = require('../src/monatsansicht');

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });

// Ein Soll-Stand. Ohne weitere Angaben monatlich und fest.
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  rest: false,
  fest: true,
  ...felder,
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
const posten = (id, name, sollStaende) => ({ id, name, sollStaende });

const spaces = posten('spaces', 'Space Ferien', [stand('2026-01', 15000)]);
const hausrat = posten('hausrat', 'Hausrat', [
  stand('2026-01', 38000, { zyklus: 'jaehrlich', faelligkeitsmonat: 12, ansparen: true }),
]);
const kurse = posten('kurse', 'Kurse', [stand('2026-01', 9000, { fest: false })]);

// Zeilen der Monatsübersicht, wie die Seite sie bekommt.
function zeilen(allePosten, monat = '2026-12', ist = []) {
  return monatsUebersicht(allePosten, new Map(ist), monat).zeilen;
}

test('Monatlich fest: leeres Feld bekommt das Soll (Kriterium 2)', () => {
  const { vorschlaege, festAnzahl } = wieGeplantVorschlagen(zeilen([spaces]), {});
  assert.equal(festAnzahl, 1);
  assert.deepEqual(vorschlaege.get('spaces'), CHF(15000));
});

test('Jährlich mit Ansparen: Vorschlag ist der Monatsanteil (Kriterium 3)', () => {
  const { vorschlaege } = wieGeplantVorschlagen(zeilen([hausrat]), {});
  assert.deepEqual(vorschlaege.get('hausrat'), CHF(3167));
});

test('Ohne festen Betrag: nichts vorgeschlagen (Kriterium 1)', () => {
  const { vorschlaege, festAnzahl } = wieGeplantVorschlagen(zeilen([kurse]), {});
  assert.equal(festAnzahl, 0);
  assert.equal(vorschlaege.size, 0);
  assert.equal(hatFesteBetraege(zeilen([kurse])), false);
  assert.equal(hatFesteBetraege(zeilen([kurse, spaces])), true);
});

test('Jährlich ohne Ansparen: auch mit fest im Fälligkeitsmonat leer (Kriterium 4)', () => {
  // Der Speicher lässt das nicht zu; die Funktion prüft es trotzdem.
  const versicherung = posten('vers', 'Versicherung', [
    stand('2026-01', 120000, { zyklus: 'jaehrlich', faelligkeitsmonat: 12, ansparen: false }),
  ]);
  const z = zeilen([versicherung]);
  assert.equal(z.length, 1, 'erscheint im Fälligkeitsmonat');
  const { vorschlaege, festAnzahl } = wieGeplantVorschlagen(z, {});
  assert.equal(festAnzahl, 0);
  assert.equal(vorschlaege.size, 0);
});

test('Restposten: nie vorgeschlagen (Kriterium 5)', () => {
  const lebensmittel = posten('leb', 'Lebensmittel', [{ ...restStand('2026-01'), fest: true }]);
  const { vorschlaege, festAnzahl } = wieGeplantVorschlagen(zeilen([lebensmittel]), {});
  assert.equal(festAnzahl, 0);
  assert.equal(vorschlaege.size, 0);
});

test('Gespeichertes Ist bleibt (Kriterium 6)', () => {
  const z = zeilen([spaces], '2026-12', [['spaces', CHF(14000)]]);
  // Feld nicht geschickt: das gespeicherte Ist zählt.
  assert.equal(wieGeplantVorschlagen(z, {}).vorschlaege.size, 0);
  // Feld mit dem gespeicherten Wert geschickt: bleibt auch.
  assert.equal(wieGeplantVorschlagen(z, { spaces: '140.00' }).vorschlaege.size, 0);
});

test('Getippte Werte bleiben, auch «0» und ungültige (Kriterium 7)', () => {
  const z = zeilen([spaces, hausrat]);
  for (const text of ['0', '12', 'abc', ' 0 ']) {
    const { vorschlaege } = wieGeplantVorschlagen(z, { spaces: text, hausrat: '' });
    assert.equal(vorschlaege.has('spaces'), false, `«${text}» bleibt`);
    assert.equal(vorschlaege.has('hausrat'), true);
  }
});

test('Geschicktes leeres Feld zählt als leer, auch bei gespeichertem Ist', () => {
  // Wer das gespeicherte Ist im Feld löscht und dann den Knopf tippt, will
  // den geplanten Betrag.
  const z = zeilen([spaces], '2026-12', [['spaces', CHF(14000)]]);
  const { vorschlaege } = wieGeplantVorschlagen(z, { spaces: '   ' });
  assert.deepEqual(vorschlaege.get('spaces'), CHF(15000));
});

test('Schalter ab einem Monat aus: früher Vorschlag, später nicht (Kriterium 12)', () => {
  const miete = posten('miete', 'Miete', [
    stand('2026-01', 185000),
    stand('2027-04', 185000, { fest: false }),
  ]);
  assert.equal(wieGeplantVorschlagen(zeilen([miete], '2027-03'), {}).vorschlaege.size, 1);
  assert.equal(wieGeplantVorschlagen(zeilen([miete], '2027-04'), {}).vorschlaege.size, 0);
});

test('Zählt alle festen Posten, schlägt nur die leeren vor', () => {
  const z = zeilen([spaces, hausrat, kurse], '2026-12', [['hausrat', CHF(3167)]]);
  const { vorschlaege, festAnzahl } = wieGeplantVorschlagen(z, {});
  assert.equal(festAnzahl, 2);
  assert.deepEqual([...vorschlaege.keys()], ['spaces']);
});

test('markiertLesen: nur bekannte feste Posten, deren Feld noch das Soll enthält', () => {
  const z = zeilen([spaces, hausrat, kurse]);
  const eingabe = { spaces: '150.00', hausrat: '30', kurse: '90' };
  const markiert = markiertLesen(z, eingabe, 'spaces,hausrat,kurse,fremd');
  // hausrat wurde geändert, kurse hat keinen festen Betrag, fremd gibt es nicht.
  assert.deepEqual([...markiert], ['spaces']);
  // «150» statt «150.00» ist derselbe Betrag und behält die Marke.
  assert.deepEqual([...markiertLesen(z, { spaces: '150' }, 'spaces')], ['spaces']);
  // Ohne Feld, mit Liste oder leer: keine Marken.
  assert.equal(markiertLesen(z, eingabe, undefined).size, 0);
  assert.equal(markiertLesen(z, eingabe, ['spaces', 'hausrat']).size, 0);
  assert.equal(markiertLesen(z, eingabe, '').size, 0);
});

// ---------------------------------------------------------------------------
// Server und Seite

const HEUTE = new Date('2026-12-10T12:00:00Z');

async function starteApp(t, allePosten = [spaces, hausrat, kurse]) {
  const speicher = erstelleSpeicher();
  for (const p of allePosten) await speicher.postenSpeichern(p);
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

// Wert des Eingabefelds eines Postens im HTML.
function feldWert(html, postenId) {
  const treffer = html.match(new RegExp(`name="ist-${postenId}"[^>]*value="([^"]*)"`));
  return treffer ? treffer[1] : null;
}

const hatMarke = (html, postenId) => html.includes(`id="marke-ist-${postenId}"`);

const ADRESSE = '/monat/2026-12/ist';

test('Knopf nur, wenn ein Posten im Monat fest hat (Kriterium 11)', async (t) => {
  const mit = await starteApp(t);
  const html = await (await fetch(`${mit.baseUrl}${ADRESSE}`)).text();
  assert.match(html, /name="aktion" value="vorschlag"[^>]*>Wie geplant übernehmen</);
  // Der unsichtbare Speichern-Knopf steht vor dem neuen Knopf, damit Enter
  // weiter speichert.
  assert.ok(html.indexOf('class="standard-knopf"') < html.indexOf('value="vorschlag"'));
  assert.match(html, /class="standard-knopf" type="submit" tabindex="-1" aria-hidden="true"/);

  const ohne = await starteApp(t, [kurse]);
  const leer = await (await fetch(`${ohne.baseUrl}${ADRESSE}`)).text();
  assert.doesNotMatch(leer, /Wie geplant übernehmen/);
  assert.doesNotMatch(leer, /standard-knopf/);
});

test('Vorschlag füllt leere feste Felder, behält Getipptes, speichert nichts (Kriterien 2, 3, 7, 8, 10)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const antwort = await absenden(baseUrl, ADRESSE, {
    aktion: 'vorschlag',
    'ist-spaces': '',
    'ist-hausrat': '',
    'ist-kurse': '0',
  });
  assert.equal(antwort.status, 200);
  const html = await antwort.text();
  assert.equal(feldWert(html, 'spaces'), '150.00');
  assert.equal(feldWert(html, 'hausrat'), '31.67');
  assert.equal(feldWert(html, 'kurse'), '0');
  assert.ok(hatMarke(html, 'spaces') && hatMarke(html, 'hausrat'));
  assert.equal(hatMarke(html, 'kurse'), false);
  assert.match(html, /wie geplant · noch nicht gespeichert/);
  assert.match(html, /aria-describedby="hilfe-ist-spaces marke-ist-spaces"/);
  assert.match(html, /role="status"/);
  assert.match(html, /2 Beträge wie geplant eingesetzt\. Noch nicht gespeichert: bitte prüfen und speichern\./);
  assert.match(html, /name="vorgeschlagen" value="hausrat,spaces"/);
  for (const id of ['spaces', 'hausrat', 'kurse']) {
    assert.equal(await speicher.istFinden(id, '2026-12'), null, `${id} nicht gespeichert`);
  }
});

test('Einzahl im Hinweis, getipptes «0» bleibt bei festem Posten (Kriterien 7, 10)', async (t) => {
  const { baseUrl } = await starteApp(t);
  const html = await (
    await absenden(baseUrl, ADRESSE, { aktion: 'vorschlag', 'ist-spaces': '0', 'ist-hausrat': '' })
  ).text();
  assert.equal(feldWert(html, 'spaces'), '0');
  assert.equal(hatMarke(html, 'spaces'), false);
  assert.match(html, /1 Betrag wie geplant eingesetzt\./);
});

test('Gespeichertes Ist bleibt, nichts zu tun: passender Hinweis (Kriterien 6, 11)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  await speicher.istSetzen('spaces', '2026-12', CHF(14000));
  await speicher.istSetzen('hausrat', '2026-12', CHF(3167));
  const html = await (await absenden(baseUrl, ADRESSE, { aktion: 'vorschlag' })).text();
  assert.equal(feldWert(html, 'spaces'), '140.00');
  assert.match(html, /Alle Posten mit festem Betrag sind schon ausgefüllt\./);
  assert.equal(hatMarke(html, 'spaces'), false);
});

test('Kein Posten mit festem Betrag: Hinweis mit Link zu den Budgetposten', async (t) => {
  const { baseUrl } = await starteApp(t, [kurse]);
  const html = await (await absenden(baseUrl, ADRESSE, { aktion: 'vorschlag' })).text();
  assert.match(html, /Noch kein Posten hat einen festen Betrag\. Das stellst du beim Posten ein\./);
  assert.match(html, /<a class="link-neben" href="\/budgetposten">Zu den Budgetposten/);
});

test('Speichern nach dem Vorschlag speichert die Werte (Kriterium 9)', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const antwort = await absenden(baseUrl, ADRESSE, {
    vorgeschlagen: 'spaces,hausrat',
    'ist-spaces': '150.00',
    'ist-hausrat': '31.67',
    'ist-kurse': '',
  });
  assert.equal(antwort.status, 303);
  assert.deepEqual(await speicher.istFinden('spaces', '2026-12'), CHF(15000));
  assert.deepEqual(await speicher.istFinden('hausrat', '2026-12'), CHF(3167));
});

test('Fehler beim Speichern: Marken bleiben, wo das Soll noch steht', async (t) => {
  const { speicher, baseUrl } = await starteApp(t);
  const antwort = await absenden(baseUrl, ADRESSE, {
    vorgeschlagen: 'spaces,hausrat',
    'ist-spaces': '150.00',
    'ist-hausrat': '40',
    'ist-kurse': 'abc',
  });
  assert.equal(antwort.status, 400);
  const html = await antwort.text();
  assert.equal(hatMarke(html, 'spaces'), true);
  assert.equal(hatMarke(html, 'hausrat'), false, 'geändert, also keine Marke');
  assert.match(html, /name="vorgeschlagen" value="spaces"/);
  assert.equal(await speicher.istFinden('spaces', '2026-12'), null);
});

test('Ohne Vorschlag keine Marken und kein verstecktes Feld', async (t) => {
  const { baseUrl } = await starteApp(t);
  const html = await (await fetch(`${baseUrl}${ADRESSE}`)).text();
  assert.doesNotMatch(html, /marke-ist-/);
  assert.doesNotMatch(html, /name="vorgeschlagen"/);
  assert.doesNotMatch(html, /hinweis-karte/);
});

test('Namen in der Marke und IDs im versteckten Feld sind maskiert', async (t) => {
  const { baseUrl } = await starteApp(t, [posten('a"b', '<Space>', [stand('2026-01', 1000)])]);
  const html = await (await absenden(baseUrl, ADRESSE, { aktion: 'vorschlag' })).text();
  assert.match(html, /name="vorgeschlagen" value="a&quot;b"/);
  assert.doesNotMatch(html, /<Space>/);
});
