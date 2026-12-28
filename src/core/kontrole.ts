// Kontrole kierownika: licznik norm miesięcznych, checklista obiektów (alkomat, spotkanie, pilot, szkolenie),
// plan tygodnia i czas na obiektach. Źródła: raport ERPS (automatycznie) + oznaczenia ręczne w aplikacji.
// Zasada: żadnego zgadywania. Wpis, którego nie da się jednoznacznie zakwalifikować, trafia do decyzji, nie do licznika.
import type { AliasErps, Config, KategoriaObiektu, ObiektConfig, Poziom } from './types';
import { naMinuty, type ErpsTrzezwosc, type ErpsWiersz } from './erps';
import { bezOgonkow, klucz } from './text';
import { DK } from './etykiety';

// ======================= słowniki =======================

export type NormaId = 'rotacja' | 'obserwacja' | 'prowokacja' | 'popoWlasna' | 'nocWlasna' | 'nocDrugi' | 'drugaZmiana' | 'popoDrugi' | 'obecnosc' | 'inna';

export interface DefinicjaNormy {
  id: NormaId;
  nazwa: string;
  cel: number; // domyślny cel miesięczny
  opis: string;
  jednostka: 'dzien' | 'obiektDzien'; // jak liczymy: jedna data (noc/wieczór) albo obiekt + data
  notion: string; // nazwa rodzaju jak w dotychczasowym Notion
  pozaNorma?: boolean; // domyślnie cel 0: wpis rejestrowany, nie wchodzi do licznika (chyba że w konfiguracji ustawisz cel)
}

export const NORMY: DefinicjaNormy[] = [
  { id: 'rotacja', nazwa: 'Rotacja (zmiana pary)', cel: 2, opis: 'Kontrola przy zmianie pary', jednostka: 'obiektDzien', notion: 'Kontrola rotacji' },
  { id: 'obserwacja', nazwa: 'Obserwacja', cel: 1, opis: 'Min. 30 min', jednostka: 'obiektDzien', notion: 'Obserwacja (30+ min)' },
  { id: 'prowokacja', nazwa: 'Prowokacja', cel: 2, opis: 'Na obiektach innych kierowników', jednostka: 'obiektDzien', notion: 'Prowokacja' },
  { id: 'popoWlasna', nazwa: 'Popołudniówka własna', cel: 1, opis: '17:00–21:59, moje obiekty', jednostka: 'dzien', notion: 'Popołudniówka (17:00-21:59)' },
  { id: 'nocWlasna', nazwa: 'Nocna własna', cel: 1, opis: '22:00–05:59, moje obiekty', jednostka: 'dzien', notion: 'Kontrola nocna (22:00-05:59)' },
  { id: 'nocDrugi', get nazwa() { return `Noc u ${DK()}`; }, cel: 1, get opis() { return `Noc na obiektach: ${DK()}`; }, jednostka: 'dzien', get notion() { return `Noc na obiektach ${DK()}`; } },
  { id: 'drugaZmiana', nazwa: 'Druga zmiana', cel: 1, opis: 'Brak typu w ERPS – oznaczenie ręczne', jednostka: 'dzien', notion: 'Druga zmiana' },
  { id: 'popoDrugi', get nazwa() { return `Popołudniówka u ${DK()}`; }, cel: 0, get opis() { return `17:00–21:59, obiekty: ${DK()}`; }, jednostka: 'dzien', get notion() { return `Popołudniówka - obiekty ${DK()}`; }, pozaNorma: true },
  { id: 'obecnosc', nazwa: 'Obecność na obiekcie', cel: 0, opis: 'Rejestr obecności (bez normy)', jednostka: 'dzien', notion: 'Obecność', pozaNorma: true },
  { id: 'inna', nazwa: 'Inna czynność', cel: 0, opis: 'Wpis do rejestru, bez normy', jednostka: 'obiektDzien', notion: 'Inne', pozaNorma: true },
];
export const NORMA = Object.fromEntries(NORMY.map((n) => [n.id, n])) as Record<NormaId, DefinicjaNormy>;

export type PozycjaMies = 'alkomat' | 'spotkanie' | 'pilot' | 'szkolenie';
export const POZYCJE: { id: PozycjaMies; nazwa: string; skrot: string; erps?: string }[] = [
  { id: 'alkomat', nazwa: 'Badanie alkomatem', skrot: 'Alk' },
  { id: 'spotkanie', nazwa: 'Spotkanie z klientem', skrot: 'Spot', erps: 'spotkanie z klientem' },
  { id: 'pilot', nazwa: 'Test pilota (napadowy)', skrot: 'Pilot', erps: 'test systemu napadowego' },
  { id: 'szkolenie', nazwa: 'Szkolenie', skrot: 'Szk', erps: 'szkolenie' },
];

/** Typy ERPS istotne dla norm (po kluczu bez ogonków). */
const TYP_NORMY: Record<string, 'rotacja' | 'obserwacja' | 'prowokacja' | 'popo' | 'noc'> = {
  'kontrola rotacji': 'rotacja',
  obserwacja: 'obserwacja',
  prowokacja: 'prowokacja',
  'kontrola popoludniowa': 'popo',
  'kontrola nocna': 'noc',
};

/** Czy typ wpisu ERPS sam liczy się do normy (Kontrola rotacji / popołudniowa / nocna, Obserwacja, Prowokacja). */
export function czyTypNormy(typ: string): boolean {
  return !!TYP_NORMY[klucz(typ)];
}

export function celNormy(cfg: Config, id: NormaId): number {
  const v = cfg.normy?.[id];
  return typeof v === 'number' && v >= 0 ? v : NORMA[id].cel;
}

// ======================= dane zapisywane =======================

export interface ImportErps {
  plik: string;
  hash: string;
  zaimportowano: string;
  wierszy: number;
}

export interface WpisReczny {
  id: string;
  norma: NormaId;
  data: string; // RRRR-MM-DD (dla nocy: data rozpoczęcia nocy)
  od?: string;
  do?: string;
  idRof?: number; // mój obiekt / obiekt drugiego kierownika
  obiektTekst?: string; // obiekt spoza list (np. prowokacja)
  uwagi: string;
  utworzono: string;
}

export interface ZnacznikMies {
  stan: 'zrobione' | 'nie_dotyczy' | 'nie_wykonano'; // nie_wykonano = korekta wpisu z ERPS (wymaga uwag)
  data?: string;
  uwagi?: string;
  utworzono: string;
}

export interface DecyzjaKontroli {
  status: 'zalicz' | 'odrzuc' | 'para'; // para: popołudniówka / nocka mieszana – zalicza własną i u drugiego kierownika
  komentarz: string;
  data: string;
}

export interface DaneKontroli {
  okres: string;
  importy: ImportErps[];
  wiersze: ErpsWiersz[]; // scalone ze wszystkich importów, bez duplikatów
  trzezwosc: ErpsTrzezwosc[];
  reczne: WpisReczny[];
  znaczniki: Record<string, ZnacznikMies>; // `${idRof}:${pozycja}`
  decyzje: Record<string, DecyzjaKontroli>;
  notatki: Record<string, NotatkaObiektu>; // idRof → notatki arkusza miesięcznego
  odpuszczone?: Partial<Record<NormaId, number>> | NormaId[]; // kontrole normowe odpuszczone z powodu urlopu / L4 (NormaId → ile)
  odpuszczoneObiekty?: number[]; // obiekty (idRof) odpuszczone w tym miesiącu z powodu urlopu / L4
}

export interface NotatkaObiektu {
  uwagi?: string;
  notatkaSpotkania?: string;
}

export function pusteDane(okres: string): DaneKontroli {
  return { okres, importy: [], wiersze: [], trzezwosc: [], reczne: [], znaczniki: {}, decyzje: {}, notatki: {} };
}

// ======================= przypisanie obiektów ERPS =======================

export interface Przypisanie {
  kat?: KategoriaObiektu;
  idRof?: number;
  pewnosc: 'reczne' | 'auto' | 'propozycja' | 'brak';
  powod: string;
}

function tokeny(s: string): string[] {
  return bezOgonkow(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((t) => t && t !== 'ul');
}

const STOP = new Set(['warszawa', 'nowy', 'nowym', 'dwor', 'dworze', 'mazowiecki', 'mazowieckim', 'polska', 'poland', 'wspolnota', 'mieszkaniowa', 'bank', 'spoldzielczy', 'sklep', 'market', 'centrum', 'biuro', 'obiekt', 'obiekty', 'parking']);

/** Słowa znaczące do porównań nazw; `pomin` – dodatkowe słowa z konfiguracji (np. nazwa sieci występująca w wielu obiektach). */
function znaczace(s: string, pomin: string[] = []): Set<string> {
  const p = new Set(pomin.map((x) => bezOgonkow(x).toLowerCase()));
  return new Set(tokeny(s).filter((t) => t.length >= 4 && !STOP.has(t) && !p.has(t) && !/^\d+[a-z]?$/.test(t)));
}

/** Obiekt nadrzędny dla nazwy ROF dzielonej przez kilka Id Rof (harmonogram łączony). */
function wybierzObiekt(kandydaci: ObiektConfig[]): ObiektConfig {
  return kandydaci.find((o) => o.kontroleMiesieczne) ?? kandydaci.find((o) => o.nazwaNotion) ?? kandydaci[0];
}

export function kluczAliasu(nazwaErps: string): string {
  return klucz(nazwaErps);
}

/**
 * Dopasowanie nazwy z ERPS:
 * 1) alias zatwierdzony ręcznie,
 * 2) ten sam zestaw słów co nazwa z ROF (ERPS = ROF w innej kolejności: nazwa, ulica, miasto) → pewne,
 * 3) wspólne znaczące słowo z nazwą/adresem obiektu drugiego kierownika → propozycja do zatwierdzenia,
 * 4) brak.
 */
export function przypiszObiekt(nazwaErps: string, cfg: Config): Przypisanie {
  const a: AliasErps | undefined = cfg.aliasyErps?.[kluczAliasu(nazwaErps)];
  if (a) return { kat: a.kat, idRof: a.idRof, pewnosc: 'reczne', powod: 'zatwierdzone ręcznie' };
  const t = tokeny(nazwaErps).sort().join(' ');
  if (t) {
    const pasujace = cfg.obiekty.filter((o) => o.nazwaRof && tokeny(o.nazwaRof).sort().join(' ') === t);
    if (pasujace.length) {
      const o = wybierzObiekt(pasujace);
      const kat: KategoriaObiektu = o.status === 'nie_moj' ? 'obcy' : 'moj';
      return { kat, idRof: o.idRof, pewnosc: 'auto', powod: 'nazwa zgodna z ROF' };
    }
  }
  const z = znaczace(nazwaErps, cfg.slowaPomijane);
  if (z.size) {
    const trafione = (cfg.obiektyDrugi ?? []).filter((k) => [...znaczace(`${k.nazwa} ${k.adres ?? ''}`, cfg.slowaPomijane)].some((w) => z.has(w)));
    if (trafione.length) {
      return { kat: 'drugi', idRof: trafione.length === 1 ? trafione[0].idRof : undefined, pewnosc: 'propozycja', powod: `podobne do: ${trafione.map((k) => k.nazwa).join(' / ')}` };
    }
  }
  return { pewnosc: 'brak', powod: 'nieznany obiekt' };
}

// ======================= klasyfikacja =======================

export interface Zaliczenie {
  id: string;
  norma: NormaId;
  data: string; // data rozliczenia (dla nocy: data rozpoczęcia nocy)
  od?: string;
  do?: string;
  minuty?: number;
  obiekt: string; // etykieta do wyświetlenia
  idRof?: number;
  zrodlo: 'erps' | 'reczne';
  status: 'zaliczone' | 'do_decyzji' | 'odrzucone';
  powod?: string;
  wpisId?: string; // dla ręcznych
  rowniezErps?: boolean; // wpis ręczny opisujący tę samą kontrolę co wpis z ERPS (liczony raz)
  para?: boolean; // można zaliczyć jako parę (mieszana)
}

export interface AlertKontroli {
  id: string;
  kod: string;
  poziom: Poziom;
  opis: string;
  decyzja?: DecyzjaKontroli;
  nazwaErps?: string; // gdy alert dotyczy przypisania obiektu
  para?: boolean;
  propozycja?: Przypisanie;
}

export type StanPozycji = 'zrobione' | 'poprzedni' | 'brak' | 'nie_dotyczy';

export interface PozycjaObiektu {
  pozycja: PozycjaMies;
  stan: StanPozycji;
  daty: string[];
  zrodlo?: 'erps' | 'reczne' | 'poprzedni miesiąc';
  korekta?: string; // uwagi korekty, gdy wpis ERPS oznaczono jako niewykonany
}

export interface ObiektKontroli {
  idRof: number;
  nazwa: string;
  trasa: string;
  cykl: 'miesieczny' | 'dwumiesieczny';
  pozycje: PozycjaObiektu[];
  brakuje: number; // po odliczeniu odpuszczeń z urlopu / L4
  brakujeBazowo: number; // pozycje „brak” przed odliczeniem
  odpuszczone: number; // ile braków pokrywa urlop / L4 (min(limit, brakujeBazowo))
  status: 'Do zrobienia' | 'W trakcie' | 'Zrobione';
  ostatniaWizyta?: string;
  notatki: NotatkaObiektu;
  trzezwosc: string[]; // daty z ankiety ERPS: pytanie o trzeźwość = TAK (tylko podpowiedź – alkomat oznacza się ręcznie)
}

export interface StanNormy {
  norma: DefinicjaNormy;
  cel: number;
  celBazowy: number; // przed odliczeniem nieobecności
  wykonano: number;
  brakuje: number;
  pozycje: Zaliczenie[];
}

export interface CzasDnia {
  data: string;
  pierwsze: string;
  ostatnie: string;
  minutyNaObiektach: number; // bez biura
  minutyBiuro: number;
  rozpietosc: number;
  wizyt: number;
}

export interface WynikKontroli {
  okres: string;
  normy: StanNormy[];
  obiekty: ObiektKontroli[];
  alerty: AlertKontroli[];
  czas: CzasDnia[];
  nieprzypisane: { nazwa: string; wierszy: number; istotne: boolean; propozycja: Przypisanie }[];
  podsumowanie: { normyWykonane: number; normyCel: number; pozycjeBrak: number; pozycjeRazem: number };
}

const WIECZOR = [17 * 60, 22 * 60] as const; // 17:00–21:59
const NOC_OD = 22 * 60, NOC_DO = 6 * 60; // 22:00–05:59

function przedzial(od: string, doG: string): [number, number] {
  const a = naMinuty(od);
  let b = naMinuty(doG);
  if (b < a) b += 24 * 60;
  if (b === a) b = a + 1;
  return [a, b];
}

function nachodzi([a, b]: [number, number], [c, d]: [number, number]): boolean {
  return a < d && c < b;
}

export function wOknieWieczornym(od: string, doG: string): boolean {
  const p = przedzial(od, doG);
  return nachodzi(p, [WIECZOR[0], WIECZOR[1]]);
}

export function wOknieNocnym(od: string, doG: string): boolean {
  const p = przedzial(od, doG);
  return nachodzi(p, [NOC_OD, 24 * 60 + NOC_DO]) || nachodzi(p, [0, NOC_DO]);
}

/** Doba rozliczeniowa 7:00–7:00: wizyta przed 7:00 liczy się na poprzedni dzień (jak dotąd w Notion). */
export const GODZINA_DOBY = 7 * 60;
export function dataRozliczenia(data: string, od: string): string {
  if (naMinuty(od) >= GODZINA_DOBY) return data;
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function nazwaObiektuCfg(cfg: Config, idRof?: number): string | undefined {
  if (idRof === undefined) return undefined;
  const o = cfg.obiekty.find((x) => x.idRof === idRof);
  if (o) return o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(idRof);
  const k = (cfg.obiektyDrugi ?? []).find((x) => x.idRof === idRof);
  return k ? `${k.nazwa} (${DK()})` : String(idRof);
}

function fmtData(d: string): string {
  return `${d.slice(8, 10)}.${d.slice(5, 7)}`;
}

export interface OpcjePrzeliczenia {
  cele?: Partial<Record<NormaId, number>>; // cele po odliczeniu nieobecności
  celSuma?: number; // suma celów (pula norm o bazie 1 liczona łącznie)
  odpuszczeniaNaObiekt?: number; // urlop / L4: ile kontroli obiektu można odpuścić na każdym obiekcie
}

export function przelicz(dane: DaneKontroli, cfg: Config, poprzedni?: DaneKontroli, nastepny?: DaneKontroli, opcje: OpcjePrzeliczenia = {}): WynikKontroli {
  const alerty: AlertKontroli[] = [];
  const zaliczenia: Zaliczenie[] = [];
  const przypisania = new Map<string, Przypisanie>();
  const przyp = (n: string) => {
    let p = przypisania.get(n);
    if (!p) { p = przypiszObiekt(n, cfg); przypisania.set(n, p); }
    return p;
  };
  const etykieta = (w: ErpsWiersz, p: Przypisanie) => nazwaObiektuCfg(cfg, p.pewnosc !== 'propozycja' ? p.idRof : undefined) ?? w.obiekt;

  const decyzja = (z: Zaliczenie) => {
    const d = dane.decyzje[z.id];
    if (z.status === 'do_decyzji' && d) z.status = d.status === 'odrzuc' ? 'odrzucone' : 'zaliczone';
    return z;
  };

  // --- wiersze ERPS → normy (z wierszami 1. dnia następnego miesiąca sprzed 7:00 – należą do tego miesiąca)
  const pierwszyNast = nastepny ? `${nastepny.okres}-01` : '';
  const wierszeNorm = [...dane.wiersze, ...(nastepny?.wiersze ?? []).filter((w) => w.data === pierwszyNast && naMinuty(w.od) < GODZINA_DOBY)];
  // wpisy z typem popołudniowej / nocnej, ale poza oknem godzin: jedna pozycja do decyzji na dzień (nie po jednej na obiekt)
  const pozaOknem = new Map<string, { norma: NormaId; data: string; okno: string; typ: string; w: ErpsWiersz[]; obiekty: string[]; idRof?: number; drugi: boolean; wlasny: boolean }>();
  const dodajPozaOknem = (norma: NormaId, w: ErpsWiersz, obiekt: string, okno: string, typ: string, idRof?: number) => {
    const data = dataRozliczenia(w.data, w.od);
    const noc = norma === 'nocWlasna' || norma === 'nocDrugi';
    const k = `${noc ? 'noc' : 'popo'}|${data}`;
    const g = pozaOknem.get(k) ?? { norma: noc ? 'nocWlasna' : 'popoWlasna', data, okno, typ, w: [], obiekty: [], idRof, drugi: false, wlasny: false };
    if (norma === 'popoDrugi' || norma === 'nocDrugi') g.drugi = true; else g.wlasny = true;
    g.w.push(w);
    if (!g.obiekty.includes(obiekt)) g.obiekty.push(obiekt);
    pozaOknem.set(k, g);
  };
  for (const w of wierszeNorm) {
    const rodzaj = TYP_NORMY[klucz(w.typ)];
    if (!rodzaj) continue;
    const p = przyp(w.obiekt);
    const pewne = p.pewnosc === 'reczne' || p.pewnosc === 'auto';
    const kat = pewne ? p.kat : undefined;
    const baza = { data: dataRozliczenia(w.data, w.od), od: w.od, do: w.do, minuty: w.minuty, obiekt: etykieta(w, p), idRof: pewne ? p.idRof : undefined, zrodlo: 'erps' as const };
    const id = (n: string) => `ERPS:${n}:${klucz(w.obiekt)}:${w.data}:${w.od}`; // id na dacie z ERPS: decyzje przetrwają zmianę reguł
    const nieprzyp = !pewne ? `obiekt „${w.obiekt}” nie jest przypisany (${p.powod})` : undefined;

    if (rodzaj === 'rotacja') {
      zaliczenia.push(decyzja({ ...baza, id: id('rotacja'), norma: 'rotacja', status: 'zaliczone' }));
    } else if (rodzaj === 'obserwacja') {
      const krotka = w.minuty < 30;
      zaliczenia.push(decyzja({ ...baza, id: id('obserwacja'), norma: 'obserwacja', status: krotka ? 'do_decyzji' : 'zaliczone', powod: krotka ? `trwała ${w.minuty} min (norma: min. 30 min)` : undefined }));
    } else if (rodzaj === 'prowokacja') {
      const status = kat === 'obcy' || kat === 'drugi' ? 'zaliczone' : 'do_decyzji';
      const powod = kat === 'moj' ? 'prowokacja na moim obiekcie (norma: obiekty innych kierowników)' : kat === 'inne' ? 'obiekt oznaczony jako czynność nieobiektowa' : nieprzyp;
      zaliczenia.push(decyzja({ ...baza, id: id('prowokacja'), norma: 'prowokacja', status, powod }));
    } else if (rodzaj === 'popo') {
      const okno = wOknieWieczornym(w.od, w.do);
      const ok = kat === 'moj' && okno;
      if (!okno) { dodajPozaOknem(kat === 'drugi' || (!pewne && p.kat === 'drugi') ? 'popoDrugi' : 'popoWlasna', w, baza.obiekt, '17:00–21:59', 'popołudniowa', baza.idRof); continue; }
      if (kat === 'drugi' || (!pewne && p.kat === 'drugi')) {
        const okK = pewne && okno;
        const powodK = !okno ? `godziny ${w.od}–${w.do} poza oknem 17:00–21:59` : !pewne ? `propozycja: obiekt ${DK()}? (${p.powod}) – zatwierdź przypisanie` : undefined;
        zaliczenia.push(decyzja({ ...baza, id: id('popoK'), norma: 'popoDrugi', status: okK ? 'zaliczone' : 'do_decyzji', powod: powodK }));
        continue;
      }
      const powod = !okno ? `godziny ${w.od}–${w.do} poza oknem 17:00–21:59` : kat !== 'moj' ? nieprzyp ?? 'obiekt nie jest mój' : undefined;
      zaliczenia.push(decyzja({ ...baza, id: id('popo'), norma: 'popoWlasna', status: ok ? 'zaliczone' : 'do_decyzji', powod }));
    } else if (rodzaj === 'noc') {
      const okno = wOknieNocnym(w.od, w.do);
      if (!okno) { dodajPozaOknem(kat === 'drugi' || (!pewne && p.kat === 'drugi') ? 'nocDrugi' : 'nocWlasna', w, baza.obiekt, '22:00–05:59', 'nocna', baza.idRof); continue; }
      if (kat === 'drugi' || (!pewne && p.kat === 'drugi')) {
        const ok = pewne && okno;
        const powod = !okno ? `godziny ${w.od}–${w.do} poza oknem 22:00–05:59` : !pewne ? `propozycja: obiekt ${DK()}? (${p.powod}) – zatwierdź przypisanie` : undefined;
        zaliczenia.push(decyzja({ ...baza, id: id('nocK'), norma: 'nocDrugi', status: ok ? 'zaliczone' : 'do_decyzji', powod }));
      } else {
        const ok = kat === 'moj' && okno;
        const powod = !okno ? `godziny ${w.od}–${w.do} poza oknem 22:00–05:59` : kat !== 'moj' ? nieprzyp ?? `obiekt nie jest mój ani ${DK()}` : undefined;
        zaliczenia.push(decyzja({ ...baza, id: id('noc'), norma: 'nocWlasna', status: ok ? 'zaliczone' : 'do_decyzji', powod }));
      }
    }
  }

  for (const g of pozaOknem.values()) {
    const noc = g.norma === 'nocWlasna';
    const wl: NormaId = noc ? 'nocWlasna' : 'popoWlasna';
    const dr: NormaId = noc ? 'nocDrugi' : 'popoDrugi';
    const norma = g.wlasny || !g.drugi ? wl : dr;
    const idG = `ERPS:poza-${noc ? 'noc' : 'popo'}:${g.data}`;
    const dec = dane.decyzje[idG];
    const od = g.w.map((x) => x.od).sort()[0];
    const doG = g.w.map((x) => x.do).sort().at(-1)!;
    const sw = swieta(+g.data.slice(0, 4)).get(g.data);
    const dzienTyg = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'][new Date(`${g.data}T12:00:00`).getDay()];
    const obiekty = g.obiekty.length > 3 ? `${g.obiekty.slice(0, 3).join(', ')} +${g.obiekty.length - 3}` : g.obiekty.join(', ');
    const baza = { data: g.data, od, do: doG, minuty: g.w.reduce((a, x) => a + x.minuty, 0), obiekt: obiekty, idRof: g.obiekty.length === 1 ? g.idRof : undefined, zrodlo: 'erps' as const };
    if (dec?.status === 'para') {
      // popołudniówka / nocka mieszana: liczy się jako para – własna + u drugiego kierownika
      zaliczenia.push({ ...baza, id: idG, norma: wl, status: 'zaliczone', powod: `mieszana (para)${dec.komentarz ? ` – ${dec.komentarz}` : ''}` });
      zaliczenia.push({ ...baza, id: `${idG}:para`, norma: dr, status: 'zaliczone', powod: 'mieszana (para)' });
      continue;
    }
    if (!dec && zaliczenia.some((z) => z.norma === norma && z.data === g.data && z.status === 'zaliczone')) continue; // dzień i tak zaliczony
    zaliczenia.push(decyzja({
      ...baza, id: idG, norma, status: 'do_decyzji', para: true,
      powod: `${g.w.length === 1 ? 'wpis' : `${g.w.length} wpisów`} z typem „Kontrola ${g.typ}” w godz. ${od}–${doG}, poza oknem ${g.okno} (${dzienTyg}${sw ? `, ${sw}` : ''})${g.drugi && g.wlasny ? ' – obiekty własne i drugiego kierownika' : ''}. Mieszana → „Zalicz jako parę”`,
    }));
  }

  // --- kandydaci: wizyty w oknie popołudniowym / nocnym na moich obiektach i obiektach DK, ale bez typu normy w ERPS.
  // Nigdy nie zaliczane automatycznie (zero zgadywania) - trafiają do decyzji z jawnym powodem.
  const wizyty = new Map<string, ErpsWiersz[]>();
  for (const w of wierszeNorm) {
    const k = `${klucz(w.obiekt)}|${w.data}|${w.od}`;
    const l = wizyty.get(k);
    if (l) l.push(w); else wizyty.set(k, [w]);
  }
  for (const grupa of wizyty.values()) {
    if (grupa.some((w) => TYP_NORMY[klucz(w.typ)])) continue;
    const w = grupa[0];
    if (czyBiuro(w)) continue;
    const p = przyp(w.obiekt);
    if (!(p.pewnosc === 'reczne' || p.pewnosc === 'auto') || (p.kat !== 'moj' && p.kat !== 'drugi')) continue;
    // kandydat tylko, gdy wizyta ZACZYNA się w oknie (samo zahaczenie o 17:00 to zwykle koniec dziennej kontroli)
    const start = naMinuty(w.od);
    const noc = start >= 22 * 60 || start < 6 * 60;
    const popo = !noc && start >= 17 * 60;
    if (!noc && !popo) continue;
    const norma: NormaId = noc ? (p.kat === 'drugi' ? 'nocDrugi' : 'nocWlasna') : p.kat === 'drugi' ? 'popoDrugi' : 'popoWlasna';
    const dzien = dataRozliczenia(w.data, w.od);
    if (zaliczenia.some((z) => z.norma === norma && z.data === dzien && (z.status === 'zaliczone' || z.id.startsWith('ERPS:kand-')))) continue; // dzień już zaliczony albo ma kandydata
    const typy = [...new Set(grupa.map((x) => x.typ).filter(Boolean))].join(', ');
    zaliczenia.push(decyzja({
      id: `ERPS:kand-${norma}:${klucz(w.obiekt)}:${w.data}:${w.od}`, norma, data: dataRozliczenia(w.data, w.od), od: w.od, do: w.do, minuty: w.minuty,
      obiekt: etykieta(w, p), idRof: p.idRof, zrodlo: 'erps', status: 'do_decyzji',
      powod: `wizyta ${w.od}–${w.do} w oknie ${noc ? 'nocnym' : 'popołudniowym'}, ale w ERPS bez typu „Kontrola ${noc ? 'nocna' : 'popołudniowa'}” (typy: ${typy || 'brak'}) – zalicz, jeśli to była ta kontrola`,
    }));
  }

  // --- wpisy ręczne
  for (const r of dane.reczne) {
    zaliczenia.push({ id: `R:${r.id}`, wpisId: r.id, norma: r.norma, data: r.data, od: r.od, do: r.do, obiekt: nazwaObiektuCfg(cfg, r.idRof) ?? (r.obiektTekst || '—'), idRof: r.idRof, zrodlo: 'reczne', status: 'zaliczone', powod: r.uwagi || undefined });
  }

  // tylko wpisy rozliczane w tym miesiącu (doba 7:00–7:00 przesuwa 1. dzień sprzed 7:00 na poprzedni miesiąc)
  const wMiesiacu = zaliczenia.filter((z) => z.data.startsWith(dane.okres));
  zaliczenia.length = 0;
  zaliczenia.push(...wMiesiacu);

  // --- alerty dla pozycji do decyzji
  for (const z of zaliczenia) {
    if (z.status === 'zaliczone' && !dane.decyzje[z.id]) continue;
    alerty.push({ id: z.id, kod: `NORMA_${z.norma.toUpperCase()}`, poziom: z.status === 'do_decyzji' ? 'ostrzezenie' : 'info', opis: `${NORMA[z.norma].nazwa} ${fmtData(z.data)} ${z.od ?? ''} – ${z.obiekt}: ${z.powod ?? ''}`.trim(), decyzja: dane.decyzje[z.id], para: z.para });
  }

  // --- normy: liczenie unikalne
  const normy: StanNormy[] = NORMY.map((n) => {
    const poz = zaliczenia.filter((z) => z.norma === n.id && z.status !== 'odrzucone').sort((a, b) => (a.data + (a.od ?? '')).localeCompare(b.data + (b.od ?? '')));
    const kl = (z: Zaliczenie) => (n.jednostka === 'dzien' ? z.data : `${z.idRof ?? klucz(z.obiekt)}|${z.data}`);
    const zErps = new Set(poz.filter((z) => z.zrodlo === 'erps' && z.status === 'zaliczone').map(kl));
    for (const z of poz) if (z.zrodlo === 'reczne' && zErps.has(kl(z))) z.rowniezErps = true;
    const klucze = new Set(poz.filter((z) => z.status === 'zaliczone').map(kl));
    const celBazowy = celNormy(cfg, n.id);
    const cel = opcje.cele?.[n.id] ?? celBazowy;
    return { norma: n, cel, celBazowy, wykonano: klucze.size, brakuje: Math.max(0, cel - klucze.size), pozycje: poz };
  });

  // --- checklista obiektów
  const obiekty = checklista(dane, cfg, poprzedni, przyp, opcje.odpuszczeniaNaObiekt ?? 0);

  // --- nieprzypisane nazwy obiektów
  const istotneTypy = new Set([...Object.keys(TYP_NORMY), ...POZYCJE.filter((p) => p.erps).map((p) => p.erps!)]);
  const licz = new Map<string, { wierszy: number; istotne: boolean }>();
  for (const w of dane.wiersze) {
    const p = przyp(w.obiekt);
    if (p.pewnosc === 'auto' || p.pewnosc === 'reczne') continue;
    const e = licz.get(w.obiekt) ?? { wierszy: 0, istotne: false };
    e.wierszy++;
    if (istotneTypy.has(klucz(w.typ))) e.istotne = true;
    licz.set(w.obiekt, e);
  }
  const nieprzypisane = [...licz.entries()].map(([nazwa, e]) => ({ nazwa, ...e, propozycja: przyp(nazwa) })).sort((a, b) => Number(b.istotne) - Number(a.istotne) || a.nazwa.localeCompare(b.nazwa));
  for (const n of nieprzypisane.filter((x) => x.istotne)) {
    alerty.push({ id: `PRZYPISZ:${kluczAliasu(n.nazwa)}`, kod: 'OBIEKT_ERPS_NIEPRZYPISANY', poziom: 'ostrzezenie', opis: `Obiekt z ERPS „${n.nazwa}” (${n.wierszy} wpisów) – ${n.propozycja.pewnosc === 'propozycja' ? `propozycja: ${DK()}, ${n.propozycja.powod}` : 'brak dopasowania'}. Wskaż: mój / ${DK()} / obcy / inne.`, nazwaErps: n.nazwa, propozycja: n.propozycja });
  }

  // --- inspektor
  const insp = [...new Set(dane.wiersze.map((w) => w.inspektor).filter(Boolean))];
  if (insp.length > 1) alerty.push({ id: `ERPS_WIELU_INSPEKTOROW:${dane.okres}`, kod: 'ERPS_WIELU_INSPEKTOROW', poziom: 'krytyczny', opis: `Raport ERPS zawiera wpisy kilku inspektorów: ${insp.join(', ')}. Sprawdź, czy to właściwy plik.` });

  const czas = czasPracy(dane.wiersze);
  const normyCel = opcje.celSuma ?? normy.reduce((s, n) => s + n.cel, 0); // pozaNorma ma cel 0, chyba że ustawiono inaczej
  const normyWykonane = Math.min(normyCel, normy.reduce((s, n) => s + Math.min(n.cel, n.wykonano), 0));
  const pozycjeRazem = obiekty.reduce((s, o) => s + o.pozycje.filter((p) => p.stan !== 'nie_dotyczy').length, 0);
  const pozycjeBrak = obiekty.reduce((s, o) => s + o.brakuje, 0);
  return { okres: dane.okres, normy, obiekty, alerty, czas, nieprzypisane, podsumowanie: { normyWykonane, normyCel, pozycjeBrak, pozycjeRazem } };
}

function checklista(dane: DaneKontroli, cfg: Config, poprzedni: DaneKontroli | undefined, przyp: (n: string) => Przypisanie, odpuszczenia = 0): ObiektKontroli[] {
  const zErps = (d: DaneKontroli | undefined) => {
    const m = new Map<string, Set<string>>(); // `${idRof}:${pozycja}` → daty
    const wizyty = new Map<number, string>();
    if (!d) return { m, wizyty };
    for (const w of d.wiersze) {
      const p = przyp(w.obiekt);
      if (!(p.pewnosc === 'auto' || p.pewnosc === 'reczne') || p.kat !== 'moj' || p.idRof === undefined) continue;
      if ((wizyty.get(p.idRof) ?? '') < w.data) wizyty.set(p.idRof, w.data);
      const poz = POZYCJE.find((x) => x.erps && x.erps === klucz(w.typ));
      if (poz) {
        const k = `${p.idRof}:${poz.id}`;
        if (!m.has(k)) m.set(k, new Set());
        m.get(k)!.add(w.data);
      }
    }
    return { m, wizyty };
  };
  const teraz = zErps(dane);
  const wczesniej = zErps(poprzedni);
  const trzezwosc = new Map<number, Set<string>>();
  for (const t of dane.trzezwosc ?? []) {
    const p = przyp(t.obiekt);
    if (!(p.pewnosc === 'auto' || p.pewnosc === 'reczne') || p.kat !== 'moj' || p.idRof === undefined || !/^tak/i.test(t.odpowiedz) || !t.data.startsWith(dane.okres)) continue;
    if (!trzezwosc.has(p.idRof)) trzezwosc.set(p.idRof, new Set());
    trzezwosc.get(p.idRof)!.add(t.data);
  }

  return cfg.obiekty
    .filter((o) => o.kontroleMiesieczne && o.status !== 'nieaktywny')
    .map((o) => {
      const cykl = o.cykl ?? 'miesieczny';
      const pozycje: PozycjaObiektu[] = POZYCJE.map(({ id }) => {
        const zn = dane.znaczniki[`${o.idRof}:${id}`];
        if (zn?.stan === 'nie_dotyczy') return { pozycja: id, stan: 'nie_dotyczy', daty: [] };
        if (zn?.stan === 'nie_wykonano') return { pozycja: id, stan: 'brak', daty: [], korekta: zn.uwagi ?? 'korekta ERPS' };
        const daty = new Set<string>(teraz.m.get(`${o.idRof}:${id}`) ?? []);
        let zrodlo: PozycjaObiektu['zrodlo'] = daty.size ? 'erps' : undefined;
        if (zn?.stan === 'zrobione') { if (zn.data) daty.add(zn.data); zrodlo = zrodlo ?? 'reczne'; }
        if (daty.size || zn?.stan === 'zrobione') return { pozycja: id, stan: 'zrobione', daty: [...daty].sort(), zrodlo };
        if (cykl === 'dwumiesieczny') {
          const zp = poprzedni?.znaczniki[`${o.idRof}:${id}`];
          const dp = new Set<string>(wczesniej.m.get(`${o.idRof}:${id}`) ?? []);
          if (zp?.stan !== 'nie_wykonano' && (zp?.stan === 'zrobione' || zp?.stan === 'nie_dotyczy' || dp.size)) {
            if (zp?.data) dp.add(zp.data);
            return { pozycja: id, stan: 'poprzedni', daty: [...dp].sort(), zrodlo: 'poprzedni miesiąc' };
          }
        }
        return { pozycja: id, stan: 'brak', daty: [] };
      });
      return {
        idRof: o.idRof,
        nazwa: o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof),
        trasa: o.trasa || 'Osobno',
        cykl,
        pozycje,
        brakujeBazowo: pozycje.filter((p) => p.stan === 'brak').length,
        odpuszczone: Math.min(odpuszczenia, pozycje.filter((p) => p.stan === 'brak').length),
        brakuje: pozycje.filter((p) => p.stan === 'brak').length - Math.min(odpuszczenia, pozycje.filter((p) => p.stan === 'brak').length),
        status: statusObiektu(pozycje, odpuszczenia),
        ostatniaWizyta: teraz.wizyty.get(o.idRof) ?? wczesniej.wizyty.get(o.idRof),
        notatki: dane.notatki?.[String(o.idRof)] ?? {},
        trzezwosc: [...(trzezwosc.get(o.idRof) ?? [])].sort(),
      };
    })
    .sort((a, b) => b.brakuje - a.brakuje || a.nazwa.localeCompare(b.nazwa, 'pl'));
}

function statusObiektu(p: PozycjaObiektu[], odpuszczenia = 0): ObiektKontroli['status'] {
  const wymagane = p.filter((x) => x.stan !== 'nie_dotyczy');
  const ok = wymagane.filter((x) => x.stan === 'zrobione' || x.stan === 'poprzedni').length;
  return ok + odpuszczenia >= wymagane.length ? 'Zrobione' : ok === 0 ? 'Do zrobienia' : 'W trakcie';
}

/** Czas na obiektach wg ERPS: wizyty scalone (te same godziny przy kilku typach kontroli liczone raz). */
export function czasPracy(wiersze: ErpsWiersz[]): CzasDnia[] {
  const dni = new Map<string, { p: [number, number][]; b: [number, number][] }>();
  for (const w of wiersze) {
    const p = przedzial(w.od, w.do);
    if (!dni.has(w.data)) dni.set(w.data, { p: [], b: [] });
    const d = dni.get(w.data)!;
    (czyBiuro(w) ? d.b : d.p).push(p);
  }
  const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const scal = (p: [number, number][]) => {
    const s: [number, number][] = [];
    for (const x of [...p].sort((a, b) => a[0] - b[0])) {
      const l = s[s.length - 1];
      if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]);
      else s.push([...x]);
    }
    return s;
  };
  return [...dni.entries()]
    .map(([data, { p, b }]) => {
      const sp = scal(p), sb = scal(b), wsz = [...sp, ...sb];
      const min = sp.reduce((s, [a, c]) => s + (c - a), 0);
      const minB = sb.reduce((s, [a, c]) => s + (c - a), 0);
      const pierwsze = Math.min(...wsz.map((x) => x[0]));
      const ostatnie = Math.max(...wsz.map((x) => x[1]));
      return { data, pierwsze: fmt(pierwsze), ostatnie: fmt(ostatnie), minutyNaObiektach: min, minutyBiuro: minB, rozpietosc: ostatnie - pierwsze, wizyt: sp.length };
    })
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Biuro = typ „Praca w biurze” albo obiekt o nazwie zaczynającej się od „Biuro”. */
export function czyBiuro(w: Pick<ErpsWiersz, 'obiekt' | 'typ'>): boolean {
  return klucz(w.typ) === klucz('Praca w biurze') || /^biuro\b/.test(klucz(w.obiekt));
}

// ======================= plan tygodnia =======================

export interface DzienPlanu {
  data: string;
  dzien: string;
  trasy: { trasa: string; obiekty: { idRof?: number; nazwa: string; brakuje: string[] }[] }[];
  normy: string[];
  wolne?: string; // moja nieobecność (Urlop / L4 / Inne wolne) – dzień wyłączony z planu
  /** Okna godzinowe norm (do kalendarza); brak = norma bez stałego okna (cały dzień). */
  normyOkna?: { tekst: string; od?: string; do?: string }[];
}

export interface PlanTygodnia {
  od: string;
  do: string;
  dniDoKonca: number; // dni od początku planu do końca miesiąca (włącznie)
  dni: DzienPlanu[];
  uwagi: string[];
}

/** Polskie święta ustawowe (dni wolne). Wigilia wolna od 2025 r. */
export function swieta(rok: number): Map<string, string> {
  // Wielkanoc – algorytm Meeusa/Jonesa/Butchera
  const a = rok % 19, b = Math.floor(rok / 100), c = rok % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mies = Math.floor((h + l - 7 * m + 114) / 31), dzien = ((h + l - 7 * m + 114) % 31) + 1;
  const wlk = `${rok}-${String(mies).padStart(2, '0')}-${String(dzien).padStart(2, '0')}`;
  const r = (md: string) => `${rok}-${md}`;
  const lista: [string, string][] = [
    [r('01-01'), 'Nowy Rok'], [r('01-06'), 'Trzech Króli'], [wlk, 'Wielkanoc'], [dodajDni(wlk, 1), 'Poniedziałek Wielkanocny'],
    [r('05-01'), 'Święto Pracy'], [r('05-03'), 'Święto Konstytucji 3 Maja'], [dodajDni(wlk, 49), 'Zielone Świątki'], [dodajDni(wlk, 60), 'Boże Ciało'],
    [r('08-15'), 'Wniebowzięcie NMP'], [r('11-01'), 'Wszystkich Świętych'], [r('11-11'), 'Święto Niepodległości'],
    [r('12-25'), 'Boże Narodzenie'], [r('12-26'), 'Drugi dzień Bożego Narodzenia'],
  ];
  if (rok >= 2025) lista.push([r('12-24'), 'Wigilia']);
  return new Map(lista);
}

const DNI = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];

function dodajDni(d: string, n: number): string {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/** Najbliższy poniedziałek po dniu `dzis` (gdy dziś poniedziałek – dziś). */
export function poczatekTygodnia(dzis: string): string {
  const dow = new Date(`${dzis}T12:00:00Z`).getUTCDay();
  return dodajDni(dzis, dow === 1 ? 0 : (8 - dow) % 7 || 7);
}

/**
 * Podpowiedź planu: trasy z największą liczbą braków na kolejne dni robocze, normy rozłożone na wieczory/noce.
 * To propozycja do korekty – nie zna grafików, urlopów ani spotkań z kalendarza.
 */
export function planTygodnia(w: WynikKontroli, start: string, wolne: Map<string, string> = new Map()): PlanTygodnia {
  const koniecMies = dodajDni(`${w.okres}-01`, 40).slice(0, 7) + '-01';
  const ostatniDzien = dodajDni(koniecMies, -1);
  const dni: DzienPlanu[] = [];
  for (let i = 0; i < 7; i++) {
    const d = dodajDni(start, i);
    dni.push({ data: d, dzien: DNI[new Date(`${d}T12:00:00Z`).getUTCDay()], trasy: [], normy: [] });
  }
  const uwagi: string[] = [];
  const sw = new Map([...swieta(+start.slice(0, 4)), ...swieta(+start.slice(0, 4) + 1)]);
  for (const d of dni) if (sw.has(d.data) && d.dzien !== 'sobota' && d.dzien !== 'niedziela') uwagi.push(`${d.dzien} ${d.data.slice(8, 10)}.${d.data.slice(5, 7)} – ${sw.get(d.data)} (dzień wolny): bez tras obiektowych.`);
  for (const d of dni) {
    const t = wolne.get(d.data);
    if (!t) continue;
    d.wolne = t;
    if (d.dzien !== 'sobota' && d.dzien !== 'niedziela' && !sw.has(d.data)) uwagi.push(`${d.dzien} ${d.data.slice(8, 10)}.${d.data.slice(5, 7)} – ${t}: dzień wyłączony z planu.`);
  }
  const robocze = dni.filter((d) => d.dzien !== 'sobota' && d.dzien !== 'niedziela' && !sw.has(d.data) && !d.wolne && d.data <= ostatniDzien);
  const dniDoKonca = Math.max(0, Math.round((Date.parse(ostatniDzien) - Date.parse(start)) / 864e5) + 1);
  if (start > ostatniDzien) uwagi.push('Tydzień zaczyna się po końcu wybranego miesiąca – plan dotyczy braków z tego miesiąca, rozważ przejście na kolejny.');

  // grupy tras: obiekty z brakami; "Osobno" każdy obiekt osobno
  const grupy = new Map<string, ObiektKontroli[]>();
  for (const o of w.obiekty.filter((x) => x.brakuje > 0)) {
    const k = o.trasa === 'Osobno' ? `Osobno: ${o.nazwa}` : o.trasa;
    if (!grupy.has(k)) grupy.set(k, []);
    grupy.get(k)!.push(o);
  }
  const lista = [...grupy.entries()].map(([trasa, ob]) => ({ trasa, ob, braki: ob.reduce((s, o) => s + o.brakuje, 0) })).sort((a, b) => b.braki - a.braki);
  if (robocze.length) {
    // zachłannie: kolejna grupa do dnia z najmniejszą liczbą braków
    const obciazenie = robocze.map(() => 0);
    for (const g of lista) {
      const i = obciazenie.indexOf(Math.min(...obciazenie));
      robocze[i].trasy.push({ trasa: g.trasa, obiekty: g.ob.map((o) => ({ idRof: o.idRof, nazwa: o.nazwa, brakuje: [...o.pozycje.filter((p) => p.stan === 'brak').map((p) => POZYCJE.find((x) => x.id === p.pozycja)!.nazwa), ...(o.odpuszczone ? [`wystarczy ${o.brakuje} z ${o.brakujeBazowo} – urlop / L4`] : [])] })) });
      obciazenie[i] += g.braki;
    }
  } else if (lista.length) uwagi.push('Brak dni roboczych w tym tygodniu w wybranym miesiącu – braki obiektowe nie zostały rozplanowane.');

  // normy
  const brak = (id: NormaId) => w.normy.find((n) => n.norma.id === id)?.brakuje ?? 0;
  const wDni = dni.filter((d) => d.data <= ostatniDzien && !d.wolne);
  const pick = (pref: string[]) => wDni.find((d) => pref.includes(d.dzien) && d.normy.length < 2) ?? wDni.find((d) => d.normy.length < 2);
  const OKNA: Partial<Record<NormaId, [string, string]>> = { popoWlasna: ['17:00', '22:00'], nocWlasna: ['22:00', '06:00'], nocDrugi: ['22:00', '06:00'] };
  const dodaj = (id: NormaId, pref: string[], tekst: (d: DzienPlanu) => string) => {
    for (let i = 0; i < brak(id); i++) {
      const d = pick(pref);
      if (!d) { uwagi.push(`${NORMA[id].nazwa}: brak dnia w tym tygodniu przed końcem miesiąca.`); return; }
      const t = tekst(d);
      d.normy.push(t);
      (d.normyOkna ??= []).push({ tekst: t, od: OKNA[id]?.[0], do: OKNA[id]?.[1] });
    }
  };
  const naTrasie = (d: DzienPlanu) => (d.trasy[0] ? ` – np. przy ${d.trasy[0].trasa.startsWith('Osobno:') ? d.trasy[0].obiekty[0].nazwa : `trasie ${d.trasy[0].trasa}`}` : '');
  dodaj('popoWlasna', ['wtorek', 'czwartek'], (d) => `Popołudniówka własna 17:00–21:59${naTrasie(d)}`);
  dodaj('nocWlasna', ['środa', 'czwartek'], () => 'Kontrola nocna własna 22:00–05:59');
  dodaj('nocDrugi', ['wtorek', 'środa'], () => `Noc na obiektach: ${DK()} (22:00–05:59)`);
  dodaj('drugaZmiana', ['poniedziałek', 'środa'], (d) => `Druga zmiana${naTrasie(d)}`);
  dodaj('rotacja', ['poniedziałek', 'piątek'], (d) => `Rotacja (zmiana pary) – godzina zmiany wg grafiku${naTrasie(d)}`);
  dodaj('obserwacja', ['wtorek', 'czwartek'], () => 'Obserwacja min. 30 min');
  dodaj('prowokacja', ['środa', 'piątek'], () => 'Prowokacja na obiekcie innego kierownika');

  const sumaN = w.normy.reduce((s, n) => s + n.brakuje, 0);
  if (sumaN && dniDoKonca <= 7) uwagi.push(`Do końca miesiąca ${dniDoKonca} dni, brakuje ${sumaN} kontroli normowych.`);
  return { od: start, do: dodajDni(start, 6), dniDoKonca, dni, uwagi };
}

// ======================= teksty do skopiowania =======================

/** "Północ: " dla trasy; pusto dla obiektu jeżdżonego osobno (nazwa obiektu i tak jest w treści). */
export function etykietaTrasy(t: { trasa: string }): string {
  return t.trasa.startsWith('Osobno:') ? '' : `${t.trasa}: `;
}

export function tekstPlanu(p: PlanTygodnia): string {
  const l: string[] = [`Plan kontroli ${fmtData(p.od)}–${fmtData(p.do)} (propozycja do korekty)`];
  for (const d of p.dni) {
    if (d.wolne) { l.push('', `${d.dzien} ${fmtData(d.data)}: ${d.wolne} – wolne`); continue; }
    if (!d.trasy.length && !d.normy.length) continue;
    l.push('', `${d.dzien} ${fmtData(d.data)}:`);
    for (const t of d.trasy) l.push(`- ${etykietaTrasy(t)}${t.obiekty.map((o) => `${o.nazwa} (${o.brakuje.join(', ')})`).join('; ')}`);
    for (const n of d.normy) l.push(`- ${n}`);
  }
  if (p.uwagi.length) l.push('', 'Uwagi:', ...p.uwagi.map((u) => `- ${u}`));
  return l.join('\n');
}

/** Zestawienie tekstowe rejestru (do wklejenia: mail, Grok Bot, notatka). Aplikacja sama niczego nie wysyła. */
export function tekstZestawienia(w: WynikKontroli): string {
  const l: string[] = [`Rejestr kontroli ${w.okres} (źródło: ERPS + oznaczenia ręczne)`, '', 'Kontrole:'];
  for (const n of w.normy) {
    for (const z of n.pozycje.filter((x) => x.status === 'zaliczone')) {
      l.push(`- ${n.norma.notion} | ${fmtData(z.data)}${z.od ? ` ${z.od}${z.do ? `–${z.do}` : ''}` : ''} | ${z.obiekt} | ${z.zrodlo === 'erps' ? 'ERPS' : 'ręcznie'}${z.powod && z.zrodlo === 'reczne' ? ` | ${z.powod}` : ''}`);
    }
  }
  l.push('', `Arkusze miesięczne obiektów (${w.okres}):`);
  for (const o of [...w.obiekty].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'))) {
    const t = o.pozycje.map((p) => {
      const n = POZYCJE.find((x) => x.id === p.pozycja)!.nazwa;
      if (p.stan === 'zrobione') return `${n}: TAK (${p.daty.map(fmtData).join(', ') || 'bez daty'})`;
      if (p.stan === 'poprzedni') return `${n}: cykl 2-mies., wykonane w poprzednim miesiącu`;
      if (p.stan === 'nie_dotyczy') return `${n}: nie dotyczy`;
      return `${n}: NIE`;
    });
    l.push(`- ${o.nazwa}: ${t.join('; ')}`);
  }
  return l.join('\n');
}

export function tekstLicznika(w: WynikKontroli): string {
  const l = [`Licznik norm ${w.okres}: ${w.podsumowanie.normyWykonane}/${w.podsumowanie.normyCel}`];
  for (const n of w.normy.filter((x) => x.cel > 0 || x.celBazowy > 0)) l.push(`- ${n.norma.nazwa}: ${n.wykonano}/${n.cel}${n.cel !== n.celBazowy ? ` (norma bazowa ${n.celBazowy})` : ''}${n.brakuje ? ` (brakuje ${n.brakuje})` : ' ✓'}`);
  const doDecyzji = w.normy.reduce((s, n) => s + n.pozycje.filter((p) => p.status === 'do_decyzji').length, 0);
  if (doDecyzji) l.push(`Do decyzji: ${doDecyzji} wpisów ERPS (niezaliczone do czasu wyjaśnienia).`);
  l.push(`Obiekty: brakuje ${w.podsumowanie.pozycjeBrak} z ${w.podsumowanie.pozycjeRazem} pozycji miesięcznych.`);
  return l.join('\n');
}
