// Rechnet die Monatsansicht aus: welche Posten in einem Monat erscheinen,
// mit Soll, Ist und Übrig, und die Summen.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten.

const {
  monatsSoll,
  geltenderSollStand,
  naechsteFaelligkeit,
  bekommtRestIn,
} = require('./budgetposten');
const { verplant, restRechnen } = require('./rest');
const { WAEHRUNG } = require('./betrag');

// posten:       alle Posten, schon alphabetisch sortiert (siehe Speicher)
// istJePosten:  Map postenId → Ist-Betrag in diesem Monat (fehlt = kein Ist)
// monat:        'JJJJ-MM'
// beitrag:      gemeinsamer Beitrag des Monats (src/beitraege.js) oder null,
//               wenn niemand einzahlt (Spec 005)
//
// Rückgabe:
// {
//   zeilen: [{ posten, stand, soll, ist, uebrig, ueberschritten, anteil,
//              naechsteFaelligkeit, rest, topf }],
//   summe:  { soll, ist, uebrig },
//   budget: { beitrag, verplant, rest, fehlbetrag },
// }
// budget: Beitrag, Verplant, Rest und Fehlbetrag für die Kopfzeile
// (src/rest.js). Ohne Beitrag sind beitrag, rest und fehlbetrag null. Gibt
// es im Monat keinen Restposten, ist rest das noch nicht Verplante.
//
// Zeile des Restpostens (rest: true): soll ist der Rest, bei einem
// Fehlbetrag CHF 0.00, ohne Beitrag null. Dann ist auch uebrig null (es
// gibt nichts, wovon etwas übrig bliebe), und die Summe Soll zählt ihn nicht.
// stand ist der Soll-Stand, der im Monat gilt (Rechnungsbetrag, Rhythmus,
// Fälligkeit, Ansparen).
// soll ist das Monats-Soll, bei «ansparen» also der Monatsanteil. Die Summen
// rechnen mit diesen Monats-Solls.
// ist ist null, wenn nichts eingetragen ist. Dann ist Übrig gleich dem Soll.
// anteil ist der Anteil Ist am Soll für den Balken, von 0 bis höchstens 1.
// naechsteFaelligkeit ist 'JJJJ-MM' ab diesem Monat (der Monat zählt mit)
// oder null, zum Beispiel bei monatlichen Posten.
//
// Töpfe (Spec 006):
// ausgleich: Summe der Ausgleiche des Monats (ausgleicheIn in
//            src/toepfe.js). Sie zählt zu «verplant», denn das Geld kommt
//            vom gemeinsamen Konto. Vorgabe CHF 0.00.
// toepfe:    Map postenId → { topf, zusammenfassung } (topfZusammenfassung
//            für diesen Monat). Jede Zeile bekommt topf: der Eintrag, wenn
//            der Topf in diesem Monat schon läuft, sonst null.
function monatsUebersicht(
  posten,
  istJePosten,
  monat,
  { beitrag = null, ausgleich = chf(0), toepfe = new Map() } = {},
) {
  const nurPosten = verplant(posten, monat);
  pruefeWaehrung(ausgleich);
  const verplantBetrag = chf(nurPosten.rappen + ausgleich.rappen);
  const { rest, fehlbetrag } = restRechnen(beitrag, verplantBetrag);

  const zeilen = posten
    .map((p) => {
      const istRest = bekommtRestIn(p, monat);
      return { p, istRest, soll: istRest ? rest : monatsSoll(p, monat) };
    })
    .filter(({ istRest, soll }) => istRest || soll !== null)
    .map(({ p, istRest, soll }) => {
      const ist = istJePosten.get(p.id) ?? null;
      const istRappen = ist ? ist.rappen : 0;
      if (soll) pruefeWaehrung(soll);
      if (ist) pruefeWaehrung(ist);
      const uebrig = soll ? soll.rappen - istRappen : null;
      return {
        posten: p,
        stand: geltenderSollStand(p, monat),
        soll: soll ? { ...soll } : null,
        ist: ist ? { ...ist } : null,
        uebrig: uebrig === null ? null : chf(uebrig),
        ueberschritten: uebrig !== null && uebrig < 0,
        anteil: anteilAmSoll(istRappen, soll),
        naechsteFaelligkeit: naechsteFaelligkeit(p, monat),
        rest: istRest,
        topf: laufenderTopf(toepfe.get(p.id)),
      };
    });

  const summeSoll = zeilen.reduce((s, z) => s + (z.soll ? z.soll.rappen : 0), 0);
  const summeIst = zeilen.reduce((s, z) => s + (z.ist ? z.ist.rappen : 0), 0);
  return {
    zeilen,
    summe: { soll: chf(summeSoll), ist: chf(summeIst), uebrig: chf(summeSoll - summeIst) },
    budget: {
      beitrag: beitrag ? { ...beitrag } : null,
      verplant: verplantBetrag,
      rest,
      fehlbetrag,
    },
  };
}

// Vor dem Startmonat zeigt die Monatsansicht nichts vom Topf (Spec 006).
function laufenderTopf(eintrag) {
  return eintrag && eintrag.zusammenfassung.gestartet ? eintrag : null;
}

// Anteil Ist am Soll für den Balken, von 0 bis höchstens 1. Ohne Soll
// (Restposten ohne Beiträge): leer. Bei einem Soll von CHF 0.00 (Restposten
// bei Fehlbetrag): voll, sobald etwas ausgegeben ist. So wird nie durch 0
// geteilt.
function anteilAmSoll(istRappen, soll) {
  if (!soll) return 0;
  if (soll.rappen === 0) return istRappen > 0 ? 1 : 0;
  return Math.min(istRappen / soll.rappen, 1);
}

// In dieser Version gibt es nur CHF. Kommt einmal eine andere Währung dazu,
// dürfen Beträge nicht einfach zusammengezählt werden: dann lieber ein
// lauter Fehler als eine falsche Summe.
function pruefeWaehrung(betrag) {
  if (betrag.waehrung !== WAEHRUNG) throw new RangeError('Nur CHF wird unterstützt');
}

function chf(rappen) {
  return { rappen, waehrung: WAEHRUNG };
}

module.exports = { monatsUebersicht };
