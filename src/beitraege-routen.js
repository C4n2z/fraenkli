// Routen der Seite «Beiträge» (Spec 005), alle unter /beitraege.
//
// Sie stehen in einer eigenen Datei, damit Etappe B sie an einer Stelle für
// die Rolle Admin sperren kann (Spec 005, «Anforderung für Etappe B»).

const express = require('express');
const { seiteBeitraege } = require('./views/beitraege');
const { aktuellerMonat } = require('./monat');

// speicher: das Repository (siehe src/repository/speicher.js)
// jetzt:    liefert das aktuelle Datum
function beitraegeRouten({ speicher, jetzt }) {
  const router = express.Router();
  const heute = () => aktuellerMonat(jetzt());

  router.get('/', async (req, res) => {
    const personen = await speicher.personenAlle();
    res.type('html').send(seiteBeitraege({ personen, monat: heute() }));
  });

  return router;
}

module.exports = { beitraegeRouten };
