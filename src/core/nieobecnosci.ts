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

/** Zasada redukcji: za każde pełne 5 dni roboczych urlopu / L4 odpada 1/4 obowiązków (norm i kontroli obiektów). */
export const DNI_NA_CWIARTKE = 5;
export const TYPY_REDUKUJACE: TypNieobecnosci[] = ['urlop', 'l4'];

export interface Obecnosc {
  okres: string;
  robocze: number;
  wolne: number; // wszystkie robocze dni objęte nieobecnością (wyłączone z planu i tempa)
  wgTypu: Record<TypNieobecnosci, number>;
  obecne: number;
  absencja: number; // robocze dni urlopu + L4 (podstawa redukcji)
  cwiartki: number; // pełne bloki po 5 dni
  doNastepnej: number; // ile dni absencji brakuje do kolejnej 1/4 (0 = redukcja już 100%)
  wsp: number; // 1 − 1/4 × ćwiartki (min. 0)
}

export function obecnosc(lista: Nieobecnosc[], okres: string): Obecnosc {
  const r = dniRobocze(okres);
  const w = wolneRobocze(lista, okres);
  const wgTypu: Record<TypNieobecnosci, number> = { urlop: 0, l4: 0, inne: 0 };
  for (const t of w.values()) wgTypu[t]++;
  const absencja = TYPY_REDUKUJACE.reduce((s, t) => s + wgTypu[t], 0);
  const cwiartki = Math.min(4, Math.floor(absencja / DNI_NA_CWIARTKE));
  return {
    okres, robocze: r.length, wolne: w.size, wgTypu, obecne: r.length - w.size,
    absencja, cwiartki, doNastepnej: cwiartki >= 4 ? 0 : DNI_NA_CWIARTKE - (absencja % DNI_NA_CWIARTKE), wsp: 1 - cwiartki / 4,
  };
}

export function zaokraglij(x: number, tryb: Zaokraglenie): number {
  const e = 1e-9; // 2.9999999 → 3
  return tryb === 'dol' ? Math.floor(x + e) : Math.round(x + e);
}

/** Zapis odpuszczeń: NormaId → liczba odpuszczonych kontroli (stary zapis: lista norm = po 1). */
export type Odpuszczenia = Partial<Record<NormaId, number>>;
export function normujOdpuszczenia(o: Odpuszczenia | NormaId[] | undefined): Odpuszczenia {
  if (!o) return {};
  if (Array.isArray(o)) return Object.fromEntries(o.map((id) => [id, 1]));
  return o;
}

export interface CelNormy {
  id: NormaId;
  baza: number;
  dokladnie: number; // baza × współczynnik (informacyjnie)
  odpuszczone: number; // ile kontroli tej normy wskazano do odpuszczenia
  cel: number; // baza − odpuszczone
}

export interface CeleMiesiaca {
  wsp: number;
  tryb: Zaokraglenie;
  normy: CelNormy[];
  bazaSuma: number;
  dokladnieSuma: number;
  celSuma: number; // zaokrąglenie(bazaSuma × wsp)
  redukcja: number; // bazaSuma − celSuma: o tyle kontroli mniej
  wybrano: number;
  doWyboru: number; // ile jeszcze wskazać
  korekta: boolean;
}

/**
 * Cele norm po odliczeniu nieobecności: łącznie zaokrąglenie(suma norm × wsp), np. 9 × 3/4 = 6,75 → 6 (w dół).
 * Które kontrole odpadają – wskazujesz sam (po sztukach w ramach normy).
 */
export function celeMiesiaca(cfg: Config, wsp: number, tryb: Zaokraglenie, odpuszczone: Odpuszczenia | NormaId[] = {}): CeleMiesiaca {
  const odp = normujOdpuszczenia(odpuszczone);
  const bazowe = NORMY.map((n) => ({ id: n.id, baza: celNormy(cfg, n.id) })).filter((x) => x.baza > 0);
  const bazaSuma = bazowe.reduce((s, x) => s + x.baza, 0);
  const celSuma = Math.min(bazaSuma, zaokraglij(bazaSuma * wsp, tryb));
  const redukcja = bazaSuma - celSuma;
  let pozostalo = redukcja;
  const normy: CelNormy[] = bazowe.map(({ id, baza }) => {
    const o = Math.max(0, Math.min(baza, odp[id] ?? 0, pozostalo));
    pozostalo -= o;
    return { id, baza, dokladnie: baza * wsp, odpuszczone: o, cel: baza - o };
  });
  const wybrano = redukcja - pozostalo;
  return { wsp, tryb, normy, bazaSuma, dokladnieSuma: bazaSuma * wsp, celSuma, redukcja, wybrano, doWyboru: redukcja - wybrano, korekta: celSuma !== bazaSuma };
}

/** Cele do przeliczenia licznika (NormaId → cel) – tylko normy z bazą > 0. */
export function mapaCelow(c: CeleMiesiaca): Partial<Record<NormaId, number>> {
  return Object.fromEntries(c.normy.map((n) => [n.id, n.cel]));
}

export interface CeleObiektow {
  razem: number; // obiekty z arkuszem miesięcznym
  dokladnie: number;
  cel: number;
  redukcja: number;
  odpuszczone: number[]; // idRof, maks. tyle, ile redukcja
  doWyboru: number;
}

/** Kontrole obiektów – ta sama zasada: cel = zaokrąglenie(liczba obiektów × wsp); które odpadają – wskazujesz sam. */
export function celeObiektow(idRofs: number[], wsp: number, tryb: Zaokraglenie, odpuszczone: number[] = []): CeleObiektow {
  const razem = idRofs.length;
  const cel = Math.min(razem, zaokraglij(razem * wsp, tryb));
  const redukcja = razem - cel;
  const odp = [...new Set(odpuszczone)].filter((id) => idRofs.includes(id)).slice(0, redukcja);
  return { razem, dokladnie: razem * wsp, cel, redukcja, odpuszczone: odp, doWyboru: redukcja - odp.length };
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
