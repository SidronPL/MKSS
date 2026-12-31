// Trend obsady obiektu: osobno pracownicy z obiektem głównym i pomocnicy.
import type { RofRow } from './types';

export interface MiesiacObsady {
  okres: string;
  glowniGodz: number;
  glowniOsob: number;
  pomocGodz: number;
  pomocOsob: number;
}

export interface HistoriaPomocnika {
  nazwa: string;
  okresy: string[];
}

export function trendObsady(idRof: number, miesiace: { okres: string; rows: RofRow[] }[]): MiesiacObsady[] {
  return miesiace.map(({ okres, rows }) => {
    const na = rows.filter((r) => r.idRof === idRof);
    const glowni = na.filter((r) => r.obGl === 'G');
    const pomoc = na.filter((r) => r.obGl !== 'G');
    return {
      okres,
      glowniGodz: glowni.reduce((s, r) => s + r.godz, 0),
      glowniOsob: new Set(glowni.map((r) => r.pesel || r.nazwa)).size,
      pomocGodz: pomoc.reduce((s, r) => s + r.godz, 0),
      pomocOsob: new Set(pomoc.map((r) => r.pesel || r.nazwa)).size,
    };
  });
}

export function historiaPomocnikow(idRof: number, miesiace: { okres: string; rows: RofRow[] }[]): HistoriaPomocnika[] {
  const mapa = new Map<string, Set<string>>();
  for (const { okres, rows } of miesiace) {
    for (const r of rows.filter((x) => x.idRof === idRof && x.obGl !== 'G')) {
      const nazwa = r.nazwa || `${r.nazwisko} ${r.imie}`.trim();
      if (!mapa.has(nazwa)) mapa.set(nazwa, new Set());
      mapa.get(nazwa)!.add(okres);
    }
  }
  return [...mapa.entries()].map(([nazwa, okresy]) => ({ nazwa, okresy: [...okresy].sort() })).sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
}
