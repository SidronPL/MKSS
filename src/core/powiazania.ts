// Powiązania danych: pozycje magazynu i sprawy wpisane z nazwą obiektu (tekst) łączone z obiektem z listy,
// oraz wykrywanie dubli (ta sama rzecz na tym samym obiekcie jako sprawa i pozycja logistyki albo dwa razy).
import type { Config, ObiektConfig } from './types';
import type { Sprawa } from './sprawy';
import { czyOtwarta } from './sprawy';
import type { Magazyn, PozycjaLog } from './magazyn';
import { czyOtwartaLog } from './magazyn';
import { klucz } from './text';

const nazwy = (o: ObiektConfig) => [o.nazwaNotion, o.nazwaKrotka, o.nazwaRof].filter((x): x is string => !!x).map(klucz);

/** Obiekt z listy dla nazwy wpisanej tekstem: dokładna nazwa, a gdy brak – jednoznaczne zawieranie. Inaczej undefined (bez zgadywania). */
export function dopasujObiekt(tekst: string | undefined, cfg: Config): number | undefined {
  if (!tekst?.trim()) return undefined;
  const k = klucz(tekst);
  const dokladne = cfg.obiekty.filter((o) => nazwy(o).includes(k));
  if (dokladne.length === 1) return dokladne[0].idRof;
  if (dokladne.length > 1) return undefined;
  const slowo = (a: string, b: string) => new RegExp(`(^|[^a-z0-9])${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(a);
  const czesc = cfg.obiekty.filter((o) => nazwy(o).some((n) => n.length >= 3 && (slowo(k, n) || slowo(n, k))));
  return czesc.length === 1 ? czesc[0].idRof : undefined;
}

/** Uzupełnia idRof w pozycjach z samą nazwą obiektu (nie zapisuje – stosowane przy odczycie). */
export function powiazMagazyn(m: Magazyn, cfg: Config): Magazyn {
  const fix = <T extends { idRof?: number; obiektTekst?: string }>(x: T): T => (x.idRof === undefined && x.obiektTekst ? { ...x, idRof: dopasujObiekt(x.obiektTekst, cfg) } : x);
  return { ...m, logistyka: m.logistyka.map(fix), mundury: m.mundury.map(fix) };
}
export function powiazSprawy(s: Sprawa[], cfg: Config): Sprawa[] {
  return s.map((x) => (x.idRof === undefined && x.obiektTekst ? { ...x, idRof: dopasujObiekt(x.obiektTekst, cfg) } : x));
}

const znaczace = (t: string) => new Set(klucz(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
/** Dwa opisy dotyczą tej samej rzeczy: wspólne słowo znaczące (≥ 4 litery), np. „książka” w „Książka ewidencji kluczy” i „dowieźć książkę kluczy”. */
export function podobne(a: string, b: string): boolean {
  const A = znaczace(a);
  const rdzen = (w: string) => w.slice(0, 5);
  const Ar = new Set([...A].map(rdzen));
  return [...znaczace(b)].some((w) => A.has(w) || Ar.has(rdzen(w)));
}
export const opisLog = (l: PozycjaLog) => l.przedmioty.join(', ') || l.tytul; // przedmioty – tytuł zawiera nazwę obiektu, więc nie nadaje się do porównań

/** Otwarte pozycje tego obiektu podobne do nowego opisu (do ostrzeżenia przed dublem). */
export function mozliweDuble(opis: string, idRof: number | undefined, sprawy: Sprawa[], m: Magazyn, pomijId?: string): string[] {
  if (idRof === undefined || !opis.trim()) return [];
  return [
    ...sprawy.filter((s) => s.id !== pomijId && s.idRof === idRof && czyOtwarta(s) && podobne(opis, s.opis)).map((s) => `sprawa: ${s.opis}`),
    ...m.logistyka.filter((l) => l.id !== pomijId && l.idRof === idRof && czyOtwartaLog(l) && podobne(opis, opisLog(l))).map((l) => `magazyn: ${opisLog(l)}`),
  ];
}

/** Pozycje powiązane z daną (ten sam obiekt, podobny opis) – zamykane razem. */
export function powiazane(id: string, sprawy: Sprawa[], m: Magazyn): { sprawy: string[]; logistyka: string[] } {
  const s0 = sprawy.find((s) => s.id === id);
  const l0 = m.logistyka.find((l) => l.id === id);
  const idRof = s0?.idRof ?? l0?.idRof;
  const opis = s0 ? s0.opis : l0 ? opisLog(l0) : '';
  const wynik = { sprawy: s0 ? [s0.id] : [], logistyka: l0 ? [l0.id] : [] };
  if (idRof === undefined) return wynik;
  for (const s of sprawy) if (s.id !== id && s.idRof === idRof && czyOtwarta(s) && podobne(opis, s.opis)) wynik.sprawy.push(s.id);
  for (const l of m.logistyka) if (l.id !== id && l.idRof === idRof && czyOtwartaLog(l) && podobne(opis, opisLog(l))) wynik.logistyka.push(l.id);
  return wynik;
}
