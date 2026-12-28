// Tests für «Im Topf» auf der Seite «Ausgaben eintragen» (Spec 006, Teil 5b).
// Jeder Test startet die App mit einem frischen Speicher und dem festen
// Datum 10. Dezember 2026. Alle Daten sind erfunden.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');

const HEUTE = new Date('2026-12-10T12:00:00Z');
const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });
const soll = (abMonat, rappen, felder = {}) => ({
  abMonat,
  betrag: CHF(rappen),
  zyklus: 'monatlich',
  faelligkeitsmonat: null,
  ansparen: null,
  ...felder,
});

// Kriterium 1: CHF 240.00 jährlich, fällig im März, ansparen (CHF 20.00).
const RECHTSSCHUTZ = {
  id: 'p-rs',
  name: 'Rechtsschutz',
  sollStaende: [soll('2026-12', 24000, { zyklus: 'jaehrlich', faelligkeitsmonat: 3, ansparen: true })],
};
const NOTGROSCHEN = { id: 'p-n', name: 'Notgroschen', sollStaende: [soll('2026-12', 5000)] };
const KAUTION = { id: 'p-k', name: 'Kaution', sollStaende: [soll('2026-12', 1000)] };
const MIETE = { id: 'p-m', name: 'Miete', sollStaende: [soll('2026-12', 150000)] };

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

async function starteApp(t) {
  const speicher = erstelleSpeicher();
  for (const p of [RECHTSSCHUTZ, NOTGROSCHEN, KAUTION, MIETE]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-rs', 'Rechtsschutz', RECHTSSCHUTZ.id));
  await speicher.topfSpeichern(topf('t-n', 'Notgroschen', NOTGROSCHEN.id, { startbetrag: CHF(95000) }));
  await speicher.topfSpeichern(topf('t-k', 'Kaution', KAUTION.id, { startMonat: '2027-04', startbetrag: CHF(100000) }));
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { speicher, baseUrl: `http://localhost:${server.address().port}` };
}

async function seite(baseUrl, pfad) {
  const res = await fetch(`${baseUrl}${pfad}`);
  assert.equal(res.status, 200, pfad);
  return res.text();
}

// Die Feldzeile (div.ist-zeile) eines Postens.
function feldZeile(body, postenId) {
  const treffer = [...body.matchAll(/<div class="ist-zeile">[\s\S]*?\n {6}<\/div>/g)].find((t) =>
    t[0].includes(`id="feld-ist-${postenId}"`),
  );
  assert.ok(treffer, `Feldzeile für ${postenId}`);
  return treffer[0];
}

const TEIL = (text) => `<span class="neben-teil">${text}</span>`;
// Zustand mit kleinem Kreis (Spec 006b, Teil 5c): Kreis und erstes Wort
// bleiben zusammen, der Rest darf umbrechen.
const ZUSTAND = (zustand, symbol, erstes, rest) =>
  `<span class="neben-zustand"><span class="neben-teil"><span class="zustand-kreis zustand-${zustand} zustand-klein" aria-hidden="true">${symbol}</span>${erstes}</span>${rest}</span>`;

test('Kriterium 2: «Im Topf» und «Bis März 2027 fehlen» unter dem Feld', async (t) => {
  const { baseUrl } = await starteApp(t);
  const rs = feldZeile(await seite(baseUrl, '/monat/2026-12/ist'), 'p-rs');
  assert.ok(
    rs.includes(
      `<p class="hilfe" id="hilfe-topf-p-rs">${TEIL('Im Topf: CHF\u00a00.00')}&nbsp;· ${ZUSTAND('fehlt', '◔', 'Bis', ' März 2027 fehlen CHF\u00a0160.00')}</p>`,
    ),
    rs,
  );
  // Screenreader hören Plan und Topf.
  assert.match(rs, /aria-describedby="hilfe-ist-p-rs hilfe-topf-p-rs"/);
  // Kein Link im Formular.
  assert.doesNotMatch(rs, /<a |Rechnung bezahlt erfassen/);
});

test('Stand zählt das gespeicherte Ist; reicht es, steht nur «Im Topf»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.topfIstSetzen('t-rs', '2026-12', CHF(20000));
  const body = await seite(baseUrl, '/monat/2026-12/ist');
  assert.ok(feldZeile(body, 'p-rs').includes(`${TEIL('Im Topf: CHF\u00a0200.00')}</p>`));
  assert.doesNotMatch(feldZeile(body, 'p-rs'), /fehlen|Reicht bis/);
  // Reserve: nur der Stand.
  assert.ok(feldZeile(body, 'p-n').includes(`<p class="hilfe" id="hilfe-topf-p-n">${TEIL('Im Topf: CHF\u00a0950.00')}</p>`));
});

test('Nach der Auszahlung im März: «Rechnung März 2027 bezahlt»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.bewegungSpeichern({
    id: 'b1',
    topfId: 't-rs',
    monat: '2027-03',
    art: 'auszahlung',
    betrag: CHF(24000),
    text: '',
  });
  const rs = feldZeile(await seite(baseUrl, '/monat/2027-03/ist'), 'p-rs');
  assert.ok(rs.includes(ZUSTAND('bezahlt', '✓', 'Rechnung', ' März 2027 bezahlt')), rs);
  assert.doesNotMatch(rs, /fehlen/);
});

test('Keine Topf-Zeile vor dem Startmonat und bei Posten ohne Topf', async (t) => {
  const { baseUrl } = await starteApp(t);
  const body = await seite(baseUrl, '/monat/2026-12/ist');
  for (const id of ['p-k', 'p-m']) {
    const z = feldZeile(body, id);
    assert.doesNotMatch(z, /hilfe-topf-|Im Topf/);
    assert.match(z, new RegExp(`aria-describedby="hilfe-ist-${id}"`));
  }
});

test('Nach einem Fehler: Meldung vor der Topf-Zeile, beide beschrieben', async (t) => {
  const { baseUrl } = await starteApp(t);
  const res = await fetch(`${baseUrl}/monat/2026-12/ist`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ 'ist-p-rs': 'abc' }),
  });
  const rs = feldZeile(await res.text(), 'p-rs');
  assert.match(rs, /aria-describedby="fehler-ist-p-rs hilfe-ist-p-rs hilfe-topf-p-rs"/);
  assert.ok(rs.indexOf('class="feld-fehler"') < rs.indexOf('id="hilfe-topf-p-rs"'), rs);
});

// Spec 008, Teil 1: Das Ist eines Topf-Postens gehört ab dem Start dem
// Topf. Vor dem Start bleibt es beim Posten. Auf der Seite sieht beides
// gleich aus.
test('Speichern: Ist geht ab dem Start zum Topf, davor zum Posten; die Seite zeigt es gleich', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  const res = await fetch(`${baseUrl}/monat/2026-12/ist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ 'ist-p-rs': '20', 'ist-p-k': '10', 'ist-p-m': '1500' }),
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  // Rechtsschutz läuft schon: beim Topf. Kaution startet erst im April: beim Posten.
  assert.deepEqual((await speicher.topfIstVerlauf('t-rs')).get('2026-12'), CHF(2000));
  assert.equal(await speicher.istFinden('p-rs', '2026-12'), null);
  assert.deepEqual(await speicher.istFinden('p-k', '2026-12'), CHF(1000));
  assert.deepEqual([...(await speicher.topfIstVerlauf('t-k')).keys()], []);
  assert.deepEqual(await speicher.istFinden('p-m', '2026-12'), CHF(150000));

  const body = await seite(baseUrl, '/monat/2026-12/ist');
  assert.match(feldZeile(body, 'p-rs'), /value="20.00"/);
  assert.match(feldZeile(body, 'p-k'), /value="10.00"/);
});
