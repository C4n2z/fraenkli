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
  nameVergleichswert,
} = require('./budgetposten');
const { teilPostenIds, topfSoll, naechsteUnbezahlteFaelligkeit } = require('./toepfe');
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
//   zeilen: [{ art, schluessel, name, posten, stand, soll, ist, uebrig,
//              ueberschritten, anteil, naechsteFaelligkeit, rest, topf,
//              teile }],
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
// oder null, zum Beispiel bei monatlichen Posten. Bei einem Posten in einem
// Topf zählt eine dort schon bezahlte Rechnung nicht (Spec 008, Teil 4c).
//
// Töpfe (Spec 006):
// ausgleich: Summe der Ausgleiche des Monats (ausgleicheIn in
//            src/toepfe.js). Sie zählt zu «verplant», denn das Geld kommt
//            vom gemeinsamen Konto. Vorgabe CHF 0.00.
// toepfe:    Map postenId → { topf, bewegungen, zusammenfassung }
//            (topfZusammenfassung für diesen Monat; bewegungen sind die
//            des Topfs und dürfen fehlen). Jede Zeile bekommt topf: der Eintrag, wenn
//            der Topf in diesem Monat schon läuft, sonst null.
//
// Töpfe mit mehreren Posten (Spec 008):
// istJeTopf: Map topfId → Ist-Betrag des Topfs in diesem Monat.
// Hat ein Topf im Monat zwei oder mehr Teil-Posten, gibt es statt ihrer
// Zeilen eine Topf-Zeile (art 'topf'): name ist der Topfname, soll das Soll
// des Topfs (topfSoll), ist das Ist des Topfs, teile die Postenzeilen der
// Teil-Posten (alphabetisch, mit ihrem Soll-Stand). posten, stand und
// naechsteFaelligkeit sind dort null. Die Topf-Zeile steht alphabetisch
// nach ihrem Namen zwischen den Posten. Ein Topf mit genau einem
// Teil-Posten bleibt eine Postenzeile wie bisher.
// schluessel ist bei Postenzeilen die Posten-ID, bei Topf-Zeilen «topf-»
// und die Topf-ID (für Formularfelder und Sprunglinks). teile ist bei
// Postenzeilen null.
function monatsUebersicht(
  posten,
  istJePosten,
  monat,
  { beitrag = null, ausgleich = chf(0), toepfe = new Map(), istJeTopf = new Map() } = {},
) {
  const nurPosten = verplant(posten, monat);
  pruefeWaehrung(ausgleich);
  const verplantBetrag = chf(nurPosten.rappen + ausgleich.rappen);
  const { rest, fehlbetrag } = restRechnen(beitrag, verplantBetrag);

  const postenZeilen = posten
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
        art: 'posten',
        schluessel: p.id,
        name: p.name,
        posten: p,
        stand: geltenderSollStand(p, monat),
        soll: soll ? { ...soll } : null,
        ist: ist ? { ...ist } : null,
        uebrig: uebrig === null ? null : chf(uebrig),
        ueberschritten: uebrig !== null && uebrig < 0,
        anteil: anteilAmSoll(istRappen, soll),
        naechsteFaelligkeit: faelligkeitDerZeile(p, toepfe.get(p.id), monat),
        rest: istRest,
        topf: laufenderTopf(toepfe.get(p.id)),
        teile: null,
      };
    });
  const zeilen = mitTopfZeilen(postenZeilen, posten, istJeTopf, monat);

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

// Fasst die Zeilen der Teil-Posten eines Topfs mit mehreren Teil-Posten zu
// einer Topf-Zeile zusammen (Spec 008). Die Topf-Zeile kommt nur, wenn
// mindestens ein Teil-Posten im Monat erscheint.
function mitTopfZeilen(postenZeilen, posten, istJeTopf, monat) {
  const gruppen = new Map();
  const uebrige = [];
  for (const z of postenZeilen) {
    const eintrag = z.topf;
    if (!eintrag || teilPostenIds(eintrag.topf, monat).length < 2) {
      uebrige.push(z);
      continue;
    }
    if (!gruppen.has(eintrag.topf.id)) gruppen.set(eintrag.topf.id, { eintrag, zeilen: [] });
    gruppen.get(eintrag.topf.id).zeilen.push(z);
  }
  const topfZeilen = [...gruppen.values()].map(({ eintrag, zeilen }) =>
    topfZeile(eintrag, zeilen, posten, istJeTopf.get(eintrag.topf.id) ?? null, monat),
  );
  return einsortieren(uebrige, topfZeilen);
}

function topfZeile(eintrag, zeilen, posten, ist, monat) {
  const soll = topfSoll(eintrag.topf, posten, monat);
  if (ist) pruefeWaehrung(ist);
  const uebrig = soll.rappen - (ist ? ist.rappen : 0);
  return {
    art: 'topf',
    schluessel: `topf-${eintrag.topf.id}`,
    name: eintrag.topf.name,
    posten: null,
    stand: null,
    soll,
    ist: ist ? { ...ist } : null,
    uebrig: chf(uebrig),
    ueberschritten: uebrig < 0,
    anteil: anteilAmSoll(ist ? ist.rappen : 0, soll),
    naechsteFaelligkeit: null,
    rest: false,
    topf: eintrag,
    teile: [...zeilen].sort((a, b) => nachName(a.posten, b.posten)),
  };
}

function nachName(a, b) {
  return nameVergleichswert(a.name).localeCompare(nameVergleichswert(b.name), 'de-CH');
}

// Topf-Zeilen alphabetisch zwischen die Postenzeilen setzen. Die Reihenfolge
// der Postenzeilen bleibt, wie sie geliefert wurde (alphabetisch aus dem
// Speicher).
function einsortieren(postenZeilen, topfZeilen) {
  const ergebnis = [...postenZeilen];
  for (const t of [...topfZeilen].sort(nachName)) {
    const stelle = ergebnis.findIndex((z) => z.art === 'posten' && nachName(z, t) > 0);
    if (stelle === -1) ergebnis.push(t);
    else ergebnis.splice(stelle, 0, t);
  }
  return ergebnis;
}

// Nächste Fälligkeit einer Posten-Zeile. Gehört der Posten zu einem Topf,
// wird eine dort schon bezahlte Rechnung übersprungen, gleich wie auf der
// Topf-Seite (Spec 008, Teil 4c). Sonst nach Kalender.
// eintrag: { topf, bewegungen } aus toepfe oder undefined
function faelligkeitDerZeile(posten, eintrag, monat) {
  if (!eintrag?.bewegungen) return naechsteFaelligkeit(posten, monat);
  return naechsteUnbezahlteFaelligkeit(posten, [eintrag], monat);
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
