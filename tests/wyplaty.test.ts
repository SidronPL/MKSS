import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import {
  cofnijWyplate, dzisiajLokalnie, oznaczWyplate, potwierdzCalaTure, przelicz, pusteDane, tekstLicznika, tekstZestawienia,
} from '../src/core/kontrole';
import * as db from '../src/store/db';
import { wczytajKontrole, zapiszKontrole } from '../src/store/stan';

const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaNotion: 'ALFA', nazwaRof: 'ALFA TEST' },
    { idRof: 2, status: 'staly', nazwaNotion: 'BETA', nazwaRof: 'BETA TEST' },
    { idRof: 3, status: 'nieaktywny', nazwaNotion: 'GAMMA' },
    { idRof: 4, status: 'nie_moj', nazwaNotion: 'DELTA' },
  ],
};

const dane = (okres: string, extra: Partial<ReturnType<typeof pusteDane>> = {}) => ({ ...pusteDane(okres), ...extra });

describe('wypłaty ROF', () => {
  it('termin 15. i ostatni dzień, także luty zwykły i przestępny', () => {
    expect(przelicz(dane('2026-02'), cfg, undefined, undefined, { dzis: '2026-02-15' }).rof.find((r) => r.id === 'koniec')!.termin).toBe('2026-02-28');
    expect(przelicz(dane('2028-02'), cfg, undefined, undefined, { dzis: '2028-02-15' }).rof.find((r) => r.id === 'koniec')!.termin).toBe('2028-02-29');
    expect(przelicz(dane('2026-11'), cfg, undefined, undefined, { dzis: '2026-11-15' }).rof.find((r) => r.id === 'do15')).toMatchObject({ termin: '2026-11-15', poTerminie: false });
    expect(przelicz(dane('2026-11'), cfg, undefined, undefined, { dzis: '2026-11-16' }).rof.find((r) => r.id === 'do15')!.poTerminie).toBe(true);
    expect(przelicz(dane('2026-11'), cfg, undefined, undefined, { dzis: '2026-11-30' }).rof.find((r) => r.id === 'koniec')!.poTerminie).toBe(false);
    expect(przelicz(dane('2026-11'), cfg, undefined, undefined, { dzis: '2026-12-01' }).rof.find((r) => r.id === 'koniec')!.poTerminie).toBe(true);
  });

  it('po terminie tylko gdy coś zostało; suma norm nadal 10', () => {
    const r = przelicz(dane('2026-11'), cfg, undefined, undefined, { dzis: '2026-11-16' });
    expect(r.podsumowanie.normyCel).toBe(10);
    expect(r.rof.find((x) => x.id === 'do15')).toMatchObject({ zrobione: false, poTerminie: true, zrobioneIle: 0, razem: 2 });
    const pelne = oznaczWyplate(dane('2026-11'), 'do15', 'wszystkie', '2026-11-14', cfg);
    const z = przelicz(pelne, cfg, undefined, undefined, { dzis: '2026-11-16' });
    expect(z.rof.find((x) => x.id === 'do15')).toMatchObject({ zrobione: true, poTerminie: false, zrobioneIle: 2, razem: 2 });
  });

  it('zaznacz wszystkie i cofnięcie jednego obiektu', () => {
    let d = oznaczWyplate(dane('2026-12'), 'koniec', 'wszystkie', '2026-12-20', cfg);
    expect(przelicz(d, cfg).wyplaty.obiekty.every((o) => o.koniec === '2026-12-20')).toBe(true);
    d = cofnijWyplate(d, 'koniec', 1, cfg);
    const w = przelicz(d, cfg);
    expect(w.wyplaty.obiekty.find((o) => o.idRof === 1)!.koniec).toBeUndefined();
    expect(w.rof.find((r) => r.id === 'koniec')).toMatchObject({ zrobione: false, zrobioneIle: 1, razem: 2 });
    expect(w.wyplaty.obiekty[0].idRof).toBe(1); // niezrobione najpierw
  });

  it('stare potwierdzenie całej tury zostaje ważne i zgadza się z kartą Norm', () => {
    const stare = dane('2026-11', { rof: { do15: { data: '2026-11-14', utworzono: '' } } });
    const r = przelicz(stare, cfg, undefined, undefined, { dzis: '2026-11-20' });
    expect(r.rof.find((x) => x.id === 'do15')).toMatchObject({ zrobione: true, calaTura: true, poTerminie: false, data: '2026-11-14' });
    expect(r.wyplaty.tury.find((x) => x.id === 'do15')).toEqual(r.rof.find((x) => x.id === 'do15'));
    expect(tekstLicznika(r)).toContain('ROF do 15. dnia: zrobione');
    expect(tekstZestawienia(r)).toContain('ROF do 15. dnia: zrobione');
  });

  it('przełom miesiąca i roku: grudzień nie przechodzi na styczeń', () => {
    const gru = oznaczWyplate(dane('2026-12'), 'do15', 1, '2026-12-10', cfg);
    const sty = przelicz(dane('2027-01'), cfg, undefined, undefined, { dzis: '2027-01-02' });
    expect(przelicz(gru, cfg).wyplaty.obiekty.find((o) => o.idRof === 1)!.do15).toBe('2026-12-10');
    expect(sty.wyplaty.obiekty.every((o) => !o.do15 && !o.koniec)).toBe(true);
    expect(sty.rof.every((r) => !r.zrobione)).toBe(true);
  });

  it('stare dane bez nowych pól nadal się liczą', () => {
    const stare = { okres: '2026-11', importy: [], wiersze: [], trzezwosc: [], reczne: [], znaczniki: {}, decyzje: {}, notatki: {} };
    const r = przelicz(stare as ReturnType<typeof pusteDane>, cfg, undefined, undefined, { dzis: '2026-11-10' });
    expect(r.rof).toHaveLength(2);
    expect(r.wyplaty.obiekty).toHaveLength(2);
    expect(r.podsumowanie.normyCel).toBe(10);
  });

  it('dziś lokalnie nie bierze daty UTC', () => {
    const d = new Date(2026, 0, 1, 0, 30, 0); // 1 stycznia 00:30 czasu lokalnego
    expect(dzisiajLokalnie(d)).toBe('2026-01-01');
  });

  it('pusta lista obiektów: tura da się potwierdzić', () => {
    const puste = { ...cfg, obiekty: [] };
    const r0 = przelicz(dane('2026-11'), puste, undefined, undefined, { dzis: '2026-11-16' });
    expect(r0.wyplaty.obiekty).toHaveLength(0);
    expect(r0.rof.find((x) => x.id === 'do15')!.poTerminie).toBe(true);
    const r1 = przelicz(potwierdzCalaTure(dane('2026-11'), 'do15', '2026-11-16'), puste, undefined, undefined, { dzis: '2026-11-16' });
    expect(r1.rof.find((x) => x.id === 'do15')).toMatchObject({ zrobione: true, calaTura: true, poTerminie: false });
  });
});

describe('kopia wypłat', () => {
  it('nowe oznaczenia wchodzą do kopii i wracają po odtworzeniu; stary zapis bez pól się otwiera', async () => {
    await db.wyczyscWszystko();
    await db.utworz('123456');
    const zapis = oznaczWyplate(pusteDane('2026-12'), 'do15', 1, '2026-12-08', cfg);
    await zapiszKontrole(zapis);
    await db.zapisz('kontrole:2026-10', { okres: '2026-10', importy: [], wiersze: [], trzezwosc: [], reczne: [], znaczniki: {}, decyzje: {}, notatki: {} });
    const kopia = await db.eksportujKopie();
    await db.wyczyscWszystko();
    expect(await db.przywrocKopie(kopia, '123456')).toBe(true);
    const po = await wczytajKontrole('2026-12');
    expect(po.wyplaty?.do15?.['1']?.data).toBe('2026-12-08');
    const stary = await wczytajKontrole('2026-10');
    expect(stary.wyplaty).toBeUndefined();
    expect(przelicz(stary, cfg).rof).toHaveLength(2);
  });
});
