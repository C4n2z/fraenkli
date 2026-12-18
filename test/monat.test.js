// Tests für src/monat.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  istGueltigerMonat,
  monatZerlegen,
  monatAus,
  aktuellerMonat,
  monatAnzeigen,
  monatVerschieben,
} = require('../src/monat');

test('istGueltigerMonat erkennt das Format JJJJ-MM', () => {
  for (const gut of ['2026-12', '2027-01', '2027-10']) {
    assert.equal(istGueltigerMonat(gut), true, gut);
  }
  assert.equal(istGueltigerMonat('1000-01'), true);
  assert.equal(istGueltigerMonat('9999-12'), true);
  for (const schlecht of ['2026-13', '2026-00', '2026-1', '26-12', 'abc', '', '2026-12-01', ' 2026-12', '0000-01', '0999-12', '10000-01']) {
    assert.equal(istGueltigerMonat(schlecht), false, schlecht);
  }
  assert.equal(istGueltigerMonat(undefined), false);
  assert.equal(istGueltigerMonat(['2026-12']), false);
});

test('monatZerlegen und monatAus sind Gegenstücke', () => {
  assert.deepEqual(monatZerlegen('2027-04'), { jahr: 2027, monat: 4 });
  assert.equal(monatAus(2027, 4), '2027-04');
  assert.equal(monatAus(2026, 12), '2026-12');
  assert.throws(() => monatZerlegen('2026-13'), RangeError);
  assert.throws(() => monatAus(2026, 13), RangeError);
  assert.throws(() => monatAus(2026, 0), RangeError);
  assert.throws(() => monatAus(26, 1), RangeError);
});

test('monatAnzeigen schreibt den Monat aus', () => {
  assert.equal(monatAnzeigen('2027-04'), 'April 2027');
  assert.equal(monatAnzeigen('2027-03'), 'März 2027');
  assert.equal(monatAnzeigen('2026-12'), 'Dezember 2026');
});

test('aktuellerMonat richtet sich nach der Schweizer Zeit', () => {
  assert.equal(aktuellerMonat(new Date('2026-12-18T12:00:00Z')), '2026-12');
  // 31.12.2026, 23:30 UTC ist in Zürich schon der 1.1.2027
  assert.equal(aktuellerMonat(new Date('2026-12-31T23:30:00Z')), '2027-01');
  // 30.6.2027, 21:30 UTC ist in Zürich (Sommerzeit) noch der 30.6.
  assert.equal(aktuellerMonat(new Date('2027-06-30T21:30:00Z')), '2027-06');
});

test('monatVerschieben rechnet über Jahresgrenzen', () => {
  assert.equal(monatVerschieben('2026-12', 1), '2027-01');
  assert.equal(monatVerschieben('2027-01', -1), '2026-12');
  assert.equal(monatVerschieben('2026-12', 24), '2028-12');
  assert.equal(monatVerschieben('2026-12', -12), '2025-12');
  assert.equal(monatVerschieben('2026-05', 0), '2026-05');
});

test('monatVerschieben lehnt ungültige Eingaben ab', () => {
  assert.throws(() => monatVerschieben('2026-13', 1), RangeError);
  assert.throws(() => monatVerschieben('2026-12', 1.5), RangeError);
  assert.throws(() => monatVerschieben('9999-12', 1), RangeError);
});
