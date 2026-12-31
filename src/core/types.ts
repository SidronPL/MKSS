// Wspólne typy domenowe. Zero danych osobowych w kodzie: wszystkie nazwiska i wyjątki są w konfiguracji na urządzeniu.

export type Poziom = 'krytyczny' | 'ostrzezenie' | 'info';

export interface RofRow {
  idx: number; // numer wiersza w arkuszu (1 = nagłówek), do pokazania źródła alertu
  idRof: number;
  idAdinfo: number;
  inspektor: string;
  obiekt: string;
  typObiektu: string;
  posterunek: string; // po normalizacji
  posterunekRaw: string;
  imie: string;
  nazwisko: string;
  nazwa: string; // "Nazwisko Imię" jak w wykazach
  pesel: string; // 11 znaków, tekst
  peselRaw: string; // dokładnie to, co było w komórce (np. liczba bez zer)
  peselUzupelniony: boolean;
  peselPoprawny: boolean;
  obGl: string; // 'G' | 'D' | inne (alert)
  pozostaleOb: string;
  stawka: number;
  dataHarm: string;
  godz: number;
  godzEtat: number;
  godzZlec: number;
  kwota: number;
  l4: number;
  urlop: number;
  wyplata: number;
  typZatr: string;
  uwagi: string;
  niepelnospr: boolean;
}

export interface Alert {
  id: string; // deterministyczny: decyzje (wyjaśnione/ignoruj) przechodzą między ponownymi przeliczeniami
  kod: string;
  poziom: Poziom;
  opis: string;
  blokujeWykazy: boolean;
  wiersze?: number[];
  pesel?: string;
  idRof?: number;
}

export interface AlertDecision {
  status: 'wyjasnione' | 'zignorowane';
  komentarz: string;
  data: string;
}

export type StatusObiektu = 'staly' | 'sporadyczny' | 'niedziele' | 'nie_moj' | 'nieaktywny';
export const STATUSY_OBIEKTU: StatusObiektu[] = ['staly', 'sporadyczny', 'niedziele', 'nie_moj', 'nieaktywny'];

export interface ObiektConfig {
  idRof: number;
  nazwaKrotka?: string; // jak w wykazach, bez miasta i ulicy
  status?: StatusObiektu;
  /** Opcjonalna data końca zlecenia tymczasowego (RRRR-MM-DD). Przy statusie sporadyczny: do tej daty jak sporadyczny, potem jak nieaktywny. */
  doKiedy?: string;
  trasa?: string;
  notionUrl?: string;
  nadrzednyIdRof?: number; // ręczny wybór dla niejednoznacznych harmonogramów łączonych
  nazwaRof?: string; // pełna nazwa z eksportu ROF (do dopasowania wpisów ERPS)
  nazwaNotion?: string; // nazwa karty w Notion (np. "ALFA")
  kontroleMiesieczne?: boolean; // obiekt ma arkusz miesięczny: alkomat, spotkanie, test pilota, szkolenie
  cykl?: 'miesieczny' | 'dwumiesieczny';
  idRofPolaczone?: number[]; // inne Id Rof tego samego harmonogramu łączonego (wg eksportu ROF)
  minGodzin?: number; // minimalna liczba godzin w miesiącu – tylko gdy zapisana w Notion (Uwagi obiektu)
  kolejnoscTrasy?: number; // stała kolejność obiektu na trasie; brak = kolejność z listy konfiguracji
}

export interface ObiektObcy {
  idRof: number;
  nazwa: string;
  adres?: string;
}

/** Przypisanie nazwy obiektu z ERPS: mój obiekt, obiekt drugiego kierownika (norma „noc u …”), obiekt innego kierownika, czynność nieobiektowa. */
export type KategoriaObiektu = 'moj' | 'drugi' | 'obcy' | 'inne';

export interface AliasErps {
  kat: KategoriaObiektu;
  idRof?: number;
}

export interface WykluczenieConfig {
  wzorzec: string; // "Nazwisko" albo "Nazwisko Imię"
  uwagi?: string;
  zatwierdzonePesele: string[]; // po pierwszym potwierdzeniu wykluczenie działa po PESEL
}

export interface Config {
  rejon: string;
  inspektor: string; // pusty = z eksportu ROF
  progStudent: number;
  progIzp: number;
  wiekStudentaMax: number; // ostrzeżenie od tej wartości (26)
  staliStudenci: string[];
  nieStudenci: string[];
  staliOrzeczeni: string[];
  wykluczenia: WykluczenieConfig[];
  obiekty: ObiektConfig[];
  obiektyDrugi: ObiektObcy[]; // obiekty drugiego kierownika
  slowaPomijane?: string[]; // słowa pomijane przy dopasowaniu nazw z ERPS (np. nazwa sieci sklepów)
  drugiKierownik?: string; // etykieta, np. inicjał i nazwisko – tylko w danych, nie w kodzie
  aliasyErps: Record<string, AliasErps>; // klucz: znormalizowana nazwa z ERPS
  normy: Record<string, number>; // cele miesięczne; brak wpisu = wartość domyślna
  zaokraglenieNorm?: 'dol' | 'mat'; // przeliczenie celów po nieobecnościach: w dół (domyślnie) albo matematycznie
  /** 2 = popołudniówka u drugiego kierownika jest zwykłą normą (cel 1). Brak = stara konfiguracja. */
  normyWersja?: number;
  pokrycieWizyt?: number; // domyślna liczba wizyt w miesiącu na własny aktywny obiekt (brak = 4)
  /** Aliasy lokalizacji ERPS: znormalizowana nazwa → biuro albo czas prywatny. Tylko w danych użytkownika. */
  aliasyLokalizacji?: Record<string, 'biuro' | 'prywatny'>;
  urlopRoczny?: { rehabilitacyjny: number; wypoczynkowy: number };
}

export const DEFAULT_CONFIG: Config = {
  rejon: 'Warszawa',
  inspektor: '',
  progStudent: 100,
  progIzp: 80,
  wiekStudentaMax: 26,
  staliStudenci: [],
  nieStudenci: [],
  staliOrzeczeni: [],
  wykluczenia: [],
  obiekty: [],
  obiektyDrugi: [],
  aliasyErps: {},
  normy: {},
};

export interface PozycjaListy {
  nazwa: string;
  pesel: string;
  obiekt: string; // tekst kolumny F, np. "ALFA (1234567)"
  typ: 'STU' | 'IZP' | 'ORZ';
}

export interface RozmiaryOsoby {
  bluza?: string;
  but?: number;
  pas?: number; // cm
  kolnierzyk?: number;
  wzrost?: number; // cm
}

export interface NotionPracownik {
  id?: string; // id strony Notion (do powiązań z logistyką i mundurami)
  nazwa: string; // jak w Notion: "Imię Nazwisko"
  auto: boolean;
  pomocnik: string; // '', 'Różne obiekty', 'Stały drugi obiekt'
  pomocnikObiekty: string;
  zwolniony: boolean;
  telefon: string;
  pesel?: string; // tekst 11 cyfr (dopełniony zerami przy imporcie); tylko lokalnie, w zaszyfrowanej bazie
  peselUwaga?: string; // np. dopełniono zera / błędna suma kontrolna – ustawiane przy imporcie
  obiektGlownyNotion: string; // nazwa obiektu z relacji „Obiekt główny” (albo tekst „wg ROF”, gdy relacji brak)
  obiektGlownyIdRof?: number; // relacja „Obiekt główny” przełożona na Id Rof z konfiguracji
  stanowisko?: string;
  uwagi?: string;
  /** Termin badania, RRRR-MM-DD. Pole opcjonalne. */
  badanieDo?: string;
  /** Termin szkolenia, RRRR-MM-DD. Pole opcjonalne. */
  szkolenieDo?: string;
  rozmiary?: RozmiaryOsoby;
  kluczEdycji?: string; // klucz nakładki lokalnych edycji (ustawiany przy odczycie)
  edytowano?: string[]; // pola zmienione w aplikacji (ustawiane przy odczycie)
}

/** Karta obiektu z Notion (tylko odczyt). Stan kadrowy to liczby wpisane w Notion – nie liczone przez aplikację. */
export interface NotionObiekt {
  id: string;
  nazwa: string;
  idRof?: number;
  adres?: string;
  trasa?: string;
  aktywny: boolean;
  instrukcja: string[]; // „Instrukcja ochrony - status”
  dataInstrukcji?: string;
  teczka: boolean;
  dziennikSzkolen: boolean;
  uwagi?: string;
  stanKadrowy: { pracownicy?: number; zlecenie?: number; orzeczeniEtat?: number; studenci?: number; kwalifikowani?: number; stanNa?: string };
  kluczEdycji?: string;
  edytowano?: string[];
}
