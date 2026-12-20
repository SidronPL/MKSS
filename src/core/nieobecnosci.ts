// Moje nieobecności (urlop / L4 / inne wolne) i proporcjonalne przeliczenie celów kontroli normowych.
// Liczone wyłącznie dni robocze: bez sobót, niedziel i polskich świąt ustawowych (swieta() z modułu kontroli).
import type { Config } from './types';
import { NORMY, NORMA, celNormy, swieta, type NormaId } from './kontrole';

export type TypNieobecnosci = 'urlop' | 'l4' | 'inne';
export const TYP_NIEOBECNOSCI: Record<TypNieobecnosci, { nazwa: string; skrot: string }> = {
  urlop: { nazwa: 'Urlop', skrot: 'U' },
  l4: { nazwa: 'L4', skrot: 'L4' },
  inne: { nazwa: 'Inne wolne', skrot: 'W' },
};

export interface Nieobecnosc {
  id: string;
  od: string; // RRRR-MM-DD
  do: string; // RRRR-MM-DD (włącznie)
  typ: TypNieobecnosci;
  uwagi?: string;
  utworzono: string;
}

export type Zaokraglenie = 'dol' | 'mat';

export function dodajDni(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export function dniMiesiaca(okres: string): string[] {
  const wynik: string[] = [];
  for (let d = `${okres}-01`; d.startsWith(okres); d = dodajDni(d, 1)) wynik.push(d);
  return wynik;
}

const swietaCache = new Map<number, Map<string, string>>();
export function swieto(d: string): string | undefined {
  const rok = +d.slice(0, 4);
  if (!swietaCache.has(rok)) swietaCache.set(rok, swieta(rok));
  return swietaCache.get(rok)!.get(d);
}

export function czyWeekend(d: string): boolean {
  const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

export function czyRoboczy(d: string): boolean {
  return !czyWeekend(d) && !swieto(d);
}

export function dniRobocze(okres: string): string[] {
  return dniMiesiaca(okres).filter(czyRoboczy);
}

/** Typ nieobecności w danym dniu (pierwszy pasujący wpis) albo undefined. */
export function nieobecnoscDnia(lista: Nieobecnosc[], d: string): Nieobecnosc | undefined {
  return lista.find((n) => n.od <= d && d <= n.do);
}

/** Mapa: data → typ, dla dni roboczych objętych nieobecnością (weekendy i święta nie są „zużywane”). */
export function wolneRobocze(lista: Nieobecnosc[], okres: string): Map<string, TypNieobecnosci> {
  const m = new Map<string, TypNieobecnosci>();
  for (const d of dniRobocze(okres)) {
    const n = nieobecnoscDnia(lista, d);
    if (n) m.set(d, n.typ);
  }
  return m;
}

export interface Obecnosc {
  okres: string;
  robocze: number;
  wolne: number; // robocze dni objęte nieobecnością
  wgTypu: Record<TypNieobecnosci, number>;
  obecne: number;
  wsp: number; // (robocze - wolne) / robocze
}

export function obecnosc(lista: Nieobecnosc[], okres: string): Obecnosc {
  const r = dniRobocze(okres);
  const w = wolneRobocze(lista, okres);
  const wgTypu: Record<TypNieobecnosci, number> = { urlop: 0, l4: 0, inne: 0 };
  for (const t of w.values()) wgTypu[t]++;
  return { okres, robocze: r.length, wolne: w.size, wgTypu, obecne: r.length - w.size, wsp: r.length ? (r.length - w.size) / r.length : 1 };
}

export function zaokraglij(x: number, tryb: Zaokraglenie): number {
  const e = 1e-9; // 2.9999999 → 3
  return tryb === 'dol' ? Math.floor(x + e) : Math.round(x + e);
}

export interface CelNormy {
  id: NormaId;
  baza: number;
  dokladnie: number; // baza × współczynnik
  cel: number; // dla norm o bazie 1: 1 albo 0 (odpuszczona) – redukcja liczona z puli
  odpuszczona: boolean;
}

export interface PulaJedynek {
  normy: NormaId[]; // normy o bazie 1
  baza: number;
  dokladnie: number;
  cel: number;
  redukcja: number; // ile kontroli mniej
  odpuszczone: NormaId[]; // wybrane (tylko w liczbie ≤ redukcji)
  doWyboru: number; // ile jeszcze trzeba wskazać
}

export interface CeleMiesiaca {
  wsp: number;
  tryb: Zaokraglenie;
  normy: CelNormy[];
  pula: PulaJedynek;
  bazaSuma: number;
  dokladnieSuma: number;
  celSuma: number;
  korekta: boolean; // czy cokolwiek się zmieniło względem bazy
}

/**
 * Cele norm po odliczeniu nieobecności.
 * - baza > 1: cel = zaokrąglenie(baza × wsp),
 * - baza = 1: wspólna pula; cel puli = zaokrąglenie(liczba jedynek × wsp), redukcję wskazujesz sam („odpuszczone”).
 */
export function celeMiesiaca(cfg: Config, wsp: number, tryb: Zaokraglenie, odpuszczone: NormaId[] = []): CeleMiesiaca {
  const bazowe = NORMY.map((n) => ({ id: n.id, baza: celNormy(cfg, n.id) })).filter((x) => x.baza > 0);
  const jedynki = bazowe.filter((x) => x.baza === 1).map((x) => x.id);
  const dokladniePuli = jedynki.length * wsp;
  const celPuli = Math.min(jedynki.length, zaokraglij(dokladniePuli, tryb));
  const redukcja = jedynki.length - celPuli;
  const odp = odpuszczone.filter((id) => jedynki.includes(id)).slice(0, redukcja);
  const normy: CelNormy[] = bazowe.map(({ id, baza }) => {
    if (baza === 1) {
      const o = odp.includes(id);
      return { id, baza, dokladnie: wsp, cel: o ? 0 : 1, odpuszczona: o };
    }
    return { id, baza, dokladnie: baza * wsp, cel: Math.min(baza, zaokraglij(baza * wsp, tryb)), odpuszczona: false };
  });
  const bazaSuma = bazowe.reduce((s, x) => s + x.baza, 0);
  const celSuma = normy.filter((x) => x.baza > 1).reduce((s, x) => s + x.cel, 0) + celPuli;
  return {
    wsp, tryb, normy,
    pula: { normy: jedynki, baza: jedynki.length, dokladnie: dokladniePuli, cel: celPuli, redukcja, odpuszczone: odp, doWyboru: redukcja - odp.length },
    bazaSuma, dokladnieSuma: bazaSuma * wsp, celSuma, korekta: celSuma !== bazaSuma,
  };
}

/** Cele do przeliczenia licznika (NormaId → cel) – tylko normy z bazą > 0. */
export function mapaCelow(c: CeleMiesiaca): Partial<Record<NormaId, number>> {
  return Object.fromEntries(c.normy.map((n) => [n.id, n.cel]));
}

export interface Tempo {
  pozostaleRobocze: number; // od dziś (włącznie) do końca miesiąca, bez moich nieobecności
  dni: string[];
  kontroliNaDzien?: number;
  obiektowNaDzien?: number;
}

export function tempo(lista: Nieobecnosc[], okres: string, dzis: string, brakKontroli: number, nieodwiedzone: number): Tempo {
  const dni = dniRobocze(okres).filter((d) => d >= dzis && !nieobecnoscDnia(lista, d));
  const n = dni.length;
  return { pozostaleRobocze: n, dni, kontroliNaDzien: n ? brakKontroli / n : undefined, obiektowNaDzien: n ? nieodwiedzone / n : undefined };
}

/** Najbliższy dzień pracy od `dzis` (włącznie): roboczy i bez mojej nieobecności. */
export function najblizszyDzienPracy(lista: Nieobecnosc[], dzis: string, limit = 60): string | undefined {
  for (let i = 0, d = dzis; i < limit; i++, d = dodajDni(d, 1)) if (czyRoboczy(d) && !nieobecnoscDnia(lista, d)) return d;
  return undefined;
}

export function nazwaNormy(id: NormaId): string {
  return NORMA[id].nazwa;
}

/** Ułamek do wyświetlenia: 0,73 / 6,55. */
export function fmtUlamek(x: number): string {
  return (Math.round(x * 100) / 100).toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
