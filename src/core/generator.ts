// Lokalny generator notatek ze spotkań i pism o zabezpieczenia. Bez AI i bez sieci.
import type { ErpsAnkieta } from './erps';
import type { Config, NotionObiekt, RofRow } from './types';
import { przypiszObiekt, type DaneKontroli } from './kontrole';
import { klucz } from './text';

export const PROG_PODOBIENSTWA = 0.34;
export const MIN_ZNAKOW = 350;
export const CEL_MIN = 400;
export const CEL_MAX = 480;
export const MAX_ZNAKOW = 560;

const OTWARCIE = [
  'Na spotkaniu z klientem omówiono bieżący stan ochrony obiektu i ustalenia na najbliższy okres.',
  'Spotkanie dotyczyło codziennej służby, kontaktu z klientem i spraw wymagających dalszej obserwacji.',
  'Podczas rozmowy z przedstawicielem klienta zebrano uwagi do organizacji ochrony i porządku na obiekcie.',
  'Kierownik ochrony przedstawił klientowi skrót obserwacji z ostatnich tygodni i przyjął zgłoszone oczekiwania.',
  'Rozmowa skupiła się na ciągłości służby, obiegu informacji i sprawach zgłaszanych przy obchodach.',
  'Ustalono, że wnioski ze spotkania zostaną sprawdzone przy kolejnych kontrolach na obiekcie.',
];
const OBSADA = [
  'Obsada była omawiana pod kątem ciągłości zmian i zastępstw, bez wskazywania danych osobowych.',
  'Zwrócono uwagę na rotację pracowników i potrzebę utrzymania stałej obsady na zmianach.',
  'Klient pytał o stabilność zespołu; potwierdzono bieżące uzupełnianie zmian zgodnie z grafikiem.',
  'Omówiono przekazanie służby i sposób zgłaszania nieobecności, żeby nie zostawiać luki na posterunku.',
  'Przyjęto, że zmiany kadrowe będą komunikowane klientowi z wyprzedzeniem, w zakresie niezbędnym do służby.',
];
const TECH = [
  'W ankietach wraca temat sprawności monitoringu i potrzeby spokojnego przeglądu obrazu z kamer.',
  'Zgłoszenia dotyczą też ogrodzenia i dostępu na teren; ustalono obserwację tych miejsc przy obchodach.',
  'Poruszono oświetlenie ciągów i miejsc słabiej widocznych po zmroku.',
  'Omówiono zabezpieczenie przeciwpożarowe i dostęp do sprzętu, bez rozstrzygania spraw technicznych na miejscu.',
  'Wizerunek służby, umundurowanie i porządek na posterunku pozostają stałym punktem kontroli.',
  'Klient zwrócił uwagę na porządek w strefie wejścia i czytelność zasad wejścia dla gości.',
];
const DOK = [
  'Dokumentacja obiektu, w tym instrukcja i dziennik szkoleń, wymaga uzupełnienia tam, gdzie są braki.',
  'Przypomniano o szkoleniach pracowników i o tym, że braki w dokumentacji trzeba domknąć w tym miesiącu.',
  'Ustalono sprawdzenie teczki obiektu i aktualności instrukcji przy najbliższej wizycie.',
  'Szkolenia stanowiskowe zostaną potwierdzone wpisem, jeśli w tym miesiącu jeszcze ich nie odnotowano.',
];
const KONIEC = [
  'Kolejne spotkanie posłuży do sprawdzenia, czy ustalenia są widoczne w codziennej służbie.',
  'Wnioski zapisano ogólnie, bez przenoszenia pojedynczych zdań z wcześniejszych notatek.',
  'Do czasu następnej kontroli obiekt pozostaje w bieżącej obserwacji kierownika.',
  'Ustalenia przekazano jako kierunek pracy, a nie jako zamkniętą listę usterek.',
  'Strony potwierdziły kontakt w razie powtórzenia się zgłoszonych spraw.',
  'Notatkę sporządzono na potrzeby wewnętrznego rejestru kontroli i rozmowy z klientem.',
];
const WSTAWSKI = [
  'Zakres ustaleń pozostaje ogólny i dotyczy całego obiektu.',
  'Nie formułowano nowych zobowiązań finansowych.',
  'Sprawy szczegółowe będą sprawdzane przy obchodzie, nie na podstawie jednego zgłoszenia.',
  'Klient prosił o rzeczowy kontakt, bez zbędnego rozbudowywania korespondencji.',
  'Ustalenia mają charakter roboczy i zostaną zweryfikowane przy następnej wizycie.',
  'Nie przenoszono do notatki pojedynczych zdań z wcześniejszych rozmów.',
  'Obserwacja obejmuje całą zmianę, a nie jeden wybrany fragment służby.',
  'Dalszy kontakt będzie rzeczowy i ograniczony do spraw ochrony.',
];
const MIESIAC = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const ROZNE = [
  'Przy wejściu sprawdzono, czy zasady dla gości są czytelne i stosowane.',
  'Omówiono sposób przekazywania uwag między zmianami bez zbędnej zwłoki.',
  'Zwrócono uwagę na miejsca, w których obchód bywa krótszy niż zakłada instrukcja.',
  'Klient oczekiwał spokojnej informacji zwrotnej po kolejnej kontroli.',
  'Ustalono, że drobne usterki będą zgłaszane od razu, a nie dopiero na spotkaniu.',
  'Poruszono widoczność posterunku i możliwość szybkiego kontaktu z pracownikiem.',
  'Sprawdzono, czy książka służby jest prowadzona czytelnie i na bieżąco.',
  'Rozmowa objęła także czas reakcji na zgłoszenie z terenu obiektu.',
  'Przyjęto, że porządek w pomieszczeniu służby pozostaje elementem codziennej kontroli.',
  'Omówiono dostęp do kluczy i sposób ich zdawania po zakończeniu zmiany.',
  'Zwrócono uwagę na oświetlenie dojścia i miejsca słabiej widoczne wieczorem.',
  'Klient pytał o stałość obsady w godzinach największego ruchu.',
  'Ustalono obserwację ogrodzenia i bramy przy najbliższych obchodach.',
  'Poruszono sprawność przycisku napadowego i sposób jego sprawdzenia.',
  'Rozmowa dotyczyła także szkoleń i potwierdzenia ich w dokumentacji obiektu.',
  'Przyjęto, że wnioski z tego spotkania wrócą przy kolejnej wizycie kierownika.',
];

export const PULA_WARIANTOW = OTWARCIE.length * OBSADA.length * TECH.length * DOK.length * KONIEC.length * WSTAWSKI.length;

const ROZWIAZANIA: { id: string; tekst: string; tagi: string[] }[] = [
  { id: 'kamery', tekst: 'kamery z analityką i detekcją przekroczenia linii', tagi: ['cctv', 'monitoring', 'kamera'] },
  { id: 'led', tekst: 'doświetlenie LED z czujnikiem ruchu', tagi: ['oswietlenie', 'swiatlo', 'led'] },
  { id: 'plot', tekst: 'naprawa lub podwyższenie ogrodzenia', tagi: ['ogrodzenie', 'plot', 'brama'] },
  { id: 'karta', tekst: 'kontrola dostępu na kartę', tagi: ['dostep', 'wejscie', 'karta'] },
  { id: 'goscie', tekst: 'rejestr gości', tagi: ['gosc', 'wejscie', 'rejestr'] },
  { id: 'napad', tekst: 'przycisk napadowy', tagi: ['napad', 'alarm', 'przycisk'] },
  { id: 'obchod', tekst: 'system kontroli obchodów', tagi: ['obchod', 'patrol'] },
  { id: 'zdalny', tekst: 'monitoring zdalny', tagi: ['cctv', 'monitoring', 'zdaln'] },
  { id: 'szkolenie', tekst: 'szkolenie pracowników ochrony', tagi: ['szkolenie', 'wizerunek', 'mundur'] },
  { id: 'klucze', tekst: 'procedura wydawania i zdawania kluczy', tagi: ['klucz', 'dostep'] },
  { id: 'znak', tekst: 'czytelne oznakowanie stref i zasad wejścia', tagi: ['oznak', 'porzadek', 'wejscie'] },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function wybierz<T>(pula: T[], ziarno: number, sol: number): T {
  return pula[(ziarno + sol * 17) % pula.length];
}
function slowa(s: string): string[] {
  return klucz(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 2);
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

function dopasuj(tekst: string, temat: string): boolean {
  return klucz(tekst).includes(temat);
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

function tematy(ctx: KontekstGeneratora, idRof: number): string[] {
  const t: string[] = [];
  const ank = ankietyObiektu([ctx.dane, ...ctx.poprzednie], ctx.cfg, idRof);
  const blob = ank.map((a) => `${a.pytanie} ${a.odpowiedz} ${a.uwagi ?? ''}`).join(' ');
  if (ank.some((a) => /^nie$/i.test(a.odpowiedz))) t.push('odpowiedzi wymagające sprawdzenia');
  if (dopasuj(blob, 'cctv') || dopasuj(blob, 'kamer')) t.push('monitoring');
  if (dopasuj(blob, 'ogrod')) t.push('ogrodzenie');
  if (dopasuj(blob, 'oswiet') || dopasuj(blob, 'swiat')) t.push('oświetlenie');
  if (dopasuj(blob, 'poz') || dopasuj(blob, 'ppo')) t.push('zabezpieczenie przeciwpożarowe');
  if (dopasuj(blob, 'wizer') || dopasuj(blob, 'mundur')) t.push('wizerunek służby');
  if (dopasuj(blob, 'porzad')) t.push('porządek');
  const osoby = (ctx.rof ?? []).filter((r) => r.idRof === idRof).length;
  if (osoby) t.push('obsada');
  const k = (ctx.karty ?? []).find((x) => x.idRof === idRof);
  if (k && (!k.teczka || !k.dziennikSzkolen || !k.instrukcja.length)) t.push('dokumentacja');
  if (ctx.dane.wiersze.some((w) => klucz(w.typ) === klucz('Szkolenie'))) t.push('szkolenia');
  if (!t.length) t.push('bieżąca służba');
  return t;
}

function zlozNotatke(idRof: number, okres: string, wersja: number, tem: string[]): string {
  const z = hash(`${idRof}|${okres}|${wersja}`);
  const zdania = [
    wybierz(OTWARCIE, z, 1),
    wybierz(OBSADA, z, 2),
    wybierz(TECH, z, 3),
    wybierz(DOK, z, 4),
    `W ${MIESIAC[Number(okres.slice(5, 7)) - 1]} punktem odniesienia są: ${tem.slice(0, 3).join(', ')}.`,
    wybierz(KONIEC, z, 6),
    wybierz(WSTAWSKI, z, 7),
    wybierz(ROZNE, z, 8),
    wybierz(ROZNE, z, 11),
  ];
  const srodek = zdania.slice(1, 8);
  if (z % 2) srodek.reverse();
  let tekst = [zdania[0], ...srodek, zdania[8]].join(' ');
  let i = 0;
  while (tekst.length < CEL_MIN && i < 8) {
    const dop = WSTAWSKI[(z + i) % WSTAWSKI.length];
    if (tekst.includes(dop)) { i++; continue; }
    if (tekst.length + 1 + dop.length > CEL_MAX && tekst.length >= MIN_ZNAKOW) break;
    tekst += ` ${dop}`;
    i++;
  }
  if (tekst.length > CEL_MAX) {
    const krotszy = tekst.slice(0, CEL_MAX).replace(/\s+\S*$/, '');
    if (krotszy.length >= MIN_ZNAKOW) tekst = /[.!?]$/.test(krotszy) ? krotszy : `${krotszy}.`;
  }
  if (tekst.length > MAX_ZNAKOW) tekst = tekst.slice(0, MAX_ZNAKOW).replace(/\s+\S*$/, '') + '.';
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

export function notatkiMiesiaca(ctx: KontekstGeneratora): NotatkaWidok[] {
  const obiekty = ctx.cfg.obiekty.filter((o) => o.status !== 'nieaktywny' && o.status !== 'nie_moj');
  const wynik: NotatkaWidok[] = [];
  for (const o of obiekty) {
    const nazwa = o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
    const edycja = ctx.dane.notatkiGen?.[String(o.idRof)]?.tekst;
    const erps = notatkaErps(ctx.dane, ctx.cfg, o.idRof);
    if (edycja) {
      wynik.push({ idRof: o.idRof, nazwa, tekst: edycja, zrodlo: 'edycja', znakow: edycja.length });
      continue;
    }
    if (erps) {
      wynik.push({ idRof: o.idRof, nazwa, tekst: erps.tekst, zrodlo: 'erps', data: erps.data, znakow: erps.tekst.length });
      continue;
    }
    const wersja0 = ctx.dane.notatkiGen?.[String(o.idRof)]?.wersja ?? 0;
    const tem = tematy(ctx, o.idRof);
    let tekst = '';
    const inne = wynik.map((n) => n.tekst);
    const stare = ctx.poprzednie.slice(0, 3).flatMap((d) => Object.values(d.notatkiGen ?? {}).map((x) => x.tekst ?? '').concat(Object.values(d.notatki).map((n) => n.notatkaSpotkania ?? '')));
    let najlepszy = '';
    let najlepsze = 1;
    for (let v = 0; v < 80; v++) {
      tekst = zlozNotatke(o.idRof, ctx.okres, wersja0 + v, tem);
      const naj = Math.max(0, ...[...inne, ...stare].map((s) => (s ? podobienstwo(tekst, s) : 0)));
      if (tekst.length >= MIN_ZNAKOW && tekst.length <= MAX_ZNAKOW && naj < najlepsze) { najlepsze = naj; najlepszy = tekst; }
      if (tekst.length >= MIN_ZNAKOW && tekst.length <= MAX_ZNAKOW && naj < PROG_PODOBIENSTWA) { najlepszy = tekst; break; }
    }
    tekst = najlepszy || tekst;
    wynik.push({ idRof: o.idRof, nazwa, tekst, zrodlo: 'propozycja', znakow: tekst.length });
  }
  for (const n of wynik) {
    if (n.zrodlo !== 'erps') continue;
    const inna = wynik.find((x) => x.idRof !== n.idRof && podobienstwo(n.tekst, x.tekst) >= PROG_PODOBIENSTWA);
    if (inna) n.podobna = inna.nazwa;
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
}

function problemyObiektu(ctx: KontekstGeneratora, idRof: number): string[] {
  const ank = ankietyObiektu([ctx.dane, ...ctx.poprzednie], ctx.cfg, idRof);
  const p: string[] = [];
  for (const a of ank) {
    if (/^nie$/i.test(a.odpowiedz) || (a.uwagi ?? '').trim()) p.push(`${a.pytanie} ${a.uwagi ?? ''}`);
  }
  const osoby = (ctx.rof ?? []).filter((r) => r.idRof === idRof).length;
  if (ctx.rof && osoby === 0) p.push('obsada');
  return p;
}

function wybierzObiekty(ctx: KontekstGeneratora): number[] {
  if (ctx.dane.pisma?.idRof?.length === 3) return ctx.dane.pisma.idRof;
  const ostatnie = new Set(ctx.poprzednie.slice(0, 3).flatMap((d) => d.pisma?.idRof ?? []));
  const kand = ctx.cfg.obiekty.filter((o) => o.status !== 'nieaktywny' && o.status !== 'nie_moj').map((o) => {
    const prob = problemyObiektu(ctx, o.idRof);
    return { id: o.idRof, pkt: prob.length * 10 + (ostatnie.has(o.idRof) ? -50 : 0), nazwa: o.nazwaNotion ?? String(o.idRof) };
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

const PISMO_OTW = [
  'Szanowni Państwo, po ostatnich kontrolach przekazuję krótką propozycję wzmocnienia zabezpieczeń.',
  'Dzień dobry, wracam do spraw zauważonych przy obchodach i w ankietach z tego obiektu.',
  'Szanowni Państwo, piszę w sprawie kilku punktów, które warto uporządkować bez przerywania służby.',
  'Dzień dobry, poniżej jest obserwacja z kontroli i propozycja rozwiązań do spokojnego rozważenia.',
];
const PISMO_RYZYKO = [
  'Jeśli luka zostanie, rośnie ryzyko wejścia osób nieuprawnionych i opóźnionej reakcji służby.',
  'Przy powtórzeniu usterki trudniej utrzymać ciągłość ochrony i szybkie przekazanie informacji.',
  'Bez poprawy słabszy punkt obiektu może utrudnić obchód i wydłużyć czas reakcji.',
  'Ryzyko dotyczy porządku na terenie oraz możliwości sprawdzenia, co działo się po zmroku.',
];
const PISMO_KONIEC = [
  'Chętnie omówię zakres możliwy do wdrożenia w najbliższym czasie.',
  'Proszę o informację, które punkty możemy przygotować wspólnie.',
  'Jestem do dyspozycji przy wyborze rozwiązań pasujących do codziennej służby.',
  'Wystarczy krótka odpowiedź, od którego punktu zacząć.',
];

function zlozPismo(idRof: number, okres: string, wersja: number, problemy: string[]): string {
  const z = hash(`pismo|${idRof}|${okres}|${wersja}`);
  const blob = problemy.join(' ');
  const pas = ROZWIAZANIA.filter((r) => r.tagi.some((t) => dopasuj(blob, t)));
  const pula = (pas.length >= 2 ? pas : ROZWIAZANIA).slice();
  const wybrane: string[] = [];
  for (let i = 0; i < pula.length && wybrane.length < 2 + (z % 3); i++) {
    const r = pula[(z + i * 3) % pula.length];
    if (!wybrane.includes(r.tekst)) wybrane.push(r.tekst);
  }
  while (wybrane.length < 2) wybrane.push(ROZWIAZANIA[(z + wybrane.length) % ROZWIAZANIA.length].tekst);
  const obserwacja = problemy.length
    ? `Na tym obiekcie wróciły sprawy dotyczące: ${[dopasuj(blob, 'cctv') || dopasuj(blob, 'kamer') ? 'monitoringu' : '', dopasuj(blob, 'ogrod') ? 'ogrodzenia' : '', dopasuj(blob, 'oswiet') ? 'oświetlenia' : '', dopasuj(blob, 'porzad') ? 'porządku' : '', dopasuj(blob, 'obsad') ? 'obsady' : ''].filter(Boolean).join(', ') || 'zabezpieczeń zgłoszonych przy kontroli'}.`
    : 'Przy bieżących kontrolach widać obszar, który warto wzmocnić, zanim stanie się utrudnieniem dla służby.';
  return [
    wybierz(PISMO_OTW, z, 1),
    obserwacja,
    wybierz(PISMO_RYZYKO, z, 2),
    `Proponuję rozważyć: ${wybrane.join('; ')}.`,
    wybierz(PISMO_KONIEC, z, 3),
    'Z poważaniem, kierownik ochrony.',
  ].join(' ');
}

export function pismaMiesiaca(ctx: KontekstGeneratora): PismoWidok[] {
  const ids = wybierzObiekty(ctx);
  const out: PismoWidok[] = [];
  for (const id of ids) {
    const o = ctx.cfg.obiekty.find((x) => x.idRof === id);
    const nazwa = o?.nazwaNotion ?? o?.nazwaKrotka ?? o?.nazwaRof ?? String(id);
    const problemy = problemyObiektu(ctx, id);
    const wersja = ctx.dane.pisma?.wersje?.[String(id)] ?? 0;
    let tekst = ctx.dane.pisma?.teksty?.[String(id)] ?? '';
    if (!tekst) {
      for (let v = 0; v < 16; v++) {
        tekst = zlozPismo(id, ctx.okres, wersja + v, problemy);
        const stare = ctx.poprzednie.slice(0, 3).flatMap((d) => Object.values(d.pisma?.teksty ?? {}));
        if ([...out.map((p) => p.tekst), ...stare].every((s) => !s || podobienstwo(tekst, s) < PROG_PODOBIENSTWA)) break;
      }
    }
    out.push({ idRof: id, nazwa, tekst, znakow: tekst.length, wyslane: ctx.dane.pisma?.wyslane?.[String(id)], problemy });
  }
  return out;
}

export function terminKopii(okres: string): string {
  return `${okres}-20`;
}
