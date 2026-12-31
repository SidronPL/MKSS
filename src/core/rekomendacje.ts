// „Gdzie jechać”: ranking obiektów do najbliższej wizyty z krótkim powodem, grupowany po trasach.
// Tylko podpowiedź – na podstawie danych już w aplikacji (ERPS, checklista, sprawy, magazyn). Niczego nie zapisuje.
import type { Config } from './types';
import { POZYCJE, type ObiektKontroli, type WynikKontroli } from './kontrole';
import type { StatMiesiaca } from './statystyki';
import { czyOtwarta, czyPoTerminie, type Sprawa } from './sprawy';
import { czyOtwartaLog, poTerminie, RODZAJ_LOG, type Magazyn } from './magazyn';
import { opisLog, podobne } from './powiazania';
import { statusEfektywny } from './obiekty';

export type Priorytet = 1 | 2 | 3 | 4 | 5 | 6;
export const OPIS_PRIORYTETU: Record<Priorytet, string> = {
  1: 'Nieodwiedzony w cyklu',
  2: 'Mało wizyt / dawno',
  3: 'Brak godzin do normy',
  4: 'Checklista / sprawy na miejscu',
  5: 'Pilne do załatwienia na miejscu',
  6: 'Do załatwienia na miejscu',
};

export interface Rekomendacja {
  idRof: number;
  nazwa: string;
  trasa: string;
  cykl: ObiektKontroli['cykl'];
  priorytet: Priorytet;
  wynik: number; // im wyżej, tym pilniej (do sortowania)
  powod: string; // 1 linijka
  powody: string[]; // wszystkie powody (do rozwinięcia)
  wizytyMies: number;
  ostatniaWizyta?: string;
  dniOd?: number; // undefined = brak wizyty w tym i poprzednim miesiącu
  brakGodzin?: number; // h do normy minimalnej
  brakiChecklisty: string[];
  naMiejscu: string[]; // sprawy i logistyka do załatwienia na obiekcie
  wymagaWizyty: boolean;
  odpuszczony: boolean; // odpuszczony w tym miesiącu z powodu urlopu / L4
}

export interface WejscieRekomendacji {
  wynik: WynikKontroli;
  stat: StatMiesiaca; // statystyka tego miesiąca (wizyty, minuty na obiekcie wg ERPS)
  cfg: Config;
  sprawy: Sprawa[];
  magazyn: Magazyn;
  dzis: string; // RRRR-MM-DD
  odpuszczone?: number[]; // idRof odpuszczone z powodu urlopu / L4
}

const dniMiedzy = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function rekomendacje({ wynik, stat, cfg, sprawy, magazyn, dzis, odpuszczone = [] }: WejscieRekomendacji): Rekomendacja[] {
  const okres = wynik.okres;
  return wynik.obiekty.filter((o) => {
    const cfgOb = cfg.obiekty.find((x) => x.idRof === o.idRof);
    if (!cfgOb) return true;
    const st = statusEfektywny(cfgOb, dzis);
    return st !== 'sporadyczny' && st !== 'niedziele' && st !== 'nieaktywny' && st !== 'nie_moj';
  }).map((o) => {
    const so = stat.obiekty.find((x) => x.kat === 'moj' && x.idRof === o.idRof);
    const wizytyMies = so?.wizyty ?? 0;
    const odwiedzonyWMies = wizytyMies > 0 || (o.ostatniaWizyta ?? '').startsWith(okres);
    // ostatniaWizyta obejmuje ten i poprzedni miesiąc; brak = brak wizyty w obu
    const odpuszczony = odpuszczone.includes(o.idRof);
    const wymagaWizyty = !odpuszczony && (o.cykl === 'dwumiesieczny' ? !o.ostatniaWizyta : !odwiedzonyWMies);
    const dniOd = o.ostatniaWizyta ? Math.max(0, dniMiedzy(o.ostatniaWizyta, dzis)) : undefined;

    const cfgOb = cfg.obiekty.find((x) => x.idRof === o.idRof);
    const godz = (so?.minuty ?? 0) / 60;
    const brakGodzin = cfgOb?.minGodzin && godz < cfgOb.minGodzin ? cfgOb.minGodzin - godz : undefined;

    const KROTKO: Record<string, string> = { alkomat: 'alkomat', spotkanie: 'spotkanie', pilot: 'pilot', szkolenie: 'szkolenie' };
    // po odliczeniu urlopu / L4: obiekt bez braków = pusta lista; inaczej brakujące pozycje (wystarczy o.brakuje z nich)
    const brakiChecklisty = o.brakuje === 0 ? [] : o.pozycje.filter((p) => p.stan === 'brak').map((p) => KROTKO[p.pozycja] ?? POZYCJE.find((x) => x.id === p.pozycja)!.nazwa.toLowerCase());
    const spr = sprawy.filter((s) => s.idRof === o.idRof && czyOtwarta(s));
    // pozycja magazynu opisująca to samo co sprawa (np. „książka kluczy”) liczona raz
    const logWszystkie = magazyn.logistyka.filter((l) => l.idRof === o.idRof && czyOtwartaLog(l) && l.rodzaj !== 'zamowic');
    const log = logWszystkie.filter((l) => !spr.some((s) => podobne(s.opis, opisLog(l))));
    // pilne: sprawa ważna / po terminie, logistyka pilna / po terminie
    const pilneNaMiejscu = spr.some((s) => s.wazne || czyPoTerminie(s, dzis)) || logWszystkie.some((l) => l.pilne || poTerminie(l, dzis));
    const naMiejscu = [
      ...spr.map((s) => s.opis),
      ...log.map((l) => `${RODZAJ_LOG[l.rodzaj].nazwa.toLowerCase()}: ${l.przedmioty.join(', ') || l.tytul}`),
      ...magazyn.mundury.filter((z) => z.idRof === o.idRof && (z.status === 'na_obiekcie' || z.status === 'do_odbioru')).map((z) => `mundur ${z.pracownik}: ${z.status === 'na_obiekcie' ? 'odebrać kartę mundurową' : 'dowieźć z biura'}`),
    ];

    const powody: string[] = [];
    if (odpuszczony) powody.push('odpuszczony w tym miesiącu (urlop / L4)');
    if (wymagaWizyty) powody.push(o.cykl === 'dwumiesieczny' ? 'brak wizyty w tym i poprzednim miesiącu (cykl 2-mies.)' : 'nieodwiedzony w tym miesiącu');
    if (brakGodzin !== undefined) powody.push(`brakuje ${fmtH(brakGodzin)} h do normy ${cfgOb!.minGodzin} h (jest ${fmtH(godz)} h wg ERPS)`);
    if (naMiejscu.length) powody.push(`na miejscu: ${naMiejscu.slice(0, 2).join('; ')}${naMiejscu.length > 2 ? ` (+${naMiejscu.length - 2})` : ''}`);
    if (brakiChecklisty.length) powody.push(`checklista: ${brakiChecklisty.length === o.pozycje.length ? 'wszystko' : brakiChecklisty.join(', ')}${o.odpuszczone ? ` (wystarczy ${o.brakuje} – urlop / L4)` : ''}`);
    if (!powody.length) powody.push(`${wizytyMies} ${wizytyMies === 1 ? 'wizyta' : 'wizyt'} w miesiącu${dniOd !== undefined ? `, ostatnio ${dniOd} dni temu` : ''}`);

    const priorytet: Priorytet = naMiejscu.length && pilneNaMiejscu ? 5 : wymagaWizyty ? 1 : naMiejscu.length ? 6 : brakGodzin !== undefined ? 3 : brakiChecklisty.length ? 4 : 2;
    // w obrębie priorytetu: mniej wizyt i dłużej od ostatniej → wyżej; dodatkowe powody podbijają
    const wynikPkt =
      (odpuszczony && !naMiejscu.length ? -20000 : 0) + // urlop / L4 odpuszcza kontrole, nie sprawy do załatwienia
      (wymagaWizyty ? 10000 : 0) +
      // sprawy / dostawy na miejscu: pilne na samą górę, zwykłe tuż pod nieodwiedzonymi
      (naMiejscu.length ? (pilneNaMiejscu ? 20000 : 9000) : 0) +
      (brakGodzin !== undefined ? 3000 + brakGodzin * 50 : 0) +
      (brakiChecklisty.length + naMiejscu.length) * 400 +
      Math.max(0, 10 - wizytyMies) * 100 +
      Math.min(dniOd ?? 70, 70) * 10;

    return {
      idRof: o.idRof, nazwa: o.nazwa, trasa: o.trasa || 'Osobno', cykl: o.cykl, priorytet, wynik: wynikPkt,
      powod: (wymagaWizyty && powody.length > 1 ? powody.slice(1) : powody).slice(0, 2).join(' · '), powody, wizytyMies, ostatniaWizyta: o.ostatniaWizyta, dniOd, brakGodzin, brakiChecklisty, naMiejscu, wymagaWizyty, odpuszczony,
    };
  }).sort((a, b) => b.wynik - a.wynik || a.nazwa.localeCompare(b.nazwa, 'pl'));
}

/** Czy obiekt ma realny powód wizyty (poza samym porządkiem „mało wizyt”). */
export const maPowod = (r: Rekomendacja) => r.naMiejscu.length > 0 || (!r.odpuszczony && (r.wymagaWizyty || r.brakGodzin !== undefined || r.brakiChecklisty.length > 0));

export interface GrupaTrasy {
  trasa: string;
  obiekty: Rekomendacja[];
  wynik: number;
  zPowodem: number;
}

/** Grupy tras (bez „Osobno” – te obiekty jeździ się pojedynczo), od najpilniejszej. */
export function wgTras(lista: Rekomendacja[]): GrupaTrasy[] {
  const m = new Map<string, Rekomendacja[]>();
  for (const r of lista) {
    const k = r.trasa === 'Osobno' ? `Osobno: ${r.nazwa}` : r.trasa;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  return [...m.entries()]
    .map(([trasa, obiekty]) => ({ trasa, obiekty, wynik: obiekty.filter(maPowod).reduce((s, r) => s + r.wynik, 0) || Math.max(...obiekty.map((r) => r.wynik)) / 10, zPowodem: obiekty.filter(maPowod).length }))
    .sort((a, b) => b.wynik - a.wynik);
}

/** „Po drodze”: pozostałe obiekty z tej samej trasy, które mają powód wizyty (maks. `ile`). */
export function poDrodze(lista: Rekomendacja[], r: Rekomendacja, ile = 2): Rekomendacja[] {
  if (r.trasa === 'Osobno') return [];
  return lista.filter((x) => x.trasa === r.trasa && x.idRof !== r.idRof && maPowod(x)).slice(0, ile);
}

function fmtH(h: number): string {
  return (Math.round(h * 10) / 10).toLocaleString('pl-PL');
}
