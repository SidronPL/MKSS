// Lokalny generator notatek ze spotkań i pism o zabezpieczenia. Bez AI i bez sieci.
import type { ErpsAnkieta } from './erps';
import type { Config, NotionObiekt, ObiektConfig, RofRow } from './types';
import { przypiszObiekt, type DaneKontroli } from './kontrole';
import { klucz } from './text';

export const PROG_PODOBIENSTWA = 0.22;
export const PROG_OSTRZEZENIA = 0.8;
export const MIN_ZNAKOW = 350;
export const CEL_MIN = 400;
export const CEL_MAX = 480;
export const MAX_ZNAKOW = 560;

const OTWARCIE = [
  'Na spotkaniu z klientem przeszliśmy bieżący stan ochrony i sprawy, które wracały przy ostatnich obchodach.',
  'Rozmowa z przedstawicielem klienta dotyczyła codziennej służby i kontaktu w sprawach zgłaszanych na bieżąco.',
  'Klient opisał oczekiwania wobec porządku na obiekcie, a ja zebrałem uwagi do organizacji ochrony.',
  'Spotkanie zaczęło się od krótkiego omówienia ostatnich tygodni i tego, co wymaga dalszej obserwacji.',
  'Przyjąłem zgłoszone oczekiwania i potwierdziłem, że sprawdzę je przy najbliższych kontrolach.',
  'Rozmawialiśmy o ciągłości służby, obiegu informacji i sprawach, które pojawiają się przy obchodzie.',
  'Kierownik ochrony przedstawił klientowi spokojny skrót obserwacji i wysłuchał uwag do pracy posterunku.',
  'Ustaliliśmy, że wnioski z tej rozmowy zostaną sprawdzone bez przenoszenia ich od razu do zamkniętej listy.',
  'Klient chciał wiedzieć, jak wygląda służba na co dzień i gdzie informacja dociera zbyt późno.',
  'Omówiliśmy kontakt z klientem oraz sposób zgłaszania spraw, które nie powinny czekać do kolejnego spotkania.',
  'Na początku rozmowy klient wskazał, co w ostatnim czasie było dla niego najważniejsze przy ochronie obiektu.',
  'Spotkanie miało charakter roboczy i dotyczyło służby, a nie jednorazowego zdarzenia.',
];
const SRODEK = [
  'Obsada była omawiana pod kątem ciągłości zmian i zastępstw, bez wskazywania danych osobowych.',
  'Zwróciłem uwagę na rotację pracowników i potrzebę utrzymania stałej obsady na zmianach.',
  'Klient pytał o stabilność zespołu, a ja potwierdziłem bieżące uzupełnianie zmian zgodnie z grafikiem.',
  'Omówiliśmy przekazanie służby i sposób zgłaszania nieobecności, żeby nie zostawiać luki na posterunku.',
  'Zmiany kadrowe będą komunikowane klientowi z wyprzedzeniem, w zakresie potrzebnym do służby.',
  'Przy wejściu sprawdziliśmy, czy zasady dla gości są czytelne i stosowane przez zmianę.',
  'Omówiliśmy sposób przekazywania uwag między zmianami bez zbędnej zwłoki.',
  'Zwróciliśmy uwagę na miejsca, w których obchód bywa krótszy niż zakłada instrukcja.',
  'Klient oczekiwał spokojnej informacji zwrotnej po kolejnej kontroli.',
  'Drobne uwagi mają być zgłaszane od razu, a nie dopiero na następnym spotkaniu.',
  'Poruszyliśmy widoczność posterunku i możliwość szybkiego kontaktu z pracownikiem.',
  'Sprawdziliśmy, czy książka służby jest prowadzona czytelnie i na bieżąco.',
  'Rozmowa objęła także czas reakcji na zgłoszenie z terenu obiektu.',
  'Porządek w pomieszczeniu służby pozostaje elementem codziennej kontroli.',
  'Omówiliśmy przekazanie zmiany i zapis w książce służby po zakończeniu dyżuru.',
  'Klient pytał, czy kontakt ze zmianą jest możliwy w godzinach największego ruchu.',
  'Poruszyliśmy sposób sprawdzenia łączności zmiany z kierownikiem.',
  'Rozmowa dotyczyła także szkoleń i potwierdzenia ich w dokumentacji obiektu.',
  'Rozmowa objęła też szkolenia i to, czy wpisy są prowadzone na bieżąco.',
  'Przy najbliższej wizycie przejrzę teczkę obiektu razem z instrukcją.',
  'Szkolenia stanowiskowe potwierdzimy wpisem przy zwykłej kontroli.',
  'Wizerunek służby, umundurowanie i porządek na posterunku zostają stałym punktem kontroli.',
  'Klient zwrócił uwagę na porządek w strefie wejścia i czytelność zasad dla gości.',
  'Zakres ustaleń pozostaje ogólny i dotyczy całego obiektu.',
  'Nie formułowaliśmy nowych zobowiązań finansowych.',
  'Sprawy szczegółowe sprawdzę przy obchodzie, a nie na podstawie jednego zgłoszenia.',
  'Klient prosił o rzeczowy kontakt, bez zbędnego rozbudowywania korespondencji.',
  'Ustalenia mają charakter roboczy i zweryfikuję je przy następnej wizycie.',
  'Obserwacja obejmuje całą zmianę, a nie jeden wybrany fragment służby.',
  'Dalszy kontakt będzie rzeczowy i ograniczony do spraw ochrony.',
  'Klient potwierdził, że bieżąca służba przebiega bez nowej sprawy do rozstrzygnięcia na spotkaniu.',
  'Zapytałem, czy obchód i przekazanie zmiany są dla klienta wystarczająco czytelne.',
  'Ustaliliśmy, że drobne uwagi będą zbierane przy zwykłych wizytach, a nie tylko na spotkaniu.',
  'Rozmowa nie wniosła nowej listy spraw i została przy codziennej organizacji służby.',
  'Potwierdziłem, że kolejne kontrole obejmą obiekt w zwykłym planie miesiąca.',
  'Klient nie zgłaszał nowej sprawy i rozmowa została przy bieżącym kontakcie.',
  'Omówiliśmy, czy informacja ze zmiany dociera do klienta w rozsądnym czasie.',
  'Zostawiłem otwartą możliwość krótkiego kontaktu, jeśli w miesiącu pojawi się nowa uwaga.',
  'Sprawdziłem z klientem, czy ostatnie wizyty były dla niego wystarczające.',
  'Rozmowa dotyczyła rytmu służby i tego, czy nic nie wymaga osobnego pisma.',
  'Przyjąłem, że bez nowej uwagi obiekt zostaje w zwykłej obserwacji.',
  'Klient zgodził się, że szczegóły ewentualnej sprawy sprawdzimy dopiero na miejscu.',
];
const PROBLEMOWE: Record<RodzajProblemu, string[]> = {
  cctv: [
    'Z ankiety albo notatki wynika sprawa monitoringu, więc sprawdzę obraz z kamer przy obchodzie.',
    'Klient albo kontrola wskazali monitoring i do tego wrócę przy najbliższej wizycie.',
  ],
  ogrodzenie: [
    'Z ankiety albo notatki wynika sprawa ogrodzenia, więc obejrzę je przy najbliższym obchodzie.',
    'Kontrola wskazała ogrodzenie i zostawiam to do sprawdzenia na miejscu.',
  ],
  oswietlenie: [
    'Z ankiety albo notatki wynika sprawa oświetlenia, więc sprawdzę je przy wieczornej wizycie.',
    'Kontrola wskazała oświetlenie i wrócę do tego po zmroku.',
  ],
  ppoz: [
    'Z ankiety albo notatki wynika sprawa zabezpieczenia przeciwpożarowego i sprawdzę ją na miejscu.',
    'Kontrola wskazała zabezpieczenie przeciwpożarowe, bez rozstrzygania tego na spotkaniu.',
  ],
  dostep: [
    'Z ankiety albo notatki wynika sprawa kontroli dostępu i sprawdzę ją przy wejściu.',
    'Kontrola wskazała kontrolę dostępu, więc wrócę do niej przy najbliższej wizycie.',
  ],
  obsada: [
    'Z ankiety albo notatki wynika sprawa obsady i sprawdzę ciągłość zmian bez wskazywania osób.',
    'Kontrola wskazała obsadę, więc dopytam o ciągłość służby przy kolejnej wizycie.',
  ],
};
const KONIEC = [
  'Kolejne spotkanie posłuży do sprawdzenia, czy ustalenia są widoczne w codziennej służbie.',
  'Do czasu następnej kontroli obiekt zostaje w bieżącej obserwacji kierownika.',
  'Ustalenia przekazałem jako kierunek pracy, a nie jako zamkniętą listę usterek.',
  'Strony potwierdziły kontakt, jeśli zgłoszone sprawy się powtórzą.',
  'Notatkę zapisałem na potrzeby rejestru kontroli i dalszej rozmowy z klientem.',
  'Wrócę do tych spraw przy najbliższej wizycie i dam klientowi krótką informację.',
  'Na tym etapie wystarczy obserwacja i spokojne domknięcie tego, co da się poprawić od razu.',
  'Klient zgodził się, że szczegóły sprawdzimy na miejscu, bez dokładania nowych ustaleń.',
  'Zamknąłem rozmowę prośbą o sygnał, gdyby któraś ze spraw wróciła przed kolejną kontrolą.',
  'Zostawiam obiekt pod zwykłym nadzorem i wrócę do rozmowy po następnej kontroli.',
  'Ustaliliśmy termin kolejnego kontaktu dopiero po sprawdzeniu zgłoszonych miejsc.',
  'Na koniec potwierdziłem, że notatka opisuje rozmowę, a nie protokół usterek.',
  'Dalsze kroki zależą od tego, co pokaże najbliższy obchód.',
  'Klient przyjął, że odpowiedź dostanie po sprawdzeniu, a nie od razu na spotkaniu.',
  'Rozmowę zakończyliśmy bez nowych deklaracji poza tym, co da się zweryfikować na obiekcie.',
  'Zapisuję ten przebieg, żeby przy następnej wizycie było wiadomo, od czego zacząć.',
  'Po kontroli dam znać, czy zgłoszone miejsca wyglądają tak samo jak w dniu spotkania.',
  'Na razie nie zamykam tematu i zostawiam go do sprawdzenia w normalnym toku kontroli.',
  'Ostatnie zdanie rozmowy dotyczyło spokojnego kontaktu, bez pośpiechu i bez dodatkowych pism.',
  'Kończę notatkę na tym, co klient uznał za warte obserwacji w najbliższych tygodniach.',
  'Wracam do obiektu w zwykłym planie kontroli i wtedy sprawdzę, czy rozmowa coś zmieniła.',
  'Nie dokładam tu nowych wniosków, dopóki nie zobaczę obiektu przy kolejnej wizycie.',
];

export const PULA_WARIANTOW = OTWARCIE.length * SRODEK.length * KONIEC.length;

const MIESIAC_W = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];

type RodzajProblemu = 'cctv' | 'ogrodzenie' | 'oswietlenie' | 'ppoz' | 'dostep' | 'obsada';

const OPIS_PROBLEMU: Record<RodzajProblemu, string[]> = {
  cctv: [
    'kontrola monitoringu wypadła negatywnie albo została opisana w uwadze',
    'sprawa kamer wróciła w ankiecie albo w notatce z obiektu',
  ],
  ogrodzenie: [
    'kontrola ogrodzenia wypadła negatywnie albo została opisana w uwadze',
    'sprawa ogrodzenia wróciła w ankiecie albo w notatce z obiektu',
  ],
  oswietlenie: [
    'kontrola oświetlenia wypadła negatywnie albo została opisana w uwadze',
    'sprawa oświetlenia wróciła w ankiecie albo w notatce z obiektu',
  ],
  ppoz: [
    'kontrola zabezpieczenia przeciwpożarowego wypadła negatywnie albo została opisana w uwadze',
    'sprawa zabezpieczenia przeciwpożarowego wróciła w ankiecie albo w notatce z obiektu',
  ],
  dostep: [
    'kontrola dostępu wypadła negatywnie albo została opisana w uwadze',
    'sprawa kontroli dostępu wróciła w ankiecie albo w notatce z obiektu',
  ],
  obsada: [
    'sprawa obsady wróciła w ankiecie albo w notatce z obiektu',
    'ciągłość obsady została zakwestionowana w ankiecie albo w notatce',
  ],
};

const ROZWIAZANIA: Record<RodzajProblemu, string[]> = {
  cctv: ['kamery z analityką przekroczenia linii', 'monitoring zdalny wybranych punktów'],
  ogrodzenie: ['naprawę albo podwyższenie ogrodzenia', 'czytelne oznakowanie stref przy bramie'],
  oswietlenie: ['doświetlenie LED z czujnikiem ruchu', 'sprawdzenie ciągów, którymi idzie obchód'],
  ppoz: ['szkolenie pracowników ochrony z dostępu do sprzętu', 'czytelne oznakowanie stref i dróg'],
  dostep: ['kontrolę dostępu na kartę', 'rejestr gości', 'procedurę wydawania i zdawania kluczy'],
  obsada: ['szkolenie pracowników ochrony', 'system kontroli obchodów'],
};

const PISMO_OTW = [
  'Szanowni Państwo, wracam do sprawy zauważonej przy kontroli tego obiektu.',
  'Dzień dobry, piszę po obchodzie, bo jedna ze spraw wymaga spokojnego uporządkowania.',
  'Szanowni Państwo, przekazuję obserwację z kontroli i propozycję, od czego można zacząć.',
  'Dzień dobry, po ostatnich wejściach na obiekt chcę nazwać sprawę, która wróciła w ankiecie.',
  'Szanowni Państwo, kieruję to pismo po kontroli, bez dokładania spraw, których nie widziałem.',
  'Dzień dobry, opisuję jedną konkretną obserwację i dwa rozwiązania do rozważenia.',
];
const PISMO_UZASADNIENIE: Record<RodzajProblemu | 'ogolne', string[]> = {
  cctv: [
    'Bez czytelnego obrazu trudniej ustalić, co wydarzyło się przy wjeździe i na terenie.',
    'Jeśli zapis z kamer zostanie niepełny, kontrola po zdarzeniu nie da spokojnej odpowiedzi.',
  ],
  ogrodzenie: [
    'Przerwa w ogrodzeniu zostawia drogę wejścia poza bramą i utrudnia obchód.',
    'Przy nieszczelnym ogrodzeniu zmiana nie ma pewności, że teren jest zamknięty.',
  ],
  oswietlenie: [
    'Słabe światło po zmroku utrudnia obchód i wydłuża czas reakcji zmiany.',
    'W nieoświetlonym dojściu łatwiej przeoczyć osobę albo przeszkodę przy wieczornej kontroli.',
  ],
  ppoz: [
    'Niedomknięte zabezpieczenie przeciwpożarowe zostawia zmianę bez jasnej informacji, gdzie jest sprzęt.',
    'Przy usterce przeciwpożarowej reakcja zależy od tego, czy pracownik potrafi wskazać sprzęt i drogę.',
  ],
  dostep: [
    'Bez stałej kontroli wejścia trudniej oddzielić osoby uprawnione od pozostałych.',
    'Jeśli nie wiadomo, kto wchodzi i po co, luka zostaje przy każdym przekazaniu służby.',
  ],
  obsada: [
    'Brak ciągłej obsady zostawia posterunek bez osoby, która może przyjąć zgłoszenie.',
    'Przy luce w obsadzie przekazanie służby i obchód nie dają się utrzymać w zwykłym rytmie.',
  ],
  ogolne: [
    'Bez konkretnej obserwacji nie wskazuję ryzyka, którego nie da się jeszcze nazwać.',
    'Ogólna ocena bez danych z kontroli mogłaby wskazać sprawę, której na obiekcie nie było.',
  ],
};
const PISMO_KONIEC = [
  'Chętnie omówię zakres możliwy do wdrożenia w najbliższym czasie.',
  'Proszę o informację, od którego punktu możemy zacząć.',
  'Jestem do dyspozycji przy wyborze rozwiązania pasującego do codziennej służby.',
  'Wystarczy krótka odpowiedź, czy możemy przygotować pierwszy krok.',
  'Mogę przyjechać na krótkie spotkanie i pokazać miejsce, którego dotyczy obserwacja.',
  'Jeśli wolą Państwo inną kolejność prac, proszę o wskazanie, co jest pilniejsze.',
];
const PISMO_OGOLNE = [
  'Na tym obiekcie nie mam jeszcze ankiety ani uwagi, z której dałoby się nazwać konkretną usterkę.',
  'Brakuje danych z kontroli, więc to pismo zostawiam jako szkic do uzupełnienia po najbliższej wizycie.',
  'Nie wpisuję tu ogólnej oceny zabezpieczeń, dopóki nie będzie obserwacji z konkretnego miesiąca.',
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function wybierz<T>(pula: T[], ziarno: number, sol: number): T {
  return pula[(ziarno + sol * 17) % pula.length];
}
function tokeny(s: string): string[] {
  return klucz(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}
function slowa(s: string): string[] {
  return tokeny(s).filter((w) => w.length > 2);
}
function zbiorTrojek(s: string): Set<string> {
  const w = slowa(s);
  const set = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) set.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return set;
}
/** Jaka część ciągów z `a` występuje też w `b`. Ostrzeżenie od 80%. */
export function udzialPowtorzen(a: string, b: string): number {
  const A = zbiorTrojek(a), B = zbiorTrojek(b);
  if (!A.size) return 0;
  let wsp = 0;
  for (const x of A) if (B.has(x)) wsp++;
  return wsp / A.size;
}
export function podobienstwo(a: string, b: string): number {
  const trojki = (s: string) => {
    const w = slowa(s);
    const set = new Set<string>();
    for (let i = 0; i + 2 < w.length; i++) set.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return set;
  };
  const A = trojki(a), B = trojki(b);
  if (!A.size || !B.size) return 0;
  let wsp = 0;
  for (const x of A) if (B.has(x)) wsp++;
  return wsp / (A.size + B.size - wsp);
}

export function zdaniaTekstu(tekst: string): string[] {
  return tekst.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}
export function kluczZdania(zdanie: string): string {
  return tokeny(zdanie).join(' ');
}
export function trojkaOtwarcia(zdanie: string): string {
  return tokeny(zdanie).slice(0, 3).join(' ');
}
export function trojkaZamkniecia(zdanie: string): string {
  const t = tokeny(zdanie);
  return t.slice(Math.max(0, t.length - 3)).join(' ');
}

export interface KontekstGeneratora {
  cfg: Config;
  okres: string;
  dane: DaneKontroli;
  poprzednie: DaneKontroli[];
  rof?: RofRow[];
  karty?: NotionObiekt[];
}

function ankietyObiektu(miesiace: DaneKontroli[], cfg: Config, idRof: number): ErpsAnkieta[] {
  const out: ErpsAnkieta[] = [];
  for (const d of miesiace) for (const a of d.ankiety ?? []) {
    const p = przypiszObiekt(a.obiekt, cfg);
    if ((p.pewnosc === 'auto' || p.pewnosc === 'reczne') && p.idRof === idRof) out.push(a);
  }
  return out;
}

function notatkaErps(dane: DaneKontroli, cfg: Config, idRof: number): { tekst: string; data: string } | undefined {
  const traf = (dane.ankiety ?? []).filter((a) => {
    const p = przypiszObiekt(a.obiekt, cfg);
    return (p.pewnosc === 'auto' || p.pewnosc === 'reczne') && p.idRof === idRof
      && klucz(a.typ) === klucz('Spotkanie z klientem')
      && klucz(a.pytanie).includes(klucz('podsumowanie'))
      && (a.uwagi ?? '').trim();
  }).sort((a, b) => b.data.localeCompare(a.data));
  const a = traf[0];
  return a ? { tekst: a.uwagi!.trim(), data: a.data } : undefined;
}

function rodzajZTekstu(tekst: string): RodzajProblemu | undefined {
  const k = klucz(tekst);
  if (k.includes('cctv') || k.includes('kamer') || k.includes('monitoring')) return 'cctv';
  if (k.includes('ogrod') || k.includes('plot') || k.includes('bram')) return 'ogrodzenie';
  if (k.includes('oswiet') || k.includes('swiat') || k.includes('led')) return 'oswietlenie';
  if (k.includes('ppoz') || k.includes('ppo') || k.includes('pozar') || k.includes('gasnic')) return 'ppoz';
  if (k.includes('dostep') || k.includes('kart') || k.includes('wejsc') || k.includes('klucz')) return 'dostep';
  if (k.includes('obsad') || k.includes('kadr')) return 'obsada';
  return undefined;
}

interface ProblemObiektu { rodzaj: RodzajProblemu; okres: string }

function problemyObiektu(ctx: KontekstGeneratora, idRof: number): ProblemObiektu[] {
  const out: ProblemObiektu[] = [];
  const widziane = new Set<string>();
  for (const a of ankietyObiektu([ctx.dane, ...ctx.poprzednie], ctx.cfg, idRof)) {
    const uwaga = (a.uwagi ?? '').trim();
    if (!/^nie$/i.test(a.odpowiedz) && !uwaga) continue;
    const rodzaj = rodzajZTekstu(`${a.pytanie} ${uwaga}`);
    if (!rodzaj || widziane.has(rodzaj)) continue;
    widziane.add(rodzaj);
    out.push({ rodzaj, okres: a.data.slice(0, 7) });
  }
  const notatki = [ctx.dane, ...ctx.poprzednie].flatMap((d) => {
    const n = d.notatki?.[String(idRof)];
    return [n?.notatkaSpotkania, n?.uwagi, d.notatkiGen?.[String(idRof)]?.tekst].filter(Boolean) as string[];
  });
  for (const tekst of notatki) {
    const rodzaj = rodzajZTekstu(tekst);
    if (!rodzaj || widziane.has(rodzaj)) continue;
    widziane.add(rodzaj);
    out.push({ rodzaj, okres: ctx.okres });
  }
  return out;
}

function liczbaOpisow(ctx: KontekstGeneratora, idRof: number): number {
  let n = 0;
  for (const a of ankietyObiektu([ctx.dane, ...ctx.poprzednie], ctx.cfg, idRof)) {
    if (/^nie$/i.test(a.odpowiedz) || (a.uwagi ?? '').trim()) n++;
  }
  for (const d of [ctx.dane, ...ctx.poprzednie]) {
    const reczna = d.notatki?.[String(idRof)];
    if (reczna?.notatkaSpotkania?.trim()) n++;
    if (reczna?.uwagi?.trim()) n++;
  }
  return n;
}

/** Stały obiekt: własny, ze stałym pracownikiem i regularnym grafikiem. Ręczny status ma pierwszeństwo. */
export function obiektStaly(o: ObiektConfig, rof?: RofRow[]): boolean {
  if (o.status === 'nie_moj' || o.status === 'nieaktywny' || o.status === 'sporadyczny' || o.status === 'niedziele') return false;
  if (o.status === 'staly') return true;
  if (!rof?.length) return o.kontroleMiesieczne === true;
  const ids = new Set([o.idRof, ...(o.idRofPolaczone ?? [])]);
  const rows = rof.filter((r) => ids.has(r.idRof));
  if (!rows.length) return false;
  const maGlownego = rows.some((r) => r.obGl === 'G');
  const dni = new Set(rows.map((r) => r.dataHarm).filter(Boolean));
  const tylkoNiedziele = [...dni].every((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0);
  return maGlownego && dni.size >= 8 && !tylkoNiedziele;
}

function tematyNotatki(problemy: ProblemObiektu[]): string[] {
  return problemy.map((p) => p.rodzaj);
}

interface Zajete { zdania: Set<string>; otwarcia: Set<string>; zamkniecia: Set<string> }
function pusteZajete(): Zajete {
  return { zdania: new Set(), otwarcia: new Set(), zamkniecia: new Set() };
}
function wolneZdanie(zdanie: string, zajete: Zajete): boolean {
  const k = kluczZdania(zdanie);
  if (!k || zajete.zdania.has(k)) return false;
  const o = trojkaOtwarcia(zdanie), z = trojkaZamkniecia(zdanie);
  return !zajete.otwarcia.has(o) && !zajete.zamkniecia.has(z);
}
function zajmij(tekst: string, zajete: Zajete) {
  for (const z of zdaniaTekstu(tekst)) {
    zajete.zdania.add(kluczZdania(z));
    zajete.otwarcia.add(trojkaOtwarcia(z));
    zajete.zamkniecia.add(trojkaZamkniecia(z));
  }
}
function wybierzWolne(pula: string[], ziarno: number, sol: number, zajete: Zajete, lokalne: Zajete): string | undefined {
  for (let i = 0; i < pula.length; i++) {
    const zd = pula[(ziarno + sol * 17 + i) % pula.length];
    if (wolneZdanie(zd, zajete) && wolneZdanie(zd, lokalne)) return zd;
  }
  return undefined;
}

function zlozNotatke(idRof: number, okres: string, wersja: number, tematy: string[], zajete: Zajete): string {
  const z = hash(`${idRof}|${okres}|${wersja}`);
  const lokalne = pusteZajete();
  const wziete: string[] = [];
  const dodaj = (pula: string[], sol: number) => {
    const zd = wybierzWolne(pula, z, sol, zajete, lokalne);
    if (!zd) return;
    wziete.push(zd);
    zajmij(zd, lokalne);
  };
  dodaj(OTWARCIE, 1);
  const prefer = tematy.flatMap((t) => PROBLEMOWE[t as RodzajProblemu] ?? []);
  const reszta = SRODEK;
  for (let i = 0; i < (prefer.length ? 2 : 3); i++) dodaj(prefer.length ? prefer : reszta, 2 + i);
  if (prefer.length) dodaj(reszta, 5);
  if (!prefer.length) dodaj(reszta, 8);
  dodaj(KONIEC, 6);
  let i = 0;
  while (wziete.join(' ').length < CEL_MIN && i < SRODEK.length) {
    dodaj(SRODEK, 20 + i);
    i++;
  }
  while (wziete.join(' ').length > CEL_MAX && wziete.length > 4) wziete.splice(wziete.length - 2, 1);
  let tekst = wziete.join(' ');
  if (tekst.length > MAX_ZNAKOW) tekst = zdaniaTekstu(tekst).slice(0, -1).join(' ');
  return tekst;
}

export interface NotatkaWidok {
  idRof: number;
  nazwa: string;
  tekst: string;
  zrodlo: 'erps' | 'propozycja' | 'edycja';
  data?: string;
  znakow: number;
  podobna?: string;
}

function ostrzezeniePodobienstwa(tekst: string, inne: { nazwa: string; tekst: string }[]): string | undefined {
  const traf = inne.find((x) => x.tekst && udzialPowtorzen(tekst, x.tekst) >= PROG_OSTRZEZENIA);
  return traf?.nazwa;
}

export function notatkiMiesiaca(ctx: KontekstGeneratora): NotatkaWidok[] {
  const obiekty = ctx.cfg.obiekty.filter((o) => obiektStaly(o, ctx.rof));
  const wynik: NotatkaWidok[] = [];
  const zajete = pusteZajete();
  const stare = ctx.poprzednie.slice(0, 3).flatMap((d) => Object.values(d.notatkiGen ?? {}).map((x) => x.tekst ?? '').concat(Object.values(d.notatki).map((n) => n.notatkaSpotkania ?? '')));
  for (const o of obiekty) {
    const nazwa = o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
    const edycja = ctx.dane.notatkiGen?.[String(o.idRof)]?.tekst;
    const erps = notatkaErps(ctx.dane, ctx.cfg, o.idRof);
    if (edycja) {
      wynik.push({ idRof: o.idRof, nazwa, tekst: edycja, zrodlo: 'edycja', znakow: edycja.length });
      zajmij(edycja, zajete);
      continue;
    }
    if (erps) {
      wynik.push({ idRof: o.idRof, nazwa, tekst: erps.tekst, zrodlo: 'erps', data: erps.data, znakow: erps.tekst.length });
      zajmij(erps.tekst, zajete);
      continue;
    }
    const wersja0 = ctx.dane.notatkiGen?.[String(o.idRof)]?.wersja ?? 0;
    const tem = tematyNotatki(problemyObiektu(ctx, o.idRof));
    let tekst = '';
    let najlepszy = '';
    let najlepsze = 1;
    for (let v = 0; v < 60; v++) {
      tekst = zlozNotatke(o.idRof, ctx.okres, wersja0 + v, tem, zajete);
      const naj = Math.max(0, ...[...wynik.map((n) => n.tekst), ...stare].map((s) => (s ? podobienstwo(tekst, s) : 0)));
      const zdaniaOk = zdaniaTekstu(tekst).every((zd) => wolneZdanie(zd, zajete));
      if (tekst.length >= MIN_ZNAKOW && tekst.length <= MAX_ZNAKOW && zdaniaOk && naj < najlepsze) { najlepsze = naj; najlepszy = tekst; }
      if (tekst.length >= MIN_ZNAKOW && tekst.length <= MAX_ZNAKOW && zdaniaOk && naj < PROG_PODOBIENSTWA) { najlepszy = tekst; break; }
    }
    tekst = najlepszy || tekst;
    zajmij(tekst, zajete);
    wynik.push({ idRof: o.idRof, nazwa, tekst, zrodlo: 'propozycja', znakow: tekst.length });
  }
  for (const n of wynik) {
    const inne = wynik.filter((x) => x.idRof !== n.idRof).map((x) => ({ nazwa: x.nazwa, tekst: x.tekst }));
    const poprzednieTego = ctx.poprzednie.slice(0, 3).flatMap((d) => {
      const t = d.notatkiGen?.[String(n.idRof)]?.tekst || d.notatki?.[String(n.idRof)]?.notatkaSpotkania || '';
      return t ? [{ nazwa: `poprzedni miesiąc ${d.okres}`, tekst: t }] : [];
    });
    n.podobna = ostrzezeniePodobienstwa(n.tekst, [...inne, ...poprzednieTego]);
  }
  return wynik;
}

export interface PismoWidok {
  idRof: number;
  nazwa: string;
  tekst: string;
  znakow: number;
  wyslane?: string;
  problemy: string[];
  doUzupelnienia: boolean;
  otwarcie: string;
  uzasadnienie: string;
  zakonczenie: string;
  podobne?: string;
}

function wybierzObiekty(ctx: KontekstGeneratora): number[] {
  if (ctx.dane.pisma?.idRof?.length === 3) return ctx.dane.pisma.idRof;
  const ostatnie = new Set(ctx.poprzednie.slice(0, 3).flatMap((d) => d.pisma?.idRof ?? []));
  const kand = ctx.cfg.obiekty.filter((o) => obiektStaly(o, ctx.rof)).map((o) => {
    const prob = problemyObiektu(ctx, o.idRof);
    return { id: o.idRof, pkt: liczbaOpisow(ctx, o.idRof) * 10 + prob.length + (ostatnie.has(o.idRof) ? -100 : 0), nazwa: o.nazwaNotion ?? String(o.idRof) };
  }).sort((a, b) => b.pkt - a.pkt || a.nazwa.localeCompare(b.nazwa, 'pl'));
  const wybrane: number[] = [];
  for (const k of kand) {
    if (wybrane.length === 3) break;
    if (ostatnie.has(k.id) && kand.some((x) => !ostatnie.has(x.id) && !wybrane.includes(x.id))) continue;
    wybrane.push(k.id);
  }
  for (const k of kand) if (wybrane.length < 3 && !wybrane.includes(k.id)) wybrane.push(k.id);
  return wybrane;
}

function miesiacW(okres: string): string {
  return MIESIAC_W[Number(okres.slice(5, 7)) - 1] ?? okres;
}

function zlozPismo(idRof: number, okres: string, wersja: number, indeks: number, problemy: ProblemObiektu[]): { tekst: string; otwarcie: string; uzasadnienie: string; zakonczenie: string; doUzupelnienia: boolean } {
  const z = hash(`pismo|${idRof}|${okres}|${wersja}`);
  const otwarcie = PISMO_OTW[(indeks + wersja) % PISMO_OTW.length];
  const pulaUzasadnienia = PISMO_UZASADNIENIE[problemy[0]?.rodzaj ?? 'ogolne'];
  const uzasadnienie = pulaUzasadnienia[(indeks + wersja) % pulaUzasadnienia.length];
  const zakonczenie = PISMO_KONIEC[(indeks + 4 + wersja) % PISMO_KONIEC.length];
  if (!problemy.length) {
    const tekst = [otwarcie, wybierz(PISMO_OGOLNE, z, 1), uzasadnienie, 'Do uzupełnienia po najbliższej kontroli, gdy będzie konkretna obserwacja.', zakonczenie, 'Z poważaniem, kierownik ochrony.'].join(' ');
    return { tekst, otwarcie, uzasadnienie, zakonczenie, doUzupelnienia: true };
  }
  const glowne = problemy.slice(0, 2);
  const obserwacja = glowne.map((p, i) => {
    const opis = wybierz(OPIS_PROBLEMU[p.rodzaj], z, i + 1);
    return `W ${miesiacW(p.okres)} ${opis}.`;
  }).join(' ');
  const rozw = [...new Set(glowne.flatMap((p) => ROZWIAZANIA[p.rodzaj]))].slice(0, 3);
  const propozycja = rozw.length === 1 ? `Proponuję ${rozw[0]}.` : `Proponuję ${rozw.slice(0, -1).join(', ')} oraz ${rozw[rozw.length - 1]}.`;
  const tekst = [otwarcie, obserwacja, uzasadnienie, propozycja, zakonczenie, 'Z poważaniem, kierownik ochrony.'].join(' ');
  return { tekst, otwarcie, uzasadnienie, zakonczenie, doUzupelnienia: false };
}

export function pismaMiesiaca(ctx: KontekstGeneratora): PismoWidok[] {
  const ids = wybierzObiekty(ctx);
  const out: PismoWidok[] = [];
  ids.forEach((id, indeks) => {
    const o = ctx.cfg.obiekty.find((x) => x.idRof === id);
    const nazwa = o?.nazwaNotion ?? o?.nazwaKrotka ?? o?.nazwaRof ?? String(id);
    const problemy = problemyObiektu(ctx, id);
    const wersja = ctx.dane.pisma?.wersje?.[String(id)] ?? 0;
    const zapisany = ctx.dane.pisma?.teksty?.[String(id)] ?? '';
    const zlozone = zlozPismo(id, ctx.okres, wersja, indeks, problemy);
    const tekst = zapisany || zlozone.tekst;
    out.push({
      idRof: id, nazwa, tekst, znakow: tekst.length, wyslane: ctx.dane.pisma?.wyslane?.[String(id)],
      problemy: problemy.map((p) => p.rodzaj), doUzupelnienia: !zapisany && zlozone.doUzupelnienia,
      otwarcie: zlozone.otwarcie, uzasadnienie: zlozone.uzasadnienie, zakonczenie: zlozone.zakonczenie,
    });
  });
  for (const p of out) {
    const inne = out.filter((x) => x.idRof !== p.idRof).map((x) => ({ nazwa: x.nazwa, tekst: x.tekst }));
    const stare = ctx.poprzednie.slice(0, 3).flatMap((d) => Object.entries(d.pisma?.teksty ?? {}).map(([id, tekst]) => ({ nazwa: `pismo ${d.okres} ${id}`, tekst })));
    p.podobne = ostrzezeniePodobienstwa(p.tekst, [...inne, ...stare]);
  }
  return out;
}

export function terminKopii(okres: string): string {
  return `${okres}-20`;
}
