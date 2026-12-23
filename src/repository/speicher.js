// Repository für Budgetposten, Ist-Einträge, Personen mit ihren Beiträgen
// und Töpfe mit ihren Bewegungen, im Arbeitsspeicher.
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
  const toepfe = new Map(); // id → Topf (Spec 006)
  const bewegungen = new Map(); // id → Bewegung eines Topfs (Spec 006)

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

    // Löscht den Posten, alle seine Ist-Einträge und seinen Topf mit allen
    // Bewegungen (Spec 006). Rückgabe: true, wenn es den Posten gab.
    async postenLoeschen(id) {
      if (!posten.has(id)) return false;
      posten.delete(id);
      for (const schluessel of [...ist.keys()]) {
        if (schluessel.startsWith(`${id}|`)) ist.delete(schluessel);
      }
      for (const topf of [...toepfe.values()]) {
        if (topf.postenId !== id) continue;
        toepfe.delete(topf.id);
        for (const b of [...bewegungen.values()]) {
          if (b.topfId === topf.id) bewegungen.delete(b.id);
        }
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

    // Alle Ist-Einträge eines Postens als Map 'JJJJ-MM' → Betrag, ältester
    // Monat zuerst (für den Stand eines Topfs, Spec 006).
    async istVerlauf(postenId) {
      const verlauf = [];
      for (const [schluessel, betrag] of ist) {
        const [id, monat] = schluessel.split('|');
        if (id === postenId) verlauf.push([monat, { ...betrag }]);
      }
      return new Map(verlauf.sort(([a], [b]) => (a < b ? -1 : 1)));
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

    // Töpfe (Spec 006). Alle Töpfe, alphabetisch nach Name (ohne
    // Gross-/Kleinschreibung).
    async toepfeAlle() {
      return [...toepfe.values()]
        .map(kopie)
        .sort((a, b) =>
          nameVergleichswert(a.name).localeCompare(nameVergleichswert(b.name), 'de-CH'),
        );
    },

    // Ein Topf oder null, wenn es die ID nicht gibt.
    async topfFinden(id) {
      return toepfe.has(id) ? kopie(toepfe.get(id)) : null;
    },

    // Der Topf eines Postens oder null (ein Posten hat höchstens einen).
    async topfZuPosten(postenId) {
      const topf = [...toepfe.values()].find((t) => t.postenId === postenId);
      return topf ? kopie(topf) : null;
    },

    // Legt einen Topf an oder ersetzt ihn (gleiche ID). Den Posten muss es
    // geben, und er darf keinen anderen Topf haben.
    async topfSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Topf braucht eine ID');
      }
      if (!posten.has(neu.postenId)) throw new RangeError('Unbekannter Posten');
      if (!istGueltigerMonat(neu.startMonat)) throw new RangeError('Ungültiger Monat');
      const anderer = [...toepfe.values()].find(
        (t) => t.postenId === neu.postenId && t.id !== neu.id,
      );
      if (anderer) throw new RangeError('Der Posten hat schon einen Topf');
      toepfe.set(neu.id, kopie(neu));
    },

    // Alle Bewegungen eines Topfs, nach Monat; im selben Monat in der
    // Reihenfolge, in der sie erfasst wurden.
    async bewegungenZuTopf(topfId) {
      return [...bewegungen.values()]
        .filter((b) => b.topfId === topfId)
        .sort((a, b) => (a.monat < b.monat ? -1 : a.monat > b.monat ? 1 : 0))
        .map(kopie);
    },

    // Die Bewegungen aller Töpfe (für die Ausgleiche eines Monats).
    async bewegungenAlle() {
      return [...bewegungen.values()].map(kopie);
    },

    // Eine Bewegung oder null, wenn es die ID nicht gibt.
    async bewegungFinden(id) {
      return bewegungen.has(id) ? kopie(bewegungen.get(id)) : null;
    },

    // Legt eine Bewegung an oder ersetzt sie (gleiche ID). Den Topf muss es
    // geben, und der Monat darf nicht vor seinem Start liegen.
    async bewegungSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Bewegung braucht eine ID');
      }
      const topf = toepfe.get(neu.topfId);
      if (!topf) throw new RangeError('Unbekannter Topf');
      if (!istGueltigerMonat(neu.monat) || neu.monat < topf.startMonat) {
        throw new RangeError('Ungültiger Monat');
      }
      if (!istGueltigesIst(neu.betrag) || neu.betrag.rappen === 0) {
        throw new TypeError('Ungültiger Betrag');
      }
      bewegungen.set(neu.id, kopie(neu));
    },

    // Löscht eine Bewegung. Rückgabe: true, wenn es sie gab.
    async bewegungLoeschen(id) {
      return bewegungen.delete(id);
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
