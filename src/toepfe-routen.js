// Routen der Seite «Töpfe» (Spec 006), alle unter /toepfe.
//
// Liste, «Neuer Topf», Detailseite, «Topf bearbeiten», «Posten hinzufügen
// oder herausnehmen» sowie Bewegungen erfassen und löschen.

const express = require('express');
const {
  seiteToepfe,
  seiteTopf,
  seiteNeuerTopf,
  seiteTopfBearbeiten,
  seitePostenAendern,
  seiteBewegungNeu,
  seiteBewegungLoeschen,
  seiteInterneSchulden,
} = require('./views/toepfe');
const {
  waehlbarePosten,
  postenZumAendern,
  postenAenderungPruefen,
  fruehesterAenderungsMonat,
  topfEingabePruefen,
  neuerTopf,
  topfAendern,
  bewegungEingabePruefen,
  sperrePruefen,
  neueBewegung,
  bewegungLoeschbar,
} = require('./toepfe-eingaben');
const {
  topfZusammenfassung,
  verlaufFuerSeite,
  bewegungenFuerTopf,
  verfuegbarAb,
  schuldenNachSchuldner,
  schuldetAn,
  offeneSchulden,
  topfTeile,
  rechnungsAuswahl,
  teilPostenIds,
  zugehoerigkeitenAb,
  BEWEGUNGSARTEN,
} = require('./toepfe');
const { aktuellerMonat, istGueltigerMonat } = require('./monat');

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
    startschuldner: daten.startschuldner,
    startschuldnerText: daten.startschuldnerText,
    startschuldText: daten.startschuldText,
  };
}

// Vorgewählter Monat im Formular einer Bewegung, aus ?monat=JJJJ-MM (der
// Link «Auszahlung erfassen ›» der Monatsansicht schickt ihn mit). Nur ein
// einzelner, gültiger Monat ab dem Startmonat zählt, sonst null (dann gilt
// die übliche Vorgabe).
function vorgabeMonat(wert, topf) {
  if (typeof wert !== 'string' || !istGueltigerMonat(wert)) return null;
  return wert >= topf.startMonat ? wert : null;
}

// speicher:        das Repository (siehe src/repository/speicher.js)
// jetzt:           liefert das aktuelle Datum
// formularGrenzen: Grenzen für Formulardaten, gleich wie bei den Budgetposten
// topfFormularGrenzen: Grenzen für «Neuer Topf», mit einem Feld je Häkchen
//                  (Spec 008, Teil 5a)
function toepfeRouten({ speicher, jetzt, formularGrenzen, topfFormularGrenzen }) {
  // Ohne Grenzen würde express.urlencoded still seine viel grösseren
  // Standardwerte nehmen. Darum lieber gleich beim Start abbrechen.
  if (!formularGrenzen) throw new Error('toepfeRouten braucht formularGrenzen');
  if (!topfFormularGrenzen) throw new Error('toepfeRouten braucht topfFormularGrenzen');
  const router = express.Router();
  const heute = () => aktuellerMonat(jetzt());

  // Alle Bewegungen, die den Stand eines Topfs betreffen: seine eigenen
  // und seine Rückzahlungen an andere Töpfe (Spec 006b), nach Monat.
  async function bewegungenDesTopfs(topf) {
    return bewegungenFuerTopf(topf.id, await speicher.bewegungenAlle());
  }

  // Alle Töpfe mit ihren eigenen Bewegungen, für die Schulden über alle
  // Töpfe (alphabetisch wie der Speicher).
  async function toepfeMitBewegungen() {
    const eintraege = [];
    for (const topf of await speicher.toepfeAlle()) {
      eintraege.push({ topf, bewegungen: await speicher.bewegungenZuTopf(topf.id) });
    }
    return eintraege;
  }

  // Ein Topf mit Ist und Bewegungen. postenListe sind alle Posten, für die
  // Regeln und die Namen der Teil-Posten (Spec 008).
  async function topfDaten(topf) {
    return {
      topf,
      postenListe: await speicher.postenAlle(),
      ist: await speicher.topfIstVerlauf(topf.id),
      bewegungen: await bewegungenDesTopfs(topf),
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

  // Alle Töpfe und Personen, für «Wer schuldet es zurück?».
  async function schuldnerNamen() {
    return { toepfe: await speicher.toepfeAlle(), personen: await speicher.personenAlle() };
  }

  async function freiePosten() {
    return waehlbarePosten(await speicher.postenAlle(), await speicher.toepfeAlle());
  }

  router.get('/', async (req, res) => {
    const monat = heute();
    res.type('html').send(seiteToepfe({ eintraege: await toepfeLaden(monat), monat }));
  });

  router.get('/neu', async (req, res) => {
    res.type('html').send(seiteNeuerTopf({ waehlbar: await freiePosten(), heute: heute(), ...(await schuldnerNamen()) }));
  });

  // Neuer Topf. Bei Fehlern das Formular mit Eingaben und Meldungen nochmals
  // zeigen (400). Sonst speichern und zur Liste (Post/Redirect/Get).
  router.post('/', express.urlencoded(topfFormularGrenzen), async (req, res) => {
    const waehlbar = await freiePosten();
    const namen = await schuldnerNamen();
    const eingabe = topfEingabeAusBody(req.body);
    const { werte, fehler } = topfEingabePruefen(eingabe, {
      andere: namen.toepfe,
      personen: namen.personen,
      waehlbar,
    });
    if (Object.keys(fehler).length > 0) {
      return res
        .status(400)
        .type('html')
        .send(seiteNeuerTopf({ waehlbar, eingabe, fehler, heute: heute(), ...namen }));
    }
    await speicher.topfSpeichern(neuerTopf(werte));
    res.redirect(303, '/toepfe');
  });

  // Seite «Interne Schulden» (Spec 006b): wer welchem Topf wie viel
  // schuldet. Steht vor /:id, sonst wäre «schulden» eine unbekannte ID.
  router.get('/schulden', async (req, res) => {
    const eintraege = await toepfeMitBewegungen();
    res.type('html').send(
      seiteInterneSchulden({ gruppen: schuldenNachSchuldner(eintraege), ...(await schuldnerNamen()) }),
    );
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
        teile: topfTeile(daten, monat),
        // ?verlauf=alle zeigt alle Monate, jeder andere Wert wird ignoriert.
        verlauf: verlaufFuerSeite(topf, daten.ist, daten.bewegungen, monat, req.query.verlauf === 'alle'),
        monat,
        offen: offeneSchulden(topf, daten.bewegungen),
        schuldet: schuldetAn(topf.id, await toepfeMitBewegungen()),
        toepfe: await speicher.toepfeAlle(),
        personen: await speicher.personenAlle(),
      }),
    );
  });

  // Die Teil-Posten für «Topf bearbeiten», alphabetisch wie der Speicher:
  // im aktuellen Monat, vor dem Start im Startmonat.
  async function teilPostenFuerFormular(topf) {
    const monat = heute() < topf.startMonat ? topf.startMonat : heute();
    const ids = teilPostenIds(topf, monat);
    return (await speicher.postenAlle()).filter((p) => ids.includes(p.id));
  }

  router.get('/:id/bearbeiten', async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const posten = await teilPostenFuerFormular(topf);
    res.type('html').send(seiteTopfBearbeiten({ topf, posten, heute: heute(), ...(await schuldnerNamen()) }));
  });

  // Änderung speichern. Der Posten bleibt, auch wenn das Formular einen
  // anderen mitschickt. Bei Fehlern das Formular nochmals zeigen (400),
  // sonst speichern und zur Detailseite.
  router.post('/:id', express.urlencoded(formularGrenzen), async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const eingabe = topfEingabeAusBody(req.body);
    const namen = await schuldnerNamen();
    const { werte, fehler } = topfEingabePruefen(eingabe, {
      andere: namen.toepfe,
      personen: namen.personen,
      topf,
      bewegungen: await speicher.bewegungenZuTopf(topf.id),
    });
    if (Object.keys(fehler).length > 0) {
      const posten = await teilPostenFuerFormular(topf);
      return res
        .status(400)
        .type('html')
        .send(seiteTopfBearbeiten({ topf, posten, eingabe, fehler, heute: heute(), ...namen }));
    }
    await speicher.topfSpeichern(topfAendern(topf, werte));
    res.redirect(303, `/toepfe/${encodeURIComponent(topf.id)}`);
  });

  // «Posten hinzufügen oder herausnehmen» (Spec 008, Teil 5b), erreichbar
  // über «Topf bearbeiten». Die Häkchen zeigen den Stand im frühesten
  // wählbaren Monat.
  async function postenAendernDaten(topf) {
    return {
      postenListe: await speicher.postenAlle(),
      toepfe: await speicher.toepfeAlle(),
      bewegungen: await speicher.bewegungenZuTopf(topf.id),
      heute: heute(),
    };
  }

  function postenAendernSeite(topf, daten, { eingabe, fehler = {} } = {}) {
    const monat = fruehesterAenderungsMonat(topf, daten.heute);
    return seitePostenAendern({
      topf,
      haekchen: postenZumAendern(topf, daten.postenListe, daten.toepfe, monat),
      monat,
      heute: daten.heute,
      eingabe,
      fehler,
    });
  }

  router.get('/:id/posten', async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    res.type('html').send(postenAendernSeite(topf, await postenAendernDaten(topf)));
  });

  // Speichern und zur Detailseite (dort steht das neue Soll). Bei Fehlern
  // das Formular nochmals (400), gesetzte Häkchen bleiben.
  router.post('/:id/posten', express.urlencoded(topfFormularGrenzen), async (req, res, next) => {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return next();
    const daten = await postenAendernDaten(topf);
    const eingabe = { abMonat: req.body?.abMonat, postenId: req.body?.postenId };
    const { werte, fehler } = postenAenderungPruefen(eingabe, { topf, ...daten });
    if (Object.keys(fehler).length > 0) {
      return res.status(400).type('html').send(postenAendernSeite(topf, daten, { eingabe, fehler }));
    }
    const zugehoerigkeiten = zugehoerigkeitenAb(topf, werte.abMonat, werte.postenIds);
    await speicher.topfSpeichern({ ...topf, zugehoerigkeiten });
    res.redirect(303, `/toepfe/${encodeURIComponent(topf.id)}`);
  });

  // Alles, was das Formular einer Bewegung braucht: die Töpfe und Personen
  // für «Wer schuldet es zurück?», die Posten für «Welche Rechnung?» (Spec
  // 008), und für Sperre und Hilfe am Betrag der Topf mit Ist und allen
  // Bewegungen, die seinen Stand betreffen.
  async function bewegungKontext(topf) {
    return {
      toepfe: await speicher.toepfeAlle(),
      personen: await speicher.personenAlle(),
      postenListe: await speicher.postenAlle(),
      eigene: await speicher.bewegungenZuTopf(topf.id),
      stand: await standDaten(topf),
    };
  }

  // Topf mit Ist und allen Bewegungen, die seinen Stand betreffen (für
  // Sperre und Hilfe am Betrag).
  async function standDaten(topf) {
    return { topf, ist: await speicher.topfIstVerlauf(topf.id), bewegungen: await bewegungenDesTopfs(topf) };
  }

  // Sperre gegen Minus für eine neue Bewegung. Zahlt ein anderer Topf
  // zurück, sinkt dessen Stand: dann gilt die Sperre für ihn (Kriterium 4).
  // Ein anderer Schuldner legt nur Geld hinein, dann gibt es keine Sperre.
  async function sperreFuer(werte, topf, kontext) {
    if (werte.art !== 'ausgleich') return sperrePruefen(werte, kontext.stand, heute());
    if (werte.schuldner?.art !== 'topf') return null;
    const zahlender = await speicher.topfFinden(werte.schuldner.id);
    if (!zahlender) return null;
    return sperrePruefen(werte, await standDaten(zahlender), heute(), topf.id);
  }

  // Hilfe «Ab Dezember 2026 verfügbar: …» für Arten, die Geld herausnehmen.
  // monat: der gewählte oder vorgewählte Monat
  function verfuegbarFuer(art, kontext, monat) {
    if (art === 'ausgleich') return null;
    return { monat, betrag: verfuegbarAb(kontext.stand, monat, heute()) };
  }

  // Der Monat, der im Formular vorgewählt ist: der mitgeschickte, wenn er
  // gültig ist und ab dem Start liegt, sonst heute oder der Startmonat.
  function formularMonat(wert, topf) {
    const gueltig = vorgabeMonat(wert, topf);
    if (gueltig) return gueltig;
    return heute() < topf.startMonat ? topf.startMonat : heute();
  }

  // Auswahl «Welche Rechnung?» (Spec 008, Teil 4b), nur bei einer
  // Auszahlung; Fälligkeiten ab dem vorgewählten oder gewählten Monat.
  function rechnungenFuer(art, topf, kontext, monat) {
    if (art !== 'auszahlung') return [];
    return rechnungsAuswahl({ topf, postenListe: kontext.postenListe, bewegungen: kontext.eigene }, monat);
  }

  // Bewegung erfassen: /toepfe/:id/auszahlung/neu, …/entnahme/neu,
  // …/ausgleich/neu. Die Art kommt nur aus dieser festen Liste; jede andere
  // Adresse führt zur 404-Seite.
  for (const art of BEWEGUNGSARTEN) {
    router.get(`/:id/${art}/neu`, async (req, res, next) => {
      const topf = await speicher.topfFinden(req.params.id);
      if (!topf) return next();
      const kontext = await bewegungKontext(topf);
      const vorgabe = vorgabeMonat(req.query.monat, topf);
      res.type('html').send(
        seiteBewegungNeu({
          topf,
          art,
          heute: heute(),
          offene: offeneSchulden(topf, kontext.eigene),
          vorgabe,
          verfuegbar: verfuegbarFuer(art, kontext, formularMonat(req.query.monat, topf)),
          rechnungen: rechnungenFuer(art, topf, kontext, formularMonat(req.query.monat, topf)),
          toepfe: kontext.toepfe,
          personen: kontext.personen,
        }),
      );
    });

    // Speichern und zur Detailseite. Nimmt die Bewegung mehr heraus, als im
    // Topf liegt, wird nichts gespeichert (Sperre gegen Minus, Spec 006b).
    router.post(`/:id/${art}`, express.urlencoded(formularGrenzen), async (req, res, next) => {
      const topf = await speicher.topfFinden(req.params.id);
      if (!topf) return next();
      const kontext = await bewegungKontext(topf);
      const daten = req.body ?? {};
      const eingabe = {
        monat: daten.monat,
        betrag: daten.betrag,
        text: daten.text,
        schuldner: daten.schuldner,
        schuldnerText: daten.schuldnerText,
        postenId: daten.postenId,
      };
      const { werte, fehler } = bewegungEingabePruefen(art, eingabe, {
        topf,
        bewegungen: kontext.eigene,
        toepfe: kontext.toepfe,
        personen: kontext.personen,
        postenListe: kontext.postenListe,
      });
      let sperre = null;
      // Beim Zurückzahlen hängt die Sperre davon ab, wer zahlt.
      const zahlerUnklar = art === 'ausgleich' && fehler.schuldner;
      if (!fehler.monat && !fehler.betrag && !zahlerUnklar) {
        sperre = await sperreFuer(werte, topf, kontext);
        if (sperre) fehler.betrag = sperre.meldung;
      }
      if (Object.keys(fehler).length > 0) {
        return res
          .status(400)
          .type('html')
          .send(
            seiteBewegungNeu({
              topf,
              art,
              eingabe,
              fehler,
              heute: heute(),
              offene: offeneSchulden(topf, kontext.eigene),
              verfuegbar: verfuegbarFuer(art, kontext, formularMonat(eingabe.monat, topf)),
              sperre: sperre ? sperre.monat : null,
              rechnungen: rechnungenFuer(art, topf, kontext, formularMonat(eingabe.monat, topf)),
              toepfe: kontext.toepfe,
              personen: kontext.personen,
            }),
          );
      }
      await speicher.bewegungSpeichern(neueBewegung(topf.id, werte));
      res.redirect(303, `/toepfe/${encodeURIComponent(topf.id)}`);
    });
  }

  // Topf und Bewegung zu einer Lösch-Adresse. null, wenn es den Topf oder
  // die Bewegung nicht gibt oder die Bewegung zu einem anderen Topf gehört.
  async function bewegungZumLoeschen(req) {
    const topf = await speicher.topfFinden(req.params.id);
    if (!topf) return null;
    const bewegungen = await speicher.bewegungenZuTopf(topf.id);
    const bewegung = bewegungen.find((b) => b.id === req.params.bewegungId);
    if (!bewegung) return null;
    // ?von=<id> (Spec 006b, Teil 5b): Man kam von der Seite des Topfs, der
    // zurückgezahlt hat. Es zählt nur genau dieser Topf, sonst wird von
    // ignoriert. So führt der Rückweg nie auf eine fremde Adresse.
    const vonId = req.query.von;
    const passt =
      typeof vonId === 'string' &&
      bewegung.art === 'ausgleich' &&
      bewegung.schuldner?.art === 'topf' &&
      bewegung.schuldner.id === vonId;
    const von = passt ? await speicher.topfFinden(vonId) : null;
    return {
      topf,
      bewegung,
      von,
      loeschbar: bewegungLoeschbar(topf, bewegungen, bewegung.id),
      postenListe: await speicher.postenAlle(),
      ...(await schuldnerNamen()),
    };
  }

  // Bestätigungsseite. Ein GET löscht nie etwas.
  router.get('/:id/bewegungen/:bewegungId/loeschen', async (req, res, next) => {
    const daten = await bewegungZumLoeschen(req);
    if (!daten) return next();
    res.type('html').send(seiteBewegungLoeschen(daten));
  });

  // Löschen ausführen und zur Detailseite. Wäre die interne Schuld danach
  // negativ, wird nichts gelöscht (409) und die Seite erklärt, warum.
  router.post('/:id/bewegungen/:bewegungId/loeschen', async (req, res, next) => {
    const daten = await bewegungZumLoeschen(req);
    if (!daten) return next();
    if (!daten.loeschbar) {
      return res.status(409).type('html').send(seiteBewegungLoeschen(daten));
    }
    await speicher.bewegungLoeschen(daten.bewegung.id);
    res.redirect(303, `/toepfe/${encodeURIComponent((daten.von ?? daten.topf).id)}`);
  });

  return router;
}

module.exports = { toepfeRouten };
