// Monate im Format 'JJJJ-MM', zum Beispiel '2026-12'.
//
// Weil Jahr und Monat immer gleich viele Stellen haben, lassen sich zwei
// Monate direkt als Text vergleichen: '2026-12' < '2027-01' ist wahr.

const MONATSNAMEN = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

// Jahr 1000–9999 (ohne führende Null), gleicher Bereich wie in monatAus.
const MONAT_MUSTER = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/;

// Die App wird für einen Haushalt in der Schweiz gebaut. «Aktueller Monat»
// richtet sich deshalb nach der Schweizer Zeit, auch wenn der Server später
// in einer anderen Zeitzone läuft.
const ZEITZONE = 'Europe/Zurich';

function istGueltigerMonat(text) {
  return typeof text === 'string' && MONAT_MUSTER.test(text);
}

// '2027-04' → { jahr: 2027, monat: 4 }
function monatZerlegen(text) {
  const treffer = MONAT_MUSTER.exec(typeof text === 'string' ? text : '');
  if (!treffer) throw new RangeError('Ungültiger Monat');
  return { jahr: Number(treffer[1]), monat: Number(treffer[2]) };
}

// (2027, 4) → '2027-04'
function monatAus(jahr, monat) {
  if (!Number.isInteger(jahr) || jahr < 1000 || jahr > 9999) throw new RangeError('Ungültiges Jahr');
  if (!Number.isInteger(monat) || monat < 1 || monat > 12) throw new RangeError('Ungültiger Monat');
  return `${jahr}-${String(monat).padStart(2, '0')}`;
}

// Der Monat, in dem das Datum in der Schweiz liegt.
function aktuellerMonat(datum = new Date()) {
  const teile = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZEITZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(datum);
  const jahr = Number(teile.find((t) => t.type === 'year').value);
  const monat = Number(teile.find((t) => t.type === 'month').value);
  return monatAus(jahr, monat);
}

// '2027-04' → 'April 2027'
function monatAnzeigen(text) {
  const { jahr, monat } = monatZerlegen(text);
  return `${MONATSNAMEN[monat - 1]} ${jahr}`;
}

// Verschiebt einen Monat um anzahl Monate, auch über Jahresgrenzen.
// ('2026-12', 1) → '2027-01', ('2027-01', -1) → '2026-12'
function monatVerschieben(text, anzahl) {
  if (!Number.isInteger(anzahl)) throw new RangeError('Ungültige Anzahl');
  const { jahr, monat } = monatZerlegen(text);
  const gesamt = jahr * 12 + (monat - 1) + anzahl;
  return monatAus(Math.floor(gesamt / 12), (gesamt % 12) + 1);
}

module.exports = {
  MONATSNAMEN,
  istGueltigerMonat,
  monatZerlegen,
  monatAus,
  aktuellerMonat,
  monatAnzeigen,
  monatVerschieben,
};
