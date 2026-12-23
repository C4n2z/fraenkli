// Beträge lesen und formatieren.
//
// Ein Betrag wird immer als ganze Rappen mit Währung gespeichert, nie als
// Kommazahl. So gibt es keine Rundungsfehler wie 0.1 + 0.2 = 0.30000000000000004.
// Beispiel: CHF 1'250.50 → { rappen: 125050, waehrung: 'CHF' }
//
// Bei der Anzeige steht zwischen «CHF» und Zahl ein geschütztes Leerzeichen
// (U+00A0). So bricht ein Betrag auf schmalen Bildschirmen nie zwischen
// «CHF» und Zahl um.

const WAEHRUNG = 'CHF';

// Leerzeichen, an dem der Browser keine Zeile umbricht.
const GESCHUETZTES_LEERZEICHEN = '\u00a0';

// Höchstbetrag laut Spec: CHF 1'000'000.00
const MAX_RAPPEN = 100000000;

// Längere Eingaben sind sicher kein gültiger Betrag. Die Grenze verhindert,
// dass riesige Texte überhaupt untersucht werden.
const MAX_EINGABE_LAENGE = 20;

// Erlaubte Formen (ohne Vorzeichen):
//   1250   1250.50   1250,50   1'250.50   1'250
// Gruppe 1: Franken (mit oder ohne Tausender-Apostroph)
// Gruppe 2: Nachkommastellen (beliebig viele, die Anzahl wird danach geprüft)
const BETRAG_MUSTER = /^(\d+|\d{1,3}(?:'\d{3})+)(?:[.,](\d+))?$/;

const MELDUNG = {
  leer: 'Bitte einen Betrag eingeben.',
  // Beispiel gleich geschrieben wie der Hinweis am Feld («z. B. 1'250.50»).
  // Eintippen darf man den Betrag trotzdem auch ohne Apostroph.
  format: "Bitte einen Betrag wie 1'250.50 eingeben.",
  nachkomma: 'Bitte höchstens zwei Stellen nach dem Komma eingeben.',
  nichtGroesserNull: 'Bitte einen Betrag grösser als 0 eingeben.',
  negativ: 'Bitte einen Betrag ohne Minuszeichen eingeben.',
  zuGross: `Bitte höchstens ${betragFormatieren({ rappen: MAX_RAPPEN, waehrung: WAEHRUNG })} eingeben.`,
};

// Liest eine Eingabe aus einem Formular.
// Rückgabe: { betrag: { rappen, waehrung }, fehler: null }
//       oder { betrag: null, fehler: 'Meldung für das Feld' }
// Mit nullErlaubt: true ist auch 0 gültig (für das Ist).
function betragLesen(eingabe, { nullErlaubt = false } = {}) {
  // Formulare können statt eines Textes auch eine Liste schicken,
  // wenn ein Feld doppelt vorkommt. Das ist nie gültig.
  if (typeof eingabe !== 'string') {
    return fehler(eingabe === undefined ? MELDUNG.leer : MELDUNG.format);
  }

  const text = eingabe.trim();
  if (text === '') return fehler(MELDUNG.leer);
  if (text.length > MAX_EINGABE_LAENGE) return fehler(MELDUNG.format);

  if (text.startsWith('-')) {
    // Nur eine eigene Meldung, wenn der Rest wie ein Betrag aussieht.
    return fehler(BETRAG_MUSTER.test(text.slice(1)) ? MELDUNG.negativ : MELDUNG.format);
  }

  const treffer = BETRAG_MUSTER.exec(text);
  if (!treffer) return fehler(MELDUNG.format);

  const franken = treffer[1].replaceAll("'", '');
  const nachkomma = treffer[2] ?? '';
  if (nachkomma.length > 2) return fehler(MELDUNG.nachkomma);

  // Mehr als 7 Stellen vor dem Komma ist sicher über dem Höchstbetrag.
  // So bleibt die Rechnung unten immer im sicheren Ganzzahlbereich.
  if (franken.replace(/^0+/, '').length > 7) return fehler(MELDUNG.zuGross);

  const rappen = Number(franken) * 100 + Number(nachkomma.padEnd(2, '0'));

  if (rappen > MAX_RAPPEN) return fehler(MELDUNG.zuGross);
  if (rappen === 0 && !nullErlaubt) return fehler(MELDUNG.nichtGroesserNull);

  return { betrag: { rappen, waehrung: WAEHRUNG }, fehler: null };
}

function fehler(meldung) {
  return { betrag: null, fehler: meldung };
}

// Formatiert einen Betrag immer gleich: CHF 1'250.50, CHF 0.00, CHF -45.00
// Zwischen Währung und Zahl steht ein geschütztes Leerzeichen (U+00A0).
function betragFormatieren(betrag) {
  if (!betrag || !Number.isSafeInteger(betrag.rappen) || typeof betrag.waehrung !== 'string') {
    throw new TypeError('Ungültiger Betrag');
  }
  const vorzeichen = betrag.rappen < 0 ? '-' : '';
  const absolut = Math.abs(betrag.rappen);
  const franken = Math.floor(absolut / 100);
  const rappen = String(absolut % 100).padStart(2, '0');
  // Tausender mit Apostroph trennen: 1000000 → 1'000'000
  const frankenText = String(franken).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return `${betrag.waehrung}${GESCHUETZTES_LEERZEICHEN}${vorzeichen}${frankenText}.${rappen}`;
}

// Zwei Beträge sind gleich, wenn Rappen und Währung gleich sind.
function betraegeGleich(a, b) {
  return Boolean(a && b) && a.rappen === b.rappen && a.waehrung === b.waehrung;
}

// Betrag einer Bewegung mit Vorzeichen (Spec 006b, Verlauf): «+» wenn Geld
// in den Topf kommt, «-» wenn es hinausgeht. Das Zeichen steht an derselben
// Stelle wie das Minus bei betragFormatieren (Leitsatz 11):
// { rappen: 20000 }, '+' → «CHF +200.00»; '-' → «CHF -200.00».
// betrag:   positiver Betrag (oder 0)
// richtung: '+' oder '-'
function betragMitVorzeichen(betrag, richtung) {
  if (richtung !== '+' && richtung !== '-') throw new TypeError('Ungültige Richtung');
  if (!betrag || !Number.isSafeInteger(betrag.rappen) || betrag.rappen < 0) {
    throw new TypeError('Ungültiger Betrag');
  }
  const text = betragFormatieren(betrag);
  const trenner = text.indexOf(GESCHUETZTES_LEERZEICHEN) + 1;
  return `${text.slice(0, trenner)}${richtung}${text.slice(trenner)}`;
}

module.exports = { betragLesen, betragFormatieren, betragMitVorzeichen, betraegeGleich, MAX_RAPPEN, WAEHRUNG };
