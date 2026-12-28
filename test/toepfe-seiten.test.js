// Tests für die Seite «Töpfe» und das Formular «Neuer Topf» (Spec 006,
// Teil 2). Jeder Test startet die App mit einem frischen, leeren Speicher und
// dem festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const stand = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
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

async function seite(baseUrl, pfad = '/toepfe') {
  const res = await fetch(`${baseUrl}${pfad}`);
  return { res, body: await res.text() };
}

function senden(baseUrl, felder) {
  return fetch(`${baseUrl}/toepfe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

const RECHTSSCHUTZ = {
  id: 'p-rechtsschutz',
  name: 'Rechtsschutz',
  sollStaende: [stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
};
const KAUTION = { id: 'p-kaution', name: 'Kaution', sollStaende: [stand('2026-12', 1000)] };
const URLAUB = { id: 'p-urlaub', name: 'Urlaub', sollStaende: [stand('2026-12', 20000)] };
const LEBENSMITTEL = {
  id: 'p-lebensmittel',
  name: 'Lebensmittel',
  sollStaende: [
    { abMonat: '2026-12', betrag: null, zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null, rest: true },
  ],
};

// Spec 008: Ein Topf gehört ab seinem Start zu einem Posten.
const einPosten = ({ postenId, ...t }) => ({ ...t, zugehoerigkeiten: [{ postenId, abMonat: t.startMonat, bisMonat: null }] });
const topf = (id, name, postenId, felder = {}) =>
  einPosten({
    id,
    name,
    postenId,
    startMonat: '2026-12',
    startbetrag: CHF(0),
    zielbetrag: null,
    startschuld: CHF(0),
    startschuldText: '',
    ...felder,
  });

test('Leere Seite «Töpfe»: Hauptknopf, Hinweis, «Töpfe» aktiv in der Navigation', async (t) => {
  const { baseUrl } = await starteApp(t);
  const { res, body } = await seite(baseUrl);
  assert.equal(res.status, 200);
  assert.match(body, /<title>Töpfe – Fränkli<\/title>/);
  assert.match(body, /<h1>Töpfe<\/h1>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/toepfe\/neu">[\s\S]*Neuer Topf<\/a>/);
  assert.match(
    body,
    /Noch keine Töpfe. Ein Topf zeigt, wie viel in einem Space liegt und ob es bis zur nächsten Rechnung reicht./,
  );
  assert.doesNotMatch(body, /kopf-zahl/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
});

test('Navigation: «Töpfe» als dritter Eintrag auf jeder Seite', async (t) => {
  const { baseUrl } = await starteApp(t);
  for (const adresse of ['/monat/2026-12', '/budgetposten', '/toepfe', '/toepfe/neu']) {
    const { body } = await seite(baseUrl, adresse);
    const links = [...body.matchAll(/class="nav-link" href="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(links, ['/', '/budgetposten', '/toepfe'], adresse);
  }
});

test('Liste: Art, Nebeninfo nach Art, Schuld, Minus-Hinweis, Summe und interne Schulden', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  for (const p of [RECHTSSCHUTZ, KAUTION, URLAUB]) await speicher.postenSpeichern(p);
  // Kriterium 2: Rechtsschutz ohne Ist, Anlauf-Lücke
  await speicher.topfSpeichern(topf('t-r', 'Rechtsschutz', RECHTSSCHUTZ.id));
  // Kriterium 9 (im Dezember statt April): Entnahme CHF 1'200.00 → Minus
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startbetrag: CHF(100000) }));
  await speicher.bewegungSpeichern({
    id: 'b1',
    topfId: 't-k',
    monat: '2026-12',
    art: 'entnahme',
    betrag: CHF(120000),
    text: 'Waschmaschine repariert',
    schuldner: { art: 'konto', id: null, text: '' },
  });
  // Kriterium 14: Sparziel
  await speicher.topfSpeichern(
    topf('t-u', 'Urlaub', URLAUB.id, { startbetrag: CHF(80000), zielbetrag: CHF(300000) }),
  );
  await speicher.topfIstSetzen('t-u', '2026-12', CHF(20000));

  const { body } = await seite(baseUrl);
  // Kopf: Summe 0 − 200 + 1'000 = 800, interne Schulden 1'200
  assert.match(
    body,
    /<h1>Töpfe<\/h1>\s*<div class="kopf-stand">\s*<p class="kopf-zahl-titel">Stand Ende Dezember 2026<\/p>\s*<p class="kopf-zahl">CHF\u00a0800.00<\/p>\s*<p class="kopf-hinweis"><a class="kopf-link" href="\/toepfe\/schulden">Interne Schulden CHF\u00a01&#39;200.00<span aria-hidden="true">\u203a<\/span><\/a><\/p>/,
  );
  // Alphabetisch: Kaution, Rechtsschutz, Urlaub
  assert.ok(body.indexOf('>Kaution<') < body.indexOf('>Rechtsschutz<'));
  assert.ok(body.indexOf('>Rechtsschutz<') < body.indexOf('>Urlaub<'));
  // Kaution: negativer Stand rötlich, Reserve und Schuld, Minus-Hinweis
  // mit kleinem Kreis (Spec 006b, Teil 5c)
  assert.match(
    body,
    /<a class="posten-name posten-link" href="\/toepfe\/t-k">Kaution<\/a> <span class="betrag betrag-minus"><span class="nur-vorlesen">Stand: <\/span>CHF -200.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Reserve<\/span>&nbsp;· <span class="neben-teil">Schuld CHF 1&#39;200.00<\/span><\/span>\s*<span class="posten-neben zustand-zeile"><span class="zustand-kreis zustand-minus zustand-klein" aria-hidden="true">–<\/span><span>Ende Dezember 2026 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?<\/span><\/span>/,
  );
  // Rechtsschutz: Rechnung, darunter «◔ Bis März 2027 fehlen CHF 160.00»
  // als eigene Zeile mit kleinem Kreis
  assert.match(
    body,
    /<a class="posten-name posten-link" href="\/toepfe\/t-r">Rechtsschutz<\/a> <span class="betrag"><span class="nur-vorlesen">Stand: <\/span>CHF 0.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Rechnung<\/span><\/span>\s*<span class="posten-neben zustand-zeile"><span class="zustand-kreis zustand-fehlt zustand-klein" aria-hidden="true">◔<\/span><span>Bis März 2027 fehlen CHF 160.00<\/span><\/span>\s*<\/span>/,
  );
  // Urlaub: Sparziel, darunter der Fortschritt mit «gespart» wie im Chip
  assert.match(
    body,
    /<span class="posten-neben"><span class="neben-teil">Sparziel<\/span><\/span>\s*<span class="posten-neben zustand-zeile"><span class="zustand-kreis zustand-sparziel zustand-klein" aria-hidden="true">◎<\/span><span>CHF 1&#39;000.00 von CHF 3&#39;000.00 gespart \(33 %\)<\/span><\/span>/,
  );
  // Genau drei Zustände: Minus (Kaution, Reserve ohne Fälligkeit hat sonst
  // keinen), fehlt (Rechtsschutz), Sparziel (Urlaub)
  assert.equal(body.match(/zustand-klein/g).length, 3);
  // Kein Minus-Hinweis bei den anderen
  assert.equal(body.match(/wäre der Topf im Minus/g).length, 1);
});

test('Liste: «Reicht bis …» (Kriterium 3), keine Schulden im Kopf ohne Schuld', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(RECHTSSCHUTZ);
  await speicher.topfSpeichern(topf('t-r', 'Rechtsschutz', RECHTSSCHUTZ.id, { startbetrag: CHF(20000) }));
  const { body } = await seite(baseUrl);
  assert.match(
    body,
    /<span class="posten-neben zustand-zeile"><span class="zustand-kreis zustand-reicht zustand-klein" aria-hidden="true">●<\/span><span>Reicht bis März 2027<\/span><\/span>/,
  );
  assert.match(body, /<p class="kopf-zahl">CHF\u00a0200.00<\/p>/);
  assert.doesNotMatch(body, /Interne Schulden/);
  assert.doesNotMatch(body, /Schuld CHF/);
});

test('Liste: Topf, der erst später startet, ohne Stand und nicht in der Summe', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  await speicher.topfSpeichern(
    topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2027-02', startbetrag: CHF(50000) }),
  );
  const { body } = await seite(baseUrl);
  assert.match(
    body,
    /<a class="posten-name posten-link" href="\/toepfe\/t-k">Kaution<\/a><\/span>\s*<span class="posten-neben"><span class="neben-teil">Reserve<\/span>&nbsp;· <span class="neben-teil">Startet im Februar 2027<\/span><\/span>\s*<\/span>/,
  );
  // Vor dem Start kein Zustand
  assert.doesNotMatch(body, /zustand-klein/);
  assert.match(body, /<p class="kopf-zahl">CHF\u00a00.00<\/p>/);
});

test('Kriterium 18: Name mit Script wird in der Liste als Text gezeigt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  await speicher.topfSpeichern(topf('t-k', '<script>alert(1)</script>', KAUTION.id));
  const { body } = await seite(baseUrl);
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('«Neuer Topf»: Felder, Vorgaben, Hilfetexte, nur freie Posten ohne Restposten (Kriterium 15)', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  for (const p of [RECHTSSCHUTZ, KAUTION, URLAUB, LEBENSMITTEL]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id));

  const { res, body } = await seite(baseUrl, '/toepfe/neu');
  assert.equal(res.status, 200);
  assert.match(body, /<title>Neuer Topf – Fränkli<\/title>/);
  assert.match(body, /<a class="nav-link" href="\/toepfe" aria-current="page">/);
  assert.match(body, /<form class="formular" method="post" action="\/toepfe" novalidate>/);
  // Posten (Spec 008, Teil 5a): ein Häkchen je Posten ohne Topf und ohne
  // Restposten, alphabetisch, keines vorgewählt, Hilfe wird vorgelesen.
  const auswahl = /<fieldset class="feld">\s*<legend>Für welche Posten\?<\/legend>([\s\S]*?)<\/fieldset>/.exec(body)[1];
  assert.match(
    auswahl,
    /<p class="hilfe" id="hilfe-postenId">Ein Topf kann für mehrere Posten sein, zum Beispiel Vignette und Autoversicherung.<\/p>/,
  );
  const haekchen = [...auswahl.matchAll(/<label class="auswahl"><input type="checkbox" name="postenId" id="([^"]+)" value="([^"]+)" aria-describedby="hilfe-postenId"> <span>([^<]+)<\/span><\/label>/g)];
  assert.deepEqual(
    haekchen.map((m) => [m[1], m[2], m[3]]),
    [
      ['feld-postenId', 'p-rechtsschutz', 'Rechtsschutz'],
      ['feld-postenId-2', 'p-urlaub', 'Urlaub'],
    ],
  );
  assert.doesNotMatch(auswahl, /checked|Kaution|Lebensmittel/);
  // Startmonat: Vorgabe aktueller Monat
  assert.match(body, /<select id="feld-startMonat" name="startMonat">[\s\S]*?<option value="2026-12" selected>Dezember 2026<\/option>/);
  // Hilfetexte und Schuld-Block
  assert.match(body, /aria-describedby="hilfe-startbetrag">\s*<p class="hilfe" id="hilfe-startbetrag">Was heute schon im Space liegt.<\/p>/);
  assert.match(body, /<label for="feld-zielbetrag">Zielbetrag in CHF \(optional\)<\/label>/);
  assert.match(body, /Nur für ein Sparziel, zum Beispiel Urlaub. Sonst leer lassen./);
  assert.match(body, /<fieldset class="feld feld-gruppe">\s*<legend>Schon offene interne Schuld \(optional\)<\/legend>/);
  assert.match(body, /Hast du früher schon Geld aus diesem Space für etwas anderes genommen\? Dann hier eintragen./);
  assert.match(body, /name="startschuld" inputmode="decimal" autocomplete="off" value="0.00" aria-describedby="hilfe-schuld"/);
  assert.match(body, /<label for="feld-startschuldText">Wofür\?<\/label>/);
  assert.match(body, /Nötig, wenn oben ein Betrag steht./);
  assert.match(body, /<button class="knopf knopf-haupt" type="submit">Speichern<\/button>\s*<a class="link-zurueck" href="\/toepfe">Abbrechen<\/a>/);
});

test('«Neuer Topf» ohne freien Posten: Hinweis und «Neuer Budgetposten» statt Formular', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(LEBENSMITTEL);
  const { res, body } = await seite(baseUrl, '/toepfe/neu');
  assert.equal(res.status, 200);
  assert.match(
    body,
    /Alle Budgetposten haben schon einen Topf, oder es gibt noch keine. Ein Topf gehört immer zu mindestens einem Budgetposten./,
  );
  assert.match(body, /<a class="knopf knopf-haupt" href="\/budgetposten\/neu">[\s\S]*Neuer Budgetposten<\/a>/);
  assert.doesNotMatch(body, /<form/);

  // Auch ein POST speichert dann nichts.
  const antwort = await senden(baseUrl, { name: 'Essen', postenId: LEBENSMITTEL.id, startMonat: '2026-12', startbetrag: '0' });
  assert.equal(antwort.status, 400);
  const antwortText = await antwort.text();
  assert.match(antwortText, /<title>Neuer Topf – Fränkli<\/title>/);
  assert.doesNotMatch(antwortText, /Fehler:/);
  assert.deepEqual(await speicher.toepfeAlle(), []);
});

test('«Neuer Topf» speichern: Werte übernommen, zurück zur Liste', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(URLAUB);
  const antwort = await senden(baseUrl, {
    name: ' Urlaub ',
    postenId: URLAUB.id,
    startMonat: '2026-12',
    startbetrag: "800",
    zielbetrag: "3'000",
    startschuld: '0.00',
    startschuldText: '',
  });
  assert.equal(antwort.status, 303);
  assert.equal(antwort.headers.get('location'), '/toepfe');
  const [gespeichert] = await speicher.toepfeAlle();
  assert.equal(gespeichert.name, 'Urlaub');
  assert.deepEqual(gespeichert.zugehoerigkeiten, [{ postenId: URLAUB.id, abMonat: '2026-12', bisMonat: null }]);
  assert.deepEqual(gespeichert.startbetrag, CHF(80000));
  assert.deepEqual(gespeichert.zielbetrag, CHF(300000));
  assert.deepEqual(gespeichert.startschuld, CHF(0));

  const { body } = await seite(baseUrl);
  assert.match(body, /CHF\u00a0800.00 von CHF\u00a03&#39;000.00 gespart \(26 %\)/);
});

test('Kriterium 13: schon offene Schuld mit Begründung, ohne Begründung Meldung am Feld', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  const felder = { name: 'Rücklagen', postenId: KAUTION.id, startMonat: '2026-12', startbetrag: '500', startschuld: '300', startschuldner: 'konto' };

  const fehler = await senden(baseUrl, { ...felder, startschuldText: '' });
  assert.equal(fehler.status, 400);
  const body = await fehler.text();
  assert.match(body, /<title>Fehler: Neuer Topf – Fränkli<\/title>/);
  assert.match(body, /<a href="#feld-startschuldText">Wofür: Bitte eintragen, wofür das Geld genommen wurde.<\/a>/);
  assert.match(body, /id="feld-startschuldText"[^>]*aria-invalid="true" aria-describedby="fehler-startschuldText hilfe-startschuldText"/);
  // Eingaben bleiben erhalten
  assert.match(body, /name="name" maxlength="30" autocomplete="off" value="Rücklagen"/);
  assert.match(body, /value="p-kaution" checked aria-describedby="hilfe-postenId"> <span>Kaution<\/span>/);
  assert.deepEqual(await speicher.toepfeAlle(), []);

  const ok = await senden(baseUrl, { ...felder, startschuldText: 'Möbel vorgestreckt' });
  assert.equal(ok.status, 303);
  const [gespeichert] = await speicher.toepfeAlle();
  assert.deepEqual(gespeichert.startschuld, CHF(30000));
  assert.equal(gespeichert.startschuldText, 'Möbel vorgestreckt');
  assert.deepEqual(gespeichert.startschuldner, { art: 'konto', id: null, text: '' });
  const liste = (await seite(baseUrl)).body;
  assert.match(liste, /Interne Schulden CHF\u00a0300.00/);
  assert.match(liste, /<span class="neben-teil">Schuld CHF\u00a0300.00<\/span>/);
});

test('Spec 006b, Kriterium 13: schon offene Schuld ohne Schuldner → Meldung, Auswahl mit allen Töpfen', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  await speicher.postenSpeichern(URLAUB);
  await speicher.topfSpeichern(topf('t-u', 'Urlaub <i>', URLAUB.id));
  await speicher.personSpeichern({ id: 'pe-alex', name: 'Alex', beitragsStaende: [stand('2026-01', 100)] });

  // Leeres Formular: die Auswahl mit allen Töpfen, Personen und «Weitere».
  const leer = (await seite(baseUrl, '/toepfe/neu')).body;
  assert.match(leer, /<label for="feld-startschuldner">Wer schuldet es zurück\?<\/label>/);
  assert.match(leer, /<optgroup label="Töpfe">\s*<option value="topf:t-u">Urlaub &lt;i&gt;<\/option>/);
  assert.match(leer, /<option value="person:pe-alex">Privat Alex<\/option>/);
  assert.match(leer, /<p class="hilfe" id="hilfe-startschuldner">Nötig, wenn oben ein Betrag steht.<\/p>/);
  assert.match(leer, /<input type="text" id="feld-startschuldnerText" name="startschuldnerText" maxlength="50"/);
  // Reihenfolge im Fieldset: Betrag, Wer, Sonstiges, Wofür.
  assert.match(leer, /id="feld-startschuld"[^]*id="feld-startschuldner"[^]*id="feld-startschuldnerText"[^]*id="feld-startschuldText"/);

  const felder = {
    name: 'Rücklagen',
    postenId: KAUTION.id,
    startMonat: '2026-12',
    startbetrag: '500',
    startschuld: '300',
    startschuldText: 'Bremsen',
  };
  const ohne = await senden(baseUrl, { ...felder, startschuldner: '' });
  assert.equal(ohne.status, 400);
  const body = await ohne.text();
  assert.match(body, /<a href="#feld-startschuldner">Wer schuldet es zurück: Bitte wählen, wer es zurückschuldet.<\/a>/);
  assert.match(body, /id="feld-startschuldner" name="startschuldner" aria-invalid="true" aria-describedby="fehler-startschuldner hilfe-startschuldner"/);
  assert.match(body, /<p class="feld-fehler" id="fehler-startschuldner">Bitte wählen, wer es zurückschuldet.<\/p>/);

  // «Sonstiges» ohne Text: Meldung am Textfeld, die Auswahl bleibt.
  const sonstiges = await senden(baseUrl, { ...felder, startschuldner: 'sonstiges', startschuldnerText: 'ab' });
  assert.equal(sonstiges.status, 400);
  const body2 = await sonstiges.text();
  assert.match(body2, /<a href="#feld-startschuldnerText">Bei «Sonstiges»: wer: Bitte mindestens 3 Zeichen eingeben.<\/a>/);
  assert.match(body2, /<option value="sonstiges" selected>Sonstiges<\/option>/);
  assert.match(body2, /name="startschuldnerText"[^>]*value="ab"/);
  assert.deepEqual((await speicher.toepfeAlle()).length, 1);

  // Ein anderer Topf als Schuldner.
  const ok = await senden(baseUrl, { ...felder, startschuldner: 'topf:t-u' });
  assert.equal(ok.status, 303);
  const neu = (await speicher.toepfeAlle()).find((x) => x.name === 'Rücklagen');
  assert.deepEqual(neu.startschuldner, { art: 'topf', id: 't-u', text: '' });
});

test('«Neuer Topf» mit Fehlern: Fehlerbox in Feldreihenfolge, nichts gespeichert, Werte escaped', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  await speicher.postenSpeichern(URLAUB);
  await speicher.topfSpeichern(topf('t-u', 'Urlaub', URLAUB.id));
  const antwort = await senden(baseUrl, {
    name: 'urlaub',
    postenId: URLAUB.id, // hat schon einen Topf
    startMonat: '2026-13',
    startbetrag: 'abc',
    zielbetrag: '0',
    startschuld: '-5',
    startschuldText: '"><b>x</b>',
  });
  assert.equal(antwort.status, 400);
  const body = await antwort.text();
  const ziele = [...body.matchAll(/<li><a href="#([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(ziele, [
    'feld-name',
    'feld-postenId',
    'feld-startMonat',
    'feld-startbetrag',
    'feld-zielbetrag',
    'feld-startschuld',
  ]);
  assert.match(body, /Bitte einen anderen Namen wählen: «Urlaub» gibt es schon./);
  // Urlaub hat schon einen Topf: Meldung am Feld, Kaution bleibt angeboten,
  // kein Häkchen gesetzt.
  assert.match(
    body,
    /<p class="feld-fehler" id="fehler-postenId">Ein gewählter Posten lässt sich nicht nehmen: Er hat schon einen Topf oder bekommt den Rest. Bitte die Auswahl prüfen.<\/p>/,
  );
  assert.match(body, /<a href="#feld-postenId">Für welche Posten: Ein gewählter Posten/);
  assert.match(body, /id="feld-postenId" value="p-kaution" aria-invalid="true" aria-describedby="fehler-postenId hilfe-postenId">/);
  assert.doesNotMatch(body, /checked/);
  assert.doesNotMatch(body, /<b>x<\/b>/);
  assert.match(body, /value="&quot;&gt;&lt;b&gt;x&lt;\/b&gt;"/);
  assert.equal((await speicher.toepfeAlle()).length, 1);
});

test('Sicherheits-Header und zu grosse Formulare auf den Seiten der Töpfe', async (t) => {
  const { baseUrl } = await starteApp(t);
  for (const adresse of ['/toepfe', '/toepfe/neu']) {
    const res = await fetch(`${baseUrl}${adresse}`);
    assert.match(res.headers.get('content-security-policy'), /form-action 'self'/, adresse);
  }
  const gross = await senden(baseUrl, { name: 'x'.repeat(20000) });
  assert.equal(gross.status, 413);
});
