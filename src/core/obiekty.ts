// Stałość obiektu: jeden filtr dla planu, pokrycia, rekomendacji, notatek i pism.
import type { ObiektConfig, RofRow, StatusObiektu } from './types';

export interface OpcjeStalosci {
  dzis?: string;
  rof?: RofRow[];
  rofPoprzedni?: RofRow[];
}

/** Status po dacie końca. Tymczasowy obiekt po `doKiedy` zachowuje się jak nieaktywny. */
export function statusEfektywny(o: ObiektConfig, dzis?: string): StatusObiektu | undefined {
  if (o.status === 'sporadyczny' && o.doKiedy && dzis && dzis > o.doKiedy) return 'nieaktywny';
  return o.status;
}

function wierszeObiektu(o: ObiektConfig, rof?: RofRow[]): RofRow[] {
  if (!rof?.length) return [];
  const ids = new Set([o.idRof, ...(o.idRofPolaczone ?? [])]);
  return rof.filter((r) => ids.has(r.idRof));
}

function obrazGrafiku(rows: RofRow[]): { jest: boolean; maGlownego: boolean; tylkoNiedziele: boolean; dniGlownego: number; zakres: number } {
  const dni = [...new Set(rows.map((r) => r.dataHarm).filter(Boolean))].sort();
  const tylkoNiedziele = dni.length > 0 && dni.every((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0);
  const dniOsoby = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.obGl !== 'G' || !r.dataHarm) continue;
    const k = r.pesel || r.nazwa;
    if (!dniOsoby.has(k)) dniOsoby.set(k, new Set());
    dniOsoby.get(k)!.add(r.dataHarm);
  }
  const dniGlownego = Math.max(0, ...[...dniOsoby.values()].map((s) => s.size));
  const zakres = dni.length >= 2
    ? Math.round((Date.parse(`${dni[dni.length - 1]}T12:00:00Z`) - Date.parse(`${dni[0]}T12:00:00Z`)) / 864e5)
    : 0;
  return { jest: rows.length > 0, maGlownego: rows.some((r) => r.obGl === 'G'), tylkoNiedziele, dniGlownego, zakres };
}

/**
 * Bez ręcznego statusu obiekt jest stały tylko przy regularnym grafiku:
 * ten sam obiekt i pracownik główny w dwóch kolejnych miesiącach,
 * albo jeden pracownik główny przez co najmniej 15 dni i co najmniej 3 tygodnie.
 * Kilka dni w jednym miesiącu nie wystarcza. Brak ROF: zostaje flaga arkusza miesięcznego.
 */
export function autoStaly(o: ObiektConfig, rof?: RofRow[], rofPoprzedni?: RofRow[]): boolean {
  if (!rof?.length && !rofPoprzedni?.length) return o.kontroleMiesieczne === true;
  const biez = obrazGrafiku(wierszeObiektu(o, rof));
  const pop = obrazGrafiku(wierszeObiektu(o, rofPoprzedni));
  if (biez.tylkoNiedziele) return false;
  if (biez.jest && pop.jest && biez.maGlownego && pop.maGlownego && !pop.tylkoNiedziele) return true;
  return biez.maGlownego && biez.dniGlownego >= 15 && biez.zakres >= 20;
}

/**
 * Własny stały i aktywny obiekt.
 * Ręczny status ma pierwszeństwo. Sporadyczny i niedzielny nie wchodzą do planu, pokrycia, notatek ani pism.
 */
export function czyStalyAktywny(o: ObiektConfig, opcje: OpcjeStalosci = {}): boolean {
  const st = statusEfektywny(o, opcje.dzis);
  if (st === 'nie_moj' || st === 'nieaktywny' || st === 'sporadyczny' || st === 'niedziele') return false;
  if (st === 'staly') return true;
  return autoStaly(o, opcje.rof, opcje.rofPoprzedni);
}

/** Obiekt nadal obsługiwany: własny, nie wyłączony i nie po dacie końca zlecenia tymczasowego. */
export function czyObslugiwany(o: ObiektConfig, dzis?: string): boolean {
  const st = statusEfektywny(o, dzis);
  return st !== 'nieaktywny' && st !== 'nie_moj';
}
