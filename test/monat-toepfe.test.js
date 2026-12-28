// Tests für Töpfe in der Monatsansicht (Spec 006, Teil 5a).
// Jeder Test startet die App mit einem frischen Speicher und dem festen
// Datum 10. Dezember 2026. Die Nummern beziehen sich auf die
// Akzeptanzkriterien der Spec. Alle Daten sind erfunden.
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
const KAUTION = { id: 'p-k', name: 'Kaution', sollStaende: [soll('2026-12', 1000)] };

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
const bewegung = (id, topfId, monat, art, rappen, text = '') => ({
  id,
  topfId,
  monat,
  art,
  betrag: CHF(rappen),
  text,
  // Entnahme und Ausgleich brauchen einen Schuldner (Spec 006b), hier das
  // gemeinsame Konto.
  schuldner: art === 'auszahlung' ? null : { art: 'konto', id: null, text: '' },
});

async function starteApp(t, { rsName = 'Rechtsschutz' } = {}) {
  const speicher = erstelleSpeicher();
  for (const p of [KAUTION, RECHTSSCHUTZ]) await speicher.postenSpeichern(p);
  await speicher.topfSpeichern(topf('t-rs', rsName, RECHTSSCHUTZ.id));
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

// Die Zeile (li) eines Postens in der Monatsansicht.
function zeile(body, name) {
  const treffer = [...body.matchAll(/<li class="posten[^"]*">[\s\S]*?<\/li>/g)].find((t) =>
    t[0].includes(`">${name}<span class="nur-vorlesen">, Ausgaben eintragen</span></a>`),
  );
  assert.ok(treffer, `Zeile für ${name}`);
  return treffer[0];
}

const TEIL = (text) => `<span class="neben-teil">${text}</span>`;
// Zustand mit kleinem Kreis (Spec 006b, Teil 5c): Kreis und erstes Wort
// bleiben zusammen, der Rest darf umbrechen.
// Eigene Zustandszeile: Kreis links, Text daneben.
const ZEILE = (zustand, symbol, text) =>
  `<span class="posten-neben zustand-zeile"><span class="zustand-kreis zustand-${zustand} zustand-klein" aria-hidden="true">${symbol}</span><span>${text}</span></span>`;
const ZUSTAND = (zustand, symbol, erstes, rest) =>
  `<span class="neben-zustand"><span class="neben-teil"><span class="zustand-kreis zustand-${zustand} zustand-klein" aria-hidden="true">${symbol}</span>${erstes}</span>${rest}</span>`;
const IM_TOPF_FEHLT_DEZEMBER = `${TEIL('Im Topf: CHF\u00a00.00')}&nbsp;· ${ZUSTAND('fehlt', '◔', 'Bis', ' März 2027 fehlen CHF\u00a0160.00')}`;

test('Kriterium 2: «Im Topf» und «Bis März 2027 fehlen» in der Postenzeile', async (t) => {
  const { baseUrl } = await starteApp(t);
  const rs = zeile(await seite(baseUrl, '/monat/2026-12'), 'Rechtsschutz');
  assert.ok(rs.includes(`<span class="posten-neben">${IM_TOPF_FEHLT_DEZEMBER}</span>`), rs);
  // teile() kommt aus src/views/toepfe.js und kennt Zustände.
  assert.doesNotMatch(rs, /\[object Object\]/);
  // Die Zeile bleibt ein einziger Link.
  assert.equal((rs.match(/<a /g) ?? []).length, 1);
});

test('Reicht es: «Reicht bis …» steht nicht in der Monatsansicht, nur der Stand', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.topfSpeichern(topf('t-rs', 'Rechtsschutz', RECHTSSCHUTZ.id, { startbetrag: CHF(20000) }));
  const rs = zeile(await seite(baseUrl, '/monat/2026-12'), 'Rechtsschutz');
  assert.ok(rs.includes(`<span class="posten-neben">${TEIL('Im Topf: CHF\u00a0200.00')}</span>`), rs);
  assert.doesNotMatch(rs, /Reicht bis/);
});

test('Vor dem Startmonat keine Topf-Infos, danach nur der Stand (Reserve)', async (t) => {
  const { baseUrl } = await starteApp(t);
  assert.doesNotMatch(zeile(await seite(baseUrl, '/monat/2027-03'), 'Kaution'), /Im Topf/);
  const april = zeile(await seite(baseUrl, '/monat/2027-04'), 'Kaution');
  assert.ok(april.includes(`<span class="posten-neben">${TEIL('Im Topf: CHF\u00a01&#39;000.00')}</span>`), april);
});

test('Kriterium 5: Minus-Hinweis als eigene Nebenzeile; ein Ist lässt ihn verschwinden', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.bewegungSpeichern(bewegung('b1', 't-rs', '2026-12', 'auszahlung', 1000));
  const hinweis = ZEILE('minus', '–', 'Ende Dezember 2026 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung?');
  assert.ok(zeile(await seite(baseUrl, '/monat/2026-12'), 'Rechtsschutz').includes(hinweis));
  await speicher.topfIstSetzen('t-rs', '2026-12', CHF(2000));
  assert.ok(!zeile(await seite(baseUrl, '/monat/2026-12'), 'Rechtsschutz').includes(hinweis));
});

test('Fälligkeitsmonat: Block «Diesen Monat fällig» mit Link zum Formular', async (t) => {
  const { baseUrl } = await starteApp(t);
  const maerz = await seite(baseUrl, '/monat/2027-03');
  assert.match(maerz, /<h2 class="zwischentitel">Diesen Monat fällig<\/h2>/);
  assert.ok(
    maerz.includes(
      '<li><a class="link-neben" href="/toepfe/t-rs/auszahlung/neu?monat=2027-03"><span>Rechtsschutz: Rechnung bezahlt erfassen<span aria-hidden="true">&nbsp;›</span></span></a></li>',
    ),
    maerz,
  );
  assert.match(zeile(maerz, 'Rechtsschutz'), /Rechnung diesen Monat fällig/);
  // Ausserhalb des Fälligkeitsmonats kein Block.
  assert.doesNotMatch(await seite(baseUrl, '/monat/2027-02'), /Diesen Monat fällig/);
});

// Seit Spec 008, Teil 4c zeigt die Zeile nach der Bezahlung die nächste
// Fälligkeit statt keiner.
test('Nach der Auszahlung: «Rechnung März 2027 bezahlt», kein Block, die nächste Fälligkeit «fällig im März 2028»', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.bewegungSpeichern(bewegung('b1', 't-rs', '2027-03', 'auszahlung', 24000));
  const maerz = await seite(baseUrl, '/monat/2027-03');
  const rs = zeile(maerz, 'Rechtsschutz');
  assert.ok(rs.includes(ZUSTAND('bezahlt', '✓', 'Rechnung', ' März 2027 bezahlt')), rs);
  assert.ok(rs.includes(TEIL('fällig im März 2028')), rs);
  assert.doesNotMatch(rs, /Rechnung diesen Monat fällig|fehlen/);
  assert.doesNotMatch(maerz, /Diesen Monat fällig/);
});

test('Liste und Detailseite zeigen «bezahlt» statt «Reicht es?» im Fälligkeitsmonat', async (t) => {
  const speicher = erstelleSpeicher();
  await speicher.postenSpeichern(RECHTSSCHUTZ);
  await speicher.topfSpeichern(topf('t-rs', 'Rechtsschutz', RECHTSSCHUTZ.id));
  await speicher.bewegungSpeichern(bewegung('b1', 't-rs', '2027-03', 'auszahlung', 24000));
  const app = erstelleApp({ speicher, jetzt: () => new Date('2027-03-10T12:00:00Z') });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://localhost:${server.address().port}`;

  const liste = await seite(baseUrl, '/toepfe');
  // Liste gekürzt, weil «Rechnung» schon in der Zeile darüber steht
  // (Entscheid von Can, 23.12.2026). Zustand auf eigener Zeile (Teil 5c).
  assert.ok(
    liste.includes(
      `<span class="posten-neben">${TEIL('Rechnung')}</span>\n          ${ZEILE('bezahlt', '✓', 'März 2027 bezahlt')}`,
    ),
    liste,
  );
  assert.doesNotMatch(liste, /Rechnung März 2027 bezahlt/);
  const detail = await seite(baseUrl, '/toepfe/t-rs');
  // Spec 006b, Teil 5a: Zustand als Chip mit Symbol ✓ (Leitsatz 12).
  assert.match(
    detail,
    /<p class="zustand-chip"><span class="zustand-kreis zustand-bezahlt" aria-hidden="true">✓<\/span><span>Rechnung März 2027 bezahlt<\/span><\/p>/,
  );
  assert.doesNotMatch(detail, /Reicht bis|fehlen/);
});

test('Kriterium 11: Ausgleich im Mai zählt dort zu «verplant», April bleibt', async (t) => {
  const { baseUrl, speicher } = await starteApp(t);
  await speicher.personSpeichern({ id: 'alex', name: 'Alex', beitragsStaende: [{ abMonat: '2026-12', betrag: CHF(500000) }] });
  await speicher.bewegungSpeichern(bewegung('e1', 't-k', '2027-04', 'entnahme', 20000, 'Waschmaschine repariert'));
  await speicher.bewegungSpeichern(bewegung('a1', 't-k', '2027-05', 'ausgleich', 5000));
  // Verplant ohne Ausgleich: Kaution CHF 10.00 + Rechtsschutz CHF 20.00.
  assert.match(await seite(baseUrl, '/monat/2027-04'), /verplant CHF\u00a030\.00/);
  const mai = await seite(baseUrl, '/monat/2027-05');
  assert.match(mai, /verplant CHF\u00a080\.00/);
  assert.match(mai, /Rest CHF\u00a04&#39;920\.00/);
});

test('Formular «Auszahlung erfassen»: ?monat= wählt den Monat vor, Ungültiges wird ignoriert', async (t) => {
  const { baseUrl } = await starteApp(t);
  const gewaehlt = (body) => body.match(/<option value="([^"]*)" selected>/)[1];
  assert.equal(gewaehlt(await seite(baseUrl, '/toepfe/t-rs/auszahlung/neu?monat=2027-03')), '2027-03');
  assert.equal(gewaehlt(await seite(baseUrl, '/toepfe/t-rs/auszahlung/neu')), '2026-12');
  for (const falsch of ['2027-13', 'abc', '2026-11', '2027-03&monat=2027-04']) {
    const pfad = `/toepfe/t-rs/auszahlung/neu?monat=${falsch}`;
    assert.equal(gewaehlt(await seite(baseUrl, pfad)), '2026-12', falsch);
  }
});

test('Kriterium 18: Topfname mit Script wird im Block «Diesen Monat fällig» als Text gezeigt', async (t) => {
  const { baseUrl } = await starteApp(t, { rsName: '<script>x</script>' });
  const maerz = await seite(baseUrl, '/monat/2027-03');
  assert.ok(maerz.includes('&lt;script&gt;x&lt;/script&gt;: Rechnung bezahlt erfassen'));
  assert.doesNotMatch(maerz, /<script>x/);
});
