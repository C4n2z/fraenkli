// Tests für die Bausteine von `npm run screenshots` (Spec 003).
// Sie brauchen weder Playwright noch Edge: Geprüft werden die Testdaten, die
// Liste der Ansichten und dass jede Ansicht über die App wirklich so
// erreichbar ist, wie das Skript sie fotografiert.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { monatsUebersicht } = require('../src/monatsansicht');
const { NAME_MAX } = require('../src/budgetposten');
const { gemeinsamerBeitrag } = require('../src/beitraege');
const { topfZusammenfassung, bewegungenFuerTopf, offeneSchulden, topfInMonat, teilPostenIds } = require('../src/toepfe');
const {
  HEUTE,
  MONAT,
  MONAT_OHNE_POSTEN,
  MONAT_REST,
  MONAT_REST_OHNE_BEITRAEGE,
  MONAT_FEHLBETRAG,
  ID,
  POSTEN,
  PERSONEN,
  testdatenEinfuellen,
} = require('../scripts/screenshot-teile/testdaten');
const { GROESSEN, ANSICHTEN, dateiname } = require('../scripts/screenshot-teile/ansichten');
const { ordnerLeeren, istErlaubteAdresse } = require('../scripts/screenshots');

async function gefuellterSpeicher() {
  const speicher = erstelleSpeicher();
  await testdatenEinfuellen(speicher);
  return speicher;
}

// Wie die App (uebersichtLaden): Das Ist eines Topf-Postens gehört dem
// Topf, und ein Topf mit mehreren Posten ist eine Topf-Zeile (Spec 008).
async function uebersicht(speicher, monat, { mitBeitrag = false } = {}) {
  const posten = await speicher.postenAlle();
  const toepfe = await speicher.toepfeAlle();
  const alle = await speicher.bewegungenAlle();
  const istJeTopf = new Map();
  const jePosten = new Map();
  for (const topf of toepfe) {
    const verlauf = await speicher.topfIstVerlauf(topf.id);
    if (verlauf.get(monat)) istJeTopf.set(topf.id, verlauf.get(monat));
    const daten = { topf, postenListe: posten, ist: verlauf, bewegungen: bewegungenFuerTopf(topf.id, alle) };
    const eintrag = { topf, zusammenfassung: topfZusammenfassung(daten, monat) };
    for (const id of teilPostenIds(topf, monat)) jePosten.set(id, eintrag);
  }
  const ist = new Map();
  for (const p of posten) {
    const topf = topfInMonat(toepfe, p.id, monat);
    const betrag = topf ? istJeTopf.get(topf.id) : await speicher.istFinden(p.id, monat);
    if (betrag) ist.set(p.id, betrag);
  }
  const beitrag = mitBeitrag ? gemeinsamerBeitrag(PERSONEN, monat) : null;
  return monatsUebersicht(posten, ist, monat, { beitrag, toepfe: jePosten, istJeTopf });
}

async function starteApp(t) {
  const app = erstelleApp({ speicher: await gefuellterSpeicher(), jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('Testdaten: Dezember 2026 zeigt alle geforderten Fälle, Übrig bleibt positiv', async () => {
  const { zeilen, summe } = await uebersicht(await gefuellterSpeicher(), MONAT);
  const name = (z) => z.name;

  assert.deepEqual(zeilen.filter((z) => z.ueberschritten).map(name), ['Lebensmittel']);
  assert.deepEqual(zeilen.filter((z) => z.ist === null).map(name), ['Streaming']);
  assert.ok(summe.uebrig.rappen > 0, 'Summe Übrig positiv');
  // Jährlicher Posten mit fünfstelligem Betrag ist im Dezember zu sehen,
  // die Versicherung (März) nicht.
  const ferien = zeilen.find((z) => z.posten?.id === ID.ferien);
  assert.ok(ferien && ferien.soll.rappen >= 1000000);
  assert.ok(!zeilen.some((z) => z.posten?.id === ID.versicherung));
  // Spec 008: Auto ist eine Topf-Zeile mit CHF 100.00 von CHF 183.34, die
  // vier Teil-Posten haben keine eigene Zeile.
  const auto = zeilen.find((z) => z.name === 'Auto');
  assert.equal(auto.art, 'topf');
  assert.deepEqual([auto.ist.rappen, auto.soll.rappen], [10000, 18334]);
  for (const id of [ID.autoversicherung, ID.vignette, ID.autosteuer, ID.reparaturen]) {
    assert.ok(!zeilen.some((z) => z.posten?.id === id), id);
  }
});

test('Testdaten: September 2025 hat keine Posten', async () => {
  const { zeilen } = await uebersicht(await gefuellterSpeicher(), MONAT_OHNE_POSTEN);
  assert.equal(zeilen.length, 0);
});

test('Testdaten: geplante Änderung ab April 2027, langer Name innerhalb der Grenze', () => {
  const miete = POSTEN.find((p) => p.id === ID.miete);
  assert.ok(miete.sollStaende.some((s) => s.abMonat === '2027-04'));
  for (const p of POSTEN) assert.ok(p.name.length <= NAME_MAX, p.name);
  assert.ok(POSTEN.some((p) => /\S{25,}/.test(p.name)), 'ein langes Wort ohne Leerzeichen');
});

// Spec 004, Kriterium 12: pro Rhythmus ein Posten mit «ansparen», einer ohne
// und einer mit geplantem Rhythmus-Wechsel.
test('Testdaten: alle Rhythmen mit Ansparen, einer ohne, ein geplanter Rhythmus-Wechsel', () => {
  const staende = POSTEN.flatMap((p) => p.sollStaende);
  for (const zyklus of ['quartal', 'halbjahr', 'jaehrlich']) {
    assert.ok(staende.some((s) => s.zyklus === zyklus && s.ansparen === true), zyklus);
  }
  assert.ok(staende.some((s) => s.zyklus !== 'monatlich' && s.ansparen === false), 'ohne Ansparen');
  const wechsel = POSTEN.filter((p) => new Set(p.sollStaende.map((s) => s.zyklus)).size > 1);
  assert.deepEqual(wechsel.map((p) => p.id), [ID.rechtsschutz]);
});

// Spec 005, Kriterium 13 (Teil Personen): Alex und Sam, Sam mit geplanter
// Änderung, gemeinsamer Beitrag im Dezember 2026 CHF 5'000.00.
test('Testdaten: Alex und Sam zahlen ein, Sam mit geplanter Änderung', () => {
  assert.deepEqual(PERSONEN.map((p) => p.name), ['Alex', 'Sam']);
  assert.deepEqual(gemeinsamerBeitrag(PERSONEN, MONAT), { rappen: 500000, waehrung: 'CHF' });
  const sam = PERSONEN.find((p) => p.id === ID.sam);
  assert.ok(sam.beitragsStaende.some((s) => s.abMonat > MONAT));
});

// Spec 005: genau ein Posten mit «Bekommt den Rest». Im Bild-Monat
// Dezember 2026 hat er einen festen Betrag (Dezember wie bisher), ab Februar
// 2027 bekommt er den Rest (geplanter Wechsel in der Postenliste). Schon im
// Herbst 2025 bekam er den Rest, als es noch keine Beiträge gab.
test('Testdaten: Lebensmittel bekommt vor und nach dem Bild-Monat den Rest', async () => {
  const mitRest = POSTEN.filter((p) => p.sollStaende.some((s) => s.rest === true));
  assert.deepEqual(mitRest.map((p) => p.id), [ID.lebensmittel]);
  for (const s of mitRest[0].sollStaende.filter((s) => s.rest === true)) assert.equal(s.betrag, null);

  const speicher = await gefuellterSpeicher();
  const lebensmittel = (u) => u.zeilen.find((z) => z.posten?.id === ID.lebensmittel);
  assert.equal(lebensmittel(await uebersicht(speicher, MONAT, { mitBeitrag: true })).rest, false);

  const mitBeitrag = await uebersicht(speicher, MONAT_REST, { mitBeitrag: true });
  assert.equal(lebensmittel(mitBeitrag).rest, true);
  assert.ok(mitBeitrag.budget.rest.rappen > 0, 'Rest im Februar 2027');
  assert.equal(mitBeitrag.budget.fehlbetrag, null);

  assert.equal(gemeinsamerBeitrag(PERSONEN, MONAT_REST_OHNE_BEITRAEGE), null);
  const ohne = await uebersicht(speicher, MONAT_REST_OHNE_BEITRAEGE, { mitBeitrag: true });
  assert.equal(lebensmittel(ohne).rest, true);
  assert.equal(lebensmittel(ohne).soll, null);
});

// Spec 005, Kriterium 5 und 13: ein Monat mit Fehlbetrag, im Kopf zugleich
// «überschritten», Lebensmittel mit Soll CHF 0.00 und überschritten.
test('Testdaten: Dezember 2027 hat einen Fehlbetrag und ist überschritten', async () => {
  const u = await uebersicht(await gefuellterSpeicher(), MONAT_FEHLBETRAG, { mitBeitrag: true });
  assert.ok(u.budget.fehlbetrag && u.budget.fehlbetrag.rappen > 0, 'Fehlbetrag');
  assert.deepEqual(u.budget.rest, { rappen: 0, waehrung: 'CHF' });
  assert.ok(u.summe.uebrig.rappen < 0, 'Summe Übrig negativ');
  const lebensmittel = u.zeilen.find((z) => z.posten?.id === ID.lebensmittel);
  assert.deepEqual(lebensmittel.soll, { rappen: 0, waehrung: 'CHF' });
  assert.equal(lebensmittel.ueberschritten, true);
});

// Spec 006, Kriterium 20 (Teil Liste): je ein Topf pro Art, eine
// Anlauf-Lücke, ein Minus-Hinweis, eine Entnahme mit Schuld und ein Ausgleich.
// Dazu ein Topf, der erst später startet (Detailseite ohne Verlauf).
test('Testdaten: Töpfe zeigen alle Arten, Anlauf-Lücke, Minus und Schuld', async () => {
  const speicher = await gefuellterSpeicher();
  const z = {};
  const alle = await speicher.bewegungenAlle();
  for (const topf of await speicher.toepfeAlle()) {
    // Wie die App: mit den Rückzahlungen an andere Töpfe (Spec 006b).
    const bewegungen = bewegungenFuerTopf(topf.id, alle);
    z[topf.name] = topfZusammenfassung(
      {
        topf,
        postenListe: await speicher.postenAlle(),
        ist: await speicher.topfIstVerlauf(topf.id),
        bewegungen,
      },
      MONAT,
    );
    z[topf.name].arten = bewegungen.map((b) => b.art);
  }
  assert.deepEqual(Object.keys(z), ['Auto', 'Handy', 'Neues Velo', 'Notgroschen', 'Rechtsschutz', 'Strom', 'Zahnarzt']);
  assert.deepEqual(
    Object.values(z).map((t) => t.art),
    ['rechnung', 'reserve', 'sparziel', 'reserve', 'rechnung', 'rechnung', 'rechnung'],
  );
  // Spec 008: Auto mit vier Posten, Vignette schon bezahlt, bis März 2027
  // fehlen CHF 189.98 für die Autoversicherung (je CHF 47.50 in 4 Monaten).
  assert.equal(z.Auto.anzahlPosten, 4);
  assert.deepEqual(z.Auto.arten, ['auszahlung']);
  assert.deepEqual(z.Auto.stand, { rappen: 46000, waehrung: 'CHF' });
  assert.deepEqual(
    [z.Auto.reicht.faellig, z.Auto.reichtName, z.Auto.reicht.fehlt.rappen, z.Auto.reicht.mehrJeMonat.rappen],
    ['2027-03', 'Autoversicherung', 18998, 4750],
  );
  assert.equal(z.Rechtsschutz.reicht.reicht, false);
  assert.equal(z.Rechtsschutz.minusMonat, null);
  assert.equal(z.Strom.minusMonat, '2026-11');
  assert.deepEqual(z.Notgroschen.arten, ['entnahme', 'entnahme', 'entnahme', 'ausgleich', 'ausgleich']);
  // Spec 006b, Teil 2c: drei Schuldner-Arten offen (Konto, Topf, Sonstiges).
  assert.deepEqual(z.Notgroschen.stand, { rappen: 86000, waehrung: 'CHF' });
  assert.deepEqual(z.Notgroschen.schuld, { rappen: 24000, waehrung: 'CHF' });
  const notgroschen = (await speicher.toepfeAlle()).find((t) => t.name === 'Notgroschen');
  const offene = offeneSchulden(notgroschen, alle);
  assert.deepEqual(offene.map((s) => [s.schuldner.art, s.betrag.rappen]), [['konto', 15000], ['topf', 5000], ['sonstiges', 4000]]);
  // Neues Velo hat CHF 30.00 an Notgroschen zurückgezahlt.
  assert.deepEqual(z['Neues Velo'].arten, ['ausgleich']);
  assert.deepEqual(z['Neues Velo'].stand, { rappen: 52000, waehrung: 'CHF' });
  assert.equal(z['Neues Velo'].prozent, 26);
  // Spec 006b, Teil 2b: schon offene Schuld mit Schuldner «Privat Alex».
  assert.deepEqual(z['Neues Velo'].schuld, { rappen: 10000, waehrung: 'CHF' });
  assert.equal(z.Zahnarzt.gestartet, false);
  assert.equal(z.Zahnarzt.stand, null);
});

// Spec 008, Kriterium 1: Die Testdaten tragen das Ist zuerst beim Posten
// ein und legen danach die Töpfe an. Nach der Umstellung (Ist beim Topf)
// zeigen Stand und Monatsansicht dieselben Zahlen wie vorher.
test('Testdaten: nach der Umstellung aufs Topf-Ist gleiche Stände und gleiches Ist (Spec 008)', async () => {
  const speicher = await gefuellterSpeicher();
  const alle = await speicher.bewegungenAlle();
  const staende = {};
  for (const topf of await speicher.toepfeAlle()) {
    const z = topfZusammenfassung(
      {
        topf,
        postenListe: await speicher.postenAlle(),
        ist: await speicher.topfIstVerlauf(topf.id),
        bewegungen: bewegungenFuerTopf(topf.id, alle),
      },
      MONAT,
    );
    staende[topf.name] = z.stand ? z.stand.rappen : null;
  }
  assert.deepEqual(staende, {
    Auto: 46000,
    Handy: 4000,
    'Neues Velo': 52000,
    Notgroschen: 86000,
    Rechtsschutz: 2000,
    Strom: -5000,
    Zahnarzt: null,
  });

  const { zeilen } = await uebersicht(speicher, MONAT);
  const ist = (id) => zeilen.find((z) => z.posten?.id === id).ist?.rappen ?? null;
  assert.deepEqual(
    [ID.velo, ID.notgroschen, ID.rechtsschutz, ID.strom].map(ist),
    [15000, 10000, 2000, 8500],
  );
  // Zahnarzt startet erst im Februar 2027: Das Ist vom Dezember bleibt beim Posten.
  assert.deepEqual(await speicher.istFinden(ID.zahnarzt, MONAT), { rappen: 5000, waehrung: 'CHF' });
  assert.equal(ist(ID.zahnarzt), 5000);
});

test('Ansichten: 67 eindeutige Ansichten, 4 Grössen nach Spec, 268 Dateinamen', () => {
  assert.equal(ANSICHTEN.length, 67);
  assert.deepEqual(
    GROESSEN.map((g) => `${g.name} ${g.breite}x${g.hoehe}`),
    ['handy 390x844', 'handy-schmal 320x700', 'handy-quer 844x390', 'laptop 1280x800'],
  );
  const namen = ANSICHTEN.flatMap((a) => GROESSEN.map((g) => dateiname(a, g)));
  assert.equal(new Set(namen).size, 268);
  assert.equal(dateiname({ name: 'monat-mit-posten' }, GROESSEN[0]), 'monat-mit-posten__handy.png');
  for (const n of namen) assert.match(n, /^[a-z-]+__[a-z-]+\.png$/);
});

// Formulardaten einer Ansicht wie vom Browser: Bei Häkchen (Liste) ein
// Feld je gesetztem Häkchen.
function formularDaten(ansicht) {
  const daten = new URLSearchParams();
  for (const [feld, wert] of Object.entries(ansicht.formular)) {
    for (const w of Array.isArray(wert) ? wert : [wert]) daten.append(feld, w);
  }
  if (ansicht.knopf) daten.append('aktion', ansicht.knopf);
  return daten;
}

test('Ansichten: jede ist über die App erreichbar wie im Skript', async (t) => {
  const baseUrl = await starteApp(t);
  for (const ansicht of ANSICHTEN) {
    const seite = await fetch(baseUrl + ansicht.pfad);
    let body = await seite.text();
    let status = seite.status;

    if (ansicht.formular) {
      assert.equal(status, 200, ansicht.name);
      for (const feld of Object.keys(ansicht.formular)) {
        assert.ok(body.includes(`name="${feld}"`), `${ansicht.name}: Feld ${feld}`);
      }
      if (ansicht.knopf) {
        assert.ok(body.includes(`name="aktion" value="${ansicht.knopf}"`), `${ansicht.name}: Knopf`);
      }
      const action = /<form[^>]*action="([^"]+)"/.exec(body);
      assert.ok(action, `${ansicht.name}: Formular`);
      const antwort = await fetch(baseUrl + action[1], {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formularDaten(ansicht).toString(),
      });
      body = await antwort.text();
      status = antwort.status;
    }

    assert.equal(status, ansicht.status, ansicht.name);
    if (ansicht.fokus === 'erstes-feld') assert.match(body, /<input/, ansicht.name);
    if (ansicht.fokus === 'erstes-haekchen') assert.match(body, /type="checkbox"/, ansicht.name);
    if (ansicht.fokus === 'fehlerfeld') assert.match(body, /aria-invalid="true"/, ansicht.name);
    if (ansicht.fokus === 'postenzeile') assert.match(body, /class="posten-name posten-link"/);
  }
});

test('Ansichten: Fehler-Ansicht von «Ausgaben eintragen» zeigt zwei Fehler', async (t) => {
  const baseUrl = await starteApp(t);
  const ansicht = ANSICHTEN.find((a) => a.name === 'ist-eintragen-fehler');
  const antwort = await fetch(baseUrl + ansicht.pfad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(ansicht.formular).toString(),
  });
  const body = await antwort.text();
  assert.equal(body.match(/aria-invalid="true"/g).length, 2);
});

test('ordnerLeeren: leert nur einen Ordner namens «screenshots»', (t) => {
  const basis = fs.mkdtempSync(path.join(os.tmpdir(), 'fraenkli-'));
  t.after(() => fs.rmSync(basis, { recursive: true, force: true }));

  const ordner = path.join(basis, 'screenshots');
  fs.mkdirSync(ordner);
  fs.writeFileSync(path.join(ordner, 'alt.png'), 'x');
  ordnerLeeren(ordner);
  assert.deepEqual(fs.readdirSync(ordner), []);

  const anderer = path.join(basis, 'anderes');
  fs.mkdirSync(anderer);
  fs.writeFileSync(path.join(anderer, 'wichtig.txt'), 'x');
  assert.throws(() => ordnerLeeren(anderer), /nicht «screenshots»/);
  assert.deepEqual(fs.readdirSync(anderer), ['wichtig.txt']);
});

test('istErlaubteAdresse: nur Fränkli auf 127.0.0.1 mit dem eigenen Port', () => {
  assert.equal(istErlaubteAdresse('http://127.0.0.1:4321/monat/2026-12', 4321), true);
  assert.equal(istErlaubteAdresse('http://127.0.0.1:4321/static/style.css', 4321), true);
  assert.equal(istErlaubteAdresse('http://127.0.0.1:3000/', 4321), false);
  assert.equal(istErlaubteAdresse('http://localhost:4321/', 4321), false);
  assert.equal(istErlaubteAdresse('https://127.0.0.1:4321/', 4321), false);
  assert.equal(istErlaubteAdresse('https://example.com/', 4321), false);
  assert.equal(istErlaubteAdresse('http://127.0.0.1.example.com:4321/', 4321), false);
  assert.equal(istErlaubteAdresse('kein url', 4321), false);
});

test('Ansicht «ausleihen-fehler»: Hilfe und Sperre nennen dieselbe Zahl (Spec 006b, Teil 2a)', async (t) => {
  const baseUrl = await starteApp(t);
  const ansicht = ANSICHTEN.find((a) => a.name === 'ausleihen-fehler');
  const antwort = await fetch(baseUrl + ansicht.pfad.replace('/neu', ''), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ monat: MONAT, ...ansicht.formular }).toString(),
  });
  const body = await antwort.text();
  assert.equal(antwort.status, 400);
  assert.match(body, /id="hilfe-betrag">Ab Dezember 2026 verfügbar: CHF 860.00.</);
  assert.match(body, /id="fehler-betrag">Im Topf Notgroschen liegen Ende Dezember 2026 nur CHF 860.00. Fehlt ein Ist\?</);
  assert.match(body, /id="fehler-schuldner">Bitte wählen, wer es zurückschuldet.</);
  assert.match(body, /href="\/monat\/2026-12\/ist">Ist eintragen/);
});
