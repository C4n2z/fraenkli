// Tests für die Seite «Töpfe» (Spec 006, Teil 2a). Jeder Test startet die App mit einem frischen, leeren Speicher und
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

const RECHTSSCHUTZ = {
  id: 'p-rechtsschutz',
  name: 'Rechtsschutz',
  sollStaende: [stand('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
};
const KAUTION = { id: 'p-kaution', name: 'Kaution', sollStaende: [stand('2026-12', 1000)] };
const URLAUB = { id: 'p-urlaub', name: 'Urlaub', sollStaende: [stand('2026-12', 20000)] };

const topf = (id, name, postenId, felder = {}) => ({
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
  for (const adresse of ['/monat/2026-12', '/budgetposten', '/toepfe']) {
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
  });
  // Kriterium 14: Sparziel
  await speicher.topfSpeichern(
    topf('t-u', 'Urlaub', URLAUB.id, { startbetrag: CHF(80000), zielbetrag: CHF(300000) }),
  );
  await speicher.istSetzen(URLAUB.id, '2026-12', CHF(20000));

  const { body } = await seite(baseUrl);
  // Kopf: Summe 0 − 200 + 1'000 = 800, interne Schulden 1'200
  assert.match(
    body,
    /<h1>Töpfe<\/h1>\s*<div class="kopf-stand">\s*<p class="kopf-zahl-titel">Stand Ende Dezember 2026<\/p>\s*<p class="kopf-zahl">CHF 800.00<\/p>\s*<p class="kopf-hinweis">Interne Schulden CHF 1&#39;200.00<\/p>/,
  );
  // Alphabetisch: Kaution, Rechtsschutz, Urlaub
  assert.ok(body.indexOf('>Kaution<') < body.indexOf('>Rechtsschutz<'));
  assert.ok(body.indexOf('>Rechtsschutz<') < body.indexOf('>Urlaub<'));
  // Kaution: negativer Stand rötlich, Reserve und Schuld, Minus-Hinweis
  assert.match(
    body,
    /<span class="posten-name">Kaution<\/span> <span class="betrag betrag-minus"><span class="nur-vorlesen">Stand: <\/span>CHF -200.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Reserve<\/span>&nbsp;· <span class="neben-teil">Schuld CHF 1&#39;200.00<\/span><\/span>\s*<span class="posten-neben">Ende Dezember 2026 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung\?<\/span>/,
  );
  // Rechtsschutz: Rechnung, «Bis März 2027 fehlen CHF 160.00»
  assert.match(
    body,
    /<span class="posten-name">Rechtsschutz<\/span> <span class="betrag"><span class="nur-vorlesen">Stand: <\/span>CHF 0.00<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Rechnung<\/span>&nbsp;· <span class="neben-teil">Bis März 2027 fehlen CHF 160.00<\/span><\/span>\s*<\/span>/,
  );
  // Urlaub: Sparziel mit Fortschritt
  assert.match(
    body,
    /<span class="neben-teil">Sparziel<\/span>&nbsp;· <span class="neben-teil">CHF 1&#39;000.00 von CHF 3&#39;000.00 \(33 %\)<\/span>/,
  );
  // Kein Minus-Hinweis bei den anderen
  assert.equal(body.match(/wäre der Topf im Minus/g).length, 1);
});

test('Liste: «Reicht bis …» (Kriterium 3), keine Schulden im Kopf ohne Schuld', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(RECHTSSCHUTZ);
  await speicher.topfSpeichern(topf('t-r', 'Rechtsschutz', RECHTSSCHUTZ.id, { startbetrag: CHF(20000) }));
  const { body } = await seite(baseUrl);
  assert.match(body, /<span class="neben-teil">Reicht bis März 2027<\/span>/);
  assert.match(body, /<p class="kopf-zahl">CHF 200.00<\/p>/);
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
    /<span class="posten-name">Kaution<\/span><\/span>\s*<span class="posten-neben"><span class="neben-teil">Reserve<\/span>&nbsp;· <span class="neben-teil">Startet im Februar 2027<\/span><\/span>/,
  );
  assert.match(body, /<p class="kopf-zahl">CHF 0.00<\/p>/);
});

test('Kriterium 18: Name mit Script wird in der Liste als Text gezeigt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.postenSpeichern(KAUTION);
  await speicher.topfSpeichern(topf('t-k', '<script>alert(1)</script>', KAUTION.id));
  const { body } = await seite(baseUrl);
  assert.doesNotMatch(body, /<script>alert/);
  assert.match(body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('Sicherheits-Header auf der Seite «Töpfe»', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/toepfe`);
  assert.match(res.headers.get('content-security-policy'), /form-action 'self'/);
});
