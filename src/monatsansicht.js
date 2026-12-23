// Rechnet die Monatsansicht aus: welche Posten in einem Monat erscheinen,
// mit Soll, Ist und Übrig, und die Summen.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten.

const { monatsSoll } = require('./budgetposten');
const { WAEHRUNG } = require('./betrag');

// posten:       alle Posten, schon alphabetisch sortiert (siehe Speicher)
// istJePosten:  Map postenId → Ist-Betrag in diesem Monat (fehlt = kein Ist)
// monat:        'JJJJ-MM'
//
// Rückgabe:
// {
//   zeilen: [{ posten, soll, ist, uebrig, ueberschritten, anteil }],
//   summe:  { soll, ist, uebrig },
// }
// soll ist das Monats-Soll, bei «ansparen» also der Monatsanteil. Die Summen
// rechnen mit diesen Monats-Solls.
// ist ist null, wenn nichts eingetragen ist. Dann ist Übrig gleich dem Soll.
// anteil ist der Anteil Ist am Soll für den Balken, von 0 bis höchstens 1.
function monatsUebersicht(posten, istJePosten, monat) {
  const zeilen = posten
    .map((p) => ({ p, soll: monatsSoll(p, monat) }))
    .filter(({ soll }) => soll !== null)
    .map(({ p, soll }) => {
      const ist = istJePosten.get(p.id) ?? null;
      const istRappen = ist ? ist.rappen : 0;
      pruefeWaehrung(soll);
      if (ist) pruefeWaehrung(ist);
      const uebrig = soll.rappen - istRappen;
      return {
        posten: p,
        soll,
        ist: ist ? { ...ist } : null,
        uebrig: chf(uebrig),
        ueberschritten: uebrig < 0,
        anteil: Math.min(istRappen / soll.rappen, 1),
      };
    });

  const summeSoll = zeilen.reduce((s, z) => s + z.soll.rappen, 0);
  const summeIst = zeilen.reduce((s, z) => s + (z.ist ? z.ist.rappen : 0), 0);
  return {
    zeilen,
    summe: { soll: chf(summeSoll), ist: chf(summeIst), uebrig: chf(summeSoll - summeIst) },
  };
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
