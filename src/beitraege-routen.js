// Routen der Seite «Beiträge» (Spec 005), alle unter /beitraege.
//
// Sie stehen in einer eigenen Datei, damit Etappe B sie an einer Stelle für
// die Rolle Admin sperren kann (Spec 005, «Anforderung für Etappe B»).

const express = require('express');
const { seiteBeitraege, seitePersonNeu, seitePersonBearbeiten } = require('./views/beitraege');
const { personEingabePruefen, neuePerson, personAendern } = require('./beitraege');
const { aktuellerMonat } = require('./monat');

// Nur diese Felder werden aus dem Formular übernommen.
function personEingabeAusBody(body) {
  const daten = body ?? {};
  return { name: daten.name, betrag: daten.betrag, abMonat: daten.abMonat };
}

// speicher:        das Repository (siehe src/repository/speicher.js)
// jetzt:           liefert das aktuelle Datum
// formularGrenzen: Grenzen für Formulardaten, gleich wie bei den Budgetposten
function beitraegeRouten({ speicher, jetzt, formularGrenzen }) {
  // Ohne Grenzen würde express.urlencoded still seine viel grösseren
  // Standardwerte nehmen. Darum lieber gleich beim Start abbrechen.
  if (!formularGrenzen) throw new Error('beitraegeRouten braucht formularGrenzen');
  const router = express.Router();
  const heute = () => aktuellerMonat(jetzt());

  router.get('/', async (req, res) => {
    const personen = await speicher.personenAlle();
    res.type('html').send(seiteBeitraege({ personen, monat: heute() }));
  });

  router.get('/neu', (req, res) => {
    res.type('html').send(seitePersonNeu({ heute: heute() }));
  });

  // Neue Person. Bei Fehlern das Formular mit Eingaben und Meldungen nochmals
  // zeigen (400). Sonst speichern und zur Liste (Post/Redirect/Get).
  router.post('/', express.urlencoded(formularGrenzen), async (req, res) => {
    const eingabe = personEingabeAusBody(req.body);
    const { werte, fehler } = personEingabePruefen(eingabe, { andere: await speicher.personenAlle() });
    if (Object.keys(fehler).length > 0) {
      return res.status(400).type('html').send(seitePersonNeu({ eingabe, fehler, heute: heute() }));
    }
    await speicher.personSpeichern(neuePerson(werte));
    res.redirect(303, '/beitraege');
  });

  // Die folgenden Routen brauchen eine bestehende Person. Gibt es die ID
  // nicht, geht es mit next() weiter bis zur 404-Seite.

  router.get('/:id/bearbeiten', async (req, res, next) => {
    const person = await speicher.personFinden(req.params.id);
    if (!person) return next();
    res.type('html').send(seitePersonBearbeiten({ person, heute: heute() }));
  });

  // Änderung speichern: Name ersetzen, Beitrag ab dem gewählten Monat (siehe
  // personAendern in src/beitraege.js). Die Person selbst zählt nicht als
  // «gleicher Name».
  router.post('/:id', express.urlencoded(formularGrenzen), async (req, res, next) => {
    const person = await speicher.personFinden(req.params.id);
    if (!person) return next();
    const eingabe = personEingabeAusBody(req.body);
    const { werte, fehler } = personEingabePruefen(eingabe, {
      andere: await speicher.personenAlle(),
      eigeneId: person.id,
    });
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seitePersonBearbeiten({ person, eingabe, fehler, heute: heute() }));
    }
    await speicher.personSpeichern(personAendern(person, werte));
    res.redirect(303, '/beitraege');
  });

  return router;
}

module.exports = { beitraegeRouten };
