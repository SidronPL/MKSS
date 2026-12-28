// Lokalne edycje kart pracowników i obiektów (nakładka na import z Notion).
// Notion nie jest zmieniany. Ponowny import z Notion nie nadpisuje pól zmienionych w aplikacji.
import type { Config, NotionObiekt, NotionPracownik, ObiektConfig } from './types';

/** Zmienione pola; null = pole wyczyszczone w aplikacji. */
export type Zmiany<T> = { [K in keyof T]?: T[K] | null };

export interface Edycje {
  pracownicy: Record<string, Zmiany<NotionPracownik>>; // klucz: id Notion | 'nazwa:…' | 'nowy:…' (cała karta dodana w aplikacji)
  obiekty: Record<string, Zmiany<NotionObiekt>>; // klucz: id karty Notion | 'rof:<idRof>' (karta dodana w aplikacji)
  obiektyCfg: Record<string, Zmiany<ObiektConfig>>; // klucz: idRof
  obiektyDodane: Record<string, ObiektConfig>; // obiekty dodane w aplikacji (ręcznie albo z raportu ROF) – przetrwają reimport
  obiektyUsuniete: number[]; // idRof usunięte z listy w aplikacji
}

export const pusteEdycje = (): Edycje => ({ pracownicy: {}, obiekty: {}, obiektyCfg: {}, obiektyDodane: {}, obiektyUsuniete: [] });

const POMIN = new Set(['kluczEdycji', 'edytowano']);
const rowne = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Różnica nowy vs baza (tylko zmienione pola). */
export function roznica<T extends object>(baza: T | undefined, nowy: T): Zmiany<T> {
  const z: Record<string, unknown> = {};
  const klucze = new Set([...Object.keys(baza ?? {}), ...Object.keys(nowy)]);
  for (const k of klucze) {
    if (POMIN.has(k)) continue;
    const a = (baza as Record<string, unknown> | undefined)?.[k];
    const b = (nowy as Record<string, unknown>)[k];
    if (!rowne(a, b === '' && a === undefined ? undefined : b)) z[k] = b === undefined ? null : b;
  }
  return z as Zmiany<T>;
}

function nalóż<T extends object>(baza: T, z: Zmiany<T>): T {
  const w: Record<string, unknown> = { ...(baza as Record<string, unknown>) };
  for (const [k, v] of Object.entries(z)) {
    if (v === null) delete w[k];
    else w[k] = v;
  }
  return w as T;
}

export const kluczPracownika = (n: NotionPracownik) => n.kluczEdycji ?? (n.id ? n.id : `nazwa:${n.nazwa}`);
export const kluczObiektu = (o: NotionObiekt) => o.kluczEdycji ?? o.id;

export function zastosujPracownikow(baza: NotionPracownik[], e: Edycje): NotionPracownik[] {
  const wynik = baza.map((n) => {
    const k = n.id ? n.id : `nazwa:${n.nazwa}`;
    const z = e.pracownicy[k];
    return z && Object.keys(z).length ? { ...nalóż(n, z), kluczEdycji: k, edytowano: Object.keys(z) } : { ...n, kluczEdycji: k };
  });
  for (const [k, z] of Object.entries(e.pracownicy)) {
    if (k.startsWith('nowy:')) wynik.push({ ...nalóż({ nazwa: '', auto: false, pomocnik: '', pomocnikObiekty: '', zwolniony: false, telefon: '', obiektGlownyNotion: '' } as NotionPracownik, z), kluczEdycji: k, edytowano: ['nowa karta'] });
  }
  return wynik;
}

export function zastosujObiekty(baza: NotionObiekt[], e: Edycje): NotionObiekt[] {
  const wynik = baza.map((o) => {
    const z = e.obiekty[o.id];
    return z && Object.keys(z).length ? { ...nalóż(o, z), kluczEdycji: o.id, edytowano: Object.keys(z) } : o;
  });
  for (const [k, z] of Object.entries(e.obiekty)) {
    if (k.startsWith('rof:')) {
      const idRof = Number(k.slice(4));
      if (wynik.some((o) => o.idRof === idRof)) continue; // karta przyszła już z Notion – brak duplikatu
      wynik.push({ ...nalóż({ id: k, nazwa: '', idRof, aktywny: true, instrukcja: [], teczka: false, dziennikSzkolen: false, stanKadrowy: {} } as NotionObiekt, z), kluczEdycji: k, edytowano: ['nowa karta'] });
    }
  }
  return wynik;
}

export function zastosujCfg(cfg: Config, e: Edycje): Config {
  const dod = e.obiektyDodane ?? {};
  const us = new Set(e.obiektyUsuniete ?? []);
  if (!Object.keys(e.obiektyCfg).length && !Object.keys(dod).length && !us.size) return cfg;
  const obiekty = cfg.obiekty.filter((o) => !us.has(o.idRof)).map((o) => { const d = dod[String(o.idRof)]; if (d) return d; const z = e.obiektyCfg[String(o.idRof)]; return z ? nalóż(o, z) : o; });
  for (const d of Object.values(dod)) if (!obiekty.some((o) => o.idRof === d.idRof)) obiekty.push(d);
  return { ...cfg, obiekty };
}
