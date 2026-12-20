// Magazyn / logistyka: kolejka „zamówić – dostarczyć – odebrać – zdać” na obiekty, zamówienia mundurowe z rozmiarami,
// wnioski urlopowe (w Notion to pozycje logistyki z przedmiotem „Wnioski urlopowe”). Dane startowe z Notion (tylko odczyt),
// dalej prowadzone lokalnie. Aplikacja nic nie wysyła i nic nie zapisuje do Notion.
import type { NotionPracownik, RozmiaryOsoby } from './types';
import type { WpisHistorii } from './sprawy';

export type RodzajLog = 'zamowic' | 'dostarczyc' | 'odebrac' | 'zdac' | 'wykonac';
export type StatusLog = 'do_zrobienia' | 'zamowione' | 'gotowe_do_odbioru' | 'w_aucie' | 'do_wprowadzenia' | 'zrobione';
export type StatusMundur = 'do_zamowienia' | 'zamowione' | 'do_odbioru' | 'na_obiekcie' | 'wydane';

export const RODZAJ_LOG: Record<RodzajLog, { nazwa: string; ikona: string; notion: string }> = {
  zamowic: { nazwa: 'Zamówić z biura', ikona: '🛒', notion: 'Zamówić z biura' },
  dostarczyc: { nazwa: 'Dostarczyć na obiekt', ikona: '🚚', notion: 'Dostarczyć na obiekt' },
  odebrac: { nazwa: 'Odebrać z obiektu', ikona: '📥', notion: 'Odebrać z obiektu' },
  zdac: { nazwa: 'Zdać do biura', ikona: '🏢', notion: 'Zdać do biura' },
  wykonac: { nazwa: 'Do wykonania na obiekcie', ikona: '🔧', notion: 'Do wykonania na obiekcie' },
};
export const STATUS_LOG: Record<StatusLog, string> = {
  do_zrobienia: 'Do zrobienia',
  zamowione: 'Zamówione w biurze',
  gotowe_do_odbioru: 'Gotowe do odbioru z biura',
  w_aucie: 'W aucie',
  do_wprowadzenia: 'Do wprowadzenia',
  zrobione: 'Zrobione',
};
export const STATUS_MUNDUR: Record<StatusMundur, string> = {
  do_zamowienia: 'Do zamówienia',
  zamowione: 'Zamówione w biurze',
  do_odbioru: 'Do odbioru z biura',
  na_obiekcie: 'Na obiekcie – karta mundurowa do odbioru',
  wydane: 'Wydane pracownikowi',
};
export const KOLEJNOSC_LOG: StatusLog[] = ['do_zrobienia', 'zamowione', 'gotowe_do_odbioru', 'w_aucie', 'do_wprowadzenia', 'zrobione'];
export const KOLEJNOSC_MUNDUR: StatusMundur[] = ['do_zamowienia', 'zamowione', 'do_odbioru', 'na_obiekcie', 'wydane'];

/** Przedmioty jak w Notion (lista wyboru „Przedmiot”). */
export const PRZEDMIOTY = [
  'Telefon', 'Radiotelefon', 'Ładowarka', 'Latarka', 'Alkomat', 'Farelka', 'Grzejnik', 'Czajnik', 'Bloczki wjazdowe', 'Plomby', 'Koperty bezpieczne',
  'Książka służby', 'Książka ewidencji pojazdów', 'Książka ewidencji kluczy', 'Książka ewidencji gości', 'Teczka Obiektowa', 'Trasa obchodowa',
  'Umundurowanie', 'Kamizelka Odblaskowa', 'Czapka zimowa', 'Rękawiczki zimowe', 'Umowa', 'Wnioski urlopowe', 'Inne',
];
/** Elementy umundurowania jak w Notion (lista wyboru „Zamówienie”). */
export const ELEMENTY_MUNDURU = [
  'Komplet US', 'Komplet OFI', 'Kurtka US', 'Polar US', 'T-shirt US', 'Spodnie bojówki US', 'Spodnie US', 'Buty desant', 'Buty desant z podnoskiem (BHP)',
  'Czapka bejsbolówka US', 'Czapka zimowa', 'Rękawiczki zimowe', 'Pas', 'Koszula', 'Krawat', 'Spodnie OFI', 'Olimpijka', 'Kurtka zimowa OFI', 'Buty', 'Polar', 'T-shirt', 'Czapka', 'Umowa',
];
export const ROZMIARY_BLUZY = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'];
export const URLOP = 'Wnioski urlopowe';

interface Wspolne {
  id: string;
  notionId?: string; // pozycja przeniesiona z Notion
  zmienionoLokalnie?: boolean; // po zmianie w aplikacji ponowny import z Notion jej nie nadpisze
  uwagi?: string;
  utworzono: string;
  historia: WpisHistorii[];
}

export interface PozycjaLog extends Wspolne {
  tytul: string;
  rodzaj: RodzajLog;
  status: StatusLog;
  pilne: boolean;
  przedmioty: string[];
  ilosc?: number;
  termin?: string; // RRRR-MM-DD
  urlopOd?: string;
  urlopDo?: string;
  idRof?: number;
  obiektTekst?: string;
  pracownik?: string; // „Imię Nazwisko” jak w karcie Notion
}

export interface ZamowienieMundur extends Wspolne {
  tytul: string;
  pracownik: string;
  idRof?: number;
  status: StatusMundur;
  elementy: string[];
  rozmiary: RozmiaryOsoby;
  dataZamowienia?: string;
  dataZgloszenia?: string;
}

export interface Magazyn {
  logistyka: PozycjaLog[];
  mundury: ZamowienieMundur[];
}

export const pustyMagazyn = (): Magazyn => ({ logistyka: [], mundury: [] });
export const czyOtwartaLog = (p: PozycjaLog) => p.status !== 'zrobione';
export const czyOtwartyMundur = (z: ZamowienieMundur) => z.status !== 'wydane';
export const czyUrlop = (p: PozycjaLog) => p.przedmioty.includes(URLOP);
export const poTerminie = (p: PozycjaLog, dzis: string) => czyOtwartaLog(p) && !!p.termin && p.termin < dzis;

/** Otwarte: pilne → po terminie → najbliższy termin → bez terminu → najnowsze. Zamknięte na końcu. */
export function sortujLog(lista: PozycjaLog[], dzis: string): PozycjaLog[] {
  const w = (p: PozycjaLog) => (!czyOtwartaLog(p) ? 9 : poTerminie(p, dzis) ? 0 : p.pilne ? 1 : p.termin ? 2 : 3);
  return [...lista].sort((a, b) => w(a) - w(b) || (a.termin ?? '9').localeCompare(b.termin ?? '9') || b.utworzono.localeCompare(a.utworzono));
}

export function pozycjeObiektu(m: Magazyn, idRof: number): { logistyka: PozycjaLog[]; mundury: ZamowienieMundur[] } {
  return { logistyka: m.logistyka.filter((p) => p.idRof === idRof && czyOtwartaLog(p)), mundury: m.mundury.filter((z) => z.idRof === idRof && czyOtwartyMundur(z)) };
}

export function zmienStatusLog(p: PozycjaLog, status: StatusLog, teraz = new Date().toISOString()): PozycjaLog {
  if (p.status === status) return p;
  return { ...p, status, zmienionoLokalnie: true, historia: [...p.historia, { kiedy: teraz, tekst: `${STATUS_LOG[p.status]} → ${STATUS_LOG[status]}`, status }] };
}

export function zmienStatusMundur(z: ZamowienieMundur, status: StatusMundur, teraz = new Date().toISOString()): ZamowienieMundur {
  if (z.status === status) return z;
  const dataZamowienia = z.dataZamowienia ?? (status === 'zamowione' ? teraz.slice(0, 10) : undefined); // data zamówienia w biurze – automatycznie przy zmianie
  return { ...z, status, dataZamowienia, zmienionoLokalnie: true, historia: [...z.historia, { kiedy: teraz, tekst: `${STATUS_MUNDUR[z.status]} → ${STATUS_MUNDUR[status]}`, status }] };
}

export interface WynikScalenia {
  magazyn: Magazyn;
  nowe: number;
  zaktualizowane: number;
  pominieteZmienione: number; // zmienione w aplikacji – zostają wersje lokalne
}

/** Scala dane z Notion z lokalnymi: nowe dodaje, niezmienione lokalnie aktualizuje, zmienione lokalnie zostawia. Pozycji nie usuwa. */
export function scalZNotion(lok: Magazyn, zNotion: Partial<Magazyn>): WynikScalenia {
  let nowe = 0;
  let zaktualizowane = 0;
  let pominieteZmienione = 0;
  const scal = <T extends Wspolne>(lokalne: T[], przych: T[] = []): T[] => {
    const wynik = [...lokalne];
    for (const p of przych) {
      const i = wynik.findIndex((x) => x.notionId && x.notionId === p.notionId);
      if (i < 0) { wynik.push(p); nowe++; continue; }
      if (wynik[i].zmienionoLokalnie) { pominieteZmienione++; continue; }
      if (JSON.stringify({ ...wynik[i], id: '', historia: [] }) !== JSON.stringify({ ...p, id: '', historia: [] })) {
        wynik[i] = { ...p, id: wynik[i].id, historia: wynik[i].historia };
        zaktualizowane++;
      }
    }
    return wynik;
  };
  return { magazyn: { logistyka: scal(lok.logistyka, zNotion.logistyka), mundury: scal(lok.mundury, zNotion.mundury) }, nowe, zaktualizowane, pominieteZmienione };
}

export const POLA_ROZMIARU: { id: keyof RozmiaryOsoby; nazwa: string }[] = [
  { id: 'bluza', nazwa: 'bluza' },
  { id: 'but', nazwa: 'but' },
  { id: 'pas', nazwa: 'pas' },
  { id: 'wzrost', nazwa: 'wzrost' },
];

/** Braki rozmiarów na kartach aktywnych pracowników (kołnierzyk pominięty – potrzebny tylko do kompletu OFI). */
export function brakiRozmiarow(ludzie: NotionPracownik[]): { osoba: NotionPracownik; braki: string[] }[] {
  return ludzie
    .filter((n) => !n.zwolniony)
    .map((osoba) => ({ osoba, braki: POLA_ROZMIARU.filter((p) => osoba.rozmiary?.[p.id] === undefined || osoba.rozmiary?.[p.id] === '').map((p) => p.nazwa) }))
    .filter((x) => x.braki.length > 0);
}

export function tekstRozmiarow(r?: RozmiaryOsoby): string {
  if (!r) return '';
  return [r.bluza && `bluza ${r.bluza}`, r.but && `but ${r.but}`, r.pas && `pas ${r.pas}`, r.wzrost && `wzrost ${r.wzrost}`, r.kolnierzyk && `kołnierzyk ${r.kolnierzyk}`].filter(Boolean).join(', ');
}

/** Tekst do skopiowania (np. zamówienie do biura) – wysyłka zawsze ręczna. */
export function tekstZamowienia(lista: PozycjaLog[], mundury: ZamowienieMundur[], nazwaObiektu: (idRof?: number, tekst?: string) => string): string {
  const l = lista.filter((p) => p.rodzaj === 'zamowic' && p.status === 'do_zrobienia');
  const m = mundury.filter((z) => z.status === 'do_zamowienia');
  const linie: string[] = [];
  if (l.length) {
    linie.push('Zamówienie wyposażenia:');
    for (const p of l) linie.push(`- ${nazwaObiektu(p.idRof, p.obiektTekst)}: ${p.przedmioty.join(', ') || p.tytul}${p.ilosc ? ` – ${p.ilosc} szt.` : ''}${p.uwagi ? ` (${p.uwagi})` : ''}`);
  }
  if (m.length) {
    if (linie.length) linie.push('');
    linie.push('Zamówienie umundurowania:');
    for (const z of m) linie.push(`- ${z.pracownik} (${nazwaObiektu(z.idRof)}): ${z.elementy.join(', ')}${tekstRozmiarow(z.rozmiary) ? `; ${tekstRozmiarow(z.rozmiary)}` : ''}`);
  }
  return linie.join('\n');
}

export function noweId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
