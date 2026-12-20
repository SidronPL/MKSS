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
  wsp: number; // normy: 1 − 1/4 × ćwiartki (min. 0) – tylko pełne bloki po 5 dni
  wspObiekty: number; // kontrole obiektów: także niepełny tydzień – 1/20 za każdy dzień (np. 4 dni → 0,80), min. 0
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
    wspObiekty: Math.max(0, 1 - absencja / (4 * DNI_NA_CWIARTKE)),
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
  grupa: string;
  baza: number;
  dokladnie: number; // baza × współczynnik (informacyjnie)
  odpuszczone: number; // ile kontroli tej normy wskazano do odpuszczenia
  cel: number; // baza − odpuszczone
}

/** Grupa norm, z której odpada 1/4 za pełne 5 dni (zaokrąglenie osobno w każdej grupie). */
export interface GrupaCelu {
  id: string;
  nazwa: string;
  normy: NormaId[];
  baza: number;
  dokladnie: number; // baza × wsp
  cel: number; // zaokrąglenie(dokladnie)
  limit: number; // ile kontroli z tej grupy można odpuścić = baza − cel
  wybrano: number;
  doWyboru: number;
}

export interface CeleMiesiaca {
  wsp: number;
  tryb: Zaokraglenie;
  normy: CelNormy[];
  grupy: GrupaCelu[];
  bazaSuma: number;
  dokladnieSuma: number;
  celSuma: number; // Σ celów grup
  redukcja: number; // bazaSuma − celSuma: o tyle kontroli mniej
  wybrano: number;
  doWyboru: number; // ile jeszcze wskazać
  korekta: boolean;
}

/**
 * Popołudniówki, nocki i druga zmiana to jedna pula (po 1 = 4 w miesiącu): 1/4 puli = 1 kontrola za każde pełne 5 dni.
 * Pozostałe normy (rotacja, obserwacja, prowokacja) liczone osobno: odpada baza × (1 − wsp) zaokrąglone w dół,
 * np. rotacja 2 × 1/4 = 0,5 → 0. Przykład 8 dni (1 pełne 5 dni): odpada tylko 1 kontrola z puli popołudniówek / nocek.
 * Tryb „matematycznie” zaokrągla liczbę odpadających kontroli matematycznie (0,5 → 1).
 */
export const PULA_WIECZOR: NormaId[] = ['popoWlasna', 'nocWlasna', 'nocDrugi', 'drugaZmiana'];

/** Cele norm po odliczeniu nieobecności, osobno w każdej grupie. Które kontrole odpadają – wskazujesz sam (po sztukach w grupie). */
export function celeMiesiaca(cfg: Config, wsp: number, tryb: Zaokraglenie, odpuszczone: Odpuszczenia | NormaId[] = {}): CeleMiesiaca {
  const odp = normujOdpuszczenia(odpuszczone);
  const bazowe = NORMY.map((n) => ({ id: n.id, baza: celNormy(cfg, n.id) })).filter((x) => x.baza > 0);
  const ids = bazowe.map((x) => x.id);
  const defGrup: { id: string; nazwa: string; normy: NormaId[] }[] = [];
  const wieczor = PULA_WIECZOR.filter((id) => ids.includes(id));
  if (wieczor.length) defGrup.push({ id: 'wieczor', nazwa: 'Popołudniówki / nocki / druga zmiana', normy: wieczor });
  for (const id of ids) if (!PULA_WIECZOR.includes(id)) defGrup.push({ id, nazwa: NORMY.find((n) => n.id === id)!.nazwa, normy: [id] });
  const normy: CelNormy[] = [];
  const grupy: GrupaCelu[] = defGrup.map((g) => {
    const baza = g.normy.reduce((s, id) => s + bazowe.find((x) => x.id === id)!.baza, 0);
    const limit = Math.min(baza, zaokraglij(baza * (1 - wsp), tryb)); // odpada: w dół = tylko pełne ćwiartki
    let pozostalo = limit;
    for (const id of g.normy) {
      const b = bazowe.find((x) => x.id === id)!.baza;
      const o = Math.max(0, Math.min(b, odp[id] ?? 0, pozostalo));
      pozostalo -= o;
      normy.push({ id, grupa: g.id, baza: b, dokladnie: b * wsp, odpuszczone: o, cel: b - o });
    }
    return { ...g, baza, dokladnie: baza * wsp, cel: baza - limit, limit, wybrano: limit - pozostalo, doWyboru: pozostalo };
  });
  normy.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const bazaSuma = grupy.reduce((s, g) => s + g.baza, 0);
  const celSuma = grupy.reduce((s, g) => s + g.cel, 0);
  const wybrano = grupy.reduce((s, g) => s + g.wybrano, 0);
  const redukcja = bazaSuma - celSuma;
  return { wsp, tryb, normy, grupy, bazaSuma, dokladnieSuma: bazaSuma * wsp, celSuma, redukcja, wybrano, doWyboru: redukcja - wybrano, korekta: celSuma !== bazaSuma };
}

/** Cele do przeliczenia licznika (NormaId → cel) – tylko normy z bazą > 0. */
export function mapaCelow(c: CeleMiesiaca): Partial<Record<NormaId, number>> {
  return Object.fromEntries(c.normy.map((n) => [n.id, n.cel]));
}

export interface CeleObiektow {
  razem: number; // obiekty z arkuszem miesięcznym
  wsp: number;
  dokladnie: number; // razem × wsp w setnych (informacyjnie)
  cel: number; // część całkowita z dokladnie – na korzyść
  redukcja: number; // razem − cel
  maxOdpuszczen: number; // pełne obiekty do wskazania = część całkowita redukcji
  odpuszczone: number[]; // idRof
  doWyboru: number;
}

const setne = (x: number) => Math.round(x * 100) / 100;

/**
 * Kontrole obiektów: 1/4 za pełne 5 dni urlopu / L4, niepełny tydzień liczony dniami (1/20 obiektów za dzień).
 * Zaokrąglenie na Twoją korzyść: cel = część całkowita (razem × wsp), np. 9 dni: 25 × 0,55 = 13,75 → 13; 10 dni: 12,5 → 12.
 * Odpuszczone obiekty (pełne) wskazujesz sam.
 */
export function celeObiektow(idRofs: number[], wsp: number, odpuszczone: number[] = []): CeleObiektow {
  const razem = idRofs.length;
  const dokladnie = setne(razem * wsp);
  const cel = Math.floor(dokladnie + 1e-9);
  const redukcja = razem - cel;
  const maxOdpuszczen = redukcja;
  const odp = [...new Set(odpuszczone)].filter((id) => idRofs.includes(id)).slice(0, maxOdpuszczen);
  return { razem, wsp, dokladnie, cel, redukcja, maxOdpuszczen, odpuszczone: odp, doWyboru: maxOdpuszczen - odp.length };
}

/** Braki obiektów w setnych: cel − odwiedzone (nie mniej niż 0). */
export function brakiObiektow(c: CeleObiektow, odwiedzone: number): number {
  return Math.max(0, setne(c.cel - odwiedzone));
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
