// Erstellt die Express-App mit allen Routen.
// Startet selbst keinen Server: das macht src/server.js.
// So können die Tests die App auf einem freien Port starten.
const path = require('node:path');
const express = require('express');
const { seiteMonat } = require('./views/monat');
const { seiteIstEintragen } = require('./views/ist');
const { istEingabePruefen, wieGeplantVorschlagen, markiertLesen } = require('./ist');
const {
  seitePostenliste,
  seiteNeuerPosten,
  seitePostenBearbeiten,
  seitePostenLoeschen,
} = require('./views/budgetposten');
const { postenEingabePruefen, neuerPosten, postenAendern } = require('./budgetposten');
const { aktuellerMonat, istGueltigerMonat } = require('./monat');
const { monatsUebersicht } = require('./monatsansicht');
const { nichtGefunden, fehlerBehandeln } = require('./fehlerbehandlung');
const { beitraegeRouten } = require('./beitraege-routen');
const { toepfeRouten } = require('./toepfe-routen');
const { gemeinsamerBeitrag } = require('./beitraege');
const {
  ausgleicheIn,
  topfZusammenfassung,
  bewegungenFuerTopf,
  inOffenerSchuld,
  topfInMonat,
  teilPostenIds,
  postenLoeschFolgen,
} = require('./toepfe');

// Sicherheits-Header für jede Antwort.
// - Content-Security-Policy: Der Browser lädt nur Dateien von Fränkli selbst,
//   führt kein eingeschleustes Script und keinen Inline-Style aus, schickt
//   Formulare nur an Fränkli und zeigt Fränkli nicht in fremden Rahmen.
// - X-Content-Type-Options: Der Browser rät den Dateityp nicht selbst.
// - Referrer-Policy: Beim Verlassen der Seite wird keine Adresse weitergegeben.
const SICHERHEITS_HEADER = {
  'Content-Security-Policy':
    "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

// Grenzen für Formulardaten (Spec 002, «Sicherheit»). Ein Formular für einen
// Posten hat 7 Felder und braucht weit unter 1 KB. Grössere Anfragen lehnt
// der Parser mit 413 ab, kaputte mit 400 (siehe src/fehlerbehandlung.js).
const FORMULAR_GRENZEN = { extended: false, limit: '10kb', parameterLimit: 20 };

// «Ausgaben eintragen» hat ein Feld pro Zeile des Monats (Posten oder Topf
// mit mehreren Posten, Spec 008), darum reichen die 20 Felder oben dort
// nicht. Ein Haushalt hat etwa 30 bis 50 Posten; mit 200 Feldern bleibt
// viel Reserve. Ein Feld besteht aus «ist-» und der ID (40 Zeichen, bei
// einem Topf mit «topf-» 45), «=», dem Betrag und «&». Ein üblicher Betrag
// wie 1'000'000.00 ist mit kodierten Apostrophen (%27) 16 Zeichen lang, das
// Feld also höchstens 63. Der längste gültige Betrag (20 Zeichen, siehe
// betragLesen, z. B. 0'000'001'000'000.00) ist kodiert 28 Zeichen lang, das
// Feld also höchstens 75. 200 Felder sind damit höchstens rund 15 KB, also
// 20 KB.
// Mehr Felder oder mehr Daten lehnt der Parser mit 413 ab.
const IST_FORMULAR_GRENZEN = { extended: false, limit: '20kb', parameterLimit: 200 };

// «Neuer Topf» hat 9 Felder und ein Häkchen je freiem Posten (Spec 008,
// Teil 5a), darum reichen die 20 Felder oben dort nicht. Mit 100 Feldern
// bleibt Platz für etwa 90 Posten. Ein Häkchen ist «postenId=», die ID
// (höchstens 36 Zeichen) und «&», also höchstens 46 Zeichen; 100 Felder
// bleiben damit unter 5 KB, dazu die übrigen Felder: 10 KB reichen.
// Mehr Felder oder mehr Daten lehnt der Parser mit 413 ab.
const TOPF_FORMULAR_GRENZEN = { extended: false, limit: '10kb', parameterLimit: 100 };

// Nur diese Felder werden aus dem Formular übernommen.
function postenFormular(body) {
  const daten = body ?? {};
  return {
    name: daten.name,
    betrag: daten.betrag,
    zyklus: daten.zyklus,
    faelligkeitsmonat: daten.faelligkeitsmonat,
    ansparen: daten.ansparen,
    fest: daten.fest,
    abMonat: daten.abMonat,
  };
}

// speicher: das Repository (siehe src/repository/speicher.js).
// jetzt:    liefert das aktuelle Datum. Tests geben ein festes Datum vor.
function erstelleApp({ speicher, jetzt = () => new Date() } = {}) {
  if (!speicher) throw new TypeError('erstelleApp braucht einen Speicher');
  if (typeof jetzt !== 'function') throw new TypeError('jetzt muss eine Funktion sein');

  const app = express();

  // Nicht verraten, welche Server-Software läuft.
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set(SICHERHEITS_HEADER);
    next();
  });

  // CSS und andere feste Dateien. index: false verhindert, dass ein
  // Ordner als Seite ausgeliefert wird.
  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { index: false }));

  // Die Startseite ist der aktuelle Monat. Die Umleitung hängt vom Datum ab,
  // darum darf der Browser sie nicht speichern.
  app.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.redirect(302, `/monat/${aktuellerMonat(jetzt())}`);
  });

  // Monatsansicht. Ein ungültiger Monat (zum Beispiel 2026-13) geht mit
  // next() weiter bis zur 404-Seite.
  // Soll, Ist und Übrig aller Posten eines Monats aus dem Speicher. Der
  // gemeinsame Beitrag aller Personen ergibt den Rest (Spec 005).
  // Gehört ein Posten im Monat zu einem Topf, ist sein Ist das Ist des
  // Topfs (Spec 008). Hat der Topf im Monat mehrere Teil-Posten, macht
  // monatsUebersicht daraus eine Topf-Zeile mit dem Ist aus istJeTopf; bei
  // genau einem bleibt die Zeile beim Posten, mit dem Ist des Topfs.
  async function uebersichtLaden(monat) {
    const posten = await speicher.postenAlle();
    const toepfe = await speicher.toepfeAlle();
    const istJeTopf = new Map();
    for (const topf of toepfe) {
      const ist = (await speicher.topfIstVerlauf(topf.id)).get(monat);
      if (ist) istJeTopf.set(topf.id, ist);
    }
    const istJePosten = new Map();
    for (const p of posten) {
      const topf = topfInMonat(toepfe, p.id, monat);
      const ist = topf ? istJeTopf.get(topf.id) : await speicher.istFinden(p.id, monat);
      if (ist) istJePosten.set(p.id, ist);
    }
    const beitrag = gemeinsamerBeitrag(await speicher.personenAlle(), monat);
    const ausgleich = ausgleicheIn(await speicher.bewegungenAlle(), monat);
    return monatsUebersicht(posten, istJePosten, monat, {
      beitrag,
      ausgleich,
      toepfe: await toepfeJePosten(posten, toepfe, monat),
      istJeTopf,
    });
  }

  // Map postenId → { topf, zusammenfassung } für alle Posten, die im Monat
  // Teil-Posten eines Topfs sind (Spec 006, 008). Die Zusammenfassung gilt
  // für den angezeigten Monat. Der Stand zählt auch Rückzahlungen eines
  // Topfs an andere Töpfe (Spec 006b). Vor dem Start gehört kein Posten zum
  // Topf, darum fehlt er dann.
  async function toepfeJePosten(posten, toepfe, monat) {
    const jePosten = new Map();
    const alle = await speicher.bewegungenAlle();
    for (const topf of toepfe) {
      const ids = teilPostenIds(topf, monat);
      if (ids.length === 0) continue;
      const daten = {
        topf,
        postenListe: posten,
        ist: await speicher.topfIstVerlauf(topf.id),
        bewegungen: bewegungenFuerTopf(topf.id, alle),
      };
      // bewegungen auch für «fällig im …» der Postenzeile (Spec 008, Teil 4c).
      const eintrag = { topf, bewegungen: daten.bewegungen, zusammenfassung: topfZusammenfassung(daten, monat) };
      for (const id of ids) jePosten.set(id, eintrag);
    }
    return jePosten;
  }

  app.get('/monat/:monat', async (req, res, next) => {
    const { monat } = req.params;
    if (!istGueltigerMonat(monat)) return next();
    res.type('html').send(seiteMonat({ monat, uebersicht: await uebersichtLaden(monat) }));
  });

  // Formular «Ausgaben eintragen» für alle Posten des Monats.
  app.get('/monat/:monat/ist', async (req, res, next) => {
    const { monat } = req.params;
    if (!istGueltigerMonat(monat)) return next();
    res.type('html').send(seiteIstEintragen({ monat, uebersicht: await uebersichtLaden(monat) }));
  });

  // Ist-Beträge speichern. Alles oder nichts: Hat ein Feld einen Fehler, wird
  // nichts gespeichert und das Formular mit den Eingaben nochmals gezeigt
  // (400). Sonst speichern und zurück zum Monat (Post/Redirect/Get).
  // Nur Posten, die in diesem Monat erscheinen, bekommen ein Ist.
  //
  // Mit aktion=vorschlag («Wie geplant übernehmen», Spec 007) wird nichts
  // gespeichert und nichts geprüft: Die Seite kommt mit den getippten Werten
  // und den Vorschlägen für leere Felder zurück (200). Gespeichert wird erst
  // mit «Speichern». Das versteckte Feld «vorgeschlagen» hält die Marke
  // «wie geplant» bis dahin, auch nach einem Fehler.
  app.post('/monat/:monat/ist', express.urlencoded(IST_FORMULAR_GRENZEN), async (req, res, next) => {
    const { monat } = req.params;
    if (!istGueltigerMonat(monat)) return next();
    const uebersicht = await uebersichtLaden(monat);
    const { zeilen } = uebersicht;
    const { eingabe, werte, fehler } = istEingabePruefen(
      zeilen.map((z) => ({ id: z.schluessel })),
      req.body,
    );
    const markiert = markiertLesen(zeilen, eingabe, req.body?.vorgeschlagen);
    if (req.body?.aktion === 'vorschlag') {
      const vorschlag = wieGeplantVorschlagen(zeilen, eingabe);
      return res
        .type('html')
        .send(seiteIstEintragen({ monat, uebersicht, eingabe, markiert, vorschlag }));
    }
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seiteIstEintragen({ monat, uebersicht, eingabe, fehler, markiert }));
    }
    // Das Ist eines Topf-Postens gehört in diesem Monat dem Topf (Spec 008),
    // ebenso das Ist einer Topf-Zeile.
    const toepfe = await speicher.toepfeAlle();
    for (const z of zeilen) {
      if (!werte.has(z.schluessel)) continue;
      const betrag = werte.get(z.schluessel);
      const topf = z.art === 'topf' ? z.topf.topf : topfInMonat(toepfe, z.posten.id, monat);
      if (topf) await speicher.topfIstSetzen(topf.id, monat, betrag);
      else await speicher.istSetzen(z.posten.id, monat, betrag);
    }
    res.redirect(303, `/monat/${monat}`);
  });

  // Alle Töpfe mit ihren eigenen Bewegungen: für «Im Topf …», «fällig im …»
  // (bezahlte Rechnungen) und die Löschsperren.
  async function toepfeMitBewegungen() {
    const eintraege = [];
    for (const topf of await speicher.toepfeAlle()) {
      eintraege.push({ topf, bewegungen: await speicher.bewegungenZuTopf(topf.id) });
    }
    return eintraege;
  }

  app.get('/budgetposten', async (req, res) => {
    const posten = await speicher.postenAlle();
    const toepfe = await toepfeMitBewegungen();
    res.type('html').send(seitePostenliste({ posten, toepfe, monat: aktuellerMonat(jetzt()) }));
  });

  app.get('/budgetposten/neu', (req, res) => {
    res.type('html').send(seiteNeuerPosten({ heute: aktuellerMonat(jetzt()) }));
  });

  // Neuer Posten. Bei Fehlern das Formular mit den Eingaben und Meldungen
  // nochmals zeigen (400). Sonst speichern und auf die Liste umleiten
  // (Post/Redirect/Get: Neuladen speichert nichts doppelt).
  app.post('/budgetposten', express.urlencoded(FORMULAR_GRENZEN), async (req, res) => {
    const eingabe = postenFormular(req.body);
    const { werte, fehler } = postenEingabePruefen(eingabe, { andere: await speicher.postenAlle() });
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seiteNeuerPosten({ eingabe, fehler, heute: aktuellerMonat(jetzt()) }));
    }
    await speicher.postenSpeichern(neuerPosten(werte));
    res.redirect(303, '/budgetposten');
  });

  // Die folgenden Routen brauchen einen bestehenden Posten. Gibt es die ID
  // nicht, geht es mit next() weiter bis zur 404-Seite.

  app.get('/budgetposten/:id/bearbeiten', async (req, res, next) => {
    const posten = await speicher.postenFinden(req.params.id);
    if (!posten) return next();
    res.type('html').send(seitePostenBearbeiten({ posten, heute: aktuellerMonat(jetzt()) }));
  });

  // Änderung speichern. Gleiche Prüfung wie bei «neu»; der Posten selbst
  // zählt nicht als «gleicher Name». Das Soll bekommt einen neuen Stand ab
  // dem gewählten Monat (siehe postenAendern in src/budgetposten.js).
  app.post('/budgetposten/:id', express.urlencoded(FORMULAR_GRENZEN), async (req, res, next) => {
    const posten = await speicher.postenFinden(req.params.id);
    if (!posten) return next();
    const eingabe = postenFormular(req.body);
    // Bei mehreren Töpfen nacheinander nennt die Meldung den jüngsten.
    const topf = (await speicher.toepfeZuPosten(posten.id)).at(-1) ?? null;
    const { werte, fehler } = postenEingabePruefen(eingabe, {
      andere: await speicher.postenAlle(),
      eigeneId: posten.id,
      topfName: topf ? topf.name : null,
    });
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seitePostenBearbeiten({ posten, eingabe, fehler, heute: aktuellerMonat(jetzt()) }));
    }
    await speicher.postenSpeichern(postenAendern(posten, werte));
    res.redirect(303, '/budgetposten');
  });

  // Posten, seine Töpfe und welche Sperre gilt, oder null, wenn es den
  // Posten nicht gibt. Ein Posten kann nacheinander zu mehreren Töpfen
  // gehören (Spec 008); jeder steht mit dem, was mit ihm passiert (folgen,
  // siehe postenLoeschFolgen), in der Reihenfolge, in der der Posten
  // dazukam. sperre ist null oder { art, topf, folgen } für den ersten
  // Topf, der sperrt:
  //   'rechnungen' für den Posten ist im Topf eine Rechnung erfasst, der
  //                Topf bleibt (Spec 008, Kriterium 11)
  //   'luecke'     der Topf hätte danach einen Monat ohne Posten
  //   'schulden'   der Topf wird mitgelöscht und hat noch offene Schulden
  //                oder schuldet einem anderen Topf (Spec 006b, «Löschen»)
  async function postenZumLoeschen(id) {
    const posten = await speicher.postenFinden(id);
    if (!posten) return null;
    const heute = aktuellerMonat(jetzt());
    const eintraege = await toepfeMitBewegungen();
    const toepfe = [];
    let sperre = null;
    for (const topf of await speicher.toepfeZuPosten(posten.id)) {
      const eigene = eintraege.find((e) => e.topf.id === topf.id).bewegungen;
      const folgen = postenLoeschFolgen(topf, posten.id, eigene);
      toepfe.push({ topf, folgen });
      if (sperre) continue;
      let art = null;
      if (folgen.topfBleibt) {
        if (folgen.rechnungen > 0) art = 'rechnungen';
        else if (folgen.luecke !== null) art = 'luecke';
      } else if (inOffenerSchuld({ art: 'topf', id: topf.id }, eintraege)) {
        art = 'schulden';
      }
      if (art) sperre = { art, topf, folgen };
    }
    return { posten, toepfe, sperre, heute };
  }

  // Bestätigungsseite. Ein GET löscht nie etwas.
  app.get('/budgetposten/:id/loeschen', async (req, res, next) => {
    const daten = await postenZumLoeschen(req.params.id);
    if (!daten) return next();
    res.type('html').send(seitePostenLoeschen(daten));
  });

  // Löschen ausführen: Posten, alle seine Ist-Einträge und ein allfälliger
  // Topf mit seinen Bewegungen (Spec 006). Hat der Topf noch andere Posten,
  // bleibt er (Spec 008). Gilt eine Sperre, wird nichts gelöscht: 409 mit
  // derselben Seite.
  app.post('/budgetposten/:id/loeschen', async (req, res, next) => {
    const daten = await postenZumLoeschen(req.params.id);
    if (!daten) return next();
    if (daten.sperre) {
      return res.status(409).type('html').send(seitePostenLoeschen(daten));
    }
    await speicher.postenLoeschen(daten.posten.id);
    res.redirect(303, '/budgetposten');
  });

  // Seite «Beiträge» mit allen Unterseiten (Spec 005), in eigener Datei.
  app.use('/beitraege', beitraegeRouten({ speicher, jetzt, formularGrenzen: FORMULAR_GRENZEN }));

  // Seite «Töpfe» (Spec 006), in eigener Datei.
  app.use(
    '/toepfe',
    toepfeRouten({
      speicher,
      jetzt,
      formularGrenzen: FORMULAR_GRENZEN,
      topfFormularGrenzen: TOPF_FORMULAR_GRENZEN,
    }),
  );

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(nichtGefunden);
  app.use(fehlerBehandeln);

  return app;
}

module.exports = { erstelleApp };
