// Plan tras według pokrycia wizyt. Bez map i bez połączeń z siecią.
import type { Config } from './types';
import type { ErpsWiersz } from './erps';
import { celPokrycia, datyWizytPokrycia, type DaneKontroli, type WynikKontroli } from './kontrole';
import { czyRoboczy, dniMiesiaca, nieobecnoscDnia, type Nieobecnosc } from './nieobecnosci';
import { czyStalyAktywny } from './obiekty';
import type { RofRow } from './types';

export interface ObiektPlanu {
  idRof: number;
  nazwa: string;
  trasa: string;
  jest: number;
  cel: number;
  zaleglosc: number;
  dniOd?: number;
  powod: string;
  blokGodzin?: number;
}

export interface DzienPlanuTras {
  data: string;
  dzien: string;
  trasy: { trasa: string; obiekty: ObiektPlanu[] }[];
  wizyt: number;
  wolne?: string;
}

export interface PlanTras {
  okres: string;
  od: string;
  obiektyWTyle: number;
  wizytZostalo: number;
  srednioDziennie: number;
  dniRoboczych: number;
  dni: DzienPlanuTras[];
}

const DNI = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const BLOK_H = 2;

const dniMiedzy = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('pl-PL');

function nazwa(o: Config['obiekty'][number]): string {
  return o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
}

export function planTras(w: WynikKontroli, cfg: Config, dane: DaneKontroli, nieobecnosci: Nieobecnosc[], dzis: string, wiersze: ErpsWiersz[] = dane.wiersze, rof?: RofRow[], rofPoprzedni?: RofRow[]): PlanTras {
  const dniM = dniMiesiaca(w.okres);
  const nDni = dniM.length;
  const start = dzis < `${w.okres}-01` ? `${w.okres}-01` : dzis > dniM[nDni - 1] ? dniM[nDni - 1] : dzis;
  const pominDni = new Set(dane.planPominiecia?.dni ?? []);
  const pominOb = new Set(dane.planPominiecia?.obiekty ?? []);
  const daty = datyWizytPokrycia(wiersze, cfg, w.okres);
  for (const r of dane.reczne) {
    if (r.idRof === undefined || !r.data.startsWith(w.okres)) continue;
    const lista = daty.get(r.idRof) ?? [];
    if (!lista.includes(r.data)) daty.set(r.idRof, [...lista, r.data].sort());
  }
  const godz = new Map(w.minGodzin.map((g) => [g.idRof, g]));
  const pokrycie = new Map(w.pokrycie.map((p) => [p.idRof, p]));

  const obiekty = cfg.obiekty
    .filter((o) => czyStalyAktywny(o, { dzis, rof, rofPoprzedni }) && !pominOb.has(o.idRof))
    .map((o, idx) => {
      const p = pokrycie.get(o.idRof);
      const wiz = daty.get(o.idRof) ?? [];
      const jest = p?.jest ?? wiz.length;
      const cel = p?.cel ?? celPokrycia(cfg);
      return {
        idRof: o.idRof,
        nazwa: nazwa(o),
        trasa: o.trasa?.trim() || 'Osobno',
        kolejnosc: o.kolejnoscTrasy ?? idx,
        cel,
        jest,
        wizyty: [...wiz],
        godz: godz.get(o.idRof),
      };
    });

  const dniPlanu: string[] = [];
  for (const d of dniM) {
    if (d < start) continue;
    if (!czyRoboczy(d) || nieobecnoscDnia(nieobecnosci, d) || pominDni.has(d)) continue;
    dniPlanu.push(d);
  }

  const stan = obiekty.map((o) => ({ ...o, zaplanowane: 0, ostatnia: o.wizyty.at(-1) }));
  const dni: DzienPlanuTras[] = [];
  const uplyw = (d: string) => Number(d.slice(8, 10)) / nDni;
  const zaleglosc = (o: typeof stan[number], d: string) => o.cel * uplyw(d) - (o.jest + o.zaplanowane);
  const brak = (o: typeof stan[number]) => Math.max(0, o.cel - o.jest - o.zaplanowane);
  const odstep = (o: typeof stan[number], d: string, luz: boolean) => {
    if (!o.ostatnia) return true;
    const min = luz ? 1 : Math.max(1, Math.round(nDni / Math.max(1, o.cel)));
    return dniMiedzy(o.ostatnia, d) >= min;
  };

  for (let i = 0; i < dniPlanu.length; i++) {
    const d = dniPlanu[i];
    const zostaloDni = dniPlanu.length - i;
    const wizytZostalo = stan.reduce((s, o) => s + brak(o), 0);
    const limit = Math.max(1, Math.ceil(wizytZostalo / Math.max(1, zostaloDni)));
    const luz = zostaloDni <= wizytZostalo; // pod koniec miesiąca luzuj odstęp, gdy inaczej nie zdążysz
    const kand = stan.filter((o) => brak(o) > 0 && odstep(o, d, luz));
    kand.sort((a, b) => zaleglosc(b, d) - zaleglosc(a, d) || dniMiedzy(b.ostatnia ?? `${w.okres}-01`, d) - dniMiedzy(a.ostatnia ?? `${w.okres}-01`, d) || brak(b) - brak(a) || a.nazwa.localeCompare(b.nazwa, 'pl'));
    const wybrane = new Map<string, typeof stan>();
    let wizyt = 0;
    for (const o of kand) {
      if (wizyt >= limit && wybrane.size) break;
      const klucz = o.trasa === 'Osobno' ? `Osobno: ${o.nazwa}` : o.trasa;
      if (wybrane.has(klucz)) continue;
      const grupa = o.trasa === 'Osobno'
        ? [o]
        : stan.filter((x) => x.trasa === o.trasa && brak(x) > 0 && odstep(x, d, luz) && (x.idRof === o.idRof || zaleglosc(x, d) > -0.5));
      grupa.sort((a, b) => a.kolejnosc - b.kolejnosc || a.nazwa.localeCompare(b.nazwa, 'pl'));
      wybrane.set(klucz, grupa);
      wizyt += grupa.length;
      for (const g of grupa) {
        g.zaplanowane++;
        (g as { ostatniaPrzed?: string }).ostatniaPrzed = g.ostatnia;
        g.ostatnia = d;
      }
    }
    // minGodzin: brakujące godziny proporcjonalnie, w blokach, przy obiekcie już w planie albo gdy godziny są w tyle
    for (const o of stan) {
      if (!o.godz || o.godz.brakuje <= 0) continue;
      const oczek = o.godz.min * uplyw(d);
      if (o.godz.jest + o.zaplanowane * BLOK_H >= oczek && !wybraneHas(wybrane, o.idRof)) continue;
      if (!odstep(o, d, true) && !wybraneHas(wybrane, o.idRof)) continue;
      if (wybraneHas(wybrane, o.idRof)) continue;
      if (wizyt >= limit + 1) continue;
      const klucz = o.trasa === 'Osobno' ? `Osobno: ${o.nazwa}` : o.trasa;
      const grupa = wybrane.get(klucz) ?? [];
      grupa.push(o);
      grupa.sort((a, b) => a.kolejnosc - b.kolejnosc || a.nazwa.localeCompare(b.nazwa, 'pl'));
      wybrane.set(klucz, grupa);
      o.zaplanowane++;
      (o as { ostatniaPrzed?: string }).ostatniaPrzed = o.ostatnia;
      o.ostatnia = d;
      wizyt++;
    }
    if (!wybrane.size) continue;
    dni.push({
      data: d,
      dzien: DNI[new Date(`${d}T12:00:00Z`).getUTCDay()],
      wizyt,
      trasy: [...wybrane.entries()].map(([trasa, grupa]) => ({
        trasa: trasa.startsWith('Osobno:') ? 'Osobno' : trasa,
        obiekty: grupa.map((o) => ({ ...opis(o, d, nDni), idRof: o.idRof, trasa: o.trasa })),
      })),
    });
  }

  const wizytZostalo = obiekty.reduce((s, o) => s + Math.max(0, o.cel - o.jest), 0);
  return {
    okres: w.okres,
    od: start,
    obiektyWTyle: stan.filter((o) => zaleglosc(o, start) > 0.05).length,
    wizytZostalo,
    srednioDziennie: dniPlanu.length ? Math.round((wizytZostalo / dniPlanu.length) * 10) / 10 : 0,
    dniRoboczych: dniPlanu.length,
    dni,
  };
}

function wybraneHas(wybrane: Map<string, { idRof: number }[]>, id: number): boolean {
  return [...wybrane.values()].some((g) => g.some((o) => o.idRof === id));
}

function opis(o: { nazwa: string; jest: number; cel: number; zaplanowane: number; ostatnia?: string; ostatniaPrzed?: string; godz?: { brakuje: number; min: number; jest: number } }, d: string, nDni: number): ObiektPlanu {
  const wykonane = o.jest; // powód liczony od stanu przed planem, bez przyszłych wizyt
  const zal = o.cel * (Number(d.slice(8, 10)) / nDni) - wykonane;
  const ostatnio = o.ostatniaPrzed && o.ostatniaPrzed < d ? dniMiedzy(o.ostatniaPrzed, d) : undefined;
  const czesci = [`${wykonane}/${o.cel}`, `zaległość ${fmt(zal)}`];
  if (ostatnio !== undefined) czesci.push(`ostatnio ${ostatnio} ${ostatnio === 1 ? 'dzień' : 'dni'} temu`);
  else czesci.push('brak wizyty w tym miesiącu');
  let blok: number | undefined;
  if (o.godz && o.godz.brakuje > 0) {
    blok = Math.min(BLOK_H, Math.ceil(o.godz.brakuje * 10) / 10);
    czesci.push(`blok ${fmt(blok)} h`);
  }
  return { idRof: 0, nazwa: o.nazwa, trasa: '', jest: wykonane, cel: o.cel, zaleglosc: zal, dniOd: ostatnio, powod: czesci.join(', '), blokGodzin: blok };
}

export function tekstPlanuTras(p: PlanTras, data?: string): string {
  const dni = data ? p.dni.filter((d) => d.data === data) : p.dni;
  const l = [`Plan tras ${p.okres}`, `Obiekty w tyle: ${p.obiektyWTyle}`, `Wizyty zostały: ${p.wizytZostalo}`, `Średnio dziennie: ${fmt(p.srednioDziennie)}`];
  for (const d of dni) {
    l.push('', `${d.dzien} ${d.data.slice(8, 10)}.${d.data.slice(5, 7)} - wizyt ok. ${d.wizyt}`);
    for (const t of d.trasy) {
      l.push(t.trasa === 'Osobno' ? 'Osobno:' : `${t.trasa}:`);
      for (const o of t.obiekty) l.push(`- ${o.nazwa}: ${o.powod}`);
    }
  }
  return l.join('\n');
}
