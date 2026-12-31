// Alerty ROF przed zamknięciem wypłat: skoki godzin, nadgodziny, stawki 0.
import type { RofRow } from './types';

export interface AlertWyplat {
  kod: 'skok' | 'nadgodziny' | 'stawka0';
  opis: string;
}

export function alertyPrzedWyplata(biezace: RofRow[], poprzednie: RofRow[] = []): AlertWyplat[] {
  const out: AlertWyplat[] = [];
  const suma = (rows: RofRow[], pesel: string) => rows.filter((r) => r.pesel === pesel).reduce((s, r) => s + r.godz, 0);
  const osoby = new Map<string, RofRow>();
  for (const r of biezace) if (!osoby.has(r.pesel)) osoby.set(r.pesel, r);
  for (const r of osoby.values()) {
    const teraz = suma(biezace, r.pesel);
    const wczesniej = suma(poprzednie, r.pesel);
    if (r.stawka === 0 && teraz > 0) out.push({ kod: 'stawka0', opis: `${r.nazwa}: stawka 0 przy ${teraz} h.` });
    if (teraz > 168) out.push({ kod: 'nadgodziny', opis: `${r.nazwa}: ${teraz} h w miesiącu.` });
    if (wczesniej > 0 && Math.abs(teraz - wczesniej) / wczesniej >= 0.4) {
      out.push({ kod: 'skok', opis: `${r.nazwa}: godziny ${wczesniej} → ${teraz}.` });
    }
  }
  return out;
}
