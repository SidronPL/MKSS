// Czas pracy dzień po dniu. Bez salda miesięcznego: każdy konwój i czas prywatny rozliczany osobno.
import type { ErpsWiersz } from './erps';
import { naMinuty } from './erps';
import { klucz } from './text';
import { czyBiuro, dataRozliczenia } from './kontrole';

export interface WyborPrzejazdu {
  przed?: 'zadanie' | 'prywatny' | 'nie';
  po?: 'zadanie' | 'prywatny' | 'nie';
}

export interface DzienPracy {
  data: string;
  od: string;
  do: string;
  wizyty: string[];
  przejazdyMin: number;
  biuroMin: number;
  obiektyMin: number;
  sumaMin: number;
  osiemGodzin: boolean;
  poNocce: boolean;
  zMarszu: boolean;
  opis: string;
}

export interface PrzypadekCzasu {
  id: string;
  data: string;
  rodzaj: 'konwoj' | 'prywatny';
  opis: string;
  minuty: number;
  odrobione: boolean;
  odrobioneData?: string;
}

const fmt = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;

function prywatny(w: ErpsWiersz, aliasy?: Record<string, 'biuro' | 'prywatny'>): boolean {
  const a = aliasy?.[klucz(w.obiekt)];
  return a === 'prywatny' || klucz(w.typ).includes('prywat');
}

export function dniPracy(wiersze: ErpsWiersz[], aliasy?: Record<string, 'biuro' | 'prywatny'>): DzienPracy[] {
  const dni = new Map<string, ErpsWiersz[]>();
  for (const w of wiersze) {
    const data = dataRozliczenia(w.data, w.od);
    if (!dni.has(data)) dni.set(data, []);
    dni.get(data)!.push(w);
  }
  const daty = [...dni.keys()].sort();
  return daty.map((data, idx) => {
    const rows = [...dni.get(data)!].sort((a, b) => naMinuty(a.od) - naMinuty(b.od));
    const poprzedni = idx > 0 ? dni.get(daty[idx - 1]) : undefined;
    const nocPoprzednia = poprzedni?.some((w) => naMinuty(w.od) >= 22 * 60 || naMinuty(w.od) < 7 * 60);
    const start = Math.min(...rows.map((w) => naMinuty(w.od) < 7 * 60 ? naMinuty(w.od) + 1440 : naMinuty(w.od)));
    const koniec = Math.max(...rows.map((w) => {
      const a = naMinuty(w.od), b = naMinuty(w.do);
      return (b < a ? b + 1440 : b) + (naMinuty(w.od) < 7 * 60 ? 1440 : 0);
    }));
    const nocTegoDnia = rows.some((w) => naMinuty(w.od) >= 22 * 60);
    const rano = rows.filter((w) => naMinuty(w.od) < 8 * 60).sort((a, b) => naMinuty(a.od) - naMinuty(b.od));
    const zMarszu = nocTegoDnia && rano.length > 0;
    const poNocce = !!nocPoprzednia && !zMarszu;
    let obiektyMin = 0, biuroMin = 0, prywatMin = 0;
    const wizyty: string[] = [];
    for (const w of rows) {
      if (prywatny(w, aliasy)) { prywatMin += w.minuty; continue; }
      if (czyBiuro(w) || aliasy?.[klucz(w.obiekt)] === 'biuro') biuroMin += w.minuty;
      else { obiektyMin += w.minuty; if (!wizyty.includes(w.obiekt)) wizyty.push(w.obiekt); }
    }
    const rozpietosc = Math.max(0, koniec - start);
    const przejazdyMin = Math.max(0, rozpietosc - obiektyMin - biuroMin - prywatMin);
    let sumaMin = obiektyMin + biuroMin + przejazdyMin;
    let opis = 'dzień zwykły';
    if (zMarszu) {
      sumaMin = Math.max(sumaMin, 8 * 60);
      opis = 'praca z marszu od nocy do rana - pełne 8 h, bez odejmowania 1:30';
    } else if (poNocce) {
      opis = 'po nocce z przerwą - norma 10:30-17:00';
      const odN = 10 * 60 + 30, doN = 17 * 60;
      const wNormie = rows.filter((w) => naMinuty(w.od) >= odN && naMinuty(w.od) < doN);
      if (wNormie.length) sumaMin = Math.min(sumaMin, 6 * 60 + 30);
    }
    return {
      data, od: fmt(start), do: fmt(koniec), wizyty, przejazdyMin, biuroMin, obiektyMin, sumaMin,
      osiemGodzin: sumaMin >= 8 * 60, poNocce, zMarszu, opis,
    };
  });
}

export function przypadkiCzasu(wiersze: ErpsWiersz[], aliasy?: Record<string, 'biuro' | 'prywatny'>): PrzypadekCzasu[] {
  const out: PrzypadekCzasu[] = [];
  for (const w of wiersze) {
    const k = klucz(w.typ);
    const rodzaj = k.includes('konwoj') || k.includes('specjal') ? 'konwoj' : prywatny(w, aliasy) ? 'prywatny' : undefined;
    if (!rodzaj) continue;
    const data = dataRozliczenia(w.data, w.od);
    const nastepny = (() => { const d = new Date(`${data}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
    const pozniej = wiersze.filter((x) => {
      const dx = dataRozliczenia(x.data, x.od);
      return (dx === data || dx === nastepny) && x !== w && !prywatny(x, aliasy) && !klucz(x.typ).includes('konwoj');
    });
    const odrobioneMin = pozniej.reduce((s, x) => s + x.minuty, 0);
    out.push({
      id: `${w.data}|${w.od}|${klucz(w.obiekt)}`,
      data, rodzaj, opis: `${w.obiekt} ${w.od}-${w.do}`, minuty: w.minuty,
      odrobione: odrobioneMin >= w.minuty,
      odrobioneData: odrobioneMin >= w.minuty ? (pozniej[0] ? dataRozliczenia(pozniej[0].data, pozniej[0].od) : data) : undefined,
    });
  }
  return out;
}
