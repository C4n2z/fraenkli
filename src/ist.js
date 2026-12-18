// Regeln für «Ausgaben eintragen»: die Ist-Beträge aller Posten eines Monats
// aus einem Formular lesen (Spec 002, «Ist eintragen»).
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher.

const { betragLesen } = require('./betrag');

// Name des Formularfelds für einen Posten. Die ID kommt von uns (randomUUID),
// nicht vom Benutzer.
function istFeldname(postenId) {
  return `ist-${postenId}`;
}

// posten: die Posten, die im Monat erscheinen (nur diese dürfen ein Ist
//         bekommen)
// body:   die Formulardaten
//
// Rückgabe:
// {
//   eingabe: { postenId: 'Text aus dem Feld' }       für das Formular bei Fehlern
//   werte:   Map postenId → Betrag oder null (null = Ist löschen)
//   fehler:  { postenId: 'Meldung' }
// }
// Fehlt ein Feld ganz (zum Beispiel ein Posten, der in einem anderen Tab neu
// angelegt wurde), bleibt sein Ist unverändert: er kommt weder in werte noch
// in eingabe. Unbekannte Felder werden ignoriert.
function istEingabePruefen(posten, body) {
  const daten = body ?? {};
  const eingabe = {};
  const werte = new Map();
  const fehler = {};

  for (const p of posten) {
    const feld = istFeldname(p.id);
    if (!Object.hasOwn(daten, feld)) continue;
    const text = daten[feld];
    eingabe[p.id] = typeof text === 'string' ? text : '';

    // Leeres Feld heisst: nichts eingetragen, also das Ist löschen.
    if (typeof text === 'string' && text.trim() === '') {
      werte.set(p.id, null);
      continue;
    }
    // Gleiche Formate und Obergrenze wie beim Soll, aber 0 ist erlaubt.
    // Eine Liste (Feld doppelt geschickt) lehnt betragLesen ab.
    const { betrag, fehler: meldung } = betragLesen(text, { nullErlaubt: true });
    if (meldung) {
      fehler[p.id] = meldung;
    } else {
      werte.set(p.id, betrag);
    }
  }

  return { eingabe, werte, fehler };
}

module.exports = { istEingabePruefen, istFeldname };
