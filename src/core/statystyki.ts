// Statystyki wizyt i czasu z ERPS – miesiąc do miesiąca, ogółem i per obiekt.
// Fakty: godziny wejścia/wyjścia z raportu ERPS. Założenia (jawne, opisane w UI):
//  - biuro = typ „Praca w biurze” albo obiekt, którego nazwa zaczyna się od „Biuro”,
//  - wizyta = ciąg wpisów na tym samym obiekcie tego samego dnia (doba 7:00–7:00) z przerwą ≤ 15 min,
//  - czas = suma przedziałów bez nakładania (te same minuty liczone raz).
import type { ErpsWiersz } from './erps';
import type { Config, KategoriaObiektu } from './types';
import { czyBiuro, dataRozliczenia, przypiszObiekt, type DaneKontroli, type WynikKontroli } from './kontrole';
import { klucz } from './text';
import { czyStalyAktywny } from './obiekty';
import { naMinuty } from './erps';

export { czyBiuro };
export const PRZERWA_WIZYTY = 15; // min

export type KatStat = KategoriaObiektu | 'nieprzypisane';

export interface StatObiektu {
  klucz: string;
  idRof?: number;
  nazwa: string;
  kat: KatStat;
  wizyty: number;
  czynnosci: number;
  minuty: number;
  dni: number;
  ostatnia?: string;
}

export interface StatMiesiaca {
  okres: string;
  doDnia?: number; // gdy liczone narastająco do dnia miesiąca
  ostatniDzienDanych?: string;
  maErps: boolean;
  dniPracy: number;
  wizyty: number;
  czynnosci: number;
  minutyObiekty: number;
  minutyBiuro: number;
  dniBiuro: number;
  udzialBiura: number; // 0..1 – biuro / (obiekty + biuro)
  sredniaWizyta: number; // min
  mojeOdwiedzone: number;
  mojeRazem: number;
  kontroleNorm?: number; // zaliczone wpisy norm
  normy?: string; // „x/10”
  obiekty: StatObiektu[];
}

function przedzial(od: string, doG: string): [number, number] {
  const a = naMinuty(od);
  let b = naMinuty(doG);
  if (b < a) b += 24 * 60;
  if (b === a) b = a + 1;
  return [a, b];
}

/** Scala przedziały; `luka` – dopuszczalna przerwa, która nie rozdziela (dla wizyt). Zwraca [liczba ciągów, minuty bez nakładania]. */
function scal(p: [number, number][], luka: number): [number, number] {
  if (!p.length) return [0, 0];
  const s = [...p].sort((x, y) => x[0] - y[0]);
  let ciagi = 1, koniec = s[0][1], min = 0, start = s[0][0], blokKoniec = s[0][1];
  for (let i = 1; i < s.length; i++) {
    const [a, b] = s[i];
    if (a > koniec + luka) ciagi++;
    koniec = Math.max(koniec, b);
    if (a > blokKoniec) { min += blokKoniec - start; start = a; blokKoniec = b; } else blokKoniec = Math.max(blokKoniec, b);
  }
  min += blokKoniec - start;
  return [ciagi, min];
}

/** Przesunięcie godzin wpisu po 0:00 (przed 7:00) na „dobę rozliczeniową” poprzedniego dnia. */
function wDobie(w: ErpsWiersz): { data: string; p: [number, number] } {
  const data = dataRozliczenia(w.data, w.od);
  const p = przedzial(w.od, w.do);
  return data === w.data ? { data, p } : { data, p: [p[0] + 1440, p[1] + 1440] };
}

export function statystykaMiesiaca(dane: DaneKontroli, cfg: Config, opcje: { doDnia?: number; wynik?: WynikKontroli; nastepny?: DaneKontroli; dzis?: string; rof?: import('./types').RofRow[]; rofPoprzedni?: import('./types').RofRow[] } = {}): StatMiesiaca {
  const { doDnia, wynik, nastepny } = opcje;
  // wpisy 1. dnia kolejnego miesiąca przed 7:00 należą do tego miesiąca (doba 7:00–7:00)
  const wiersze = [...dane.wiersze, ...(nastepny?.wiersze ?? [])]
    .map((w) => ({ w, ...wDobie(w) }))
    .filter((x) => x.data.startsWith(dane.okres))
    .filter((x) => doDnia === undefined || Number(x.data.slice(8, 10)) <= doDnia);

  const obiekty = new Map<string, StatObiektu & { _dni: Map<string, [number, number][]> }>();
  const dniPracy = new Set<string>();
  const biuro = new Map<string, [number, number][]>();
  let ostatni: string | undefined;

  for (const { w, data, p } of wiersze) {
    dniPracy.add(data);
    if (!ostatni || data > ostatni) ostatni = data;
    if (czyBiuro(w)) {
      if (!biuro.has(data)) biuro.set(data, []);
      biuro.get(data)!.push(p);
      continue;
    }
    const pr = przypiszObiekt(w.obiekt, cfg);
    const pewne = (pr.pewnosc === 'auto' || pr.pewnosc === 'reczne') && pr.kat && pr.idRof !== undefined;
    const k = pewne ? `${pr.kat}:${pr.idRof}` : `erps:${klucz(w.obiekt)}`;
    if (!obiekty.has(k)) {
      const moj = pewne && pr.kat === 'moj' ? cfg.obiekty.find((o) => o.idRof === pr.idRof) : undefined;
      const kis = pewne && pr.kat === 'drugi' ? cfg.obiektyDrugi.find((o) => o.idRof === pr.idRof) : undefined;
      obiekty.set(k, {
        klucz: k, idRof: pewne ? pr.idRof : undefined,
        nazwa: moj ? (moj.nazwaNotion ?? moj.nazwaKrotka ?? moj.nazwaRof ?? w.obiekt) : kis ? kis.nazwa : w.obiekt,
        kat: pewne ? pr.kat! : 'nieprzypisane',
        wizyty: 0, czynnosci: 0, minuty: 0, dni: 0, _dni: new Map(),
      });
    }
    const o = obiekty.get(k)!;
    o.czynnosci++;
    if (!o._dni.has(data)) o._dni.set(data, []);
    o._dni.get(data)!.push(p);
    if (!o.ostatnia || data > o.ostatnia) o.ostatnia = data;
  }

  const lista: StatObiektu[] = [];
  for (const { _dni, ...o } of obiekty.values()) {
    for (const p of _dni.values()) {
      const [c, m] = scal(p, PRZERWA_WIZYTY);
      o.wizyty += c;
      o.minuty += m;
    }
    o.dni = _dni.size;
    lista.push(o);
  }
  // moje obiekty z arkuszem miesięcznym bez wizyty – też w zestawieniu (z zerami)
  const arkuszowe = cfg.obiekty.filter((o) => o.kontroleMiesieczne && czyStalyAktywny(o, { dzis: opcje.dzis, rof: opcje.rof, rofPoprzedni: opcje.rofPoprzedni }));
  for (const m of arkuszowe) {
    const k = `moj:${m.idRof}`;
    if (!obiekty.has(k)) lista.push({ klucz: k, idRof: m.idRof, nazwa: m.nazwaNotion ?? m.nazwaKrotka ?? m.nazwaRof ?? String(m.idRof), kat: 'moj', wizyty: 0, czynnosci: 0, minuty: 0, dni: 0 });
  }
  lista.sort((a, b) => b.minuty - a.minuty || a.nazwa.localeCompare(b.nazwa, 'pl'));

  let minutyBiuro = 0;
  for (const p of biuro.values()) minutyBiuro += scal(p, 0)[1];
  const wizyty = lista.reduce((s, o) => s + o.wizyty, 0);
  const minutyObiekty = lista.reduce((s, o) => s + o.minuty, 0);
  const idArk = new Set(arkuszowe.map((o) => `moj:${o.idRof}`));
  const moje = lista.filter((o) => idArk.has(o.klucz));

  return {
    okres: dane.okres,
    doDnia,
    ostatniDzienDanych: ostatni,
    maErps: wiersze.length > 0 || dane.importy.length > 0,
    dniPracy: dniPracy.size,
    wizyty,
    czynnosci: lista.reduce((s, o) => s + o.czynnosci, 0),
    minutyObiekty,
    minutyBiuro,
    dniBiuro: biuro.size,
    udzialBiura: minutyObiekty + minutyBiuro ? minutyBiuro / (minutyObiekty + minutyBiuro) : 0,
    sredniaWizyta: wizyty ? minutyObiekty / wizyty : 0,
    mojeOdwiedzone: moje.filter((o) => o.wizyty > 0).length,
    mojeRazem: moje.length,
    kontroleNorm: wynik && doDnia === undefined ? wynik.normy.reduce((x, n) => x + n.pozycje.filter((p) => p.status === 'zaliczone').length, 0) : undefined,
    normy: wynik && doDnia === undefined ? `${wynik.podsumowanie.normyWykonane}/${wynik.podsumowanie.normyCel}` : undefined,
    obiekty: lista,
  };
}

// ======================= porównanie =======================

export interface Miara {
  id: keyof StatMiesiaca;
  nazwa: string;
  jednostka: 'liczba' | 'czas' | 'procent';
}

export const MIARY: Miara[] = [
  { id: 'dniPracy', nazwa: 'Dni z wpisami', jednostka: 'liczba' },
  { id: 'wizyty', nazwa: 'Wizyty na obiektach', jednostka: 'liczba' },
  { id: 'czynnosci', nazwa: 'Czynności (wpisy ERPS)', jednostka: 'liczba' },
  { id: 'minutyObiekty', nazwa: 'Czas na obiektach', jednostka: 'czas' },
  { id: 'sredniaWizyta', nazwa: 'Średni czas wizyty', jednostka: 'czas' },
  { id: 'minutyBiuro', nazwa: 'Czas w biurze', jednostka: 'czas' },
  { id: 'dniBiuro', nazwa: 'Dni z pracą w biurze', jednostka: 'liczba' },
  { id: 'udzialBiura', nazwa: 'Udział biura w czasie', jednostka: 'procent' },
  { id: 'mojeOdwiedzone', nazwa: 'Moje obiekty odwiedzone', jednostka: 'liczba' },
  { id: 'kontroleNorm', nazwa: 'Kontrole zaliczone do norm', jednostka: 'liczba' },
];

export interface WierszPorownania {
  miara: Miara;
  teraz?: number;
  wczesniej?: number;
  roznica?: number;
  procent?: number; // zmiana względna; undefined gdy brak bazy
}

export function porownaj(a: StatMiesiaca, b: StatMiesiaca | undefined): WierszPorownania[] {
  return MIARY.map((miara) => {
    const teraz = a[miara.id] as number | undefined;
    const wczesniej = b?.[miara.id] as number | undefined;
    if (teraz === undefined || wczesniej === undefined) return { miara, teraz, wczesniej };
    const roznica = teraz - wczesniej;
    const procent = miara.jednostka === 'procent' || !wczesniej ? undefined : roznica / wczesniej;
    return { miara, teraz, wczesniej, roznica, procent };
  });
}

export function formatMiary(m: Miara, v: number | undefined, znak = false): string {
  if (v === undefined) return '–';
  const z = znak && v > 0 ? '+' : znak && v < 0 ? '−' : '';
  const a = Math.abs(v);
  if (m.jednostka === 'czas') return `${z}${Math.floor(Math.round(a) / 60)}:${String(Math.round(a) % 60).padStart(2, '0')}`;
  if (m.jednostka === 'procent') return znak ? `${z}${Math.round(a * 1000) / 10} pp` : `${Math.round(a * 1000) / 10}%`;
  return `${z}${Math.round(a * 10) / 10}`;
}

/** Historia jednego obiektu przez miesiące. */
export function historiaObiektu(miesiace: StatMiesiaca[], kluczObiektu: string): { okres: string; o?: StatObiektu }[] {
  return miesiace.map((m) => ({ okres: m.okres, o: m.obiekty.find((x) => x.klucz === kluczObiektu) }));
}
