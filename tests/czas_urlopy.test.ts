import { describe, expect, it } from 'vitest';
import type { ErpsWiersz } from '../src/core/erps';
import { dniPracy, przypadkiCzasu } from '../src/core/czasDnia';
import { stanUrlopu } from '../src/core/urlopy';
import { trendObsady, historiaPomocnikow } from '../src/core/obsada';
import { alertyPrzedWyplata } from '../src/core/alertyRof';
import { przelicz, pusteDane } from '../src/core/kontrole';
import { DEFAULT_CONFIG, type Config, type RofRow } from '../src/core/types';

const w = (obiekt: string, typ: string, data: string, od: string, doG: string): ErpsWiersz => {
  const [a, b] = [od, doG].map((g) => +g.slice(0, 2) * 60 + +g.slice(3));
  return { idx: 1, obiekt, typ, inspektor: 'Inspektor Testowy', data, od, do: doG, minuty: b >= a ? b - a : b + 1440 - a, lokalizacjaZgodna: 'TAK' };
};

describe('czas pracy dnia', () => {
  it('po nocce z przerwą norma jest krótsza, a marsz od nocy liczy pełne 8 h', () => {
    const przerwa = dniPracy([
      w('ALFA', 'Kontrola nocna', '2026-12-01', '22:00', '06:00'),
      w('ALFA', 'Kontrola', '2026-12-02', '10:30', '17:00'),
    ]);
    expect(przerwa.find((d) => d.data === '2026-12-02')?.poNocce).toBe(true);
    const marsz = dniPracy([
      w('ALFA', 'Kontrola nocna', '2026-12-03', '22:00', '06:50'),
      w('BETA', 'Kontrola', '2026-12-04', '06:55', '12:00'),
    ]);
    expect(marsz.some((d) => d.zMarszu && d.osiemGodzin)).toBe(true);
  });

  it('konwój jest rozliczany osobno, bez salda miesiąca', () => {
    const p = przypadkiCzasu([
      w('KONWOJ TEST', 'Konwój', '2026-12-08', '09:00', '11:00'),
      w('ALFA', 'Kontrola', '2026-12-08', '12:00', '15:00'),
    ]);
    expect(p).toHaveLength(1);
    expect(p[0].odrobione).toBe(true);
  });
});

describe('urlopy i obsada', () => {
  it('od 2027 liczy 10 dni rehabilitacyjnych i 26 wypoczynkowych', () => {
    const s = stanUrlopu([
      { id: '1', od: '2027-02-01', do: '2027-02-02', typ: 'urlop', uwagi: 'wypoczynkowy', utworzono: '' },
      { id: '2', od: '2027-03-01', do: '2027-03-01', typ: 'urlop', uwagi: 'rehabilitacyjny', utworzono: '' },
      { id: '3', od: '2027-04-05', do: '2027-04-06', typ: 'l4', utworzono: '' },
    ], 2027);
    expect(s.limitRazem).toBe(36);
    expect(s.wypoczynkowy.wziete).toBe(2);
    expect(s.rehabilitacyjny.wziete).toBe(1);
    expect(s.l4).toBe(2);
  });

  it('trend rozdziela obiekt główny i pomocników, a historia pomocników zostaje', () => {
    const row = (okres: string, obGl: string, nazwa: string, godz: number): RofRow => ({
      idx: 1, idRof: 1, idAdinfo: 1, inspektor: '', obiekt: 'ALFA', typObiektu: '', posterunek: '', posterunekRaw: '',
      imie: nazwa, nazwisko: 'Test', nazwa, pesel: nazwa, peselRaw: nazwa, peselUzupelniony: false, peselPoprawny: true,
      obGl, pozostaleOb: '', stawka: 30, dataHarm: `${okres}-02`, godz, godzEtat: godz, godzZlec: 0, kwota: 0, l4: 0, urlop: 0, wyplata: 0, typZatr: '', uwagi: '', niepelnospr: false,
    });
    const t = trendObsady(1, [
      { okres: '2026-11', rows: [row('2026-11', 'G', 'Ala', 160), row('2026-11', 'D', 'Ola', 8)] },
      { okres: '2026-12', rows: [row('2026-12', 'G', 'Ala', 150)] },
    ]);
    expect(t[0]).toMatchObject({ glowniOsob: 1, pomocOsob: 1, pomocGodz: 8 });
    expect(historiaPomocnikow(1, [
      { okres: '2026-11', rows: [row('2026-11', 'D', 'Ola', 8)] },
      { okres: '2026-12', rows: [row('2026-12', 'G', 'Ala', 150)] },
    ])[0].nazwa).toContain('Ola');
  });

  it('alert wypłat łapie stawkę 0 i skok godzin', () => {
    const row = (godz: number, stawka: number): RofRow => ({
      idx: 1, idRof: 1, idAdinfo: 1, inspektor: '', obiekt: 'ALFA', typObiektu: '', posterunek: '', posterunekRaw: '',
      imie: 'Ala', nazwisko: 'Test', nazwa: 'Test Ala', pesel: '1', peselRaw: '1', peselUzupelniony: false, peselPoprawny: true,
      obGl: 'G', pozostaleOb: '', stawka, dataHarm: '2026-12-02', godz, godzEtat: godz, godzZlec: 0, kwota: 0, l4: 0, urlop: 0, wyplata: 0, typZatr: '', uwagi: '', niepelnospr: false,
    });
    const a = alertyPrzedWyplata([row(40, 0)], [row(100, 30)]);
    expect(a.some((x) => x.kod === 'stawka0')).toBe(true);
    expect(a.some((x) => x.kod === 'skok')).toBe(true);
  });
});

describe('runda mieszana', () => {
  const cfg: Config = {
    ...DEFAULT_CONFIG,
    obiekty: [{ idRof: 1, status: 'staly', nazwaRof: 'ALFA LOGISTYKA TESTOWA 5', nazwaNotion: 'ALFA', kontroleMiesieczne: true }],
    obiektyDrugi: [{ idRof: 90, nazwa: 'OMEGA TEST', adres: 'ul. PROBNA 3' }],
    aliasyErps: { 'omega test probna 3': { kat: 'drugi', idRof: 90 } },
  };
  it('nocka na własnym i cudzym obiekcie nie zalicza się automatycznie', () => {
    const r = przelicz({
      ...pusteDane('2026-12'),
      wiersze: [
        w('ALFA LOGISTYKA TESTOWA 5', 'Kontrola nocna', '2026-12-08', '22:10', '22:40'),
        w('OMEGA TEST PROBNA 3', 'Kontrola nocna', '2026-12-08', '23:10', '23:40'),
      ],
    }, cfg);
    expect(r.normy.find((n) => n.norma.id === 'nocWlasna')!.wykonano).toBe(0);
    expect(r.normy.find((n) => n.norma.id === 'nocWlasna')!.pozycje.some((p) => p.status === 'do_decyzji')).toBe(true);
  });

  it('decyzja bez typu przenosi wiersz na normę i do biura', () => {
    const wiersz = { idx: 1, obiekt: 'ALFA LOGISTYKA TESTOWA 5', typ: '', inspektor: 'Inspektor Testowy', data: '2026-12-10', od: '10:00', do: '10:40', minuty: 40, lokalizacjaZgodna: 'TAK' };
    const norma = przelicz({ ...pusteDane('2026-12'), wiersze: [wiersz], bezTypu: { '2026-12-10|10:00|ALFA LOGISTYKA TESTOWA 5': { wybor: 'rotacja' } } }, cfg);
    expect(norma.normy.find((n) => n.norma.id === 'rotacja')!.wykonano).toBe(1);
    const biuro = przelicz({ ...pusteDane('2026-12'), wiersze: [wiersz], bezTypu: { '2026-12-10|10:00|ALFA LOGISTYKA TESTOWA 5': { wybor: 'praca w biurze' } } }, cfg);
    expect(biuro.czas[0].minutyBiuro).toBe(40);
    expect(biuro.czas[0].minutyNaObiektach).toBe(0);
  });

  it('wybór przejazdu zmienia sumę dnia i ocenę odpracowania', () => {
    const rows = [
      w('ALFA', 'Kontrola', '2026-12-08', '08:00', '09:00'),
      w('KONWOJ TEST', 'Konwój', '2026-12-08', '09:30', '10:30'),
      w('BETA', 'Kontrola', '2026-12-08', '11:00', '11:20'),
    ];
    const bez = dniPracy(rows)[0].sumaMin;
    const zNie = dniPracy(rows, undefined, { '2026-12-08|09:30|konwoj test': { przed: 'nie', po: 'nie' } })[0].sumaMin;
    expect(zNie).toBeLessThan(bez);
    const przyp = przypadkiCzasu(rows, undefined, { '2026-12-08|09:30|konwoj test': { przed: 'zadanie', po: 'zadanie' } });
    expect(przyp[0].odrobione).toBe(true);
  });

  it('dowóz pracownika na obcym punkcie nie psuje własnej nocki', () => {
    const r = przelicz({
      ...pusteDane('2026-12'),
      wiersze: [
        w('ALFA LOGISTYKA TESTOWA 5', 'Kontrola nocna', '2026-12-09', '22:10', '22:40'),
        w('PUNKT OBCY TEST', 'Dowóz pracownika', '2026-12-09', '23:00', '23:20'),
      ],
    }, cfg);
    expect(r.normy.find((n) => n.norma.id === 'nocWlasna')!.wykonano).toBe(1);
  });
});
