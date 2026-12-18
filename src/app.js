// Erstellt die Express-App mit allen Routen.
// Startet selbst keinen Server: das macht src/server.js.
// So können die Tests die App auf einem freien Port starten.
const path = require('node:path');
const express = require('express');
const { seiteMonat } = require('./views/monat');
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
// Posten hat 5 Felder und braucht weit unter 1 KB. Grössere Anfragen lehnt
// der Parser mit 413 ab, kaputte mit 400 (siehe src/fehlerbehandlung.js).
const FORMULAR_GRENZEN = { extended: false, limit: '10kb', parameterLimit: 20 };

// Nur diese Felder werden aus dem Formular übernommen.
function postenFormular(body) {
  const daten = body ?? {};
  return {
    name: daten.name,
    betrag: daten.betrag,
    zyklus: daten.zyklus,
    faelligkeitsmonat: daten.faelligkeitsmonat,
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
  app.get('/monat/:monat', async (req, res, next) => {
    const { monat } = req.params;
    if (!istGueltigerMonat(monat)) return next();
    const posten = await speicher.postenAlle();
    const istJePosten = new Map();
    for (const p of posten) {
      const ist = await speicher.istFinden(p.id, monat);
      if (ist) istJePosten.set(p.id, ist);
    }
    const uebersicht = monatsUebersicht(posten, istJePosten, monat);
    res.type('html').send(seiteMonat({ monat, uebersicht }));
  });

  app.get('/budgetposten', async (req, res) => {
    const posten = await speicher.postenAlle();
    res.type('html').send(seitePostenliste({ posten, monat: aktuellerMonat(jetzt()) }));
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
    const { werte, fehler } = postenEingabePruefen(eingabe, {
      andere: await speicher.postenAlle(),
      eigeneId: posten.id,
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

  // Bestätigungsseite. Ein GET löscht nie etwas.
  app.get('/budgetposten/:id/loeschen', async (req, res, next) => {
    const posten = await speicher.postenFinden(req.params.id);
    if (!posten) return next();
    res.type('html').send(seitePostenLoeschen({ posten }));
  });

  // Löschen ausführen: Posten und alle seine Ist-Einträge.
  app.post('/budgetposten/:id/loeschen', async (req, res, next) => {
    const geloescht = await speicher.postenLoeschen(req.params.id);
    if (!geloescht) return next();
    res.redirect(303, '/budgetposten');
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(nichtGefunden);
  app.use(fehlerBehandeln);

  return app;
}

module.exports = { erstelleApp };
