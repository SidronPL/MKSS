// Logika aplikacji ponad magazynem: import plików, przeliczenia, decyzje alertów, wykazy.
import { normalizujPesel } from '../core/pesel';
import { zmienStatus as zmienStatusSprawy, type Sprawa } from '../core/sprawy';
import { powiazMagazyn, powiazSprawy, powiazane } from '../core/powiazania';
import { ustawDK } from '../core/etykiety';
import { czytajRof, okresZDaty, sha256 } from '../core/rof';
import { analizuj, snapshot, type Analiza, type Snapshot } from '../core/analiza';
import { wykazOrzeczeni, wykazStuIzp, type Wykaz } from '../core/wykazy';
import { czytajListe, MIESIACE } from '../core/excel';
import { DEFAULT_CONFIG, type AlertDecision, type Config, type NotionObiekt, type NotionPracownik, type ObiektConfig, type PozycjaListy, type RofRow } from '../core/types';
import { pusteEdycje, roznica, zastosujCfg, zastosujObiekty, zastosujPracownikow, type Edycje } from '../core/edycje';
import { pustyMagazyn, scalZNotion, zmienStatusLog, type Magazyn } from '../core/magazyn';
import { rozbieznosciNotion } from '../core/notion';
import * as db from './db';
import * as XLSX from 'xlsx';
import { czyErps, czytajErps, kluczWiersza } from '../core/erps';
import { klucz } from '../core/text';
import { przelicz as przeliczKontrole, pusteDane, czyTypNormy, WERSJA_NORM, type DaneKontroli, type Konwoj, type NotatkaObiektu, type WpisReczny, type WynikKontroli, type ZnacznikMies } from '../core/kontrole';
import { celeMiesiaca, celeObiektow, mapaCelow, obecnosc, type CeleMiesiaca, type CeleObiektow, type Nieobecnosc, type Obecnosc } from '../core/nieobecnosci';

export interface ImportRof {
  okres: string;
  plik: string;
  hash: string;
  zaimportowano: string;
  rows: RofRow[];
  bledyKomorek: { wiersz: number; kolumna: string; wartosc: string }[];
}

export interface ListaZapisana {
  okres: string;
  rodzaj: 'STU-IZP' | 'ORZECZENI';
  zrodlo: 'plik' | 'wygenerowana';
  plik?: string;
  zapisano: string;
  pozycje: PozycjaListy[];
}

export type Decyzje = Record<string, AlertDecision>;

export function okresPoprzedni(okres: string): string {
  const [r, m] = okres.split('-').map(Number);
  return m === 1 ? `${r - 1}-12` : `${r}-${String(m - 1).padStart(2, '0')}`;
}

export function nazwaOkresuKrotka(okres: string): string {
  const [r, m] = okres.split('-').map(Number);
  return `${MIESIACE[m - 1]} ${r}`;
}

async function wczytajConfigSurowy(): Promise<Config> {
  const c = { ...DEFAULT_CONFIG, ...((await db.wczytaj<Config>('config')) ?? {}) };
  if ((c.normyWersja ?? 1) < WERSJA_NORM) {
    const normy = { ...(c.normy ?? {}) };
    if (normy.popoDrugi === 0) delete normy.popoDrugi; // stary domyślny cel 0 → nowa norma 1
    const nowy = { ...c, normy, normyWersja: WERSJA_NORM };
    if (await db.odblokowane()) await db.zapisz('config', nowy);
    return nowy;
  }
  return c;
}

/** Konfiguracja z nałożonymi lokalnymi edycjami obiektów. */
export async function wczytajConfig(): Promise<Config> {
  const c = zastosujCfg(await wczytajConfigSurowy(), await wczytajEdycje());
  ustawDK(c.drugiKierownik);
  return c;
}

/** Zapis konfiguracji; pola obiektów zmienione wcześniej w edycji karty dostają nową wartość także w nakładce. */
export async function zapiszConfig(c: Config): Promise<void> {
  const e = await wczytajEdycje();
  let zm = false;
  for (const o of c.obiekty) {
    const id = String(o.idRof);
    if (e.obiektyDodane[id] && JSON.stringify(e.obiektyDodane[id]) !== JSON.stringify(o)) { e.obiektyDodane[id] = o; zm = true; }
  }
  for (const [id, z] of Object.entries(e.obiektyCfg)) {
    const o = c.obiekty.find((x) => String(x.idRof) === id) as Record<string, unknown> | undefined;
    if (!o) continue;
    for (const k of Object.keys(z)) {
      const v = o[k] === undefined ? null : o[k];
      if (JSON.stringify((z as Record<string, unknown>)[k]) !== JSON.stringify(v)) { (z as Record<string, unknown>)[k] = v; zm = true; }
    }
  }
  if (zm) await db.zapisz('edycje', e);
  await db.zapisz('config', c);
}

export async function wczytajEdycje(): Promise<Edycje> {
  return { ...pusteEdycje(), ...((await db.wczytaj<Edycje>('edycje')) ?? {}) };
}

export async function wczytajNotion(): Promise<NotionPracownik[]> {
  return zastosujPracownikow((await db.wczytaj<NotionPracownik[]>('notion')) ?? [], await wczytajEdycje());
}

export async function wczytajNotionObiekty(): Promise<NotionObiekt[]> {
  return zastosujObiekty((await db.wczytaj<NotionObiekt[]>('notionObiekty')) ?? [], await wczytajEdycje());
}

/** Zapisuje kartę pracownika jako zmiany względem importu z Notion (Notion bez zmian). */
export async function zapiszPracownika(n: NotionPracownik): Promise<void> {
  const e = await wczytajEdycje();
  const k = n.kluczEdycji ?? `nowy:${Date.now().toString(36)}`;
  const baza = k.startsWith('nowy:') ? undefined : ((await db.wczytaj<NotionPracownik[]>('notion')) ?? []).find((x) => (x.id ? x.id : `nazwa:${x.nazwa}`) === k);
  const z = roznica(baza, n);
  if (Object.keys(z).length) e.pracownicy[k] = z;
  else delete e.pracownicy[k];
  await db.zapisz('edycje', e);
}

/** Cofa lokalne zmiany karty pracownika (wraca wersja z Notion); karta dodana w aplikacji jest usuwana. */
export async function przywrocPracownika(klucz: string): Promise<void> {
  const e = await wczytajEdycje();
  delete e.pracownicy[klucz];
  await db.zapisz('edycje', e);
}

/** Zapisuje kartę obiektu (pola Notion) i ustawienia obiektu (trasa, status, kontrola, min. godzin) jako nakładkę. */
export async function zapiszObiekt(idRof: number, karta: NotionObiekt | undefined, cfgObiektu: ObiektConfig): Promise<void> {
  const e = await wczytajEdycje();
  if (karta) {
    const k = karta.kluczEdycji ?? (karta.id && !karta.id.startsWith('rof:') ? karta.id : `rof:${idRof}`);
    const baza = k.startsWith('rof:') ? undefined : ((await db.wczytaj<NotionObiekt[]>('notionObiekty')) ?? []).find((x) => x.id === k);
    const z = roznica(baza, { ...karta, id: baza?.id ?? k, idRof: baza?.idRof ?? idRof });
    if (Object.keys(z).length) e.obiekty[k] = z;
    else delete e.obiekty[k];
  }
  if (e.obiektyDodane[String(idRof)]) {
    e.obiektyDodane[String(idRof)] = cfgObiektu;
    await db.zapisz('edycje', e);
    return;
  }
  const bazaCfg = (await wczytajConfigSurowy()).obiekty.find((o) => o.idRof === idRof);
  const zc = roznica(bazaCfg, cfgObiektu);
  if (Object.keys(zc).length) e.obiektyCfg[String(idRof)] = zc;
  else delete e.obiektyCfg[String(idRof)];
  await db.zapisz('edycje', e);
}

/** Dodaje obiekt (ręcznie albo z raportu ROF). Zapis w nakładce edycji – przetrwa reimport konfiguracji. */
export async function dodajObiekt(o: ObiektConfig): Promise<void> {
  const e = await wczytajEdycje();
  e.obiektyDodane[String(o.idRof)] = o;
  e.obiektyUsuniete = e.obiektyUsuniete.filter((x) => x !== o.idRof);
  delete e.obiektyCfg[String(o.idRof)];
  await db.zapisz('edycje', e);
}

/** Usuwa obiekt z listy (sprawy, magazyn i historia kontroli zostają). */
export async function usunObiekt(idRof: number): Promise<void> {
  const e = await wczytajEdycje();
  delete e.obiektyDodane[String(idRof)];
  delete e.obiektyCfg[String(idRof)];
  if ((await wczytajConfigSurowy()).obiekty.some((o) => o.idRof === idRof) && !e.obiektyUsuniete.includes(idRof)) e.obiektyUsuniete.push(idRof);
  await db.zapisz('edycje', e);
  const c = await wczytajConfigSurowy();
  if (c.obiekty.some((o) => o.idRof === idRof)) await db.zapisz('config', { ...c, obiekty: c.obiekty.filter((o) => o.idRof !== idRof) });
}

export async function przywrocObiekt(idRof: number, kluczKarty?: string): Promise<void> {
  const e = await wczytajEdycje();
  if (kluczKarty) delete e.obiekty[kluczKarty];
  delete e.obiekty[`rof:${idRof}`];
  delete e.obiektyCfg[String(idRof)];
  await db.zapisz('edycje', e);
}

export async function wczytajMagazyn(): Promise<Magazyn> {
  // pozycje wpisane z samą nazwą obiektu łączone z obiektem z listy (przy odczycie, bez zmiany zapisu)
  return powiazMagazyn({ ...pustyMagazyn(), ...((await db.wczytaj<Magazyn>('magazyn')) ?? {}) }, await wczytajConfig());
}

export async function zapiszMagazyn(m: Magazyn): Promise<void> {
  await db.zapisz('magazyn', m);
}

/** PESEL-e studentów (typ STU) z wykazu STU-IZP za okres: zatwierdzony/zaimportowany za ten miesiąc, inaczej brak danych. */
export async function studenciZaOkres(okres: string): Promise<{ pesele: Set<string>; zrodlo: string } | undefined> {
  const l = await listaZaOkres(okres, 'STU-IZP');
  if (!l) return undefined;
  return { pesele: new Set(l.pozycje.filter((p) => p.typ === 'STU').map((p) => p.pesel)), zrodlo: `wykaz STU-IZP za ${nazwaOkresuKrotka(okres)}` };
}

export async function wczytajDecyzje(): Promise<Decyzje> {
  return (await db.wczytaj<Decyzje>('decyzje')) ?? {};
}

export async function zapiszDecyzje(d: Decyzje): Promise<void> {
  await db.zapisz('decyzje', d);
}

export type WynikImportu =
  | { rodzaj: 'rof'; okres: string; nadpisano: boolean; wiersze: number }
  | { rodzaj: 'duplikat'; okres: string }
  | { rodzaj: 'lista'; okres: string; lista: 'STU-IZP' | 'ORZECZENI'; pozycje: number }
  | { rodzaj: 'start'; pesele: { z: number; dopelnione: number; bledne: string[] }; obiekty: number; pracownicy: number; kartyObiektow: number; logistyka: number; mundury: number; nowe: number; zaktualizowane: number; pominieteZmienione: number }
  | { rodzaj: 'migracja'; miesiace: string[]; wpisow: number; znacznikow: number; notatek: number; pominieto: number }
  | { rodzaj: 'erps'; okresy: string[]; nowych: number; wierszy: number; bledow: number; normowych: number }
  | { rodzaj: 'potwierdz-nadpisanie'; okres: string; plik: string };

/** Rozpoznaje plik i importuje. Nigdy nie poprawia danych: tylko odczyt i zapis zaszyfrowany. */
export async function importujPlik(f: File, opcje: { nadpisz?: boolean; okresListy?: string } = {}): Promise<WynikImportu> {
  const buf = await f.arrayBuffer();
  const nazwa = f.name;
  if (/\.json$/i.test(nazwa)) {
    const j = JSON.parse(new TextDecoder().decode(buf));
    if (j.format === 'rejon-war8-migracja') return importujMigracje(j);
    if (j.format !== 'rejon-war8-start') throw new Error('Nieznany plik JSON. Oczekiwano konfiguracji startowej Rejon WAR8.');
    const cfg = await wczytajConfigSurowy();
    const nowy: Config = { ...cfg, ...j.config };
    await db.zapisz('config', nowy); // surowo: lokalne edycje obiektów zostają w nakładce
    const pesele = { z: 0, dopelnione: 0, bledne: [] as string[] };
    if (Array.isArray(j.notionPracownicy)) {
      const ludzie = (j.notionPracownicy as NotionPracownik[]).map((n) => {
        if (n.pesel === undefined || n.pesel === null || String(n.pesel).trim() === '') return { ...n, pesel: undefined, peselUwaga: undefined };
        const p = normalizujPesel(String(n.pesel));
        pesele.z++;
        if (p.uzupelniony) pesele.dopelnione++;
        if (!p.poprawny) pesele.bledne.push(n.nazwa);
        const peselUwaga = !p.poprawny ? `PESEL do sprawdzenia: ${p.blad} (w Notion: ${p.raw})` : p.uzupelniony ? `w Notion zapisany bez wiodących zer (${p.raw}) – dopełniono, suma kontrolna poprawna` : undefined;
        return { ...n, pesel: p.pesel, peselUwaga };
      });
      await db.zapisz('notion', ludzie);
    }
    if (Array.isArray(j.notionObiekty)) await db.zapisz('notionObiekty', j.notionObiekty);
    let sc = { nowe: 0, zaktualizowane: 0, pominieteZmienione: 0 };
    if (j.magazyn) {
      const w = scalZNotion(await wczytajMagazyn(), j.magazyn);
      await zapiszMagazyn(w.magazyn);
      sc = w;
    }
    return {
      rodzaj: 'start', pesele, obiekty: nowy.obiekty.length, pracownicy: j.notionPracownicy?.length ?? 0, kartyObiektow: j.notionObiekty?.length ?? 0,
      logistyka: j.magazyn?.logistyka?.length ?? 0, mundury: j.magazyn?.mundury?.length ?? 0, nowe: sc.nowe, zaktualizowane: sc.zaktualizowane, pominieteZmienione: sc.pominieteZmienione,
    };
  }
  const rodzajListy = /orzecz/i.test(nazwa) ? 'ORZECZENI' : /stu|izp/i.test(nazwa) ? 'STU-IZP' : undefined;
  if (rodzajListy) {
    const pozycje = await czytajListe(buf, rodzajListy);
    if (!pozycje.length) throw new Error('Nie znaleziono pozycji w wykazie (kolumna D: nazwisko, E: PESEL).');
    const okres = opcje.okresListy ?? okresZNazwy(nazwa);
    if (!okres) throw new Error('Nie rozpoznano miesiąca wykazu z nazwy pliku. Wybierz miesiąc ręcznie.');
    const l: ListaZapisana = { okres, rodzaj: rodzajListy, zrodlo: 'plik', plik: nazwa, zapisano: new Date().toISOString(), pozycje };
    await db.zapisz(`lista:${okres}:${rodzajListy}`, l);
    return { rodzaj: 'lista', okres, lista: rodzajListy, pozycje: pozycje.length };
  }
  const hash = await sha256(buf);
  // raport ERPS (rozpoznanie po nagłówkach, nie po nazwie pliku)
  if (/\.xlsx?$/i.test(nazwa) && czyErps(XLSX.read(buf, { type: 'array', sheetRows: 2 }))) return importujErps(buf, nazwa, hash);
  // eksport ROF
  const p = czytajRof(buf);
  const okres = p.okresy[0] ?? okresZDaty(p.rows[0]?.dataHarm ?? '');
  if (!okres) throw new Error('Nie rozpoznano okresu (kolumna „Data harmonogramu”).');
  const stary = await db.wczytaj<ImportRof>(`rof:${okres}`);
  if (stary?.hash === hash) return { rodzaj: 'duplikat', okres };
  if (stary && !opcje.nadpisz) return { rodzaj: 'potwierdz-nadpisanie', okres, plik: nazwa };
  const imp: ImportRof = { okres, plik: nazwa, hash, zaimportowano: new Date().toISOString(), rows: p.rows, bledyKomorek: p.bledyKomorek };
  await db.zapisz(`rof:${okres}`, imp);
  const m = await db.meta();
  await db.ustawOkresy([...m.okresy, okres]);
  return { rodzaj: 'rof', okres, nadpisano: !!stary, wiersze: p.rows.length };
}

function okresZNazwy(n: string): string | undefined {
  const k = n.toLowerCase();
  const rok = /(20\d{2})/.exec(k)?.[1];
  const idx = MIESIACE.findIndex((m) => k.includes(m.toLowerCase().slice(0, 5).normalize('NFD').replace(/[\u0300-\u036f]/g, '')) || k.includes(m.toLowerCase().slice(0, 5)));
  if (rok && idx >= 0) return `${rok}-${String(idx + 1).padStart(2, '0')}`;
  const m = /(20\d{2})[-_.](\d{2})/.exec(k);
  return m ? `${m[1]}-${m[2]}` : undefined;
}

export interface Miesiac {
  okres: string;
  import: ImportRof;
  analiza: Analiza;
  config: Config;
  notion: NotionPracownik[];
  notionObiekty: NotionObiekt[];
  decyzje: Decyzje;
}

const cacheMiesiaca = new Map<string, { gen: number; wynik: Miesiac }>();
const cacheKontroli = new Map<string, { gen: number; wynik: MiesiacKontroli }>();

export async function przelicz(okres: string): Promise<Miesiac | undefined> {
  const gen = db.generacjaDanych();
  const hit = cacheMiesiaca.get(okres);
  if (hit && hit.gen === gen) return hit.wynik;
  const imp = await db.wczytaj<ImportRof>(`rof:${okres}`);
  if (!imp) return undefined;
  const config = await wczytajConfig();
  const poprzedni = await poprzedniSnapshot(okres);
  const analiza = analizuj(imp.rows, okres, config, poprzedni);
  for (const b of imp.bledyKomorek) {
    analiza.alerty.push({ id: `BLAD_KOMORKI:${okres}:${b.wiersz}:${b.kolumna}`, kod: 'BLAD_KOMORKI', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [b.wiersz], opis: `Wiersz ${b.wiersz}, kolumna „${b.kolumna}”: wartość „${b.wartosc}” nie jest liczbą.` });
  }
  const snap = snapshot(analiza);
  const stary = await db.wczytaj<Snapshot>(`snapshot:${okres}`);
  if (JSON.stringify(stary) !== JSON.stringify(snap)) await db.zapisz(`snapshot:${okres}`, snap);
  const notion = await wczytajNotion();
  const nazwaOb = (id?: number) => (id === undefined ? '?' : analiza.obiekty.find((o) => o.idRof === id)?.nazwaKrotka ?? config.obiekty.find((o) => o.idRof === id)?.nazwaNotion ?? String(id));
  analiza.alerty.push(...rozbieznosciNotion(analiza, notion, config, nazwaOb));
  const wynik = { okres, import: imp, analiza, config, notion, notionObiekty: await wczytajNotionObiekty(), decyzje: await wczytajDecyzje() };
  cacheMiesiaca.set(okres, { gen: db.generacjaDanych(), wynik });
  return wynik;
}

async function poprzedniSnapshot(okres: string): Promise<Snapshot | undefined> {
  const prev = okresPoprzedni(okres);
  const s = await db.wczytaj<Snapshot>(`snapshot:${prev}`);
  if (s) return s;
  const imp = await db.wczytaj<ImportRof>(`rof:${prev}`);
  if (!imp) return undefined;
  return snapshot(analizuj(imp.rows, prev, await wczytajConfig()));
}

export async function listaBazowa(okres: string, rodzaj: 'STU-IZP' | 'ORZECZENI'): Promise<ListaZapisana | undefined> {
  return db.wczytaj<ListaZapisana>(`lista:${okresPoprzedni(okres)}:${rodzaj}`);
}

export async function listaZaOkres(okres: string, rodzaj: 'STU-IZP' | 'ORZECZENI'): Promise<ListaZapisana | undefined> {
  return db.wczytaj<ListaZapisana>(`lista:${okres}:${rodzaj}`);
}

export function generuj(m: Miesiac, rodzaj: 'STU-IZP' | 'ORZECZENI', baza: PozycjaListy[]): Wykaz {
  return rodzaj === 'STU-IZP' ? wykazStuIzp(m.analiza, baza, m.config) : wykazOrzeczeni(m.analiza, baza, m.config);
}

/** Zapisuje wygenerowany wykaz jako listę za okres (baza na kolejny miesiąc). */
export async function zatwierdzWykaz(w: Wykaz): Promise<void> {
  const l: ListaZapisana = {
    okres: w.okres,
    rodzaj: w.rodzaj,
    zrodlo: 'wygenerowana',
    zapisano: new Date().toISOString(),
    pozycje: w.pozycje.map((p) => ({ nazwa: p.nazwa, pesel: p.pesel, obiekt: p.obiekt, typ: p.typ })),
  };
  await db.zapisz(`lista:${w.okres}:${w.rodzaj}`, l);
}

/** Otwarte alerty blokujące wykazy (bez decyzji). */
export function blokady(m: Miesiac): number {
  return m.analiza.alerty.filter((a) => a.blokujeWykazy && !m.decyzje[a.id]).length;
}

// ======================= kontrole =======================

export function biezacyOkres(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function okresyKontroli(): Promise<string[]> {
  return (await db.wczytaj<string[]>('kontroleOkresy')) ?? [];
}

export async function wczytajKontrole(okres: string): Promise<DaneKontroli> {
  return { ...pusteDane(okres), ...((await db.wczytaj<DaneKontroli>(`kontrole:${okres}`)) ?? {}) };
}

export async function zapiszKontrole(d: DaneKontroli): Promise<void> {
  await db.zapisz(`kontrole:${d.okres}`, d);
  const o = await okresyKontroli();
  if (!o.includes(d.okres)) await db.zapisz('kontroleOkresy', [...o, d.okres].sort());
}

/** Import ERPS: wiersze dzielone na miesiące, scalane z wcześniejszymi importami bez duplikatów. */
async function importujErps(buf: ArrayBuffer, nazwa: string, hash: string): Promise<WynikImportu> {
  const p = czytajErps(buf);
  let nowych = 0;
  for (const okres of p.okresy) {
    const d = await wczytajKontrole(okres);
    if (d.importy.some((i) => i.hash === hash)) continue;
    const znane = new Set(d.wiersze.map(kluczWiersza));
    const wiersze = p.wiersze.filter((w) => w.data.startsWith(okres));
    const cfgImp = await wczytajConfig();
    for (const w of wiersze) {
      const alias = cfgImp.aliasyLokalizacji?.[klucz(w.obiekt)] ?? cfgImp.aliasyLokalizacji?.[w.obiekt.trim().toLowerCase()];
      const w2 = alias === 'biuro' ? { ...w, typ: w.typ.trim() || 'Praca w biurze' } : alias === 'prywatny' ? { ...w, typ: w.typ.trim() || 'Czas prywatny' } : w;
      const k = kluczWiersza(w2);
      if (znane.has(k)) continue;
      znane.add(k);
      d.wiersze.push(w2);
      nowych++;
    }
    const znaneT = new Set(d.trzezwosc.map((t) => `${t.obiekt}|${t.data}|${t.od}|${t.pytanie}`));
    for (const t of p.trzezwosc.filter((x) => x.data.startsWith(okres))) {
      const k = `${t.obiekt}|${t.data}|${t.od}|${t.pytanie}`;
      if (!znaneT.has(k)) { znaneT.add(k); d.trzezwosc.push(t); }
    }
    const ank = d.ankiety ?? [];
    const znaneA = new Set(ank.map((t) => `${t.obiekt}|${t.data}|${t.od}|${t.pytanie}|${t.uwagi ?? ''}`));
    for (const t of (p.ankiety ?? []).filter((x) => x.data.startsWith(okres))) {
      const k = `${t.obiekt}|${t.data}|${t.od}|${t.pytanie}|${t.uwagi ?? ''}`;
      if (!znaneA.has(k)) { znaneA.add(k); ank.push(t); }
    }
    d.ankiety = ank;
    d.importy.push({ plik: nazwa, hash, zaimportowano: new Date().toISOString(), wierszy: wiersze.length });
    await zapiszKontrole(d);
  }
  return { rodzaj: 'erps', okresy: p.okresy, nowych, wierszy: p.wiersze.length, bledow: p.bledy.length, normowych: p.wiersze.filter((w) => czyTypNormy(w.typ)).length };
}

export interface MiesiacKontroli {
  okres: string;
  dane: DaneKontroli;
  wynik: WynikKontroli;
  config: Config;
  poprzedni?: DaneKontroli;
  nieobecnosci: Nieobecnosc[];
  obecnosc: Obecnosc;
  cele: CeleMiesiaca;
  celeObiektow: CeleObiektow;
  konwoje: Konwoj[];
  rofWiersze?: RofRow[];
  rofPoprzedni?: RofRow[];
}

export async function wczytajNieobecnosci(): Promise<Nieobecnosc[]> {
  return (await db.wczytaj<Nieobecnosc[]>('nieobecnosci')) ?? [];
}

export async function zapiszNieobecnosci(l: Nieobecnosc[]): Promise<void> {
  await db.zapisz('nieobecnosci', [...l].sort((a, b) => a.od.localeCompare(b.od)));
}

export async function wczytajRofOkres(okres: string): Promise<RofRow[]> {
  return (await db.wczytaj<ImportRof>(`rof:${okres}`))?.rows ?? [];
}

export async function wczytajKonwoje(): Promise<Konwoj[]> {
  return (await db.wczytaj<Konwoj[]>('konwoje')) ?? [];
}

export async function zapiszKonwoje(l: Konwoj[]): Promise<void> {
  await db.zapisz('konwoje', [...l].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id)));
}

export async function przeliczKontroleMiesiaca(okres: string, opcje: { generator?: boolean } = {}): Promise<MiesiacKontroli> {
  const zGen = opcje.generator !== false;
  const klucz = `${okres}|${zGen ? 1 : 0}`;
  const gen = db.generacjaDanych();
  const hit = cacheKontroli.get(klucz) ?? (zGen ? undefined : cacheKontroli.get(`${okres}|1`));
  if (hit && hit.gen === gen) return hit.wynik;
  const config = await wczytajConfig();
  const dane = await wczytajKontrole(okres);
  const pop = await db.wczytaj<DaneKontroli>(`kontrole:${okresPoprzedni(okres)}`);
  const nastepny = await db.wczytaj<DaneKontroli>(`kontrole:${okresNastepny(okres)}`);
  const poprzedni = pop ? { ...pusteDane(okresPoprzedni(okres)), ...pop } : undefined;
  const nieobecnosci = await wczytajNieobecnosci();
  const ob = obecnosc(nieobecnosci, okres);
  const tryb = config.zaokraglenieNorm ?? 'dol';
  const cele = celeMiesiaca(config, ob.wsp, tryb, dane.odpuszczone ?? {});
  const celeOb = celeObiektow(ob.absencja);
  const konwoje = await wczytajKonwoje();
  const dzis = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
  const poprzednie: DaneKontroli[] = [];
  let ok = okres;
  for (let i = 0; i < 3; i++) {
    ok = okresPoprzedni(ok);
    const p = await db.wczytaj<DaneKontroli>(`kontrole:${ok}`);
    if (p) poprzednie.push({ ...pusteDane(ok), ...p });
  }
  const rofImp = await db.wczytaj<ImportRof>(`rof:${okres}`);
  const rofPop = await db.wczytaj<ImportRof>(`rof:${okresPoprzedni(okres)}`);
  const karty = await wczytajNotionObiekty();
  const wynik: MiesiacKontroli = {
    okres, dane, config, poprzedni, nieobecnosci, obecnosc: ob, cele, celeObiektow: celeOb, konwoje, rofWiersze: rofImp?.rows, rofPoprzedni: rofPop?.rows,
    wynik: przeliczKontrole(dane, config, poprzedni, nastepny ? { ...pusteDane(okresNastepny(okres)), ...nastepny } : undefined, { ...(cele.korekta ? { cele: mapaCelow(cele), celSuma: cele.celSuma } : {}), odpuszczeniaNaObiekt: celeOb.naObiekt, konwoje, dzis, poprzednie, rofWiersze: rofImp?.rows, rofPoprzedni: rofPop?.rows, karty, generator: zGen }),
  };
  cacheKontroli.set(klucz, { gen: db.generacjaDanych(), wynik });
  return wynik;
}

export function okresNastepny(okres: string): string {
  const [r, m] = okres.split('-').map(Number);
  return m === 12 ? `${r + 1}-01` : `${r}-${String(m + 1).padStart(2, '0')}`;
}

interface Migracja {
  format: 'rejon-war8-migracja';
  wersja: number;
  zrodlo: string;
  miesiace: Record<string, { reczne?: WpisReczny[]; znaczniki?: Record<string, ZnacznikMies>; notatki?: Record<string, NotatkaObiektu> }>;
}

/**
 * Przeniesienie danych z dotychczasowej bazy (Notion). Scalanie bez nadpisywania:
 * istniejący wpis / znacznik / notatka w aplikacji ma pierwszeństwo, duplikaty (to samo id) są pomijane.
 */
async function importujMigracje(j: Migracja): Promise<WynikImportu> {
  let wpisow = 0, znacznikow = 0, notatek = 0, pominieto = 0;
  for (const [okres, m] of Object.entries(j.miesiace ?? {})) {
    if (!/^\d{4}-\d{2}$/.test(okres)) throw new Error(`Zły miesiąc w pliku migracji: ${okres}`);
    const d = await wczytajKontrole(okres);
    const ids = new Set(d.reczne.map((r) => r.id));
    for (const r of m.reczne ?? []) {
      if (ids.has(r.id)) { pominieto++; continue; }
      if (!r.data?.startsWith(okres)) throw new Error(`Wpis ${r.id}: data ${r.data} spoza miesiąca ${okres}.`);
      d.reczne.push(r);
      wpisow++;
    }
    for (const [k, z] of Object.entries(m.znaczniki ?? {})) {
      if (d.znaczniki[k]) { pominieto++; continue; }
      d.znaczniki[k] = z;
      znacznikow++;
    }
    for (const [k, n] of Object.entries(m.notatki ?? {})) {
      const st = d.notatki[k] ?? {};
      const nowa = { uwagi: st.uwagi || n.uwagi, notatkaSpotkania: st.notatkaSpotkania || n.notatkaSpotkania };
      if (nowa.uwagi !== st.uwagi || nowa.notatkaSpotkania !== st.notatkaSpotkania) notatek++;
      d.notatki[k] = nowa;
    }
    await zapiszKontrole(d);
  }
  return { rodzaj: 'migracja', miesiace: Object.keys(j.miesiace ?? {}), wpisow, znacznikow, notatek, pominieto };
}

// ======================= sprawy przypięte do obiektów =======================

export async function wczytajSprawy(): Promise<Sprawa[]> {
  return powiazSprawy((await db.wczytaj<Sprawa[]>('sprawy')) ?? [], await wczytajConfig());
}

/** Zamyka pozycję (sprawa → załatwiona, logistyka → zrobione) razem z jej dublami na tym samym obiekcie. */
export async function zamknijZPowiazanymi(id: string): Promise<number> {
  const sprawy = await wczytajSprawy();
  const m = await wczytajMagazyn();
  const p = powiazane(id, sprawy, m);
  const teraz = new Date().toISOString();
  const surowe = (await db.wczytaj<Sprawa[]>('sprawy')) ?? [];
  if (p.sprawy.length) await zapiszSprawy(surowe.map((s) => (p.sprawy.includes(s.id) ? zmienStatusSprawy(s, 'zalatwiona', teraz) : s)));
  if (p.logistyka.length) {
    const ms = { ...pustyMagazyn(), ...((await db.wczytaj<Magazyn>('magazyn')) ?? {}) };
    await zapiszMagazyn({ ...ms, logistyka: ms.logistyka.map((l) => (p.logistyka.includes(l.id) ? zmienStatusLog(l, 'zrobione', teraz) : l)) });
  }
  return p.sprawy.length + p.logistyka.length;
}

export async function zapiszSprawy(s: Sprawa[]): Promise<void> {
  await db.zapisz('sprawy', s);
}

/** Dodanie albo podmiana jednej sprawy (po id). */
export async function zapiszSprawe(s: Sprawa): Promise<Sprawa[]> {
  const lista = await wczytajSprawy();
  const i = lista.findIndex((x) => x.id === s.id);
  if (i >= 0) lista[i] = s; else lista.push(s);
  await zapiszSprawy(lista);
  return lista;
}

export async function usunSprawe(id: string): Promise<Sprawa[]> {
  const lista = (await wczytajSprawy()).filter((x) => x.id !== id);
  await zapiszSprawy(lista);
  return lista;
}
