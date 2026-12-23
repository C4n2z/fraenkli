// Routen der Seite «Töpfe» (Spec 006), alle unter /toepfe.
//
// In diesem Teil: Liste, «Neuer Topf», Detailseite, «Topf bearbeiten» und
// Bewegungen erfassen. Bewegungen löschen folgt in einem eigenen Teil.

const express = require('express');
const {
  seiteToepfe,
  seiteTopf,
  seiteNeuerTopf,
  seiteTopfBearbeiten,
  seiteBewegungNeu,
} = require('./views/toepfe');
const {
  waehlbarePosten,
  topfEingabePruefen,
  neuerTopf,
  topfAendern,
  bewegungEingabePruefen,
  neueBewegung,
} = require('./toepfe-eingaben');
const { topfZusammenfassung, letzterVerlauf, interneSchuld, BEWEGUNGSARTEN } = require('./toepfe');
const { aktuellerMonat } = require('./monat');

// Nur diese Felder werden aus dem Formular übernommen.
function topfEingabeAusBody(body) {
  const daten = body ?? {};
  return {
    name: daten.name,
    postenId: daten.postenId,
    startMonat: daten.startMonat,
    startbetrag: daten.startbetrag,
    zielbetrag: daten.zielbetrag,
    startschuld: daten.startschuld,
    startschuldText: daten.startschuldText,
  };
}

// speicher:        das Repository (siehe src/repository/speicher.js)
// jetzt:           liefert das aktuelle Datum
// formularGrenzen: Grenzen für Formulardaten, gleich wie bei den Budgetposten
function toepfeRouten({ speicher, jetzt, formularGrenzen }) {
  // Ohne Grenzen würde express.urlencoded still seine viel grösseren
  // Standardwerte nehmen. Darum lieber gleich beim Start abbrechen.
  if (!formularGrenzen) throw new Error('toepfeRouten braucht formularGrenzen');
  const router = express.Router();
  const heute = () => aktuellerMonat(jetzt());

  // Ein Topf mit Posten, Ist und Bewegungen.
  async function topfDaten(topf) {
    return {
      topf,
      posten: await speicher.postenFinden(topf.postenId),
      ist: await speicher.istVerlauf(topf.postenId),
      bewegungen: await speicher.bewegungenZuTopf(topf.id),
    };
  }

  // Alle Töpfe mit dem, was die Liste über sie zeigt (Stand Ende monat).
  async function toepfeLaden(monat) {
    const eintraege = [];
    for (const topf of await speicher.toepfeAlle()) {
      const daten = await topfDaten(topf);
      eintraege.push({ ...daten, zusammenfassung: topfZusammenfassung(daten, monat) });
    }
    return eintraege;
  }

  async function freiePosten() {
    return waehlbarePosten(await speicher.postenAlle(), await speicher.toepfeAlle());
  }

  router.get('/', async (req, res) => {
    const monat = heute();
    res.type('html').send(seiteToepfe({ eintraege: await toepfeLaden(monat), monat }));
  });

  router.get('/neu', async (req, res) => {
    res.type('html').send(seiteNeuerTopf({ waehlbar: await freiePosten(), heute: heute() }));
  });

  // Neuer Topf. Bei Fehlern das Formular mit Eingaben und Meldungen nochmals
  // zeigen (400). Sonst speichern und zur Liste (Post/Redirect/Get).
  router.post('/', express.urlencoded(formularGrenzen), async (req, res) => {
    const waehlbar = await freiePosten();
    const eingabe = topfEingabeAusBody(req.body);
    const { werte, fehler } = topfEingabePruefen(eingabe, {
      andere: await speicher.toepfeAlle(),
      waehlbar,
    });
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seiteNeuerTopf({ waehlbar, eingabe, fehler, heute: heute() }));
    }
    await speicher.topfSpeichern(neuerTopf(werte));
    res.redirect(303, '/toepfe');
  });

  // Die folgenden Routen brauchen einen bestehenden Topf. Gibt es die ID
  // nicht, geht es mit next() weiter bis zur 404-Seite.

  router.get('/:id', async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const monat = heute();
    const daten = await topfDaten(topf);
    res.type('html').send(
      seiteTopf({
        ...daten,
        zusammenfassung: topfZusammenfassung(daten, monat),
        verlauf: letzterVerlauf(topf, daten.ist, daten.bewegungen, monat),
        monat,
      }),
    );
  });

  router.get('/:id/bearbeiten', async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const posten = await speicher.postenFinden(topf.postenId);
    res.type('html').send(seiteTopfBearbeiten({ topf, posten, heute: heute() }));
  });

  // Änderung speichern. Der Posten bleibt, auch wenn das Formular einen
  // anderen mitschickt. Bei Fehlern das Formular nochmals zeigen (400),
  // sonst speichern und zur Detailseite.
  router.post('/:id', express.urlencoded(formularGrenzen), async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const eingabe = topfEingabeAusBody(req.body);
    const { werte, fehler } = topfEingabePruefen(eingabe, {
      andere: await speicher.toepfeAlle(),
      topf,
      bewegungen: await speicher.bewegungenZuTopf(topf.id),
    });
    if (Object.keys(fehler).length > 0) {
      const posten = await speicher.postenFinden(topf.postenId);
      return res
        .status(400)
        .type('html')
        .send(seiteTopfBearbeiten({ topf, posten, eingabe, fehler, heute: heute() }));
    }
    await speicher.topfSpeichern(topfAendern(topf, werte));
    res.redirect(303, `/toepfe/${encodeURIComponent(topf.id)}`);
  });

  // Bewegung erfassen: /toepfe/:id/auszahlung/neu, …/entnahme/neu,
  // …/ausgleich/neu. Die Art kommt nur aus dieser festen Liste; jede andere
  // Adresse führt zur 404-Seite.
  for (const art of BEWEGUNGSARTEN) {
    router.get(`/:id/${art}/neu`, async (req, res, next) => {
      const topf = await speicher.topfFinden(req.params.id);
      if (!topf) return next();
      const offen = interneSchuld(topf, await speicher.bewegungenZuTopf(topf.id));
      res.type('html').send(seiteBewegungNeu({ topf, art, heute: heute(), offen }));
    });

    // Speichern und zur Detailseite. Ein Minus im Stand verhindert das
    // Speichern nicht, die Detailseite zeigt dann den Hinweis (Spec 006).
    router.post(`/:id/${art}`, express.urlencoded(formularGrenzen), async (req, res, next) => {
      const topf = await speicher.topfFinden(req.params.id);
      if (!topf) return next();
      const bewegungen = await speicher.bewegungenZuTopf(topf.id);
      const daten = req.body ?? {};
      const eingabe = { monat: daten.monat, betrag: daten.betrag, text: daten.text };
      const { werte, fehler } = bewegungEingabePruefen(art, eingabe, { topf, bewegungen });
      if (Object.keys(fehler).length > 0) {
        const offen = interneSchuld(topf, bewegungen);
        return res
          .status(400)
          .type('html')
          .send(seiteBewegungNeu({ topf, art, eingabe, fehler, heute: heute(), offen }));
      }
      await speicher.bewegungSpeichern(neueBewegung(topf.id, werte));
      res.redirect(303, `/toepfe/${encodeURIComponent(topf.id)}`);
    });
  }

  return router;
}

module.exports = { toepfeRouten };
