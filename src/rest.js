// Regeln für den Restposten (Spec 005): Was vom gemeinsamen Beitrag übrig
// bleibt, wenn alle anderen Posten ihr Soll bekommen haben.
//
//   Verplant   = Summe der Monats-Solls aller Posten ausser dem Restposten
//   Rest       = gemeinsamer Beitrag minus Verplant, nie unter CHF 0.00
//   Fehlbetrag = Verplant minus gemeinsamer Beitrag, nur wenn das positiv ist
//
// Die Rechnung ist absichtlich in zwei Schritte geteilt: verplant() zählt
// die Posten zusammen, restRechnen() macht aus Beitrag und Verplant den Rest
// und den Fehlbetrag. Spec 006 (Töpfe) kann so weitere verplante Beträge zu
// Verplant dazuzählen, bevor restRechnen() rechnet, ohne diese Datei
// umzuschreiben.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten.

const { monatsSoll, bekommtRestIn } = require('./budgetposten');
const { WAEHRUNG } = require('./betrag');

// Der Posten, der in diesem Monat den Rest bekommt, oder null.
// Es gibt höchstens einen (siehe andererRestposten in src/budgetposten.js).
function restpostenIn(posten, monat) {
  return posten.find((p) => bekommtRestIn(p, monat)) ?? null;
}

// Summe der Monats-Solls aller Posten, die in diesem Monat erscheinen und
// nicht den Rest bekommen. Posten ohne Ansparen zählen nur in ihrem
// Fälligkeitsmonat (so gewollt, siehe Spec 005). Gibt es keine Posten:
// CHF 0.00.
function verplant(posten, monat) {
  let rappen = 0;
  for (const p of posten) {
    if (bekommtRestIn(p, monat)) continue;
    const soll = monatsSoll(p, monat);
    if (soll === null) continue;
    pruefeWaehrung(soll);
    rappen += soll.rappen;
  }
  return chf(rappen);
}

// Rest und Fehlbetrag aus dem gemeinsamen Beitrag und dem Verplanten.
//
// beitrag: gemeinsamer Beitrag (src/beitraege.js) oder null, wenn in diesem
//          Monat niemand einzahlt
// verplant: Ergebnis von verplant(), allenfalls mit weiteren Beträgen
//
// Rückgabe: { rest, fehlbetrag }
//   Ohne Beitrag gibt es keinen Rest: beide null.
//   Sonst ist rest nie unter CHF 0.00, und fehlbetrag ist null, solange
//   nicht mehr verplant als eingezahlt ist. Ein Fehlbetrag erscheint so nur
//   einmal und nie als Minus-Rest.
function restRechnen(beitrag, verplantBetrag) {
  if (beitrag === null) return { rest: null, fehlbetrag: null };
  pruefeWaehrung(beitrag);
  pruefeWaehrung(verplantBetrag);
  const differenz = beitrag.rappen - verplantBetrag.rappen;
  return {
    rest: chf(Math.max(differenz, 0)),
    fehlbetrag: differenz < 0 ? chf(-differenz) : null,
  };
}

// In dieser Version gibt es nur CHF (wie in src/monatsansicht.js).
function pruefeWaehrung(betrag) {
  if (betrag.waehrung !== WAEHRUNG) throw new RangeError('Nur CHF wird unterstützt');
}

function chf(rappen) {
  return { rappen, waehrung: WAEHRUNG };
}

module.exports = { restpostenIn, verplant, restRechnen };
