import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config, type RofRow } from '../src/core/types';
import type { ErpsWiersz } from '../src/core/erps';
import { planTygodnia, przelicz, pusteDane } from '../src/core/kontrole';
import { planTras } from '../src/core/planTras';
import { rekomendacje, wgTras } from '../src/core/rekomendacje';
import { statystykaMiesiaca } from '../src/core/statystyki';
import { notatkiMiesiaca, pismaMiesiaca } from '../src/core/generator';
import { czyStalyAktywny, statusEfektywny } from '../src/core/obiekty';
import { czasPracy } from '../src/core/kontrole';

const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA TEST', nazwaNotion: 'ALFA', kontroleMiesieczne: true, trasa: 'Trasa A' },
    { idRof: 2, status: 'sporadyczny', nazwaRof: 'BETA TYMCZAS', nazwaNotion: 'BETA', kontroleMiesieczne: true, trasa: 'Trasa A', minGodzin: 4 },
    { idRof: 3, status: 'niedziele', nazwaRof: 'GAMMA NIEDZ', nazwaNotion: 'GAMMA', kontroleMiesieczne: true, trasa: 'Trasa A' },
    { idRof: 4, status: 'sporadyczny', doKiedy: '2026-12-15', nazwaRof: 'DELTA KROTKA', nazwaNotion: 'DELTA', kontroleMiesieczne: true, trasa: 'Osobno' },
  ],
};

let n = 0;
function w(obiekt: string, data: string, od = '09:00', doG = '09:40'): ErpsWiersz {
  return { idx: ++n, obiekt, typ: 'Kontrola wizerunku', inspektor: 'I', data, od, do: doG, minuty: 40, lokalizacjaZgodna: 'TAK' };
}

function rof(idRof: number, dni: string[], pesel = '90010112345'): RofRow[] {
  return dni.map((dataHarm, i) => ({
    idx: i + 2, idRof, idAdinfo: 1, inspektor: 'I', obiekt: 'X', typObiektu: '', posterunek: 'P', posterunekRaw: 'P',
    imie: 'Jan', nazwisko: 'Testowy', nazwa: 'Testowy Jan', pesel, peselRaw: pesel, peselUzupelniony: false, peselPoprawny: true,
    obGl: 'G', pozostaleOb: '', stawka: 0, dataHarm, godz: 8, godzEtat: 8, godzZlec: 0, kwota: 0, l4: 0, urlop: 0, wyplata: 0,
    typZatr: '', uwagi: '', niepelnospr: false,
  }));
}

const dni = (od: string, ile: number) => Array.from({ length: ile }, (_, i) => {
  const d = new Date(`${od}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return d.toISOString().slice(0, 10);
});

describe('obiekty tymczasowe i stałość', () => {
  it('plan tras, pokrycie, checklista i rekomendacje pomijają sporadyczne i niedzielne', () => {
    const dane = { ...pusteDane('2026-12'), wiersze: [w('BETA TYMCZAS', '2026-12-02'), w('GAMMA NIEDZ', '2026-12-03')] };
    const wynik = przelicz(dane, cfg, undefined, undefined, { dzis: '2026-12-10' });
    expect(wynik.pokrycie.map((p) => p.idRof)).toEqual([1]);
    expect(wynik.obiekty.map((o) => o.idRof)).toEqual([1]);
    expect(wynik.minGodzin).toEqual([]);
    expect(wynik.podsumowanie.pozycjeBrak).toBe(4);
    const plan = planTras(wynik, cfg, dane, [], '2026-12-10');
    const nazwy = plan.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty.map((o) => o.nazwa)));
    expect(nazwy).toContain('ALFA');
    expect(nazwy).not.toContain('BETA');
    expect(nazwy).not.toContain('GAMMA');
    expect(nazwy).not.toContain('DELTA');
    const tydzien = planTygodnia(wynik, '2026-12-07');
    const wTygodniu = tydzien.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty.map((o) => o.nazwa)));
    expect(wTygodniu.every((n) => n === 'ALFA')).toBe(true);
    const stat = statystykaMiesiaca(dane, cfg, { wynik, dzis: '2026-12-10' });
    const rek = rekomendacje({ wynik, stat, cfg, sprawy: [], magazyn: { logistyka: [], mundury: [] }, dzis: '2026-12-10' });
    expect(rek.map((r) => r.idRof)).toEqual([1]);
    expect(wgTras(rek).flatMap((g) => g.obiekty.map((o) => o.nazwa))).toEqual(['ALFA']);
  });

  it('wizyta na obiekcie tymczasowym zostaje w czasie pracy i statystyce', () => {
    const dane = { ...pusteDane('2026-12'), wiersze: [w('BETA TYMCZAS', '2026-12-02', '09:00', '10:00')] };
    const wynik = przelicz(dane, cfg, undefined, undefined, { dzis: '2026-12-10' });
    expect(czasPracy(dane.wiersze).some((d) => d.minutyNaObiektach > 0)).toBe(true);
    const stat = statystykaMiesiaca(dane, cfg, { wynik, dzis: '2026-12-10' });
    expect(stat.obiekty.find((o) => o.idRof === 2)?.wizyty).toBe(1);
    expect(stat.obiekty.some((o) => o.idRof === 2 && o.wizyty === 0)).toBe(false);
  });

  it('do daty końca obiekt jest sporadyczny, po dacie jak nieaktywny', () => {
    const delta = cfg.obiekty.find((o) => o.idRof === 4)!;
    expect(statusEfektywny(delta, '2026-12-15')).toBe('sporadyczny');
    expect(czyStalyAktywny(delta, { dzis: '2026-12-15' })).toBe(false);
    expect(statusEfektywny(delta, '2026-12-16')).toBe('nieaktywny');
    const przed = przelicz(pusteDane('2026-12'), cfg, undefined, undefined, { dzis: '2026-12-15' });
    const po = przelicz(pusteDane('2026-12'), cfg, undefined, undefined, { dzis: '2026-12-16' });
    expect(przed.pokrycie.some((p) => p.idRof === 4)).toBe(false);
    expect(po.wyplaty.obiekty.some((o) => o.idRof === 4)).toBe(false);
    expect(przed.wyplaty.obiekty.some((o) => o.idRof === 4)).toBe(true);
    expect(po.wyplaty.obiekty.some((o) => o.idRof === 2)).toBe(true);
  });

  it('notatki i pisma pomijają obiekt tymczasowy; stary zapis bez daty nadal działa', () => {
    const ctx = { cfg, okres: '2026-12', dane: pusteDane('2026-12'), poprzednie: [], dzis: '2026-12-10' };
    expect(notatkiMiesiaca(ctx).map((x) => x.idRof)).toEqual([1]);
    expect(pismaMiesiaca({ ...ctx, dane: { ...ctx.dane, pisma: { idRof: [1, 2, 3] } } }).every((p) => p.idRof === 1)).toBe(true);
    expect(pismaMiesiaca(ctx).every((p) => p.idRof === 1)).toBe(true);
    const stary = { idRof: 9, status: 'staly' as const, nazwaNotion: 'STARY', kontroleMiesieczne: true };
    expect(czyStalyAktywny(stary)).toBe(true);
    const wynik = przelicz(pusteDane('2026-12'), { ...cfg, obiekty: [stary] });
    expect(wynik.pokrycie).toHaveLength(1);
  });

  it('kilka dni w jednym miesiącu nie robi obiektu stałym; dwa miesiące albo stały pracownik główny tak', () => {
    const bez: Config['obiekty'][number] = { idRof: 8, nazwaNotion: 'EPSILON', kontroleMiesieczne: true };
    const krotki = rof(8, dni('2026-12-02', 6));
    expect(czyStalyAktywny(bez, { rof: krotki })).toBe(false);
    const osiem = rof(8, dni('2026-12-01', 8));
    expect(czyStalyAktywny(bez, { rof: osiem })).toBe(false);
    const dwaMies = czyStalyAktywny(bez, { rof: rof(8, dni('2026-12-01', 4)), rofPoprzedni: rof(8, dni('2026-11-01', 4)) });
    expect(dwaMies).toBe(true);
    const stalyPracownik = czyStalyAktywny(bez, { rof: rof(8, dni('2026-12-01', 22)) });
    expect(stalyPracownik).toBe(true);
    expect(czyStalyAktywny({ ...bez, status: 'staly' }, { rof: krotki })).toBe(true);
    expect(czyStalyAktywny({ ...bez, status: 'sporadyczny' }, { rof: rof(8, dni('2026-12-01', 22)), rofPoprzedni: rof(8, dni('2026-11-01', 22)) })).toBe(false);
  });

  it('przeliczenie z ROF nie wpuszcza krótkiego zlecenia bez ręcznego statusu do pokrycia', () => {
    const c: Config = { ...DEFAULT_CONFIG, obiekty: [
      { idRof: 1, status: 'staly', nazwaRof: 'ALFA TEST', nazwaNotion: 'ALFA', kontroleMiesieczne: true },
      { idRof: 8, nazwaRof: 'EPSILON TEST', nazwaNotion: 'EPSILON', kontroleMiesieczne: true },
    ] };
    const wynik = przelicz(pusteDane('2026-12'), c, undefined, undefined, { dzis: '2026-12-10', rofWiersze: rof(8, dni('2026-12-02', 5)) });
    expect(wynik.pokrycie.map((p) => p.nazwa)).toEqual(['ALFA']);
    const plan = planTras(wynik, c, pusteDane('2026-12'), [], '2026-12-10', [], rof(8, dni('2026-12-02', 5)));
    expect(plan.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty.map((o) => o.nazwa)))).not.toContain('EPSILON');
  });
});
