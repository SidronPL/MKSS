// Urlopy własne od stycznia 2027 i całoroczne L4. Pola konfiguracji są opcjonalne.
import type { Nieobecnosc } from './nieobecnosci';
import { czyRoboczy, dniMiesiaca } from './nieobecnosci';

export const URLOP_OD = '2027-01';
export const DOMYSLNY_URLOP = { rehabilitacyjny: 10, wypoczynkowy: 26 };

export function limitUrlopu(cfg?: { rehabilitacyjny?: number; wypoczynkowy?: number }) {
  return {
    rehabilitacyjny: cfg?.rehabilitacyjny ?? DOMYSLNY_URLOP.rehabilitacyjny,
    wypoczynkowy: cfg?.wypoczynkowy ?? DOMYSLNY_URLOP.wypoczynkowy,
  };
}

function dniRoboczeZakresu(od: string, Do: string, rok: number): number {
  let n = 0;
  for (let m = 1; m <= 12; m++) {
    const okres = `${rok}-${String(m).padStart(2, '0')}`;
    for (const d of dniMiesiaca(okres)) if (d >= od && d <= Do && czyRoboczy(d)) n++;
  }
  return n;
}

export function stanUrlopu(lista: Nieobecnosc[], rok: number, cfg?: { rehabilitacyjny?: number; wypoczynkowy?: number }) {
  const limit = limitUrlopu(cfg);
  const wpisy = lista.filter((n) => n.typ === 'urlop' && n.od.slice(0, 4) === String(rok) && n.od >= `${URLOP_OD}-01`);
  const rehab = wpisy.filter((n) => /rehabil/i.test(n.uwagi ?? '')).reduce((s, n) => s + dniRoboczeZakresu(n.od, n.do, rok), 0);
  const wyp = wpisy.filter((n) => !/rehabil/i.test(n.uwagi ?? '')).reduce((s, n) => s + dniRoboczeZakresu(n.od, n.do, rok), 0);
  const l4 = lista.filter((n) => n.typ === 'l4' && (n.od.slice(0, 4) === String(rok) || n.do.slice(0, 4) === String(rok)))
    .reduce((s, n) => s + dniRoboczeZakresu(n.od < `${rok}-01-01` ? `${rok}-01-01` : n.od, n.do > `${rok}-12-31` ? `${rok}-12-31` : n.do, rok), 0);
  return {
    rok,
    limitRazem: limit.rehabilitacyjny + limit.wypoczynkowy,
    rehabilitacyjny: { limit: limit.rehabilitacyjny, wziete: rehab, zostalo: Math.max(0, limit.rehabilitacyjny - rehab) },
    wypoczynkowy: { limit: limit.wypoczynkowy, wziete: wyp, zostalo: Math.max(0, limit.wypoczynkowy - wyp) },
    l4,
  };
}
