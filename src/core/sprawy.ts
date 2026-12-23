// Sprawy przypięte do obiektów: zamówienia, usterki, rzeczy do przekazania. Nie zerują się co miesiąc –
// wiszą do zamknięcia; zamknięte zostają w historii.

export type RodzajSprawy = 'kadra' | 'wyposazenie' | 'zamowienie' | 'usterka' | 'klient' | 'dokument' | 'przypomnienie' | 'inne';
export type StatusSprawy = 'otwarta' | 'w_toku' | 'zalatwiona';

export const RODZAJE: { id: RodzajSprawy; nazwa: string; ikona: string }[] = [
  { id: 'kadra', nazwa: 'Brak kadrowy', ikona: '👥' },
  { id: 'wyposazenie', nazwa: 'Brak wyposażenia', ikona: '🧰' },
  { id: 'zamowienie', nazwa: 'Zamówienie', ikona: '🛒' },
  { id: 'usterka', nazwa: 'Usterka / serwis', ikona: '🔧' },
  { id: 'klient', nazwa: 'Do przekazania klientowi', ikona: '🤝' },
  { id: 'dokument', nazwa: 'Dokument', ikona: '📄' },
  { id: 'przypomnienie', nazwa: 'Przypomnienie', ikona: '⏰' },
  { id: 'inne', nazwa: 'Inne', ikona: '📌' },
];
export const RODZAJ = Object.fromEntries(RODZAJE.map((r) => [r.id, r])) as Record<RodzajSprawy, (typeof RODZAJE)[number]>;
export const STATUS: Record<StatusSprawy, string> = { otwarta: 'otwarta', w_toku: 'w toku', zalatwiona: 'załatwiona' };

export interface WpisHistorii {
  kiedy: string; // ISO
  tekst: string;
  status?: string; // nowy status (zmiana statusu) – do raportów
}

export interface Sprawa {
  id: string;
  idRof?: number; // mój obiekt / obiekt drugiego kierownika
  obiektTekst?: string; // obiekt spoza list albo sprawa ogólna
  rodzaj: RodzajSprawy;
  opis: string;
  termin?: string; // RRRR-MM-DD
  wazne: boolean;
  status: StatusSprawy;
  utworzono: string;
  zamknieto?: string;
  historia: WpisHistorii[];
}

/** Rodzaje pokazywane jako alert na ekranie głównym (okno „Braki na obiektach”). */
export const RODZAJE_ALERTOWE: RodzajSprawy[] = ['kadra', 'wyposazenie', 'usterka'];
export const czyAlertowa = (s: Sprawa, dzis: string) => s.status !== 'zalatwiona' && (RODZAJE_ALERTOWE.includes(s.rodzaj) || s.wazne || (!!s.termin && s.termin < dzis));

export const czyOtwarta = (s: Sprawa) => s.status !== 'zalatwiona';
export const czyPoTerminie = (s: Sprawa, dzis: string) => czyOtwarta(s) && !!s.termin && s.termin < dzis;

/** Kolejność: po terminie → ważne → najbliższy termin → bez terminu → najnowsze. */
export function sortujSprawy(lista: Sprawa[], dzis: string): Sprawa[] {
  const waga = (s: Sprawa) => (czyPoTerminie(s, dzis) ? 0 : s.wazne ? 1 : s.termin ? 2 : 3);
  return [...lista].sort((a, b) => waga(a) - waga(b) || (a.termin ?? '9999').localeCompare(b.termin ?? '9999') || b.utworzono.localeCompare(a.utworzono));
}

export function sprawyObiektu(lista: Sprawa[], idRof: number): Sprawa[] {
  return lista.filter((s) => s.idRof === idRof && czyOtwarta(s));
}

export function zmienStatus(s: Sprawa, status: StatusSprawy, teraz = new Date().toISOString(), uwaga?: string): Sprawa {
  return {
    ...s,
    status,
    zamknieto: status === 'zalatwiona' ? teraz : undefined,
    historia: [...s.historia, { kiedy: teraz, tekst: `status: ${STATUS[status]}${uwaga ? ` – ${uwaga}` : ''}` }],
  };
}

export function dodajNotatke(s: Sprawa, tekst: string, teraz = new Date().toISOString()): Sprawa {
  return { ...s, historia: [...s.historia, { kiedy: teraz, tekst }] };
}

const dataPl = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** Lista otwartych spraw do skopiowania (np. zamówienia do maila, który wysyłasz sam). */
export function tekstSpraw(lista: Sprawa[], nazwa: (s: Sprawa) => string, dzis: string, rodzaj?: RodzajSprawy): string {
  const otwarte = sortujSprawy(lista.filter((s) => czyOtwarta(s) && (!rodzaj || s.rodzaj === rodzaj)), dzis);
  const l: string[] = [rodzaj ? `${RODZAJ[rodzaj].nazwa} – otwarte (${dataPl(dzis)})` : `Sprawy otwarte (${dataPl(dzis)})`];
  const grupy = new Map<string, Sprawa[]>();
  for (const s of otwarte) {
    const k = nazwa(s);
    if (!grupy.has(k)) grupy.set(k, []);
    grupy.get(k)!.push(s);
  }
  for (const [obiekt, sp] of grupy) {
    l.push('', `${obiekt}:`);
    for (const s of sp) l.push(`- ${rodzaj ? '' : `[${RODZAJ[s.rodzaj].nazwa}] `}${s.opis}${s.termin ? ` (termin ${dataPl(s.termin)}${czyPoTerminie(s, dzis) ? ', PO TERMINIE' : ''})` : ''}${s.status === 'w_toku' ? ' – w toku' : ''}`);
  }
  if (!otwarte.length) l.push('', 'Brak otwartych spraw.');
  return l.join('\n');
}
