// Repository für Budgetposten, Ist-Einträge und Personen mit ihren
// Beiträgen, im Arbeitsspeicher.
//
// Der Rest der App greift nur über diese Funktionen auf Daten zu. Später wird
// nur diese Datei gegen eine Datenbank getauscht.
//
// - Alle Funktionen sind async (geben ein Promise zurück), obwohl sie hier
//   sofort fertig sind. Eine Datenbank antwortet später auch nur mit
//   Verzögerung; so muss beim Tausch niemand seine Aufrufe ändern.
// - Hinein und heraus gehen immer Kopien. Wer ein geliefertes Objekt ändert,
//   ändert damit nicht heimlich den Speicher. Bei einer Datenbank wäre das
//   genauso.
// - Nach einem Neustart ist alles leer. Das ist in dieser Version gewollt.

const { nameVergleichswert } = require('../budgetposten');
const { istGueltigerMonat } = require('../monat');

function erstelleSpeicher() {
  const posten = new Map(); // id → Posten
  const ist = new Map(); // 'postenId|JJJJ-MM' → Betrag
  const personen = new Map(); // id → Person (Spec 005)

  const istSchluessel = (postenId, monat) => `${postenId}|${monat}`;

  return {
    // Alle Posten, alphabetisch nach Name (ohne Gross-/Kleinschreibung).
    async postenAlle() {
      return [...posten.values()]
        .map(kopie)
        .sort((a, b) =>
          nameVergleichswert(a.name).localeCompare(nameVergleichswert(b.name), 'de-CH'),
        );
    },

    // Ein Posten oder null, wenn es die ID nicht gibt.
    async postenFinden(id) {
      return posten.has(id) ? kopie(posten.get(id)) : null;
    },

    // Legt einen Posten an oder ersetzt ihn (gleiche ID).
    async postenSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Posten braucht eine ID');
      }
      posten.set(neu.id, kopie(neu));
    },

    // Löscht den Posten und alle seine Ist-Einträge.
    // Rückgabe: true, wenn es den Posten gab.
    async postenLoeschen(id) {
      if (!posten.has(id)) return false;
      posten.delete(id);
      for (const schluessel of [...ist.keys()]) {
        if (schluessel.startsWith(`${id}|`)) ist.delete(schluessel);
      }
      return true;
    },

    // Setzt das Ist eines Postens für einen Monat. betrag = null löscht es.
    async istSetzen(postenId, monat, betrag) {
      if (!posten.has(postenId)) throw new RangeError('Unbekannter Posten');
      if (!istGueltigerMonat(monat)) throw new RangeError('Ungültiger Monat');
      if (betrag !== null && !istGueltigesIst(betrag)) throw new TypeError('Ungültiger Betrag');
      const schluessel = istSchluessel(postenId, monat);
      if (betrag === null) {
        ist.delete(schluessel);
      } else {
        ist.set(schluessel, { ...betrag });
      }
    },

    // Das Ist eines Postens in einem Monat oder null.
    async istFinden(postenId, monat) {
      const betrag = ist.get(istSchluessel(postenId, monat));
      return betrag ? { ...betrag } : null;
    },

    // Personen, die aufs gemeinsame Konto einzahlen (Spec 005).
    // Alle Personen, alphabetisch nach Name (ohne Gross-/Kleinschreibung).
    async personenAlle() {
      return [...personen.values()]
        .map(kopie)
        .sort((a, b) =>
          nameVergleichswert(a.name).localeCompare(nameVergleichswert(b.name), 'de-CH'),
        );
    },

    // Eine Person oder null, wenn es die ID nicht gibt.
    async personFinden(id) {
      return personen.has(id) ? kopie(personen.get(id)) : null;
    },

    // Legt eine Person an oder ersetzt sie (gleiche ID).
    async personSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Person braucht eine ID');
      }
      if (!Array.isArray(neu.beitragsStaende) || neu.beitragsStaende.length === 0) {
        throw new TypeError('Person braucht mindestens einen Beitragsstand');
      }
      personen.set(neu.id, kopie(neu));
    },
  };
}

// Ein Ist ist ein Betrag in ganzen Rappen, 0 oder mehr, mit Währung.
// So landet nie ein kaputter Wert im Speicher, der erst später beim
// Anzeigen auffallen würde.
function istGueltigesIst(betrag) {
  return (
    typeof betrag === 'object' &&
    betrag !== null &&
    Number.isSafeInteger(betrag.rappen) &&
    betrag.rappen >= 0 &&
    typeof betrag.waehrung === 'string' &&
    betrag.waehrung !== ''
  );
}

function kopie(wert) {
  return structuredClone(wert);
}

module.exports = { erstelleSpeicher };
