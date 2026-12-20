import { describe, expect, it } from 'vitest';
import { normalizujPesel, sprawdzPesel, wiek } from '../src/core/pesel';
import { normalizujPosterunek, parsujPozostale, pasujeWzorzec, domyslnaNazwaKrotka } from '../src/core/text';

// Testy jednostkowe na danych syntetycznych (bez danych osobowych).
// PESEL-e testowe wygenerowane wg algorytmu, nie należą do realnych osób.
function zSuma(dziesiec: string): string {
  const w = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
  const s = w.reduce((a, x, i) => a + x * Number(dziesiec[i]), 0);
  return dziesiec + ((10 - (s % 10)) % 10);
}

describe('PESEL', () => {
  const p2005 = zSuma('0532230811'); // ur. 23.12.2005, wiodące zero
  it('odtwarza wiodące zero z liczby', () => {
    const n = normalizujPesel(Number(p2005));
    expect(n.pesel).toBe(p2005);
    expect(n.uzupelniony).toBe(true);
    expect(n.poprawny).toBe(true);
  });
  it('odtwarza dwa zera (rocznik 2000)', () => {
    const p = zSuma('0021010123');
    expect(normalizujPesel(Number(p)).pesel).toBe(p);
  });
  it('tekst 11 cyfr bez zmian', () => {
    const p = zSuma('8501011234');
    const n = normalizujPesel(p);
    expect(n.pesel).toBe(p);
    expect(n.uzupelniony).toBe(false);
  });
  it('wykrywa błędną sumę kontrolną', () => {
    const p = zSuma('8501011234');
    const zly = p.slice(0, 10) + ((Number(p[10]) + 1) % 10);
    expect(sprawdzPesel(zly)).toBeTruthy();
    expect(normalizujPesel(zly).poprawny).toBe(false);
  });
  it('liczy wiek na koniec miesiąca', () => {
    expect(wiek(p2005, new Date(Date.UTC(2026, 10, 30)))).toBe(20);
    expect(wiek(p2005, new Date(Date.UTC(2026, 11, 23)))).toBe(21);
  });
});

describe('tekst', () => {
  it('normalizuje posterunki', () => {
    expect(normalizujPosterunek('GŁOWNY')).toBe('GŁÓWNY');
    expect(normalizujPosterunek('GLOWNY')).toBe('GŁÓWNY');
    expect(normalizujPosterunek('GŁÓWNY 2')).toBe('GŁÓWNY II');
    expect(normalizujPosterunek('DOWÓDCA')).toBe('DOWÓDCA');
  });
  it('parsuje sklejone "Pozostałe ob."', () => {
    const r = parsujPozostale('ALFA HOLDING, P: GŁÓWNY, S: 10.00, H: 24.00, KW: 240.00BETA CEE, P: GŁÓWNY, S: 10.00, H: 24.00, KW: 240.00');
    expect(r).toHaveLength(2);
    expect(r[1]).toMatchObject({ nazwa: 'BETA CEE', posterunek: 'GŁÓWNY', godz: 24 });
    const r2 = parsujPozostale('GAMMA MAT-BUD, P: GŁÓWNY');
    expect(r2).toEqual([{ nazwa: 'GAMMA MAT-BUD', posterunek: 'GŁÓWNY', stawka: undefined, godz: undefined, kwota: undefined }]);
  });
  it('dopasowuje wzorce wyjątków', () => {
    expect(pasujeWzorzec('Kowalska', 'KOWALSKA', 'Anna')).toBe(true);
    expect(pasujeWzorzec('Kowalska Anna', 'Kowalska', 'Anna')).toBe(true);
    expect(pasujeWzorzec('Anna Kowalska', 'Kowalska', 'Anna')).toBe(true);
    expect(pasujeWzorzec('Kowalska Ewa', 'Kowalska', 'Anna')).toBe(false);
  });
  it('skraca nazwy obiektów', () => {
    expect(domyslnaNazwaKrotka('ALFA WARSZAWA ul.TESTOWA 15')).toBe('ALFA');
    expect(domyslnaNazwaKrotka('BETA - MARKET BUDOWLANY ZIELONKA ul.PRÓBNA 9')).toBe('BETA - MARKET BUDOWLANY ZIELONKA');
  });
});
