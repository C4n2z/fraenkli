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
const {
  BEWEGUNGSARTEN,
  inOffenerSchuld,
  teilPostenIds,
  ersterMonatOhnePosten,
  topfInMonat,
  postenLoeschFolgen,
} = require('../toepfe');
const { istGueltigerMonat, monatAnzeigen } = require('../monat');
const { SCHULDNER_TEXT_MIN, SCHULDNER_TEXT_MAX } = require('../toepfe-eingaben');

function erstelleSpeicher() {
  const posten = new Map(); // id → Posten
  const ist = new Map(); // 'postenId|JJJJ-MM' → Betrag
  const topfIst = new Map(); // 'topfId|JJJJ-MM' → Betrag (Spec 008)
  const personen = new Map(); // id → Person (Spec 005)
  const toepfe = new Map(); // id → Topf (Spec 006)
  const bewegungen = new Map(); // id → Bewegung eines Topfs (Spec 006)

  const istSchluessel = (id, monat) => `${id}|${monat}`;

  // Der Topf, zu dem der Posten in irgendeinem Monat gehört, oder undefined.
  const topfMitPosten = (postenId) =>
    [...toepfe.values()].find((t) => t.zugehoerigkeiten.some((z) => z.postenId === postenId));

  // Alle Töpfe, zu denen der Posten in irgendeinem Monat gehört (Spec 008:
  // nacheinander auch mehrere), in der Reihenfolge, in der er dazukam. Zwei
  // Töpfe haben nie denselben ersten Monat für ihn (sonst gehörte er in
  // diesem Monat zu beiden).
  function toepfeMitPosten(postenId) {
    const erster = (t) => fruehesterAbMonat(t.zugehoerigkeiten.filter((z) => z.postenId === postenId));
    return [...toepfe.values()]
      .filter((t) => t.zugehoerigkeiten.some((z) => z.postenId === postenId))
      .sort((a, b) => (erster(a) < erster(b) ? -1 : 1));
  }

  // Zugehörigkeiten eines Topfs prüfen (Spec 008, «Zugehörigkeit»).
  // Rückgabe: saubere Kopien (bisMonat immer gesetzt, null heisst offen).
  function zugehoerigkeitenPruefen(neu) {
    const liste = neu.zugehoerigkeiten;
    if (!Array.isArray(liste) || liste.length === 0) {
      throw new TypeError('Ein Topf braucht mindestens einen Posten');
    }
    const sauber = liste.map((z) => {
      const zuPosten = posten.get(z?.postenId);
      if (!zuPosten) throw new RangeError('Unbekannter Posten');
      if (hatRestStaende(zuPosten)) {
        throw new RangeError('Ein Posten, der den Rest bekommt, kann keinen Topf haben');
      }
      const bisMonat = z.bisMonat ?? null;
      if (!istGueltigerMonat(z.abMonat)) throw new RangeError('Ungültiger Monat');
      if (bisMonat !== null && (!istGueltigerMonat(bisMonat) || bisMonat < z.abMonat)) {
        throw new RangeError('Ungültiger Monat');
      }
      return { postenId: z.postenId, abMonat: z.abMonat, bisMonat };
    });
    if (fruehesterAbMonat(sauber) !== neu.startMonat) {
      throw new RangeError('Der erste Posten gehört ab dem Start zum Topf');
    }
    const luecke = ersterMonatOhnePosten({ ...neu, zugehoerigkeiten: sauber });
    if (luecke !== null) throw new RangeError(`Der Topf hätte im ${monatAnzeigen(luecke)} keinen Posten`);
    // Ein Posten gehört in einem Monat höchstens zu einem Topf, und zum
    // selben Topf nicht doppelt.
    sauber.forEach((z, i) => {
      if (sauber.some((w, j) => j > i && w.postenId === z.postenId && ueberschneiden(z, w))) {
        throw new RangeError('Der Posten gehört doppelt zum Topf');
      }
      for (const t of toepfe.values()) {
        if (t.id === neu.id) continue;
        if (t.zugehoerigkeiten.some((w) => w.postenId === z.postenId && ueberschneiden(z, w))) {
          throw new RangeError('Der Posten hat schon einen Topf');
        }
      }
    });
    return sauber;
  }

  // Ist umhängen, wenn sich die Zugehörigkeiten eines Topfs ändern (Spec
  // 008, «Datenmodell»). So zeigt jeder Monat dieselben Zahlen wie vorher.
  // - Gehört ein Posten neu zum Topf, wandert sein Ist ab diesem Monat zum
  //   Topf (mehrere im selben Monat werden zusammengezählt).
  // - Rückt der Start nach hinten, geht das Topf-Ist der frei gewordenen
  //   Monate an den Posten zurück, der dort dazugehörte. Gab es mehrere,
  //   wird abgelehnt.
  // Prüft zuerst alles und ändert erst dann etwas.
  function istUmhaengen(alt, neu) {
    const zurueck = [];
    for (const [schluessel, betrag] of topfIst) {
      const [topfId, monat] = schluessel.split('|');
      if (topfId !== neu.id || teilPostenIds(neu, monat).length > 0) continue;
      const vorher = alt ? teilPostenIds(alt, monat) : [];
      if (vorher.length !== 1) {
        throw new RangeError(`Das Ist im ${monatAnzeigen(monat)} lässt sich keinem Posten zurückgeben`);
      }
      zurueck.push({ schluessel, ziel: istSchluessel(vorher[0], monat), betrag });
    }
    const hinein = [];
    for (const [schluessel, betrag] of ist) {
      const [postenId, monat] = schluessel.split('|');
      if (teilPostenIds(neu, monat).includes(postenId)) {
        hinein.push({ schluessel, ziel: istSchluessel(neu.id, monat), betrag });
      }
    }
    for (const { schluessel, ziel, betrag } of zurueck) {
      topfIst.delete(schluessel);
      ist.set(ziel, summe(ist.get(ziel), betrag));
    }
    for (const { schluessel, ziel, betrag } of hinein) {
      ist.delete(schluessel);
      topfIst.set(ziel, summe(topfIst.get(ziel), betrag));
    }
  }

  // Jede Auszahlung eines Topfs gehört zu einem Teil-Posten ihres Monats
  // (Spec 008). So lässt sich kein Posten herausnehmen, für den danach noch
  // eine Rechnung erfasst ist.
  function auszahlungenPruefen(neu) {
    for (const b of bewegungen.values()) {
      if (b.topfId !== neu.id || b.art !== 'auszahlung') continue;
      if (!teilPostenIds(neu, b.monat).includes(b.postenId)) {
        throw new RangeError(
          `Im ${monatAnzeigen(b.monat)} ist eine Rechnung für einen Posten erfasst, der dann nicht zum Topf gehört`,
        );
      }
    }
  }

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
      const hatTopf = Boolean(topfMitPosten(neu.id));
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

    // Löscht den Posten und alle seine Ist-Einträge. Rückgabe: true, wenn
    // es den Posten gab.
    // - Ist er der einzige Posten seines Topfs, wird der Topf mit Ist und
    //   allen Bewegungen mitgelöscht (Spec 006). Hat dieser Topf noch offene
    //   Schulden oder schuldet er einem anderen Topf, wird nichts gelöscht
    //   (Spec 006b, «Löschen»).
    // - Hat der Topf noch andere Posten, bleibt er mit seinem Ist (Spec 008,
    //   «Löschen»). Gesperrt, solange Rechnungen für diesen Posten erfasst
    //   sind oder der Topf danach einen Monat ohne Posten hätte.
    // Das gilt für jeden Topf, zu dem der Posten gehört oder gehörte (Spec
    // 008: nacheinander auch mehrere). Zuerst werden alle geprüft, erst dann
    // wird etwas geändert: Eine Sperre in einem Topf lässt auch die anderen
    // unverändert.
    async postenLoeschen(id) {
      if (!posten.has(id)) return false;
      const eintraege = toepfeMitBewegungen();
      // Regel und Sperren: postenLoeschFolgen in src/toepfe.js (Spec 008).
      const plan = toepfeMitPosten(id).map((topf) => ({
        topf,
        folgen: postenLoeschFolgen(topf, id, [...bewegungen.values()]),
      }));
      for (const { topf, folgen } of plan) {
        if (!folgen.topfBleibt) {
          if (inOffenerSchuld({ art: 'topf', id: topf.id }, eintraege)) {
            throw new RangeError('Der Topf hat noch offene Schulden');
          }
        } else {
          if (folgen.rechnungen > 0) throw new RangeError('Für den Posten sind Rechnungen im Topf erfasst');
          if (folgen.luecke !== null) throw new RangeError('Der Topf hätte sonst einen Monat ohne Posten');
        }
      }
      posten.delete(id);
      for (const schluessel of [...ist.keys()]) {
        if (schluessel.startsWith(`${id}|`)) ist.delete(schluessel);
      }
      for (const { topf, folgen } of plan) {
        if (folgen.topfBleibt) {
          const zugehoerigkeiten = topf.zugehoerigkeiten.filter((z) => z.postenId !== id);
          toepfe.set(topf.id, kopie({ ...topf, zugehoerigkeiten }));
          continue;
        }
        toepfe.delete(topf.id);
        for (const b of [...bewegungen.values()]) {
          if (b.topfId === topf.id) bewegungen.delete(b.id);
        }
        for (const schluessel of [...topfIst.keys()]) {
          if (schluessel.startsWith(`${topf.id}|`)) topfIst.delete(schluessel);
        }
      }
      return true;
    },

    // Setzt das Ist eines Postens für einen Monat. betrag = null löscht es.
    // Gehört der Posten in diesem Monat zu einem Topf, gehört das Ist dem
    // Topf (topfIstSetzen, Spec 008).
    async istSetzen(postenId, monat, betrag) {
      if (!posten.has(postenId)) throw new RangeError('Unbekannter Posten');
      if (!istGueltigerMonat(monat)) throw new RangeError('Ungültiger Monat');
      if (topfInMonat([...toepfe.values()], postenId, monat)) {
        throw new RangeError('Das Ist gehört in diesem Monat zum Topf');
      }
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

    // Alle eigenen Ist-Einträge eines Postens (ohne die Monate, in denen er
    // zu einem Topf gehört) als Map 'JJJJ-MM' → Betrag, ältester Monat
    // zuerst. Den Stand eines Topfs rechnet topfIstVerlauf.
    async istVerlauf(postenId) {
      return verlaufAus(ist, postenId);
    },

    // Setzt das Ist eines Topfs für einen Monat ab seinem Start, also die
    // Einzahlung in den Space (Spec 008). betrag = null löscht es.
    async topfIstSetzen(topfId, monat, betrag) {
      const topf = toepfe.get(topfId);
      if (!topf) throw new RangeError('Unbekannter Topf');
      if (!istGueltigerMonat(monat) || monat < topf.startMonat) throw new RangeError('Ungültiger Monat');
      if (betrag !== null && !istGueltigesIst(betrag)) throw new TypeError('Ungültiger Betrag');
      const schluessel = istSchluessel(topfId, monat);
      if (betrag === null) {
        topfIst.delete(schluessel);
      } else {
        topfIst.set(schluessel, { ...betrag });
      }
    },

    // Alle Ist-Einträge eines Topfs als Map 'JJJJ-MM' → Betrag, ältester
    // Monat zuerst (für den Stand, Spec 006 und 008).
    async topfIstVerlauf(topfId) {
      return verlaufAus(topfIst, topfId);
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

    // Alle Töpfe, zu denen der Posten gehört oder in einem früheren Monat
    // gehörte, in der Reihenfolge, in der er dazukam; leer ohne Topf. Nie
    // zwei im selben Monat, nacheinander auch mehrere (Spec 008).
    async toepfeZuPosten(postenId) {
      return toepfeMitPosten(postenId).map(kopie);
    },

    // Legt einen Topf an oder ersetzt ihn (gleiche ID). Die Posten prüft
    // zugehoerigkeitenPruefen (Spec 008). Der Start liegt nicht nach der
    // ersten Bewegung (Spec 006, Datenmodell), und jede Rechnung gehört zu
    // einem Teil-Posten ihres Monats. Danach wird das Ist umgehängt.
    async topfSpeichern(neu) {
      if (!neu || typeof neu.id !== 'string' || neu.id === '') {
        throw new TypeError('Topf braucht eine ID');
      }
      if (!istGueltigerMonat(neu.startMonat)) throw new RangeError('Ungültiger Monat');
      const geprueft = { ...kopie(neu), zugehoerigkeiten: zugehoerigkeitenPruefen(neu) };
      const ersterMonat = [...bewegungen.values()]
        .filter((b) => b.topfId === neu.id)
        .reduce((frueh, b) => (frueh === null || b.monat < frueh ? b.monat : frueh), null);
      if (ersterMonat !== null && neu.startMonat > ersterMonat) {
        throw new RangeError('Der Start liegt nach der ersten Bewegung');
      }
      auszahlungenPruefen(geprueft);
      startschuldnerPruefen(neu);
      istUmhaengen(toepfe.get(neu.id) ?? null, geprueft);
      toepfe.set(neu.id, geprueft);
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
      bewegungen.set(neu.id, mitRechnungsPosten(kopie(neu), topf));
    },

    // Löscht eine Bewegung. Rückgabe: true, wenn es sie gab.
    async bewegungLoeschen(id) {
      return bewegungen.delete(id);
    },
  };
}

// Welche Rechnung eine Auszahlung war (Spec 008): postenId muss ein
// Teil-Posten des Topfs in ihrem Monat sein. Fehlt er und gibt es genau
// einen, wird er gesetzt. Entnahme und Ausgleich haben keinen Posten.
// bewegung ist schon eine Kopie; zurück kommt sie, allenfalls ergänzt.
function mitRechnungsPosten(bewegung, topf) {
  const postenId = bewegung.postenId ?? null;
  if (bewegung.art !== 'auszahlung') {
    if (postenId !== null) throw new TypeError('Nur eine Auszahlung gehört zu einem Posten');
    return bewegung;
  }
  const ids = teilPostenIds(topf, bewegung.monat);
  if (postenId === null) {
    if (ids.length !== 1) throw new TypeError('Bitte wählen, welche Rechnung es war');
    return { ...bewegung, postenId: ids[0] };
  }
  if (!ids.includes(postenId)) throw new RangeError('Der Posten gehört in diesem Monat nicht zum Topf');
  return bewegung;
}

// Der früheste abMonat einer Liste von Zugehörigkeiten.
function fruehesterAbMonat(liste) {
  return liste.reduce((frueh, z) => (z.abMonat < frueh ? z.abMonat : frueh), liste[0].abMonat);
}

// Überschneiden sich zwei Zugehörigkeiten in mindestens einem Monat?
function ueberschneiden(a, b) {
  const ende = (z) => z.bisMonat ?? '9999-12';
  return a.abMonat <= ende(b) && b.abMonat <= ende(a);
}

// Summe zweier Ist-Beträge; der erste darf fehlen.
function summe(bisher, dazu) {
  return bisher ? { ...dazu, rappen: bisher.rappen + dazu.rappen } : { ...dazu };
}

// Alle Einträge einer Ist-Map ('id|JJJJ-MM' → Betrag) zu einer ID, als Map
// 'JJJJ-MM' → Betrag, ältester Monat zuerst.
function verlaufAus(map, gesuchteId) {
  const verlauf = [];
  for (const [schluessel, betrag] of map) {
    const [id, monat] = schluessel.split('|');
    if (id === gesuchteId) verlauf.push([monat, { ...betrag }]);
  }
  return new Map(verlauf.sort(([a], [b]) => (a < b ? -1 : 1)));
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
