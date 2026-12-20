import { describe, expect, it } from 'vitest';
import { czyPoTerminie, sortujSprawy, sprawyObiektu, tekstSpraw, zmienStatus, type Sprawa } from '../src/core/sprawy';
import { daneSkrotu, plikIcs, urlSkrotu, wydarzeniaPlanu } from '../src/core/kalendarz';
import type { PlanTygodnia } from '../src/core/kontrole';

const s = (x: Partial<Sprawa>): Sprawa => ({ id: x.id ?? 'a', rodzaj: 'zamowienie', opis: 'opis', wazne: false, status: 'otwarta', utworzono: '2026-12-01T10:00:00Z', historia: [], ...x });
const DZIS = '2026-12-20';

describe('sprawy', () => {
  const lista = [
    s({ id: '1', idRof: 1, opis: 'gaśnice', termin: '2026-12-18' }),
    s({ id: '2', idRof: 1, opis: 'legitymacje', wazne: true }),
    s({ id: '3', idRof: 2, opis: 'kamera', rodzaj: 'usterka', termin: '2026-12-23' }),
    s({ id: '4', idRof: 1, opis: 'stare', status: 'zalatwiona' }),
    s({ id: '5', opis: 'bez terminu' }),
  ];
  it('po terminie i sortowanie', () => {
    expect(czyPoTerminie(lista[0], DZIS)).toBe(true);
    expect(czyPoTerminie(lista[3], DZIS)).toBe(false);
    expect(sortujSprawy(lista, DZIS).map((x) => x.id).slice(0, 3)).toEqual(['1', '2', '3']);
  });
  it('sprawy obiektu tylko otwarte', () => {
    expect(sprawyObiektu(lista, 1).map((x) => x.id)).toEqual(['1', '2']);
  });
  it('status z historią', () => {
    const z = zmienStatus(lista[0], 'zalatwiona', '2026-12-20T12:00:00Z', 'dostarczone');
    expect(z).toMatchObject({ status: 'zalatwiona', zamknieto: '2026-12-20T12:00:00Z' });
    expect(z.historia.at(-1)!.tekst).toBe('status: załatwiona – dostarczone');
    expect(zmienStatus(z, 'otwarta').zamknieto).toBeUndefined();
  });
  it('tekst listy zamówień', () => {
    const t = tekstSpraw(lista, (x) => (x.idRof === 1 ? 'ALFA' : x.idRof === 2 ? 'BETA' : 'Ogólne'), DZIS, 'zamowienie');
    expect(t).toContain('ALFA:\n- gaśnice (termin 18.12.2026, PO TERMINIE)');
    expect(t).not.toContain('kamera');
    expect(t).not.toContain('stare');
  });
});

describe('kalendarz', () => {
  const plan: PlanTygodnia = {
    od: '2026-12-21', do: '2026-12-27', dniDoKonca: 11, uwagi: [],
    dni: [
      { data: '2026-12-21', dzien: 'poniedziałek', trasy: [{ trasa: 'Północ', obiekty: [{ idRof: 1, nazwa: 'ALFA', brakuje: ['Pilot'] }, { idRof: 2, nazwa: 'BETA', brakuje: ['Szkolenie'] }] }], normy: ['Druga zmiana'] },
      { data: '2026-12-22', dzien: 'wtorek', trasy: [], normy: ['Kontrola nocna własna 22:00–05:59'], normyOkna: [{ tekst: 'Kontrola nocna własna 22:00–05:59', od: '22:00', do: '06:00' }] },
    ],
  };
  const lista = [s({ id: '1', idRof: 1, opis: 'gaśnice; 2 szt, GP-6', termin: '2026-12-18' }), s({ id: '3', idRof: 3, opis: 'kamera', rodzaj: 'usterka', termin: '2026-12-23' }), s({ id: '9', idRof: 3, opis: 'za tydzień', termin: '2027-01-10' })];
  const w = wydarzeniaPlanu(plan, lista, (x) => `OBJ${x.idRof}`, DZIS);
  it('wydarzenia', () => {
    expect(w.map((e) => `${e.data} ${e.tytul}`)).toEqual([
      '2026-12-21 WAR8: Północ – ALFA, BETA',
      '2026-12-21 WAR8 norma: Druga zmiana',
      '2026-12-21 WAR8 ZALEGŁE: OBJ1 – gaśnice; 2 szt, GP-6',
      '2026-12-22 WAR8 norma: Kontrola nocna własna 22:00–05:59',
      '2026-12-23 WAR8 termin: OBJ3 – kamera',
    ]);
    expect(w[0].notatki).toContain('przy okazji: zamówienie – gaśnice');
  });
  it('ics', () => {
    const t = plikIcs(w, new Date('2026-12-20T10:00:00Z'));
    expect(t.split('BEGIN:VEVENT').length - 1).toBe(5);
    expect(t).toContain('DTSTART;TZID=Europe/Warsaw:20261222T220000\r\nDTEND;TZID=Europe/Warsaw:20261223T060000');
    expect(t).toContain('BEGIN:VTIMEZONE');
    expect(t).toContain('DTSTART;VALUE=DATE:20261221\r\nDTEND;VALUE=DATE:20261222');
    expect(t).toContain('SUMMARY:WAR8 ZALEGŁE: OBJ1 – gaśnice\\; 2 szt\\, GP-6');
    for (const l of t.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
  it('skrót', () => {
    const j = daneSkrotu(plan, w);
    const noc = JSON.parse(j).wydarzenia.find((e: { tytul: string }) => e.tytul.includes('nocna'));
    expect(noc).toMatchObject({ caly: false, poczatek: '2026-12-22 22:00', koniec: '2026-12-23 06:00' });
    expect(JSON.parse(j)).toMatchObject({ kalendarz: 'WAR8', od: '2026-12-21', do: '2026-12-27' });
    const u = urlSkrotu(j);
    expect(u.startsWith('shortcuts://run-shortcut?name=WAR8%20Kalendarz&input=text&text=')).toBe(true);
    expect(JSON.parse(decodeURIComponent(u.split('&text=')[1]))).toEqual(JSON.parse(j));
  });
});

describe('kalendarz: terminy logistyki', () => {
  it('termin w tygodniu i zaległy; bez tytułu (może zawierać nazwisko)', () => {
    const plan = { od: '2026-12-21', do: '2026-12-27', dni: [] } as unknown as Parameters<typeof wydarzeniaPlanu>[0];
    const w = wydarzeniaPlanu(plan, [], () => '', '2026-12-21', [
      { id: '1', tytul: 'OBJ - Klucze - Jan Kowalski', termin: '2026-12-23', obiekt: 'OBJ', rodzaj: 'Dostarczyć na obiekt' },
      { id: '2', tytul: 'x', termin: '2026-12-10', obiekt: 'OBJ2', rodzaj: 'Odebrać z obiektu' },
      { id: '3', tytul: 'y', termin: '2027-01-10', obiekt: 'OBJ3', rodzaj: 'Odebrać z obiektu' },
    ]);
    expect(w.map((e) => [e.data, e.tytul])).toEqual([
      ['2026-12-21', 'WAR8 ZALEGŁE logistyka: OBJ2 – odebrać z obiektu'],
      ['2026-12-23', 'WAR8 termin logistyka: OBJ – dostarczyć na obiekt'],
    ]);
    expect(JSON.stringify(w)).not.toContain('Kowalski');
  });
});
