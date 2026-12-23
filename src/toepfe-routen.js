// Routen der Seite «Töpfe» (Spec 006), alle unter /toepfe.
//
// In diesem Teil: die Liste. «Neuer Topf», Detailseite, «Topf bearbeiten»
// und Bewegungen folgen in eigenen Teilen.

const express = require('express');
const { seiteToepfe } = require('./views/toepfe');
const { topfZusammenfassung } = require('./toepfe');
const { aktuellerMonat } = require('./monat');

// speicher: das Repository (siehe src/repository/speicher.js)
// jetzt:    liefert das aktuelle Datum
function toepfeRouten({ speicher, jetzt }) {
  const router = express.Router();
  const heute = () => aktuellerMonat(jetzt());

  // Alle Töpfe mit dem, was die Liste über sie zeigt (Stand Ende monat).
  async function toepfeLaden(monat) {
    const eintraege = [];
    for (const topf of await speicher.toepfeAlle()) {
      const daten = {
        topf,
        posten: await speicher.postenFinden(topf.postenId),
        ist: await speicher.istVerlauf(topf.postenId),
        bewegungen: await speicher.bewegungenZuTopf(topf.id),
      };
      eintraege.push({ ...daten, zusammenfassung: topfZusammenfassung(daten, monat) });
    }
    return eintraege;
  }

  router.get('/', async (req, res) => {
    const monat = heute();
    res.type('html').send(seiteToepfe({ eintraege: await toepfeLaden(monat), monat }));
  });

  return router;
}

module.exports = { toepfeRouten };
