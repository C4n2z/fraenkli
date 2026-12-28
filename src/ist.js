// Regeln für «Ausgaben eintragen»: die Ist-Beträge aller Posten eines Monats
// aus einem Formular lesen (Spec 002, «Ist eintragen»).
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher.

const { betragLesen } = require('./betrag');
const { festMoeglich, istFestStand } = require('./budgetposten');

// Name des Formularfelds für eine Zeile. Der Schlüssel ist die Posten-ID,
// bei einer Topf-Zeile «topf-» und die Topf-ID (Spec 008, siehe
// src/monatsansicht.js). Die IDs kommen von uns (randomUUID), nicht vom
// Benutzer.
function istFeldname(schluessel) {
  return `ist-${schluessel}`;
}

// posten: die Zeilen, die im Monat erscheinen (nur diese dürfen ein Ist
//         bekommen), je mit id: der Schlüssel der Zeile (bei Posten die
//         Posten-ID, also können auch Posten direkt übergeben werden)
// body:   die Formulardaten
//
// Rückgabe:
// {
//   eingabe: { schluessel: 'Text aus dem Feld' }     für das Formular bei Fehlern
//   werte:   Map schluessel → Betrag oder null (null = Ist löschen)
//   fehler:  { schluessel: 'Meldung' }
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
// eingabe: { schluessel: 'Text aus dem Feld' } (istEingabePruefen)
//
// Rückgabe:
// {
//   vorschlaege:   Map schluessel → Betrag (das Monats-Soll)
//   festAnzahl:    Zahl der Zeilen mit festem Betrag in diesem Monat
//   teilweiseFest: Zahl der Topf-Zeilen, in denen nur ein Teil der Posten
//                  einen festen Betrag hat (Spec 008: nicht vorgefüllt)
// }
// Eine Topf-Zeile (Spec 008) hat einen festen Betrag, wenn alle ihre
// Teil-Posten einen haben; der Vorschlag ist dann das Soll des Topfs.
// Ein Feld ist leer, wenn es nur Leerzeichen enthält, oder wenn es nicht
// geschickt wurde und kein Ist gespeichert ist. Alles andere bleibt, wie es
// ist, auch ein getipptes «0» oder ein ungültiger Text (geprüft wird erst
// beim Speichern).
function wieGeplantVorschlagen(zeilen, eingabe = {}) {
  const vorschlaege = new Map();
  let festAnzahl = 0;
  let teilweiseFest = 0;
  for (const z of zeilen) {
    if (!hatFestenBetrag(z)) {
      if (z.art === 'topf' && z.teile.some(postenFest)) teilweiseFest += 1;
      continue;
    }
    festAnzahl += 1;
    if (feldLeer(z, eingabe)) vorschlaege.set(z.schluessel, { ...z.soll });
  }
  return { vorschlaege, festAnzahl, teilweiseFest };
}

// Topf-Zeile: alle Teil-Posten fest (Spec 008). Postenzeile: Restposten
// nie; sonst nur, wo der Schalter möglich ist (der Speicher prüft das schon,
// hier zur Sicherheit noch einmal) und ein Soll da ist.
function hatFestenBetrag(zeile) {
  if (zeile.art === 'topf') return zeile.teile.length > 0 && zeile.teile.every(postenFest);
  return postenFest(zeile);
}

function postenFest(zeile) {
  return (
    !zeile.rest && Boolean(zeile.soll) && istFestStand(zeile.stand) && festMoeglich(zeile.stand)
  );
}

function feldLeer(zeile, eingabe) {
  if (Object.hasOwn(eingabe, zeile.schluessel)) {
    const text = eingabe[zeile.schluessel];
    return typeof text === 'string' && text.trim() === '';
  }
  return !zeile.ist;
}

// Welche Felder tragen noch die Marke «wie geplant»? Das Formular schickt
// die Schlüssel der vorgefüllten Zeilen im versteckten Feld «vorgeschlagen»
// mit (durch Komma getrennt). Gilt nur für Zeilen des Monats mit festem
// Betrag, und nur, solange das Feld noch genau das Soll enthält. Wer den
// Wert geändert hat, sieht die Marke beim nächsten Laden nicht mehr.
//
// text: Inhalt des versteckten Felds (fehlt oder kein Text: keine Marken)
// Rückgabe: Set der Schlüssel
function markiertLesen(zeilen, eingabe, text) {
  const markiert = new Set();
  if (typeof text !== 'string' || text === '') return markiert;
  const ids = new Set(text.split(','));
  for (const z of zeilen) {
    if (!ids.has(z.schluessel) || !hatFestenBetrag(z)) continue;
    if (!Object.hasOwn(eingabe, z.schluessel)) continue;
    const { betrag, fehler } = betragLesen(eingabe[z.schluessel], { nullErlaubt: true });
    if (!fehler && betrag && betrag.rappen === z.soll.rappen) markiert.add(z.schluessel);
  }
  return markiert;
}

// Gibt es in diesen Zeilen eine mit festem Betrag? Dann zeigt die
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
