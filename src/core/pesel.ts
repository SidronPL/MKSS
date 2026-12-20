// PESEL zawsze jako tekst 11 znaków. Eksport ROF zapisuje go jako liczbę, więc wiodące zera giną:
// odtwarzamy je dopełnieniem do 11 cyfr i potwierdzamy sumą kontrolną oraz datą urodzenia.

const WAGI = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];

export interface PeselNorm {
  pesel: string;
  raw: string;
  uzupelniony: boolean;
  poprawny: boolean;
  blad?: string;
}

export function normalizujPesel(v: unknown): PeselNorm {
  let raw: string;
  if (typeof v === 'number') raw = Number.isInteger(v) ? String(v) : String(Math.round(v));
  else raw = String(v ?? '').trim().replace(/\.0+$/, '');
  const cyfry = raw.replace(/\s/g, '');
  if (!/^\d{1,11}$/.test(cyfry)) {
    return { pesel: cyfry, raw, uzupelniony: false, poprawny: false, blad: 'PESEL nie jest ciągiem do 11 cyfr' };
  }
  const pesel = cyfry.padStart(11, '0');
  const uzupelniony = pesel !== cyfry;
  const blad = sprawdzPesel(pesel);
  return { pesel, raw, uzupelniony, poprawny: !blad, blad };
}

/** Zwraca opis błędu albo undefined, gdy PESEL jest poprawny. */
export function sprawdzPesel(p: string): string | undefined {
  if (!/^\d{11}$/.test(p)) return 'PESEL musi mieć 11 cyfr';
  const suma = WAGI.reduce((s, w, i) => s + w * Number(p[i]), 0);
  if ((10 - (suma % 10)) % 10 !== Number(p[10])) return 'niepoprawna suma kontrolna';
  if (!dataUrodzenia(p)) return 'niepoprawna data urodzenia';
  return undefined;
}

export function dataUrodzenia(p: string): Date | undefined {
  const rr = Number(p.slice(0, 2));
  const mm = Number(p.slice(2, 4));
  const dd = Number(p.slice(4, 6));
  const stulecie: Record<number, number> = { 0: 1900, 20: 2000, 40: 2100, 60: 2200, 80: 1800 };
  const off = Math.floor(mm / 20) * 20;
  const base = stulecie[off];
  if (base === undefined) return undefined;
  const m = mm - off;
  const d = new Date(Date.UTC(base + rr, m - 1, dd));
  if (d.getUTCMonth() !== m - 1 || d.getUTCDate() !== dd) return undefined;
  return d;
}

/** Wiek w pełnych latach na wskazany dzień. */
export function wiek(p: string, naDzien: Date): number | undefined {
  const ur = dataUrodzenia(p);
  if (!ur) return undefined;
  let w = naDzien.getUTCFullYear() - ur.getUTCFullYear();
  const przedUrodzinami =
    naDzien.getUTCMonth() < ur.getUTCMonth() ||
    (naDzien.getUTCMonth() === ur.getUTCMonth() && naDzien.getUTCDate() < ur.getUTCDate());
  if (przedUrodzinami) w--;
  return w;
}

/** Ostatni dzień miesiąca okresu "rrrr-mm". */
export function koniecOkresu(okres: string): Date {
  const [r, m] = okres.split('-').map(Number);
  return new Date(Date.UTC(r, m, 0));
}

export function maskujPesel(p: string): string {
  return p.length === 11 ? `${p.slice(0, 2)}*******${p.slice(9)}` : '***';
}
