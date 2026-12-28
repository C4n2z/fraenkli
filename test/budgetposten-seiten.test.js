// Tests für die Seiten der Budgetposten (Spec 002, Teil A2b):
// Liste, Formular «Neuer Budgetposten», Speichern und Fehler im Formular.
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { erscheintIn, monatsSoll } = require('../src/budgetposten');

const HEUTE = new Date('2026-12-10T12:00:00Z');

// Startet die App auf einem freien Port und räumt am Testende auf.
async function starteApp(t) {
  const speicher = erstelleSpeicher();
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

// Schickt das Formular «Neuer Budgetposten» ab, ohne Umleitungen zu folgen.
function absenden(baseUrl, felder) {
  return fetch(`${baseUrl}/budgetposten`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

const MIETE = { name: 'Miete', betrag: "1'500.00", zyklus: 'monatlich', abMonat: '2026-12' };

test('Leere Liste: Hauptknopf «Neuer Budgetposten», Hinweis und aktive Navigation', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/budgetposten`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<h1>Budgetposten<\/h1>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/budgetposten\/neu">[\s\S]*Neuer Budgetposten<\/a>/);
  assert.match(body, /Noch keine Budgetposten/);
  assert.match(body, /<a class="nav-link" href="\/budgetposten" aria-current="page">/);
  assert.match(body, /<a class="logo" href="\/" aria-label="Fränkli">/); // Kriterium 15
});

test('Formular «Neuer Budgetposten» hat beschriftete Felder und sinnvolle Vorgaben', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/budgetposten/neu`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<form class="formular" method="post" action="\/budgetposten"/);
  assert.match(body, /<label for="feld-name">Name<\/label>/);
  assert.match(body, /<label for="feld-betrag">Betrag in CHF<\/label>/);
  assert.match(body, /id="hilfe-betrag">Bei monatlich: Betrag pro Monat. Sonst: Betrag pro Rechnung, z. B. 1'250.50.<\/p>/);
  assert.match(body, /<legend>Wie oft\?<\/legend>/);
  // Spec 004: vier Rhythmen in Alltagssprache, «Wie oft?» vor dem Betrag
  for (const [wert, text] of [
    ['monatlich', 'Monatlich'],
    ['quartal', 'Alle 3 Monate'],
    ['halbjahr', 'Alle 6 Monate'],
    ['jaehrlich', 'Jährlich'],
  ]) {
    assert.match(body, new RegExp(`id="zyklus-${wert}" value="${wert}"[^>]*> ${text}</label>`), wert);
  }
  assert.ok(body.indexOf('<legend>Wie oft?</legend>') < body.indexOf('for="feld-betrag"'));
  // Felder, die nur für andere Rhythmen gelten, sind als solche beschriftet
  assert.match(
    body,
    /<fieldset class="feld feld-rhythmus">\s*<legend>Nur wenn die Rechnung nicht jeden Monat kommt<\/legend>[\s\S]*<label for="feld-faelligkeitsmonat">Fällig im<\/label>[\s\S]*id="feld-ansparen"[\s\S]*<\/fieldset>/,
  );
  // Monatlich ansparen ist bei einem neuen Posten an (Entscheid von Can)
  assert.match(body, /<input type="checkbox" name="ansparen" id="feld-ansparen" value="ja" checked aria-describedby="hilfe-ansparen"> Monatlich ansparen<\/label>/);
  assert.match(body, /id="hilfe-ansparen">Fränkli verteilt den Betrag auf die Monate. Passend zu einem Dauerauftrag in einen Space.<\/p>/);
  assert.match(body, /<label for="feld-abMonat">Gilt ab<\/label>/);
  // Vorgaben: monatlich, gilt ab dem aktuellen Monat
  assert.match(body, /id="zyklus-monatlich" value="monatlich" checked/);
  assert.match(body, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  // 12 Monate zurück bis 24 voraus
  assert.match(body, /<option value="2025-12">Dezember 2025<\/option>/);
  assert.match(body, /<option value="2028-12">Dezember 2028<\/option>/);
  assert.doesNotMatch(body, /value="2025-11"|value="2029-01"/);
  assert.match(body, /<title>Neuer Budgetposten – Fränkli<\/title>/);
  assert.doesNotMatch(body, /fehlerbox/);
});

test('Kriterium 1: «Miete» monatlich ab Dezember 2026 wird gespeichert und angezeigt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, MIETE);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/budgetposten');

  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  // Leerzeichen zwischen Name und Betrag, damit beides nie zusammenklebt.
  assert.match(
    body,
    /<a class="posten-name posten-link" href="\/budgetposten\/[0-9a-f-]+\/bearbeiten">Miete<\/a> <span class="betrag">CHF\u00a01&#39;500.00<\/span>/,
  );
  assert.match(body, /<span class="posten-neben"><span class="neben-teil">Monatlich<\/span><\/span>/);
  assert.match(body, /<p class="kopf-nebeninfo">1 Posten<\/p>/);

  const [miete] = await speicher.postenAlle();
  assert.equal(erscheintIn(miete, '2026-11'), false);
  assert.equal(erscheintIn(miete, '2026-12'), true);
  assert.equal(erscheintIn(miete, '2027-07'), true);
});

test('Kriterium 2: «Versicherung» jährlich im März ab Januar 2027', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, {
    name: 'Versicherung',
    betrag: '600',
    zyklus: 'jaehrlich',
    faelligkeitsmonat: '3',
    abMonat: '2027-01',
  });
  assert.equal(res.status, 303);

  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(body, /<span class="betrag">CHF\u00a0600.00<\/span>/);
  // Ohne Schalter «ansparen» geschickt: ohne Ansparen
  assert.match(body, /Jährlich<\/span> · <span class="neben-teil">ohne Ansparen<\/span> · <span class="neben-teil">fällig im März 2027/);
  assert.match(body, /Startet im Januar 2027/);

  const [versicherung] = await speicher.postenAlle();
  assert.equal(erscheintIn(versicherung, '2026-03'), false);
  assert.equal(erscheintIn(versicherung, '2027-03'), true);
  assert.equal(erscheintIn(versicherung, '2027-04'), false);
  assert.equal(erscheintIn(versicherung, '2028-03'), true);
});

test('Kriterium 3: gleicher Name in anderer Schreibweise wird abgelehnt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await absenden(baseUrl, MIETE);
  const res = await absenden(baseUrl, { ...MIETE, name: '  MIETE ' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /<title>Fehler: Neuer Budgetposten – Fränkli<\/title>/);
  assert.match(body, /<p class="feld-fehler" id="fehler-name">Bitte einen anderen Namen wählen: «Miete» gibt es schon.<\/p>/);
  assert.match(body, /id="feld-name"[^>]*value="  MIETE "[^>]*aria-invalid="true" aria-describedby="fehler-name"/);
  assert.match(body, /<a href="#feld-name">Name: /);
  assert.equal((await speicher.postenAlle()).length, 1);
});

test('Kriterium 4: ungültige Beträge werden am Feld abgelehnt, Eingaben bleiben', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  for (const betrag of ['abc', '0', '-5', '12.345', '1000000.01']) {
    const res = await absenden(baseUrl, {
      name: 'Lebensmittel',
      betrag,
      zyklus: 'jaehrlich',
      faelligkeitsmonat: '5',
      abMonat: '2027-02',
    });
    assert.equal(res.status, 400, betrag);
    const body = await res.text();
    assert.match(body, /<p class="feld-fehler" id="fehler-betrag">Bitte /, betrag);
    assert.match(
      body,
      new RegExp(`id="feld-betrag"[^>]*value="${betrag.replace('.', '\\.')}"[^>]*aria-invalid="true" aria-describedby="fehler-betrag hilfe-betrag"`),
      betrag,
    );
    assert.match(body, /id="feld-name"[^>]*value="Lebensmittel"/, betrag);
    assert.match(body, /id="zyklus-jaehrlich" value="jaehrlich" checked/, betrag);
    assert.match(body, /<option value="5" selected>Mai<\/option>/, betrag);
    assert.match(body, /<option value="2027-02" selected>Februar 2027<\/option>/, betrag);
  }
  assert.equal((await speicher.postenAlle()).length, 0);
});

test('Jährlich ohne Fälligkeitsmonat und ungültiges «Gilt ab» zeigen Meldungen am Feld', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await absenden(baseUrl, {
    name: 'Versicherung',
    betrag: '600',
    zyklus: 'jaehrlich',
    abMonat: '2026-13',
  });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /id="fehler-faelligkeitsmonat">Bitte den Monat wählen/);
  assert.match(body, /id="fehler-abMonat">Bitte einen gültigen Monat wählen/);
  assert.match(body, /<option value="" selected>Bitte wählen<\/option>\s*<option value="2025-12">/);
  assert.doesNotMatch(body, /2026-13/);
});

test('Fehlender Rhythmus: Meldung am Feld, «Monatlich» als Vorgabe gewählt', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await absenden(baseUrl, { name: 'Miete', betrag: '1500', abMonat: '2026-12' });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /id="fehler-zyklus">Bitte wählen, wie oft/);
  assert.match(body, /<a href="#zyklus-monatlich">Wie oft\?: /);
  assert.match(body, /id="zyklus-monatlich" value="monatlich" checked aria-invalid="true"/);
});

test('Ein gültiges «Gilt ab» ausserhalb der Auswahl bleibt nach einem Fehler erhalten', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await absenden(baseUrl, { ...MIETE, betrag: '', abMonat: '2030-06' });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /<option value="2030-06" selected>Juni 2030<\/option>/);
});

test('Kriterium 9: ein Name mit Script wird als Text angezeigt', async (t) => {
  const { baseUrl } = await starteApp(t);
  await absenden(baseUrl, { ...MIETE, name: '<script>alert(1)</script>' });
  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(body, /<span class="kreis" aria-hidden="true">&lt;<\/span>/);

  // Auch im Formular mit Fehler wird die Eingabe escaped.
  const fehler = await (await absenden(baseUrl, { name: '"><script>x</script>', betrag: 'abc' })).text();
  assert.doesNotMatch(fehler, /<script>x/);
  assert.match(fehler, /value="&quot;&gt;&lt;script&gt;x&lt;\/script&gt;"/);
});

test('Liste: alphabetisch, Beträge im Format CHF, geplante Änderung sichtbar (13, 14)', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await absenden(baseUrl, { ...MIETE, name: 'Streaming', betrag: '25.9' });
  await absenden(baseUrl, { ...MIETE, name: 'lebensmittel', betrag: '600' });
  // Eine geplante Änderung entsteht erst mit «Bearbeiten» (A2c); hier direkt im Speicher.
  await speicher.postenSpeichern({
    id: 'miete-1',
    name: 'Miete',
    sollStaende: [
      { abMonat: '2026-12', betrag: { rappen: 150000, waehrung: 'CHF' }, zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null },
      { abMonat: '2027-04', betrag: { rappen: 160000, waehrung: 'CHF' }, zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null },
    ],
  });

  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  const namen = [...body.matchAll(/<a class="posten-name posten-link" href="[^"]*">([^<]*)<\/a>/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(namen, ['lebensmittel', 'Miete', 'Streaming']);
  assert.match(body, /CHF\u00a025.90/);
  assert.match(body, /CHF\u00a01&#39;500.00/);
  assert.match(body, /Ab April 2027: CHF\u00a01&#39;600.00/);
  assert.match(body, /<p class="kopf-nebeninfo">3 Posten<\/p>/);
});

test('Nur bekannte Formularfelder werden übernommen', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const body = new URLSearchParams({ ...MIETE, id: 'eigene-id', sollStaende: 'x' }).toString();
  const res = await fetch(`${baseUrl}/budgetposten`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  const [miete] = await speicher.postenAlle();
  assert.notEqual(miete.id, 'eigene-id');
  assert.equal(miete.sollStaende.length, 1);
});

test('Zu grosses Formular liefert 413 mit ruhiger Seite ohne Details', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, { ...MIETE, name: 'x'.repeat(20000) });
  assert.equal(res.status, 413);
  const body = await res.text();
  assert.match(body, /<h1>Die Eingabe ist zu gross<\/h1>/);
  assert.match(body, /<a class="knopf knopf-haupt" href="\/">Zur Startseite<\/a>/);
  assert.doesNotMatch(body, /too large|entity|Error/i);
  assert.equal((await speicher.postenAlle()).length, 0);
});

test('Formular mit zu vielen Feldern liefert 413', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { baseUrl } = await starteApp(t);
  const felder = {};
  for (let i = 0; i < 25; i += 1) felder[`f${i}`] = '1';
  const res = await absenden(baseUrl, felder);
  assert.equal(res.status, 413);
});

test('Unlesbares Formular wird mit einer 4xx-Seite abgelehnt, nicht mit 500', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/budgetposten`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-encoding': 'unbekannt' },
    body: 'name=Miete',
  });
  assert.equal(res.status, 415);
  assert.match(await res.text(), /<h1>Das hat nicht geklappt<\/h1>/);
  assert.equal(warn.mock.callCount(), 1);
});

// Spec 004, Teil 2: Rhythmus, Fälligkeit und Ansparen im Formular und in der
// Liste. Heute ist der 10. Dezember 2026.

test('Spec 004, Kriterium 1: «Rechtsschutz» jährlich mit Ansparen über das Formular', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, {
    name: 'Rechtsschutz',
    zyklus: 'jaehrlich',
    betrag: '240',
    faelligkeitsmonat: '3',
    ansparen: 'ja',
    abMonat: '2027-01',
  });
  assert.equal(res.status, 303);

  const [posten] = await speicher.postenAlle();
  assert.deepEqual(posten.sollStaende, [
    { abMonat: '2027-01', betrag: { rappen: 24000, waehrung: 'CHF' }, zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true, rest: false, fest: false },
  ]);
  assert.deepEqual(monatsSoll(posten, '2027-01'), { rappen: 2000, waehrung: 'CHF' });

  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  // Rechts der Rechnungsbetrag, darunter Rhythmus, Monatsanteil und Fälligkeit
  assert.match(body, /Rechtsschutz<\/a> <span class="betrag">CHF\u00a0240.00<\/span>/);
  assert.match(
    body,
    /<span class="posten-neben"><span class="neben-teil">Jährlich<\/span> · <span class="neben-teil">CHF\u00a020.00 pro Monat<\/span> · <span class="neben-teil">fällig im März 2027<\/span><\/span>/,
  );
  assert.match(body, /Startet im Januar 2027/);
});

test('Spec 004, Kriterium 3: «Strom» alle 3 Monate und ein Posten alle 6 Monate in der Liste', async (t) => {
  const { baseUrl } = await starteApp(t);
  const grund = { faelligkeitsmonat: '2', ansparen: 'ja', abMonat: '2026-12' };
  await absenden(baseUrl, { ...grund, name: 'Strom', zyklus: 'quartal', betrag: '255' });
  await absenden(baseUrl, { ...grund, name: 'Zahnarzt', zyklus: 'halbjahr', betrag: '300', faelligkeitsmonat: '6' });

  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(body, /Alle 3 Monate<\/span> · <span class="neben-teil">CHF\u00a085.00 pro Monat<\/span> · <span class="neben-teil">fällig im Februar 2027</);
  assert.match(body, /Alle 6 Monate<\/span> · <span class="neben-teil">CHF\u00a050.00 pro Monat<\/span> · <span class="neben-teil">fällig im Dezember 2026</);
  // (Juni und Dezember sind fällig; der aktuelle Monat zählt mit)
});

test('Spec 004: Fälligkeit im aktuellen Monat zählt mit', async (t) => {
  const { baseUrl } = await starteApp(t);
  await absenden(baseUrl, { name: 'Ferien', zyklus: 'jaehrlich', betrag: '1200', faelligkeitsmonat: '12', abMonat: '2026-01' });
  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(body, /<span class="neben-teil">fällig im Dezember 2026<\/span>/);
});

test('Spec 004: bei monatlich werden Fälligkeitsmonat und Ansparen ignoriert', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await absenden(baseUrl, { ...MIETE, faelligkeitsmonat: '3', ansparen: 'ja' });
  assert.equal(res.status, 303);
  const [miete] = await speicher.postenAlle();
  assert.equal(miete.sollStaende[0].faelligkeitsmonat, null);
  assert.equal(miete.sollStaende[0].ansparen, null);
  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.doesNotMatch(body, /fällig im|pro Monat|Ansparen/);
});

test('Spec 004, Kriterium 11: jährlich ohne Fälligkeitsmonat, Eingaben samt Schalter bleiben', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const felder = { name: 'Rechtsschutz', zyklus: 'jaehrlich', betrag: '240', faelligkeitsmonat: '', abMonat: '2027-01' };

  // Schalter aus (der Browser schickt ihn dann gar nicht)
  const aus = await absenden(baseUrl, felder);
  assert.equal(aus.status, 400);
  const body = await aus.text();
  assert.match(body, /<p class="feld-fehler" id="fehler-faelligkeitsmonat">Bitte den Monat wählen, in dem der Betrag fällig ist.<\/p>/);
  assert.match(body, /id="feld-faelligkeitsmonat" name="faelligkeitsmonat" aria-invalid="true" aria-describedby="fehler-faelligkeitsmonat"/);
  assert.match(body, /<a href="#feld-faelligkeitsmonat">Fällig im: /);
  assert.match(body, /id="zyklus-jaehrlich" value="jaehrlich" checked/);
  assert.match(body, /id="feld-betrag"[^>]*value="240"/);
  assert.match(body, /id="feld-ansparen" value="ja" aria-describedby/);

  // Schalter an bleibt an
  const an = await (await absenden(baseUrl, { ...felder, ansparen: 'ja' })).text();
  assert.match(an, /id="feld-ansparen" value="ja" checked aria-describedby/);

  assert.equal((await speicher.postenAlle()).length, 0);
});

test('Spec 004: Fehlerbox in der Reihenfolge der Felder (Wie oft? vor Betrag)', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await (await absenden(baseUrl, { name: '', betrag: 'abc', abMonat: '2026-12' })).text();
  const links = [...body.matchAll(/<li><a href="#([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, ['feld-name', 'zyklus-monatlich', 'feld-betrag']);
});
