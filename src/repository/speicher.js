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

const {
  nameVergleichswert,
  hatRestStaende,
  istFestStand,
  festMoeglich,
} = require('../budgetposten');
const { BEWEGUNGSARTEN, inOffenerSchuld } = require('../toepfe');
const { istGueltigerMonat } = require('../monat');
const { SCHULDNER_TEXT_MIN, SCHULDNER_TEXT_MAX } = require('../toepfe-eingaben');

function erstelleSpeicher() {
  const posten = new Map(); // id → Posten
  const ist = new Map(); // 'postenId|JJJJ-MM' → Betrag
  const personen = new Map(); // id → Person (Spec 005)
  const toepfe = new Map(); // id → Topf (Spec 006)
  const bewegungen = new Map(); // id → Bewegung eines Topfs (Spec 006)

  const istSchluessel = (postenId, monat) => `${postenId}|${monat}`;

  // Schuldner einer Bewegung (Spec 006b): Pflicht bei Entnahme und
  // Ausgleich, nie bei einer Auszahlung.
  function schuldnerPruefen(neu) {
    const s = neu.schuldner ?? null;
    if (s === null) {
      if (neu.art !== 'auszahlung') throw new TypeError('Entnahme und Ausgleich brauchen einen Schuldner');
      return;
    }
    if (neu.art === 'auszahlung') throw new TypeError('Eine Auszahlung hat keinen Schuldner');
    schuldnerGueltig(s, neu.topfId);
  }

  // Startschuldner eines Topfs (Spec 006b, Datenmodell): Pflicht, wenn die
  // schon offene Schuld grösser als CHF 0.00 ist, sonst null.
  function startschuldnerPruefen(neu) {
    const s = neu.startschuldner ?? null;
    const hatSchuld = istGueltigesIst(neu.startschuld) && neu.startschuld.rappen > 0;
    if (s === null) {
      if (hatSchuld) throw new TypeError('Eine Startschuld braucht einen Schuldner');
      return;
    }
    if (!hatSchuld) throw new TypeError('Ohne Startschuld gibt es keinen Startschuldner');
    schuldnerGueltig(s, neu.id);
  }

  // Alle Töpfe mit ihren eigenen Bewegungen, für die Löschsperre.
  function toepfeMitBewegungen() {
    return [...toepfe.values()].map((topf) => ({
      topf,
      bewegungen: [...bewegungen.values()].filter((b) => b.topfId === topf.id),
    }));
  }

  // Einen Topf als Schuldner muss es geben, und er ist nicht der Topf, dem
  // geschuldet wird (topfId); eine Person muss es geben; «Sonstiges»
  // braucht einen Text.
  function schuldnerGueltig(s, topfId) {
    if (s.art === 'topf') {
      if (!toepfe.has(s.id) || s.id === topfId) throw new RangeError('Ungültiger Schuldner');
    } else if (s.art === 'person') {
      if (!personen.has(s.id)) throw new RangeError('Ungültiger Schuldner');
    } else if (s.art === 'sonstiges') {
      const text = typeof s.text === 'string' ? s.text.trim() : '';
      if (text.length < SCHULDNER_TEXT_MIN || text.length > SCHULDNER_TEXT_MAX) throw new TypeError('Ungültiger Schuldner');
    } else if (s.art !== 'konto') {
      throw new TypeError('Ungültiger Schuldner');
    }
  }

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
      // Ein Posten mit Topf kann nicht den Rest bekommen (Spec 006, Kriterium 15).
      const hatTopf = [...toepfe.values()].some((t) => t.postenId === neu.id);
      if (hatTopf && Array.isArray(neu.sollStaende) && hatRestStaende(neu)) {
        throw new RangeError('Ein Posten mit Topf kann nicht den Rest bekommen');
      }
      // «Fester Betrag jeden Monat» nur, wo das Soll jeden Monat gleich ist
      // (Spec 007). Die Prüfung des Formulars setzt sonst schon false; hier
      // noch einmal, damit kein Weg daran vorbeiführt.
      if (
        Array.isArray(neu.sollStaende) &&
        neu.sollStaende.some((s) => istFestStand(s) && !festMoeglich(s))
      ) {
        throw new RangeError('Fester Betrag ist nur möglich, wenn das Soll jeden Monat gleich ist');
      }
      posten.set(neu.id, kopie(neu));
    },

    // Löscht den Posten, alle seine Ist-Einträge und seinen Topf mit allen
    // Bewegungen (Spec 006). Rückgabe: true, wenn es den Posten gab.
    // Hat sein Topf noch offene Schulden oder schuldet er einem anderen
    // Topf, wird nichts gelöscht (Spec 006b, «Löschen»).
    async postenLoeschen(id) {
      if (!posten.has(id)) return false;
      const eigener = [...toepfe.values()].find((t) => t.postenId === id);
      if (eigener && inOffenerSchuld({ art: 'topf', id: eigener.id }, toepfeMitBewegungen())) {
        throw new RangeError('Der Topf hat noch offene Schulden');
      }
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

    // Löscht eine Person. Rückgabe: true, wenn es sie gab. Eine Person, die
    // einem Topf noch etwas schuldet, wird nicht gelöscht (Spec 006b,
    // «Löschen»). Die Oberfläche dafür kommt später.
    async personLoeschen(id) {
      if (!personen.has(id)) return false;
      if (inOffenerSchuld({ art: 'person', id }, toepfeMitBewegungen())) {
        throw new RangeError('Die Person hat noch offene Schulden');
      }
      personen.delete(id);
      return true;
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
    // geben, er bekommt nicht den Rest und hat keinen anderen Topf. Beim
    // Ersetzen bleibt der Posten gleich, und der Start liegt nicht nach der
    // ersten Bewegung (Spec 006, Datenmodell).
    async topfSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Topf braucht eine ID');
      }
      const zuPosten = posten.get(neu.postenId);
      if (!zuPosten) throw new RangeError('Unbekannter Posten');
      if (hatRestStaende(zuPosten)) {
        throw new RangeError('Ein Posten, der den Rest bekommt, kann keinen Topf haben');
      }
      if (!istGueltigerMonat(neu.startMonat)) throw new RangeError('Ungültiger Monat');
      const bisher = toepfe.get(neu.id);
      if (bisher && bisher.postenId !== neu.postenId) {
        throw new RangeError('Der Posten eines Topfs lässt sich nicht ändern');
      }
      const ersterMonat = [...bewegungen.values()]
        .filter((b) => b.topfId === neu.id)
        .reduce((frueh, b) => (frueh === null || b.monat < frueh ? b.monat : frueh), null);
      if (ersterMonat !== null && neu.startMonat > ersterMonat) {
        throw new RangeError('Der Start liegt nach der ersten Bewegung');
      }
      const anderer = [...toepfe.values()].find(
        (t) => t.postenId === neu.postenId && t.id !== neu.id,
      );
      if (anderer) throw new RangeError('Der Posten hat schon einen Topf');
      startschuldnerPruefen(neu);
      toepfe.set(neu.id, kopie(neu));
    },

    // Alle Bewegungen eines Topfs, nach Monat; im selben Monat in der
    // Reihenfolge, in der sie erfasst wurden.
    async bewegungenZuTopf(topfId) {
      return nachMonat([...bewegungen.values()].filter((b) => b.topfId === topfId));
    },

    // Die Bewegungen aller Töpfe, sortiert wie bei bewegungenZuTopf (für
    // die Ausgleiche eines Monats und die Rückzahlungen eines Topfs).
    async bewegungenAlle() {
      return nachMonat([...bewegungen.values()]);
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
      if (!BEWEGUNGSARTEN.includes(neu.art)) throw new TypeError('Ungültige Art');
      schuldnerPruefen(neu);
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

// Nach Monat sortierte Kopien; im selben Monat bleibt die Reihenfolge, in
// der sie erfasst wurden (sort ist stabil).
function nachMonat(liste) {
  return liste.sort((a, b) => (a.monat < b.monat ? -1 : a.monat > b.monat ? 1 : 0)).map(kopie);
}

function kopie(wert) {
  return structuredClone(wert);
}

module.exports = { erstelleSpeicher };
