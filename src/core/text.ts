// Pomocnicze funkcje tekstowe: porównywanie nazwisk i normalizacja nazw.

export function bezOgonkow(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L');
}

const pamiecKlucza = new Map<string, string>();
export function klucz(s: string): string {
  const hit = pamiecKlucza.get(s);
  if (hit !== undefined) return hit;
  const wynik = bezOgonkow(s).toLowerCase().replace(/\s+/g, ' ').trim();
  if (pamiecKlucza.size > 8000) pamiecKlucza.clear();
  pamiecKlucza.set(s, wynik);
  return wynik;
}

/** Klucz niezależny od kolejności "Imię Nazwisko" / "Nazwisko Imię". */
export function kluczOsoby(s: string): string {
  return klucz(s).split(' ').filter(Boolean).sort().join(' ');
}

/**
 * Dopasowanie wzorca z listy wyjątków do osoby.
 * Wzorzec jednowyrazowy = samo nazwisko; dwuwyrazowy = nazwisko i imię (kolejność dowolna).
 */
export function pasujeWzorzec(wzorzec: string, nazwisko: string, imie: string): boolean {
  const w = klucz(wzorzec).split(' ').filter(Boolean);
  if (w.length === 0) return false;
  if (w.length === 1) return klucz(nazwisko) === w[0];
  return kluczOsoby(wzorzec) === kluczOsoby(`${nazwisko} ${imie}`);
}

export function liczba(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

/** Format liczby godzin jak w wykazach: 188, 160.5 */
export function fmtGodz(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function normalizujPosterunek(p: string): string {
  const t = String(p ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  const k = bezOgonkow(t);
  if (k === 'GLOWNY') return 'GŁÓWNY';
  if (k === 'GLOWNY 2' || k === 'GLOWNY II') return 'GŁÓWNY II';
  return t;
}

/** Domyślna nazwa krótka obiektu: bez ulicy i końcowego "WARSZAWA". Nadpisywana słownikiem. */
export function domyslnaNazwaKrotka(obiekt: string): string {
  let s = obiekt.split(/\s+ul\.\s*/i)[0].trim();
  s = s.replace(/\s+WARSZAWA$/i, '').trim();
  return s;
}

export interface PozostalyObiekt {
  nazwa: string;
  posterunek: string;
  stawka?: number;
  godz?: number;
  kwota?: number;
}

/** Parser kolumny "Pozostałe ob." – wpisy sklejane bez separatora. */
export function parsujPozostale(s: string): PozostalyObiekt[] {
  const out: PozostalyObiekt[] = [];
  if (!s) return out;
  const re = /(.+?), P: (.+?)(?:, S: ([\d.]+), H: ([\d.]+), KW: ([\d.]+))?(?=(?:[^,]*, P: )|$)/gs;
  for (const m of s.trim().matchAll(re)) {
    out.push({
      nazwa: m[1].trim(),
      posterunek: m[2].trim(),
      stawka: m[3] !== undefined ? Number(m[3]) : undefined,
      godz: m[4] !== undefined ? Number(m[4]) : undefined,
      kwota: m[5] !== undefined ? Number(m[5]) : undefined,
    });
  }
  return out;
}
