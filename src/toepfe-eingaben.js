// Eingaben für Töpfe und ihre Bewegungen prüfen (Spec 006): Formular
// «Neuer Topf» und «Topf bearbeiten», Bewegung erfassen, und ob sich eine
// Bewegung löschen lässt.
//
// Wie src/toepfe.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Die Rechenregeln (Stand, Schuld) kommen aus src/toepfe.js.
//
// Rückgabe der Prüfungen wie bei postenEingabePruefen: { werte, fehler }.
// fehler ist ein Objekt { feldname: 'Meldung' }; leer heisst alles gültig.

const { randomUUID } = require('node:crypto');
const { betragLesen, betragFormatieren, WAEHRUNG } = require('./betrag');
const { istGueltigerMonat, monatAnzeigen } = require('./monat');
const { nameVergleichswert, hatRestStaende } = require('./budgetposten');
const {
  BEWEGUNGSARTEN,
  zuWenigImTopf,
  schuldJeSchuldner,
  offeneSchulden,
  schuldnerSchluessel,
  teilPostenIds,
} = require('./toepfe');

// Name eines Schuldners in der Oberfläche (Spec 006b): ein Topf mit seinem
// Namen, eine Person als «Privat Alex», das Konto als «Gemeinsames Konto»,
// «Sonstiges» als «Velo-Reparatur (Sonstiges)». Reiner Text, noch nicht
// escaped (für Meldungen und Ansichten).
// namen: { toepfe, personen } als Listen mit id und name
function schuldnerName(schuldner, { toepfe = [], personen = [] } = {}) {
  if (schuldner.art === 'konto') return 'Gemeinsames Konto';
  if (schuldner.art === 'sonstiges') return `${schuldner.text} (Sonstiges)`;
  const liste = schuldner.art === 'topf' ? toepfe : personen;
  const gefunden = liste.find((x) => x.id === schuldner.id);
  if (!gefunden) return 'Unbekannt';
  return schuldner.art === 'person' ? `Privat ${gefunden.name}` : gefunden.name;
}

const TOPF_NAME_MAX = 30;
const TEXT_MIN = 3;
const TEXT_MAX = 200;
// Text eines Schuldners «Sonstiges» (Spec 006b, «Datenmodell»).
const SCHULDNER_TEXT_MIN = 3;
const SCHULDNER_TEXT_MAX = 50;

// Posten, die einen neuen Topf bekommen können: ohne Topf und nie der
// Restposten (Spec 006, Kriterium 15). Ein Posten, der in irgendeinem Monat
// zu einem Topf gehört, ist vergeben (Spec 008). Reihenfolge wie geliefert.
function waehlbarePosten(posten, toepfe) {
  const vergeben = new Set(toepfe.flatMap((t) => t.zugehoerigkeiten.map((z) => z.postenId)));
  return posten.filter((p) => !vergeben.has(p.id) && !hatRestStaende(p));
}

// Prüft die Eingaben aus «Neuer Topf» oder «Topf bearbeiten».
//
// eingabe:    { name, postenId, startMonat, startbetrag, zielbetrag,
//               startschuld, startschuldner, startschuldnerText,
//               startschuldText } als Texte; postenId beim Anlegen ein
//               Text (ein Häkchen) oder eine Liste (mehrere, Spec 008)
// andere:    alle bestehenden Töpfe (für doppelte Namen und als Auswahl
//             bei «Wer schuldet es zurück?»)
// personen:   alle Personen, für «Wer schuldet es zurück?»
// waehlbar:   beim Anlegen die Posten aus waehlbarePosten
// topf:       beim Ändern der Topf selbst. Dann zählt postenId aus der
//             Eingabe nicht: Die Posten bleiben (siehe topfAendern).
// bewegungen: beim Ändern die Bewegungen des Topfs
//
// werte.postenIds gibt es nur beim Anlegen (postenAuswahlLesen).
function topfEingabePruefen(eingabe, { andere = [], personen = [], waehlbar = [], topf = null, bewegungen = [] } = {}) {
  const fehler = {};
  const werte = {};

  // Name
  const name = typeof eingabe.name === 'string' ? eingabe.name.trim() : '';
  if (name === '') {
    fehler.name = 'Bitte einen Namen eingeben.';
  } else if (name.length > TOPF_NAME_MAX) {
    fehler.name = `Bitte höchstens ${TOPF_NAME_MAX} Zeichen eingeben.`;
  } else {
    const doppelt = andere.find(
      (t) => t.id !== topf?.id && nameVergleichswert(t.name) === nameVergleichswert(name),
    );
    if (doppelt) {
      fehler.name = `Bitte einen anderen Namen wählen: «${doppelt.name}» gibt es schon.`;
    }
  }
  werte.name = name;

  // Posten: beim Ändern fest (topfAendern übernimmt sie), beim Anlegen ein
  // oder mehrere Häkchen aus der Auswahl (Spec 008).
  if (!topf) {
    const gelesen = postenAuswahlLesen(eingabe.postenId, waehlbar);
    if (gelesen.fehler) fehler.postenId = gelesen.fehler;
    werte.postenIds = gelesen.postenIds;
  }

  // Startmonat: keine Bewegung darf davor liegen.
  if (istGueltigerMonat(eingabe.startMonat)) {
    werte.startMonat = eingabe.startMonat;
    const erste = fruehesterMonat(bewegungen);
    if (erste !== null && erste < werte.startMonat) {
      fehler.startMonat = `Es gibt schon eine Bewegung im ${monatAnzeigen(erste)}.`;
    }
  } else {
    fehler.startMonat = 'Bitte einen gültigen Monat wählen.';
    werte.startMonat = null;
  }

  // Startbetrag: Pflicht, CHF 0.00 erlaubt.
  const start = betragLesen(eingabe.startbetrag, { nullErlaubt: true });
  if (start.fehler) fehler.startbetrag = start.fehler;
  werte.startbetrag = start.betrag;

  // Zielbetrag: leer heisst kein Sparziel, sonst grösser als 0.
  if (istLeer(eingabe.zielbetrag)) {
    werte.zielbetrag = null;
  } else {
    const ziel = betragLesen(eingabe.zielbetrag);
    if (ziel.fehler) fehler.zielbetrag = ziel.fehler;
    werte.zielbetrag = ziel.betrag;
  }

  // Schon offene interne Schuld: leer heisst CHF 0.00.
  if (istLeer(eingabe.startschuld)) {
    werte.startschuld = { rappen: 0, waehrung: WAEHRUNG };
  } else {
    const schuld = betragLesen(eingabe.startschuld, { nullErlaubt: true });
    if (schuld.fehler) fehler.startschuld = schuld.fehler;
    werte.startschuld = schuld.betrag;
  }

  // Schuldner und Begründung: nötig, wenn eine Schuld eingetragen ist
  // (Spec 006b, Kriterium 13). Ohne Schuld werden mitgeschickte Werte nicht
  // gespeichert. Beim Anlegen gibt es den Topf noch nicht, dann sind alle
  // Töpfe wählbar; beim Ändern alle ausser ihm selbst.
  const text = textLesen(eingabe.startschuldText);
  werte.startschuldner = null;
  werte.startschuldText = '';
  if (werte.startschuld && werte.startschuld.rappen > 0) {
    const gelesen = schuldnerLesen(eingabe.startschuldner, eingabe.startschuldnerText, { topf, toepfe: andere, personen });
    if (gelesen.fehler.schuldner) fehler.startschuldner = gelesen.fehler.schuldner;
    if (gelesen.fehler.schuldnerText) fehler.startschuldnerText = gelesen.fehler.schuldnerText;
    werte.startschuldner = gelesen.schuldner;
    const meldung = textPruefen(text, { pflicht: true, leerMeldung: 'Bitte eintragen, wofür das Geld genommen wurde.' });
    if (meldung) fehler.startschuldText = meldung;
    werte.startschuldText = text;
  }

  // Beim Ändern darf die Schuld keines Schuldners negativ werden (schon
  // erfasste Ausgleiche zahlen einen Teil der Startschuld zurück; Spec
  // 006b, «Schuld pro Schuldner»).
  const schuldnerOk = !fehler.startschuld && !fehler.startschuldner && !fehler.startschuldnerText;
  if (topf && werte.startschuld && schuldnerOk) {
    const neu = { ...topf, startschuld: werte.startschuld, startschuldner: werte.startschuldner };
    const negativ = schuldJeSchuldner(neu, bewegungen).find((s) => s.betrag.rappen < 0);
    if (negativ) {
      const ohneStart = schuldJeSchuldner({ ...topf, startschuld: { rappen: 0, waehrung: WAEHRUNG } }, bewegungen);
      const schluessel = schuldnerSchluessel(negativ.schuldner);
      const netto = ohneStart.find((s) => schuldnerSchluessel(s.schuldner) === schluessel);
      const zurueck = { rappen: -netto.betrag.rappen, waehrung: WAEHRUNG };
      const name = schuldnerName(negativ.schuldner, { toepfe: andere, personen });
      fehler.startschuld = `So wäre die Schuld von ${name} negativ: Es sind schon ${betragFormatieren(zurueck)} zurückgezahlt.`;
    }
  }

  return { werte, fehler };
}

// Liest die Häkchen «Für welche Posten?» beim Anlegen (Spec 008, Teil 5a).
//
// auswahl:  das Feld postenId: ein Text bei einem Häkchen, eine Liste bei
//           mehreren, undefined bei keinem
// waehlbar: die Posten aus waehlbarePosten
//
// Rückgabe: { postenIds, fehler }. postenIds sind die gewählten Posten in
// der Reihenfolge von waehlbar, jeder einmal. Ist ein gewählter Posten
// nicht wählbar (hat schon einen Topf, bekommt den Rest, unbekannt), gilt
// die ganze Auswahl als Fehler (Kriterien 3 und 14); die gültigen Häkchen
// bleiben für das Formular erhalten.
function postenAuswahlLesen(auswahl, waehlbar) {
  const liste = Array.isArray(auswahl) ? auswahl : [auswahl];
  const gewaehlt = new Set(liste.filter((id) => typeof id === 'string' && id !== ''));
  const postenIds = waehlbar.filter((p) => gewaehlt.has(p.id)).map((p) => p.id);
  if (postenIds.length < gewaehlt.size) return { postenIds, fehler: POSTEN_NICHT_WAEHLBAR };
  if (postenIds.length === 0) return { postenIds, fehler: POSTEN_KEINER };
  return { postenIds, fehler: null };
}

// Posten, die beim Formular «Posten hinzufügen oder herausnehmen» (Spec
// 008, Teil 5b) ein Häkchen bekommen: die Teil-Posten dieses Topfs (in
// irgendeinem Monat) und die Posten, die nie in einem Topf waren; nie der
// Restposten. Ein Posten aus einem anderen Topf ist (noch) nicht wählbar.
// Reihenfolge wie geliefert.
function postenFuerAenderung(topf, postenListe, toepfe) {
  const eigene = new Set(topf.zugehoerigkeiten.map((z) => z.postenId));
  const fremd = new Set(
    toepfe.filter((t) => t.id !== topf.id).flatMap((t) => t.zugehoerigkeiten.map((z) => z.postenId)),
  );
  return postenListe.filter((p) => eigene.has(p.id) || (!fremd.has(p.id) && !hatRestStaende(p)));
}

// Die Häkchen für «Posten hinzufügen oder herausnehmen», Stand im Monat:
// zuerst die Teil-Posten (gesetzt), dann die übrigen wählbaren (leer), je
// in der Reihenfolge von postenListe (alphabetisch). neben nennt eine schon
// feste spätere Änderung: «bis Februar 2027» bei einem gesetzten,
// «geplant ab April 2027» bei einem leeren Häkchen, sonst null.
//
// Rückgabe: [{ posten, gewaehlt, neben }]
function postenZumAendern(topf, postenListe, toepfe, monat) {
  const ids = teilPostenIds(topf, monat);
  const eintraege = postenFuerAenderung(topf, postenListe, toepfe).map((posten) => {
    const gewaehlt = ids.includes(posten.id);
    const eigene = topf.zugehoerigkeiten.filter((z) => z.postenId === posten.id);
    let neben = null;
    if (gewaehlt) {
      const jetzt = eigene.find((z) => z.abMonat <= monat && (z.bisMonat === null || monat <= z.bisMonat));
      if (jetzt.bisMonat !== null) neben = `bis ${monatAnzeigen(jetzt.bisMonat)}`;
    } else {
      const spaeter = eigene.filter((z) => z.abMonat > monat).map((z) => z.abMonat).sort()[0];
      if (spaeter) neben = `geplant ab ${monatAnzeigen(spaeter)}`;
    }
    return { posten, gewaehlt, neben };
  });
  return [...eintraege.filter((e) => e.gewaehlt), ...eintraege.filter((e) => !e.gewaehlt)];
}

// Prüft die Eingaben aus «Posten hinzufügen oder herausnehmen» (Spec 008,
// Teil 5b, Kriterien 9 und 10).
//
// eingabe:    { abMonat, postenId } als Texte; postenId ein Text (ein
//             Häkchen) oder eine Liste (mehrere)
// topf:       der Topf
// postenListe, toepfe: alle Posten und Töpfe (für die wählbaren Posten)
// bewegungen: die Bewegungen des Topfs (für erfasste Rechnungen)
// heute:      aktueller Monat. Frühere Monate lassen sich nicht ändern
//             (Spec: «ohne Rückwirkung»), vor dem Start des Topfs auch
//             nicht.
//
// Rückgabe: { werte: { abMonat, postenIds }, fehler } wie die anderen
// Prüfungen; neue Zugehörigkeiten daraus macht zugehoerigkeitenAb.
function postenAenderungPruefen(eingabe, { topf, postenListe = [], toepfe = [], bewegungen = [], heute }) {
  const fehler = {};
  const werte = {};

  const frueh = fruehesterAenderungsMonat(topf, heute);
  if (istGueltigerMonat(eingabe.abMonat) && eingabe.abMonat >= frueh) {
    werte.abMonat = eingabe.abMonat;
  } else {
    fehler.abMonat = `Bitte einen Monat ab ${monatAnzeigen(frueh)} wählen.`;
    werte.abMonat = null;
  }

  const gelesen = postenAuswahlLesen(eingabe.postenId, postenFuerAenderung(topf, postenListe, toepfe));
  if (gelesen.fehler === POSTEN_KEINER) fehler.postenId = POSTEN_LETZTER;
  else if (gelesen.fehler) fehler.postenId = gelesen.fehler;
  werte.postenIds = gelesen.postenIds;

  // Jede Rechnung ab dem Monat muss zu einem Posten gehören, der dann noch
  // dazugehört (sonst lehnt auch der Speicher ab).
  if (werte.abMonat && !fehler.postenId) {
    const offen = bewegungen
      .filter((b) => b.art === 'auszahlung' && b.monat >= werte.abMonat && !werte.postenIds.includes(b.postenId))
      .sort((a, b) => (a.monat < b.monat ? -1 : a.monat > b.monat ? 1 : 0))[0];
    if (offen) {
      const name = postenListe.find((p) => p.id === offen.postenId)?.name ?? 'einen Posten';
      fehler.abMonat =
        `Im ${monatAnzeigen(offen.monat)} ist eine bezahlte Rechnung für ${name} erfasst. ` +
        'Bitte einen späteren Monat wählen oder die Rechnung zuerst im Verlauf des Topfs löschen.';
    }
  }

  return { werte, fehler };
}

// Ab wann sich die Posten eines Topfs ändern lassen: ab heute, startet der
// Topf später, ab seinem Start.
function fruehesterAenderungsMonat(topf, heute) {
  return heute < topf.startMonat ? topf.startMonat : heute;
}

const POSTEN_KEINER = 'Bitte mindestens einen Budgetposten wählen.';
const POSTEN_LETZTER =
  'Bitte mindestens einen Posten wählen. Ein Topf gehört immer zu mindestens einem Budgetposten.';
const POSTEN_NICHT_WAEHLBAR =
  'Ein gewählter Posten lässt sich nicht nehmen: Er hat schon einen Topf oder bekommt den Rest. Bitte die Auswahl prüfen.';

// Legt einen neuen Topf aus geprüften Werten an. Die gewählten Posten
// gehören ab dem Start dazu, ohne Ende (Spec 008).
function neuerTopf(werte) {
  const zugehoerigkeiten = werte.postenIds.map((postenId) => ({ postenId, abMonat: werte.startMonat, bisMonat: null }));
  return { id: randomUUID(), ...topfFelder(werte, zugehoerigkeiten) };
}

// Gibt einen geänderten Topf zurück. ID und Posten bleiben; der übergebene
// Topf bleibt unverändert. Ändert sich der Start, gehören die Posten, die
// am alten Start dazukamen, neu ab dem neuen Start dazu (Spec 008).
function topfAendern(topf, werte) {
  const zugehoerigkeiten = topf.zugehoerigkeiten.map((z) => ({
    ...z,
    abMonat: z.abMonat === topf.startMonat ? werte.startMonat : z.abMonat,
  }));
  return { id: topf.id, ...topfFelder(werte, zugehoerigkeiten) };
}

function topfFelder(werte, zugehoerigkeiten) {
  return {
    name: werte.name,
    zugehoerigkeiten,
    startMonat: werte.startMonat,
    startbetrag: { ...werte.startbetrag },
    zielbetrag: werte.zielbetrag ? { ...werte.zielbetrag } : null,
    startschuld: { ...werte.startschuld },
    startschuldner: werte.startschuldner ? { ...werte.startschuldner } : null,
    startschuldText: werte.startschuldText,
  };
}

// Prüft die Eingaben aus «Auszahlung/Entnahme/Ausgleich erfassen».
//
// art:        'auszahlung', 'entnahme' oder 'ausgleich' (kommt aus der
//             Route, nicht vom Benutzer; unbekannt ist ein Programmfehler)
// eingabe:    { monat, betrag, text, schuldner, schuldnerText, postenId }
//             als Texte; schuldner zählt bei Entnahme («Wer schuldet es
//             zurück?») und Ausgleich («Wer zahlt zurück?», ein
//             Schuldner-Schlüssel), schuldnerText nur bei einer Entnahme,
//             postenId («Welche Rechnung?», Spec 008) nur bei einer
//             Auszahlung
// topf:       der Topf
// bewegungen: die schon erfassten Bewegungen des Topfs
// toepfe, personen: alle Töpfe und Personen, für die Auswahl und die Namen
//             in Meldungen
// postenListe: alle Posten, für den Namen in der Meldung zu «Welche
//             Rechnung?»
//
// werte.postenId gibt es nur bei einer Auszahlung: der gewählte Posten,
// oder null, wenn im Monat nur ein Posten dazugehört (dann setzt ihn der
// Speicher).
//
// Ob genug im Topf liegt, prüft sperrePruefen (braucht Ist und Monat).
function bewegungEingabePruefen(art, eingabe, { topf, bewegungen = [], toepfe = [], personen = [], postenListe = [] }) {
  if (!BEWEGUNGSARTEN.includes(art)) throw new RangeError('Unbekannte Art der Bewegung');
  const fehler = {};
  const werte = { art };

  // Monat: nicht vor dem Start des Topfs.
  if (!istGueltigerMonat(eingabe.monat)) {
    fehler.monat = 'Bitte einen gültigen Monat wählen.';
    werte.monat = null;
  } else if (eingabe.monat < topf.startMonat) {
    fehler.monat = `Bitte einen Monat ab ${monatAnzeigen(topf.startMonat)} wählen.`;
    werte.monat = null;
  } else {
    werte.monat = eingabe.monat;
  }

  // Welche Rechnung? Nur bei einer Auszahlung (Spec 008).
  if (art === 'auszahlung') {
    const rechnung = rechnungsPostenLesen(eingabe.postenId, werte.monat, { topf, postenListe });
    if (rechnung.fehler) fehler.postenId = rechnung.fehler;
    werte.postenId = rechnung.postenId;
  }

  // Betrag: grösser als 0, gleiche Formate wie beim Soll.
  const gelesen = betragLesen(eingabe.betrag);
  if (gelesen.fehler) fehler.betrag = gelesen.fehler;
  werte.betrag = gelesen.betrag;

  // Wer zahlt zurück? Nur ein Schuldner mit offener Schuld (Kriterium 10).
  // Die Auswahl schickt den Schuldner-Schlüssel; gespeichert wird der
  // Schuldner, wie er bei der Schuld steht. Der Betrag ist höchstens seine
  // offene Schuld.
  werte.schuldner = null;
  if (art === 'ausgleich') {
    const gefunden =
      typeof eingabe.schuldner === 'string'
        ? offeneSchulden(topf, bewegungen).find((s) => schuldnerSchluessel(s.schuldner) === eingabe.schuldner)
        : undefined;
    if (!gefunden) {
      fehler.schuldner = 'Bitte wählen, wer zurückzahlt.';
    } else {
      werte.schuldner = gefunden.schuldner;
      if (werte.betrag && werte.betrag.rappen > gefunden.betrag.rappen) {
        const name = schuldnerName(gefunden.schuldner, { toepfe, personen });
        fehler.betrag = `${name} schuldet nur noch ${betragFormatieren(gefunden.betrag)}.`;
      }
    }
  }

  // Text: bei einer Entnahme Pflicht, sonst freiwillig.
  const text = textLesen(eingabe.text);
  const meldung = textPruefen(text, {
    pflicht: art === 'entnahme',
    leerMeldung: 'Bitte eintragen, wofür ihr das Geld gebraucht habt.',
  });
  if (meldung) fehler.text = meldung;
  werte.text = text;

  // Wer schuldet es zurück? Bei einer Entnahme Pflicht.
  if (art === 'entnahme') {
    const gelesen = schuldnerLesen(eingabe.schuldner, eingabe.schuldnerText, { topf, toepfe, personen });
    Object.assign(fehler, gelesen.fehler);
    werte.schuldner = gelesen.schuldner;
  }

  return { werte, fehler };
}

// Liest die Auswahl «Welche Rechnung?» (Spec 008, Teil 4b).
//
// auswahl: die ID eines Postens oder '' («Bitte wählen»). Ein doppelt
//          geschicktes Feld (Liste) gilt als nicht gewählt.
// monat:   der geprüfte Monat, oder null, wenn er einen Fehler hat. Dann
//          meldet die Auswahl nur, wenn bei mehreren Posten nichts
//          gewählt ist.
//
// Rückgabe: { postenId, fehler } mit postenId oder null und fehler als
// Text oder null.
// - Gewählt und im Monat Teil-Posten: dieser Posten.
// - Gewählt, aber im Monat nicht dabei: Fehler mit Name und Monat.
// - Nicht gewählt und im Monat genau ein Teil-Posten: null ohne Fehler
//   (automatisch, Spec: «Ist im Monat nur ein Teil-Posten dabei»).
// - Sonst: «Bitte wählen, welche Rechnung es war.» (Kriterium 6)
function rechnungsPostenLesen(auswahl, monat, { topf, postenListe }) {
  const id = typeof auswahl === 'string' ? auswahl : '';
  const imTopf = id !== '' && topf.zugehoerigkeiten.some((z) => z.postenId === id);
  const leer = { postenId: null, fehler: 'Bitte wählen, welche Rechnung es war.' };
  if (monat === null) {
    const mehrere = new Set(topf.zugehoerigkeiten.map((z) => z.postenId)).size >= 2;
    return !imTopf && mehrere ? leer : { postenId: null, fehler: null };
  }
  const ids = teilPostenIds(topf, monat);
  if (imTopf) {
    if (ids.includes(id)) return { postenId: id, fehler: null };
    const name = postenListe.find((p) => p.id === id)?.name ?? 'Dieser Posten';
    return {
      postenId: null,
      fehler: `${name} gehört im ${monatAnzeigen(monat)} nicht zum Topf. Bitte eine andere Rechnung oder einen anderen Monat wählen.`,
    };
  }
  if (ids.length === 1) return { postenId: null, fehler: null };
  return leer;
}

// Liest die Auswahl «Wer schuldet es zurück?» (Spec 006b).
//
// auswahl: 'topf:<id>', 'person:<id>', 'konto' oder 'sonstiges'
//          (die Werte der Auswahl im Formular)
// text:    das Feld «Bei «Sonstiges»: wer?»; zählt nur bei «Sonstiges»
// topf:    der Topf, aus dem das Geld kommt; er ist nie sein eigener
//          Schuldner. null beim Anlegen eines Topfs (es gibt ihn noch nicht).
// toepfe, personen: was es gibt. Eine unbekannte ID gilt als nicht gewählt.
//
// Rückgabe: { schuldner, fehler } mit schuldner { art, id, text } oder null
// und fehler { schuldner?, schuldnerText? }.
function schuldnerLesen(auswahl, text, { topf, toepfe = [], personen = [] }) {
  const nichtGewaehlt = { schuldner: null, fehler: { schuldner: 'Bitte wählen, wer es zurückschuldet.' } };
  if (typeof auswahl !== 'string') return nichtGewaehlt;
  if (auswahl === 'konto') return { schuldner: { art: 'konto', id: null, text: '' }, fehler: {} };
  if (auswahl === 'sonstiges') {
    const wer = textLesen(text);
    let meldung = null;
    if (wer === '') meldung = 'Bitte eintragen, wer es zurückschuldet.';
    else if (wer.length < SCHULDNER_TEXT_MIN) meldung = `Bitte mindestens ${SCHULDNER_TEXT_MIN} Zeichen eingeben.`;
    else if (wer.length > SCHULDNER_TEXT_MAX) meldung = `Bitte höchstens ${SCHULDNER_TEXT_MAX} Zeichen eingeben.`;
    if (meldung) return { schuldner: null, fehler: { schuldnerText: meldung } };
    return { schuldner: { art: 'sonstiges', id: null, text: wer }, fehler: {} };
  }
  const trenner = auswahl.indexOf(':');
  const art = auswahl.slice(0, trenner);
  const id = auswahl.slice(trenner + 1);
  if (art === 'topf' && id !== topf?.id && toepfe.some((t) => t.id === id)) {
    return { schuldner: { art: 'topf', id, text: '' }, fehler: {} };
  }
  if (art === 'person' && personen.some((p) => p.id === id)) {
    return { schuldner: { art: 'person', id, text: '' }, fehler: {} };
  }
  return nichtGewaehlt;
}

// Sperre gegen Minus beim Erfassen von Hand (Spec 006b, Kriterium 7):
// Nimmt die Bewegung Geld aus dem Topf und fiele er dadurch ab ihrem Monat
// an einem Monatsende unter CHF 0.00, wird nichts gespeichert.
//
// werte: geprüfte Werte aus bewegungEingabePruefen (Monat und Betrag ohne
//        Fehler)
// daten: { topf, ist, bewegungen } des Topfs, dessen Stand sinkt, mit allen
//        Bewegungen, die ihn betreffen (bewegungenFuerTopf)
// heute: aktueller Monat
// topfId: der Topf, bei dem die Bewegung erfasst wird. Meist derselbe wie
//        daten.topf; zahlt ein anderer Topf zurück, ist daten der zahlende
//        Topf (Kriterium 4).
//
// Rückgabe: null, wenn es reicht. Sonst { meldung, monat }: die Meldung am
// Feld Betrag und der Monat für den Link «Ist eintragen ›».
function sperrePruefen(werte, daten, heute, topfId = daten.topf.id) {
  const neue = {
    topfId,
    monat: werte.monat,
    art: werte.art,
    betrag: werte.betrag,
    schuldner: werte.schuldner ?? null,
  };
  const zuWenig = zuWenigImTopf(daten, neue, heute);
  if (!zuWenig) return null;
  const wo = `Im Topf ${daten.topf.name} liegen Ende ${monatAnzeigen(zuWenig.monat)}`;
  // Ist der Topf schon im Minus (zum Beispiel nach einem gelöschten Ist),
  // nennt die Meldung CHF 0.00, gleich wie die Hilfe am Betrag.
  const verfuegbar = { ...zuWenig.verfuegbar, rappen: Math.max(0, zuWenig.verfuegbar.rappen) };
  return {
    monat: zuWenig.monat,
    meldung: `${wo} nur ${betragFormatieren(verfuegbar)}. Fehlt ein Ist?`,
  };
}

// Legt eine neue Bewegung aus geprüften Werten an. Einen Schuldner haben
// Entnahme und Ausgleich (Spec 006b); bei einer Auszahlung ist er null.
function neueBewegung(topfId, werte) {
  return {
    id: randomUUID(),
    topfId,
    monat: werte.monat,
    art: werte.art,
    betrag: { ...werte.betrag },
    text: werte.text,
    schuldner: werte.schuldner ? { ...werte.schuldner } : null,
    // Welche Rechnung (Spec 008). Ohne Wahl setzt der Speicher den
    // einzigen Posten des Monats. Andere Arten haben keinen Posten.
    ...(werte.art === 'auszahlung' && werte.postenId ? { postenId: werte.postenId } : {}),
  };
}

// Lässt sich die Bewegung löschen? Nein, wenn die Schuld eines Schuldners
// danach negativ wäre (zum Beispiel eine Entnahme, zu der dieser Schuldner
// schon zurückgezahlt hat; Spec 006b, «Löschen»). Ein Ausgleich lässt sich
// immer löschen. bewegungen: alle Bewegungen des Topfs, mit dieser.
function bewegungLoeschbar(topf, bewegungen, bewegungId) {
  const uebrig = bewegungen.filter((b) => b.id !== bewegungId);
  return schuldJeSchuldner(topf, uebrig).every((s) => s.betrag.rappen >= 0);
}

function fruehesterMonat(bewegungen) {
  let erste = null;
  for (const b of bewegungen) if (erste === null || b.monat < erste) erste = b.monat;
  return erste;
}

function istLeer(eingabe) {
  return eingabe === undefined || (typeof eingabe === 'string' && eingabe.trim() === '');
}

// Ein Text aus dem Formular, ohne Leerzeichen am Rand. Eine Liste (Feld
// doppelt geschickt) gilt als leer.
function textLesen(eingabe) {
  return typeof eingabe === 'string' ? eingabe.trim() : '';
}

function textPruefen(text, { pflicht, leerMeldung }) {
  if (text === '') return pflicht ? leerMeldung : null;
  if (pflicht && text.length < TEXT_MIN) return `Bitte mindestens ${TEXT_MIN} Zeichen eingeben.`;
  if (text.length > TEXT_MAX) return `Bitte höchstens ${TEXT_MAX} Zeichen eingeben.`;
  return null;
}

module.exports = {
  TOPF_NAME_MAX,
  TEXT_MAX,
  waehlbarePosten,
  postenZumAendern,
  postenAenderungPruefen,
  fruehesterAenderungsMonat,
  topfEingabePruefen,
  neuerTopf,
  topfAendern,
  bewegungEingabePruefen,
  SCHULDNER_TEXT_MIN,
  SCHULDNER_TEXT_MAX,
  schuldnerLesen,
  sperrePruefen,
  neueBewegung,
  bewegungLoeschbar,
  schuldnerName,
};
