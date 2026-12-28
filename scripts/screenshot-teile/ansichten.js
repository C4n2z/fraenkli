// Was `npm run screenshots` fotografiert (Spec 003): vier Grössen und sechzig
// Ansichten. Kommt eine neue Seite dazu, gehört sie in diese Liste.
//
// Diese Datei braucht weder Playwright noch Edge. Darum können die normalen
// Tests (npm test) sie prüfen.
//
// Eine Ansicht beschreibt:
// - name:     Teil des Dateinamens, z. B. «monat-mit-posten»
// - pfad:     die Seite, die zuerst geöffnet wird
// - formular: (optional) Felder, die ausgefüllt werden, bevor das Formular
//             abgeschickt wird. Schlüssel ist der Feldname (name-Attribut).
//             Bei Häkchen ist der Wert eine Liste: Diese werden gesetzt.
// - knopf:    (optional) mit formular: der Knopf mit name="aktion" und
//             diesem value, der das Formular abschickt. Ohne: «Speichern» in
//             der Speichern-Leiste, wo es eine gibt, sonst der erste Knopf.
// - fokus:    (optional) wohin der Fokus vor dem Bild kommt:
//             'erstes-feld'  erstes Eingabefeld der Seite
//             'erstes-haekchen' erstes Häkchen (checkbox) der Seite
//             'fehlerfeld'   erstes Feld mit aria-invalid="true"
//             'postenzeile'  mit der Tab-Taste bis zur ersten Postenzeile
//             'aufgeklappt'  die erste zugeklappte Zeile (summary) antippen
// - status:   der HTTP-Status der Seite, die am Ende fotografiert wird

const {
  MONAT,
  MONAT_OHNE_POSTEN,
  MONAT_REST,
  MONAT_REST_OHNE_BEITRAEGE,
  MONAT_FEHLBETRAG,
  MONAT_TOPF_FAELLIG,
  MONAT_VORSCHLAG,
  ID,
} = require('./testdaten');
const { istFeldname } = require('../../src/ist');

const GROESSEN = [
  { name: 'handy', breite: 390, hoehe: 844 },
  { name: 'handy-schmal', breite: 320, hoehe: 700 },
  { name: 'handy-quer', breite: 844, hoehe: 390 },
  { name: 'laptop', breite: 1280, hoehe: 800 },
];

const ANSICHTEN = [
  { name: 'monat-mit-posten', pfad: `/monat/${MONAT}`, status: 200 },
  { name: 'monat-leer', pfad: `/monat/${MONAT_OHNE_POSTEN}`, status: 200 },
  // Spec 005: Kopfzeile «Beiträge … · verplant … · Rest …» und Lebensmittel
  // mit Rest; Restposten ohne Beiträge («Noch keine Beiträge erfasst»);
  // Fehlbetrag zusammen mit «überschritten» im Kopf (Kriterium 5).
  { name: 'monat-rest', pfad: `/monat/${MONAT_REST}`, status: 200 },
  { name: 'monat-rest-ohne-beitraege', pfad: `/monat/${MONAT_REST_OHNE_BEITRAEGE}`, status: 200 },
  { name: 'monat-fehlbetrag', pfad: `/monat/${MONAT_FEHLBETRAG}`, status: 200 },
  { name: 'ist-eintragen', pfad: `/monat/${MONAT}/ist`, status: 200 },
  { name: 'ist-eintragen-fokus', pfad: `/monat/${MONAT}/ist`, fokus: 'erstes-feld', status: 200 },
  {
    // Fehler beim langen Namen (Label, «CHF», Feld und Meldung auf 320 px)
    // und ein zweiter, damit die Fehlerbox mehrere Einträge zeigt.
    name: 'ist-eintragen-fehler',
    pfad: `/monat/${MONAT}/ist`,
    formular: { [istFeldname(ID.haftpflicht)]: 'abc', [istFeldname(ID.streaming)]: '-5' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  {
    // Spec 007: «Wie geplant übernehmen» im Januar 2027 (noch kein Ist).
    // Miete ist schon getippt und bleibt, Mobilität (nicht fest) mit «0».
    // Die anderen fünf festen Posten werden vorgefüllt und markiert.
    name: 'ist-vorschlag',
    pfad: `/monat/${MONAT_VORSCHLAG}/ist`,
    formular: { [istFeldname(ID.miete)]: '1900', [istFeldname(ID.mobilitaet)]: '0' },
    knopf: 'vorschlag',
    status: 200,
  },
  {
    // Spec 007: Im Dezember 2026 fehlt nur noch Streaming. Ist es getippt,
    // gibt es nichts mehr vorzufüllen.
    name: 'ist-vorschlag-nichts',
    pfad: `/monat/${MONAT}/ist`,
    formular: { [istFeldname(ID.streaming)]: '35' },
    knopf: 'vorschlag',
    status: 200,
  },
  { name: 'postenliste', pfad: '/budgetposten', status: 200 },
  { name: 'posten-neu', pfad: '/budgetposten/neu', status: 200 },
  {
    name: 'posten-neu-fehler',
    pfad: '/budgetposten/neu',
    formular: { name: '', betrag: 'abc' },
    status: 400,
  },
  {
    // Spec 004, Kriterium 11: jährlich ohne Fälligkeitsmonat. Der Block
    // «Nur wenn die Rechnung nicht jeden Monat kommt» ist sichtbar, mit der
    // Meldung am Feld «Fällig im».
    name: 'posten-neu-rhythmus-fehler',
    pfad: '/budgetposten/neu',
    formular: { name: 'Hausrat', zyklus: 'jaehrlich', betrag: '240', faelligkeitsmonat: '' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  {
    // Spec 005, Kriterium 8: «Bekommt den Rest» für einen zweiten Posten.
    // Lebensmittel bekommt in den Testdaten schon den Rest. Betrag und
    // Rhythmus-Block sind ausgeblendet, die Meldung steht am Feld.
    name: 'posten-neu-rest-fehler',
    pfad: '/budgetposten/neu',
    formular: { name: 'Urlaub', zyklus: 'rest' },
    status: 400,
  },
  { name: 'posten-bearbeiten', pfad: `/budgetposten/${ID.miete}/bearbeiten`, status: 200 },
  {
    // Jährlich mit «monatlich ansparen» und geplantem Wechsel auf monatlich.
    name: 'posten-bearbeiten-rhythmus',
    pfad: `/budgetposten/${ID.rechtsschutz}/bearbeiten`,
    status: 200,
  },
  {
    // Spec 007, Kriterium 4: jährlich ohne Ansparen. Der Schalter «Fester
    // Betrag jeden Monat» ist ausgeblendet.
    name: 'posten-bearbeiten-ohne-ansparen',
    pfad: `/budgetposten/${ID.versicherung}/bearbeiten`,
    status: 200,
  },
  { name: 'posten-loeschen', pfad: `/budgetposten/${ID.miete}/loeschen`, status: 200 },
  // Spec 005: Seite «Beiträge» und ihre Formulare. Sam hat eine geplante
  // Änderung (Nebenzeile in der Liste, Hinweis im Formular).
  { name: 'beitraege', pfad: '/beitraege', status: 200 },
  { name: 'person-neu', pfad: '/beitraege/neu', status: 200 },
  { name: 'person-bearbeiten', pfad: `/beitraege/${ID.sam}/bearbeiten`, status: 200 },
  // Spec 006: Seite «Töpfe» mit je einem Topf pro Art, Anlauf-Lücke,
  // Minus-Hinweis und Schuld; Formular «Neuer Topf».
  { name: 'toepfe', pfad: '/toepfe', status: 200 },
  // Spec 006b, Teil 4: Seite «Interne Schulden», nach Schuldner gruppiert,
  // mit langem «Sonstiges»-Namen.
  { name: 'interne-schulden', pfad: '/toepfe/schulden', status: 200 },
  { name: 'topf-neu', pfad: '/toepfe/neu', status: 200 },
  {
    // Kriterium 13: Schuld ohne «Wofür?» und ohne Schuldner (Spec 006b),
    // dazu Name und Posten leer. Die Fehlerbox zeigt mehrere Einträge, die
    // Meldungen stehen im Schuld-Block.
    name: 'topf-neu-fehler',
    pfad: '/toepfe/neu',
    formular: { name: '', startschuld: '300', startschuldText: '' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Spec 008, Teil 5a: Häkchen «Für welche Posten?». Zwei gesetzt, der Name
  // fehlt: Nach dem Fehler bleiben beide Häkchen gesetzt. Dazu der
  // Fokusring auf dem ersten Häkchen.
  {
    name: 'topf-neu-mehrere',
    pfad: '/toepfe/neu',
    formular: { name: '', postenId: [ID.ferien, ID.streaming] },
    fokus: 'fehlerfeld',
    status: 400,
  },
  { name: 'topf-neu-fokus', pfad: '/toepfe/neu', fokus: 'erstes-haekchen', status: 200 },
  // Detailseite: Rechnung mit «fehlen» und Vorschlag; Reserve mit Schuld,
  // Entnahme und Ausgleich; Topf, der erst später startet.
  { name: 'topf-detail', pfad: `/toepfe/${ID.topfRechtsschutz}`, status: 200 },
  { name: 'topf-detail-schuld', pfad: `/toepfe/${ID.topfNotgroschen}`, status: 200 },
  { name: 'topf-detail-spaeter', pfad: `/toepfe/${ID.topfZahnarzt}`, status: 200 },
  // Kriterium 20: Topf im Minus (Strom). Hinweis im Kopf, Stand im Verlauf
  // rötlich; Spec 006b, Teil 5b: spätere Rechnung oben, unten «Ältere
  // Monate zeigen ›». Dazu der ganze Verlauf bis zum Startmonat.
  { name: 'topf-detail-minus', pfad: `/toepfe/${ID.topfStrom}`, status: 200 },
  { name: 'topf-detail-alle', pfad: `/toepfe/${ID.topfStrom}?verlauf=alle`, status: 200 },
  // Spec 008, Teil 4a: Topf «Auto» mit vier Posten. Kopf «Rechnung · 4
  // Posten», «… fehlen CHF 189.98 für Autoversicherung», Karte «Posten in
  // diesem Topf», im Verlauf «Rechnung bezahlt · Vignette».
  // Die Karte ist zugeklappt; «-offen» zeigt sie aufgeklappt.
  { name: 'topf-detail-mehrere', pfad: `/toepfe/${ID.topfAuto}`, status: 200 },
  { name: 'topf-detail-mehrere-offen', pfad: `/toepfe/${ID.topfAuto}`, fokus: 'aufgeklappt', status: 200 },
  { name: 'topf-bearbeiten-mehrere', pfad: `/toepfe/${ID.topfAuto}/bearbeiten`, status: 200 },
  // Spec 008, Teil 5b: «Posten hinzufügen oder herausnehmen». Auto: vier
  // Häkchen gesetzt, freie Posten leer. Ohne Häkchen → Meldung (Kriterium
  // 10). Vignette ab Dezember 2026 weg → Meldung zur bezahlten Rechnung am
  // Monat. Handy: «bis Februar 2027» und «geplant ab März 2027» mit langem
  // Namen.
  { name: 'topf-posten-aendern', pfad: `/toepfe/${ID.topfAuto}/posten`, status: 200 },
  {
    name: 'topf-posten-aendern-fehler',
    pfad: `/toepfe/${ID.topfAuto}/posten`,
    formular: { abMonat: '2027-03', postenId: [] },
    status: 400,
  },
  {
    name: 'topf-posten-aendern-rechnung',
    pfad: `/toepfe/${ID.topfAuto}/posten`,
    formular: { abMonat: MONAT, postenId: [ID.autoversicherung, ID.autosteuer, ID.reparaturen] },
    status: 400,
  },
  { name: 'topf-posten-aendern-fokus', pfad: `/toepfe/${ID.topfAuto}/posten`, fokus: 'erstes-haekchen', status: 200 },
  { name: 'topf-posten-aendern-geplant', pfad: `/toepfe/${ID.topfHandy}/posten`, status: 200 },
  // Spec 008, Teil 4b: «Rechnung bezahlt erfassen» bei Auto mit der
  // Auswahl «Welche Rechnung?» als erstem Feld; ohne Wahl gespeichert
  // erscheint «Bitte wählen, welche Rechnung es war.» (Kriterium 6).
  { name: 'auszahlung-mehrere', pfad: `/toepfe/${ID.topfAuto}/auszahlung/neu`, status: 200 },
  // Mit gewählter Rechnung (längster Text «Autoversicherung · fällig März
  // 2027»), ohne Betrag: Die Wahl bleibt nach dem Fehler stehen. So ist zu
  // sehen, ob der Text auf 320 px ganz in die Auswahl passt.
  {
    name: 'auszahlung-mehrere-gewaehlt',
    pfad: `/toepfe/${ID.topfAuto}/auszahlung/neu`,
    formular: { postenId: ID.autoversicherung },
    status: 400,
  },
  {
    name: 'auszahlung-mehrere-fehler',
    pfad: `/toepfe/${ID.topfAuto}/auszahlung/neu`,
    formular: { betrag: '40' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Spec 006b, Teil 2b: Sparziel mit schon offener Schuld, der gespeicherte
  // Schuldner «Privat Alex» ist vorgewählt.
  { name: 'topf-bearbeiten', pfad: `/toepfe/${ID.topfVelo}/bearbeiten`, status: 200 },
  {
    // Kriterium 8: Startmonat hinter die Entnahme vom November 2026.
    name: 'topf-bearbeiten-fehler',
    pfad: `/toepfe/${ID.topfNotgroschen}/bearbeiten`,
    formular: { startMonat: '2026-12' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Bewegung erfassen (Teil 4a): Entnahme mit Pflicht-Begründung, Ausgleich
  // mit «Offen sind CHF 150.00.» und Entnahme mit Fehlern (Kriterium 10).
  { name: 'bewegung-neu', pfad: `/toepfe/${ID.topfNotgroschen}/entnahme/neu`, status: 200 },
  // Spec 006b, Teil 2c (Kriterium 18): «Zurückzahlen» mit drei Schuldnern
  // («Gemeinsames Konto», «Neues Velo», ein langer «Sonstiges»); mit Fehler
  // «Neues Velo schuldet nur noch CHF 50.00.».
  { name: 'zurueckzahlen', pfad: `/toepfe/${ID.topfNotgroschen}/ausgleich/neu`, status: 200 },
  {
    name: 'zurueckzahlen-fehler',
    pfad: `/toepfe/${ID.topfNotgroschen}/ausgleich/neu`,
    formular: { schuldner: `topf:${ID.topfVelo}`, betrag: '80' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Neues Velo hat an Notgroschen zurückgezahlt: Zeile «Zurückgezahlt an
  // Notgroschen» im Verlauf, zuletzt «Schon offen beim Start».
  { name: 'topf-detail-schuldner', pfad: `/toepfe/${ID.topfVelo}`, status: 200 },
  {
    name: 'bewegung-fehler',
    pfad: `/toepfe/${ID.topfNotgroschen}/entnahme/neu`,
    formular: { betrag: 'abc', text: 'ab' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Spec 006b, Teil 2a: Ausleihen über dem Stand und ohne Schuldner. Die
  // Sperre meldet am Betrag «… nur CHF 860.00. Fehlt ein Ist?» mit dem Link
  // «Ist eintragen ›»; die Hilfe nennt dieselbe Zahl.
  {
    name: 'ausleihen-fehler',
    pfad: `/toepfe/${ID.topfNotgroschen}/entnahme/neu`,
    formular: { betrag: '1200', text: 'Neue Brille' },
    fokus: 'fehlerfeld',
    status: 400,
  },
  // Bewegung löschen (Teil 4b): Ausgleich lässt sich löschen; die Entnahme
  // nicht, weil schon ein Ausgleich erfasst ist (Kriterium 7). Dazu «Posten
  // löschen?» für einen Posten mit Topf (Kriterium 17).
  {
    name: 'bewegung-loeschen',
    pfad: `/toepfe/${ID.topfNotgroschen}/bewegungen/${ID.ausgleich}/loeschen`,
    status: 200,
  },
  // Teil 2c: «Zurückgezahlt von Neues Velo, Dezember 2026, über CHF 30.00».
  {
    name: 'bewegung-loeschen-rueckzahlung',
    pfad: `/toepfe/${ID.topfNotgroschen}/bewegungen/${ID.rueckzahlungVelo}/loeschen`,
    status: 200,
  },
  // Teil 5b: dieselbe Rückzahlung von der Seite von Neues Velo aus (?von=):
  // Der Satz nennt beide Töpfe, «Abbrechen» führt zu Neues Velo.
  {
    name: 'bewegung-loeschen-von',
    pfad: `/toepfe/${ID.topfNotgroschen}/bewegungen/${ID.rueckzahlungVelo}/loeschen?von=${ID.topfVelo}`,
    status: 200,
  },
  {
    name: 'bewegung-loeschen-gesperrt',
    pfad: `/toepfe/${ID.topfNotgroschen}/bewegungen/${ID.entnahme}/loeschen`,
    status: 200,
  },
  // Spec 008: «Rechnung bezahlt · Vignette, Dezember 2026, über CHF 40.00».
  {
    name: 'bewegung-loeschen-rechnung',
    pfad: `/toepfe/${ID.topfAuto}/bewegungen/${ID.auszahlungVignette}/loeschen`,
    status: 200,
  },
  { name: 'posten-loeschen-topf', pfad: `/budgetposten/${ID.rechtsschutz}/loeschen`, status: 200 },
  // Spec 006b, Teil 3: Notgroschen hat noch offene Schulden, darum
  // gesperrt mit Weg zu «Interne Schulden» (Kriterium 11).
  { name: 'posten-loeschen-gesperrt', pfad: `/budgetposten/${ID.notgroschen}/loeschen`, status: 200 },
  // Spec 008, Teil 4c: Reparaturen gehört zum Topf «Auto» mit drei anderen
  // Posten, der Topf bleibt. Vignette hat eine bezahlte Rechnung im Topf,
  // darum gesperrt mit Weg zum Topf (Kriterium 11).
  { name: 'posten-loeschen-teil', pfad: `/budgetposten/${ID.reparaturen}/loeschen`, status: 200 },
  { name: 'posten-loeschen-rechnung', pfad: `/budgetposten/${ID.vignette}/loeschen`, status: 200 },
  // Spec 008, Teil 5b: Ohne Handy-Tarif hätte Handy ab März 2027 keinen
  // Posten (ab heute: Knopf zum Formular); ohne Handy-Gerät schon im
  // November 2026 (vor heute: Knopf zum Topf wie bisher).
  { name: 'posten-loeschen-luecke', pfad: `/budgetposten/${ID.handyTarif}/loeschen`, status: 200 },
  { name: 'posten-loeschen-luecke-frueher', pfad: `/budgetposten/${ID.handyGeraet}/loeschen`, status: 200 },
  // Monatsansicht (Teil 5a): Rechtsschutz im März 2027 fällig, Block «Diesen
  // Monat fällig» mit Link; das Formular mit vorgewähltem Monat. Strom zeigt
  // in «monat-rest» (Februar 2027) «Rechnung Februar 2027 bezahlt».
  { name: 'monat-toepfe-faellig', pfad: `/monat/${MONAT_TOPF_FAELLIG}`, status: 200 },
  {
    name: 'auszahlung-neu-monat',
    pfad: `/toepfe/${ID.topfRechtsschutz}/auszahlung/neu?monat=${MONAT_TOPF_FAELLIG}`,
    status: 200,
  },
  { name: 'nicht-gefunden', pfad: '/gibt-es-nicht', status: 404 },
  { name: 'tastatur-fokus', pfad: `/monat/${MONAT}`, fokus: 'postenzeile', status: 200 },
];

// «monat-mit-posten» + «handy» → «monat-mit-posten__handy.png»
function dateiname(ansicht, groesse) {
  return `${ansicht.name}__${groesse.name}.png`;
}

module.exports = { GROESSEN, ANSICHTEN, dateiname };
