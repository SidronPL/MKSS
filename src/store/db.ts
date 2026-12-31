// Magazyn na urządzeniu (IndexedDB). Każdy rekord z danymi osobowymi jest szyfrowany AES-GCM.
// Jawnie przechowywane są tylko: sól, weryfikator PIN-u i lista okresów (bez danych osobowych).
import { openDB, type IDBPDatabase } from 'idb';
import { kluczZPinu, losowaSol, odszyfruj, szyfruj, type Zaszyfrowane } from './crypto';

const NAZWA = 'rejon-war8';
const WERSJA = 1;
const MAGAZYN = 'dane';
const META = 'meta';

export type KluczDanych =
  | 'config'
  | 'nieobecnosci' // moje urlopy / L4 / inne wolne (zakresy dat)
  | 'notion'
  | 'edycje' // lokalne zmiany kart pracowników i obiektów (nakładka na Notion)
  | 'decyzje' // decyzje dla alertów
  | `rof:${string}` // wiersze ROF danego okresu
  | `lista:${string}:${'STU-IZP' | 'ORZECZENI'}` // lista bazowa / wygenerowana na okres
  | 'kontroleOkresy' // miesiące z danymi kontroli
  | 'sprawy' // sprawy przypięte do obiektów (bez podziału na miesiące)
  | 'notionObiekty' // karty obiektów z Notion (adres, instrukcja, teczka, stan kadrowy wg Notion)
  | 'magazyn' // logistyka i zamówienia mundurowe
  | 'konwoje' // konwoje do odrobienia (saldo przechodzi na kolejne miesiące)
  | `kontrole:${string}` // ERPS + oznaczenia ręczne + decyzje kontroli danego miesiąca
  | `snapshot:${string}`; // skrót osób (obiekt główny, stawki) do porównań miesiąc do miesiąca

interface Meta {
  sol: string;
  weryfikator: Zaszyfrowane;
  okresy: string[];
  ostatniaKopia?: string;
  utworzono: string;
}

let db: IDBPDatabase | undefined;
let klucz: CryptoKey | undefined;
/** Odszyfrowane rekordy bieżącej sesji. Zapis i blokada unieważniają wpis. */
const pamiec = new Map<string, unknown>();
let generacja = 0;

export function generacjaDanych(): number {
  return generacja;
}

function zapamietaj(k: string, wartosc: unknown): void {
  pamiec.set(k, wartosc === undefined ? undefined : structuredClone(wartosc));
}

async function baza(): Promise<IDBPDatabase> {
  db ??= await openDB(NAZWA, WERSJA, {
    upgrade(d) {
      d.createObjectStore(MAGAZYN);
      d.createObjectStore(META);
    },
  });
  return db;
}

export async function czyZainicjowano(): Promise<boolean> {
  return !!(await (await baza()).get(META, 'meta'));
}

export async function utworz(pin: string): Promise<void> {
  const sol = losowaSol();
  klucz = await kluczZPinu(pin, sol);
  const meta: Meta = { sol, weryfikator: await szyfruj(klucz, 'ok'), okresy: [], utworzono: new Date().toISOString() };
  await (await baza()).put(META, meta, 'meta');
  if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
}

export async function odblokuj(pin: string): Promise<boolean> {
  const meta = (await (await baza()).get(META, 'meta')) as Meta | undefined;
  if (!meta) return false;
  const k = await kluczZPinu(pin, meta.sol);
  try {
    await odszyfruj(k, meta.weryfikator);
    klucz = k;
    return true;
  } catch {
    return false;
  }
}

/**
 * Zmiana PIN-u / hasła: odszyfrowanie wszystkich rekordów starym kluczem i zaszyfrowanie nowym (nowa sól).
 * Wszystko w jednej transakcji – przy błędzie nic się nie zmienia.
 */
export async function zmienHaslo(stare: string, nowe: string): Promise<boolean> {
  const d = await baza();
  const m = (await d.get(META, 'meta')) as Meta | undefined;
  if (!m) return false;
  const kStary = await kluczZPinu(stare, m.sol);
  try {
    await odszyfruj(kStary, m.weryfikator);
  } catch {
    return false;
  }
  const sol = losowaSol();
  const kNowy = await kluczZPinu(nowe, sol);
  const rekordy: [IDBValidKey, Zaszyfrowane][] = [];
  for (const k of await d.getAllKeys(MAGAZYN)) rekordy.push([k, await szyfruj(kNowy, await odszyfruj(kStary, (await d.get(MAGAZYN, k)) as Zaszyfrowane))]);
  const nowaMeta: Meta = { ...m, sol, weryfikator: await szyfruj(kNowy, 'ok') };
  const tx = d.transaction([MAGAZYN, META], 'readwrite');
  for (const [k, v] of rekordy) await tx.objectStore(MAGAZYN).put(v, k);
  await tx.objectStore(META).put(nowaMeta, 'meta');
  await tx.done;
  klucz = kNowy;
  pamiec.clear();
  generacja++;
  return true;
}

export function zablokuj(): void {
  klucz = undefined;
  pamiec.clear();
  generacja++;
}

export function odblokowane(): boolean {
  return !!klucz;
}

export async function zapisz(k: KluczDanych, wartosc: unknown): Promise<void> {
  if (!klucz) throw new Error('Aplikacja zablokowana');
  await (await baza()).put(MAGAZYN, await szyfruj(klucz, wartosc), k);
  zapamietaj(k, wartosc);
  generacja++;
}

export async function wczytaj<T>(k: KluczDanych): Promise<T | undefined> {
  if (!klucz) throw new Error('Aplikacja zablokowana');
  if (pamiec.has(k)) {
    const v = pamiec.get(k);
    return v === undefined ? undefined : structuredClone(v) as T;
  }
  const z = (await (await baza()).get(MAGAZYN, k)) as Zaszyfrowane | undefined;
  const wynik = z ? await odszyfruj<T>(klucz, z) : undefined;
  zapamietaj(k, wynik);
  return wynik === undefined ? undefined : structuredClone(wynik) as T;
}

export async function usun(k: KluczDanych): Promise<void> {
  await (await baza()).delete(MAGAZYN, k);
  pamiec.delete(k);
  generacja++;
}

export async function meta(): Promise<Meta> {
  return (await (await baza()).get(META, 'meta')) as Meta;
}

export async function ustawOkresy(okresy: string[]): Promise<void> {
  const m = await meta();
  m.okresy = [...new Set(okresy)].sort();
  await (await baza()).put(META, m, 'meta');
}

// ---------- kopia zapasowa: zaszyfrowane rekordy + meta, bez odszyfrowywania ----------

export interface Kopia {
  format: 'rejon-war8-kopia';
  wersja: 1;
  utworzono: string;
  meta: Meta;
  rekordy: Record<string, Zaszyfrowane>;
}

export async function eksportujKopie(): Promise<Kopia> {
  const d = await baza();
  const rekordy: Record<string, Zaszyfrowane> = {};
  for (const k of await d.getAllKeys(MAGAZYN)) rekordy[String(k)] = await d.get(MAGAZYN, k);
  const m = await meta();
  m.ostatniaKopia = new Date().toISOString();
  await d.put(META, m, 'meta');
  return { format: 'rejon-war8-kopia', wersja: 1, utworzono: m.ostatniaKopia, meta: m, rekordy };
}

/** Przywraca kopię; PIN musi pasować do kopii (sprawdzane przed nadpisaniem). */
export async function przywrocKopie(kopia: Kopia, pin: string): Promise<boolean> {
  if (kopia.format !== 'rejon-war8-kopia') throw new Error('To nie jest plik kopii Rejon WAR8.');
  const k = await kluczZPinu(pin, kopia.meta.sol);
  try {
    await odszyfruj(k, kopia.meta.weryfikator);
  } catch {
    return false;
  }
  const d = await baza();
  const tx = d.transaction([MAGAZYN, META], 'readwrite');
  await tx.objectStore(MAGAZYN).clear();
  for (const [kk, v] of Object.entries(kopia.rekordy)) await tx.objectStore(MAGAZYN).put(v, kk);
  await tx.objectStore(META).put(kopia.meta, 'meta');
  await tx.done;
  klucz = k;
  pamiec.clear();
  generacja++;
  return true;
}

export async function wyczyscWszystko(): Promise<void> {
  const d = await baza();
  await d.clear(MAGAZYN);
  await d.clear(META);
  klucz = undefined;
  pamiec.clear();
  generacja++;
}
