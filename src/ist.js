// Regeln für «Ausgaben eintragen»: die Ist-Beträge aller Posten eines Monats
// aus einem Formular lesen (Spec 002, «Ist eintragen»).
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher.

const { betragLesen } = require('./betrag');
const { festMoeglich, istFestStand } = require('./budgetposten');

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

// «Wie geplant übernehmen» (Spec 007): schlägt für leere Felder von Posten
// mit festem Betrag das Monats-Soll vor. Speichert nichts.
//
// zeilen:  Zeilen der Monatsübersicht (src/monatsansicht.js); soll ist dort
//          schon das Monats-Soll aus monatsSoll, stand der geltende
//          Soll-Stand, ist das gespeicherte Ist oder null
// eingabe: { postenId: 'Text aus dem Feld' } (istEingabePruefen)
//
// Rückgabe:
// {
//   vorschlaege: Map postenId → Betrag (das Monats-Soll)
//   festAnzahl:  Zahl der Posten mit festem Betrag in diesem Monat
// }
// Ein Feld ist leer, wenn es nur Leerzeichen enthält, oder wenn es nicht
// geschickt wurde und kein Ist gespeichert ist. Alles andere bleibt, wie es
// ist, auch ein getipptes «0» oder ein ungültiger Text (geprüft wird erst
// beim Speichern).
function wieGeplantVorschlagen(zeilen, eingabe = {}) {
  const vorschlaege = new Map();
  let festAnzahl = 0;
  for (const z of zeilen) {
    if (!hatFestenBetrag(z)) continue;
    festAnzahl += 1;
    if (feldLeer(z, eingabe)) vorschlaege.set(z.posten.id, { ...z.soll });
  }
  return { vorschlaege, festAnzahl };
}

// Restposten nie; sonst nur, wo der Schalter möglich ist (der Speicher prüft
// das schon, hier zur Sicherheit noch einmal) und ein Soll da ist.
function hatFestenBetrag(zeile) {
  return (
    !zeile.rest && Boolean(zeile.soll) && istFestStand(zeile.stand) && festMoeglich(zeile.stand)
  );
}

function feldLeer(zeile, eingabe) {
  if (Object.hasOwn(eingabe, zeile.posten.id)) {
    const text = eingabe[zeile.posten.id];
    return typeof text === 'string' && text.trim() === '';
  }
  return !zeile.ist;
}

// Welche Felder tragen noch die Marke «wie geplant»? Das Formular schickt
// die IDs der vorgefüllten Posten im versteckten Feld «vorgeschlagen» mit
// (durch Komma getrennt). Gilt nur für Posten des Monats mit festem Betrag,
// und nur, solange das Feld noch genau das Soll enthält. Wer den Wert
// geändert hat, sieht die Marke beim nächsten Laden nicht mehr.
//
// text: Inhalt des versteckten Felds (fehlt oder kein Text: keine Marken)
// Rückgabe: Set der postenIds
function markiertLesen(zeilen, eingabe, text) {
  const markiert = new Set();
  if (typeof text !== 'string' || text === '') return markiert;
  const ids = new Set(text.split(','));
  for (const z of zeilen) {
    if (!ids.has(z.posten.id) || !hatFestenBetrag(z)) continue;
    if (!Object.hasOwn(eingabe, z.posten.id)) continue;
    const { betrag, fehler } = betragLesen(eingabe[z.posten.id], { nullErlaubt: true });
    if (!fehler && betrag && betrag.rappen === z.soll.rappen) markiert.add(z.posten.id);
  }
  return markiert;
}

// Gibt es in diesen Zeilen einen Posten mit festem Betrag? Dann zeigt die
// Seite den Knopf «Wie geplant übernehmen».
function hatFesteBetraege(zeilen) {
  return zeilen.some(hatFestenBetrag);
}

module.exports = {
  istEingabePruefen,
  istFeldname,
  wieGeplantVorschlagen,
  markiertLesen,
  hatFesteBetraege,
};
