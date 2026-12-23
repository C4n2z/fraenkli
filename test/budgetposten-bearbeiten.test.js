// Tests für Budgetposten bearbeiten und löschen (Spec 002, Teil A2c).
// Jeder Test startet die App mit einem frischen, leeren Speicher und dem
// festen Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { monatsSoll } = require('../src/budgetposten');
const { betragFuerEingabe, bearbeitenAbMonat } = require('../src/views/budgetposten');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
// Ein Soll-Stand (Spec 004). Ohne weitere Angaben monatlich.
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

function posten(felder) {
  return {
    id: 'miete-1',
    name: 'Miete',
    sollStaende: [stand('2026-12', 150000)],
    ...felder,
  };
}

function absenden(baseUrl, adresse, felder = {}) {
  return fetch(`${baseUrl}${adresse}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(felder).toString(),
    redirect: 'manual',
  });
}

const MIETE_FORMULAR = { name: 'Miete', betrag: "1'500.00", zyklus: 'monatlich', abMonat: '2026-12' };

test('betragFuerEingabe: Betrag ohne Währung, im Format des Hilfetexts', () => {
  assert.equal(betragFuerEingabe(CHF(150000)), "1'500.00");
  assert.equal(betragFuerEingabe(CHF(5)), '0.05');
  assert.equal(betragFuerEingabe(CHF(100000000)), "1'000'000.00");
});

test('bearbeitenAbMonat: aktueller Monat, ausser der Posten startet später', () => {
  assert.equal(bearbeitenAbMonat(posten(), '2026-12'), '2026-12');
  assert.equal(bearbeitenAbMonat(posten(), '2027-05'), '2027-05');
  const spaeter = posten({ sollStaende: [stand('2027-03', 1000)] });
  assert.equal(bearbeitenAbMonat(spaeter, '2026-12'), '2027-03');
});

test('Liste: Name führt zum Bearbeiten', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const body = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(body, /<a class="posten-name posten-link" href="\/budgetposten\/miete-1\/bearbeiten">Miete<\/a>/);
});

test('Bearbeiten-Formular ist mit den Werten des Postens gefüllt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({ name: 'Versicherung', sollStaende: [stand('2026-12', 150000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false })] }),
  );
  const res = await fetch(`${baseUrl}/budgetposten/miete-1/bearbeiten`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<title>Versicherung – Fränkli<\/title>/);
  assert.match(body, /<h1>Versicherung<\/h1>\s*<p class="kopf-nebeninfo">Budgetposten bearbeiten<\/p>/);
  assert.match(body, /<form class="formular" method="post" action="\/budgetposten\/miete-1" novalidate>/);
  assert.match(body, /id="feld-name"[^>]*value="Versicherung"/);
  assert.match(body, /id="feld-betrag"[^>]*value="1&#39;500.00" aria-describedby="hilfe-betrag">/);
  assert.match(body, /id="zyklus-jaehrlich" value="jaehrlich" checked/);
  assert.match(body, /<option value="3" selected>März<\/option>/);
  assert.match(body, /<label for="feld-abMonat">Betrag gilt ab<\/label>/);
  assert.match(body, /<option value="2026-12" selected>Dezember 2026<\/option>/);
  assert.match(body, /Frühere Monate behalten ihren bisherigen Betrag./);
  assert.match(body, /<a class="link-loeschen" href="\/budgetposten\/miete-1\/loeschen">Posten löschen<\/a>/);
  assert.match(body, /<a class="nav-link" href="\/budgetposten" aria-current="page">/);
  assert.doesNotMatch(body, /hilfe-geplant|fehlerbox/);
});

test('Umbenennen allein erzeugt keinen neuen Soll-Stand', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const res = await absenden(baseUrl, '/budgetposten/miete-1', { ...MIETE_FORMULAR, name: 'Wohnung' });
  assert.equal(res.status, 303);
  const gespeichert = await speicher.postenFinden('miete-1');
  assert.equal(gespeichert.name, 'Wohnung');
  assert.deepEqual(gespeichert.sollStaende, [stand('2026-12', 150000)]);
});

// Spec 004: Der Rhythmus gehört zum Soll-Stand. Im selben Monat ersetzt
// die Änderung den bisherigen Stand.
test('Umbenennen und Rhythmus ändern ersetzt den Soll-Stand im selben Monat', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const res = await absenden(baseUrl, '/budgetposten/miete-1', {
    ...MIETE_FORMULAR,
    name: 'Wohnung',
    zyklus: 'jaehrlich',
    faelligkeitsmonat: '6',
  });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/budgetposten');
  const gespeichert = await speicher.postenFinden('miete-1');
  assert.equal(gespeichert.name, 'Wohnung');
  assert.deepEqual(gespeichert.sollStaende, [
    stand('2026-12', 150000, { zyklus: 'jaehrlich', faelligkeitsmonat: 6, ansparen: false }),
  ]);
});

test('Kriterium 14: Soll ab April 2027 auf CHF 1600.00 ändern', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const res = await absenden(baseUrl, '/budgetposten/miete-1', {
    ...MIETE_FORMULAR,
    betrag: '1600',
    abMonat: '2027-04',
  });
  assert.equal(res.status, 303);

  const miete = await speicher.postenFinden('miete-1');
  assert.deepEqual(monatsSoll(miete, '2026-12'), CHF(150000));
  assert.deepEqual(monatsSoll(miete, '2027-03'), CHF(150000));
  assert.deepEqual(monatsSoll(miete, '2027-04'), CHF(160000));

  const liste = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(liste, /<span class="betrag">CHF 1&#39;500.00<\/span>/);
  assert.match(liste, /Ab April 2027: CHF 1&#39;600.00/);

  // Das Formular zeigt die geplante Änderung als Hinweis beim Betrag.
  const formular = await (await fetch(`${baseUrl}/budgetposten/miete-1/bearbeiten`)).text();
  assert.match(formular, /aria-describedby="hilfe-betrag hilfe-geplant"/);
  assert.match(
    formular,
    /<p class="hilfe" id="hilfe-geplant">Schon geplant: ab April 2027 CHF 1&#39;600.00. Diese Änderung bleibt bestehen.<\/p>/,
  );
});

test('Hinweis nennt mehrere geplante Änderungen', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({
      sollStaende: [
        stand('2026-12', 150000),
        stand('2027-04', 160000),
        stand('2028-01', 170000),
      ],
    }),
  );
  const body = await (await fetch(`${baseUrl}/budgetposten/miete-1/bearbeiten`)).text();
  assert.match(
    body,
    /Schon geplant: ab April 2027 CHF 1&#39;600.00 · ab Januar 2028 CHF 1&#39;700.00. Diese Änderungen bleiben bestehen./,
  );
});

test('Posten mit späterem Start: Vorgabe ist der Startmonat, Umbenennen verschiebt nichts', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({ name: 'Versicherung', sollStaende: [stand('2027-03', 60000)] }),
  );
  const body = await (await fetch(`${baseUrl}/budgetposten/miete-1/bearbeiten`)).text();
  assert.match(body, /<option value="2027-03" selected>März 2027<\/option>/);
  assert.match(body, /id="feld-betrag"[^>]*value="600.00"/);

  const res = await absenden(baseUrl, '/budgetposten/miete-1', {
    name: 'Hausrat',
    betrag: '600.00',
    zyklus: 'monatlich',
    abMonat: '2027-03',
  });
  assert.equal(res.status, 303);
  const gespeichert = await speicher.postenFinden('miete-1');
  assert.equal(gespeichert.name, 'Hausrat');
  assert.deepEqual(gespeichert.sollStaende, [stand('2027-03', 60000)]);
});

test('Kriterium 3 beim Ändern: fremder Name abgelehnt, eigener in anderer Schreibweise erlaubt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  await speicher.postenSpeichern(posten({ id: 'essen-1', name: 'Lebensmittel' }));

  const abgelehnt = await absenden(baseUrl, '/budgetposten/miete-1', { ...MIETE_FORMULAR, name: 'lebensmittel' });
  assert.equal(abgelehnt.status, 400);
  const body = await abgelehnt.text();
  assert.match(body, /<title>Fehler: Miete – Fränkli<\/title>/);
  assert.match(body, /id="fehler-name">Bitte einen anderen Namen wählen: «Lebensmittel» gibt es schon./);
  assert.match(body, /id="feld-name"[^>]*value="lebensmittel"/);
  assert.equal((await speicher.postenFinden('miete-1')).name, 'Miete');

  const erlaubt = await absenden(baseUrl, '/budgetposten/miete-1', { ...MIETE_FORMULAR, name: 'MIETE' });
  assert.equal(erlaubt.status, 303);
  assert.equal((await speicher.postenFinden('miete-1')).name, 'MIETE');
});

test('Kriterium 4 beim Ändern: ungültiger Betrag, Eingaben und Hinweis bleiben', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({
      sollStaende: [
        stand('2026-12', 150000),
        stand('2027-04', 160000),
      ],
    }),
  );
  const res = await absenden(baseUrl, '/budgetposten/miete-1', {
    ...MIETE_FORMULAR,
    betrag: '12.345',
    abMonat: '2027-02',
  });
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.match(body, /id="fehler-betrag">Bitte höchstens zwei Stellen/);
  assert.match(body, /id="feld-betrag"[^>]*value="12.345"[^>]*aria-describedby="fehler-betrag hilfe-betrag hilfe-geplant"/);
  assert.match(body, /<option value="2027-02" selected>Februar 2027<\/option>/);
  assert.match(body, /id="hilfe-geplant">Schon geplant: ab April 2027/);
  assert.match(body, /action="\/budgetposten\/miete-1"/);
  assert.equal((await speicher.postenFinden('miete-1')).sollStaende.length, 2);
});

test('Ändern übernimmt nur bekannte Felder', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const res = await absenden(baseUrl, '/budgetposten/miete-1', { ...MIETE_FORMULAR, id: 'andere-id' });
  assert.equal(res.status, 303);
  assert.ok(await speicher.postenFinden('miete-1'));
  assert.equal(await speicher.postenFinden('andere-id'), null);
});

test('Kriterium 8: Bestätigung fragt nach, erst POST löscht Posten und Ist-Einträge', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  await speicher.postenSpeichern(posten({ id: 'essen-1', name: 'Lebensmittel' }));
  await speicher.istSetzen('miete-1', '2026-12', CHF(150000));
  await speicher.istSetzen('essen-1', '2026-12', CHF(64500));

  const res = await fetch(`${baseUrl}/budgetposten/miete-1/loeschen`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<h1>Posten löschen\?<\/h1>/);
  assert.match(body, /«Miete» wird gelöscht, zusammen mit allen eingetragenen Ausgaben. Das lässt sich nicht rückgängig machen./);
  assert.match(body, /<form method="post" action="\/budgetposten\/miete-1\/loeschen">\s*<button class="knopf knopf-loeschen" type="submit">Ja, Posten löschen<\/button>/);
  assert.match(body, /<a class="link-zurueck" href="\/budgetposten\/miete-1\/bearbeiten">Abbrechen<\/a>/);
  assert.match(body, /<a class="nav-link" href="\/budgetposten" aria-current="page">/);
  // Die Bestätigungsseite allein löscht nichts.
  assert.ok(await speicher.postenFinden('miete-1'));

  const loeschen = await absenden(baseUrl, '/budgetposten/miete-1/loeschen');
  assert.equal(loeschen.status, 303);
  assert.equal(loeschen.headers.get('location'), '/budgetposten');
  assert.equal(await speicher.postenFinden('miete-1'), null);
  assert.equal(await speicher.istFinden('miete-1', '2026-12'), null);
  // Andere Posten bleiben.
  assert.deepEqual(await speicher.istFinden('essen-1', '2026-12'), CHF(64500));
});

test('Kriterium 10: unbekannte IDs liefern 404', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten());
  const antworten = [
    await fetch(`${baseUrl}/budgetposten/gibt-es-nicht`),
    await fetch(`${baseUrl}/budgetposten/gibt-es-nicht/bearbeiten`),
    await fetch(`${baseUrl}/budgetposten/gibt-es-nicht/loeschen`),
    await absenden(baseUrl, '/budgetposten/gibt-es-nicht', MIETE_FORMULAR),
    await absenden(baseUrl, '/budgetposten/gibt-es-nicht/loeschen'),
  ];
  for (const res of antworten) {
    assert.equal(res.status, 404, res.url);
    await res.text();
  }
  assert.equal((await speicher.postenAlle()).length, 1);
});

test('Kriterium 9: Name und ID werden auf Bearbeiten- und Löschseite escaped', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(posten({ id: 'a"b<c', name: '<script>alert(1)</script>' }));
  const id = encodeURIComponent('a"b<c');

  const liste = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(liste, /href="\/budgetposten\/a%22b%3Cc\/bearbeiten"/);

  for (const adresse of [`/budgetposten/${id}/bearbeiten`, `/budgetposten/${id}/loeschen`]) {
    const body = await (await fetch(`${baseUrl}${adresse}`)).text();
    assert.doesNotMatch(body, /<script>alert/, adresse);
    assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/, adresse);
    assert.doesNotMatch(body, /a"b<c/, adresse);
  }
});

// Spec 004: Rhythmus und Fälligkeitsmonat gehören zum Soll-Stand. Ein
// geplanter Wechsel muss in Liste und Formular erkennbar sein.
test('Geplanter Rhythmus-Wechsel: Liste zeigt den heutigen Rhythmus und den geplanten', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({
      name: 'Versicherung',
      sollStaende: [
        stand('2026-12', 150000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: false }),
        stand('2027-04', 150000),
        stand('2027-06', 160000),
      ],
    }),
  );
  const liste = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(liste, /<span class="posten-neben">Einmal im Jahr, fällig im März<\/span>/);
  assert.match(liste, /<span class="posten-neben">Ab April 2027: CHF 1&#39;500.00 \(Jeden Monat\)<\/span>/);
  // Gleicher Rhythmus wie davor: nur der Betrag
  assert.match(liste, /<span class="posten-neben">Ab Juni 2027: CHF 1&#39;600.00<\/span>/);
  assert.doesNotMatch(liste, /<span class="posten-neben">Jeden Monat<\/span>/);

  const formular = await (await fetch(`${baseUrl}/budgetposten/miete-1/bearbeiten`)).text();
  assert.match(
    formular,
    /Schon geplant: ab April 2027 CHF 1&#39;500.00 \(Jeden Monat\) · ab Juni 2027 CHF 1&#39;600.00\. Diese Änderungen bleiben bestehen\./,
  );
});

test('Posten mit späterem Start: Liste zeigt den Rhythmus des ersten Soll-Stands', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(
    posten({
      name: 'Versicherung',
      sollStaende: [
        stand('2027-02', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 5, ansparen: false }),
        stand('2027-08', 60000, { zyklus: 'jaehrlich', faelligkeitsmonat: 9, ansparen: false }),
      ],
    }),
  );
  const liste = await (await fetch(`${baseUrl}/budgetposten`)).text();
  assert.match(liste, /<span class="posten-neben">Einmal im Jahr, fällig im Mai<\/span>/);
  assert.match(liste, /<span class="posten-neben">Startet im Februar 2027<\/span>/);
  assert.match(liste, /Ab August 2027: CHF 600.00 \(Einmal im Jahr, fällig im September\)/);
});
