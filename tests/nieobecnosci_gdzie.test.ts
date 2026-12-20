import { describe, expect, it } from 'vitest';
import { brakiObiektow, celeMiesiaca, celeObiektow, dniRobocze, najblizszyDzienPracy, obecnosc, tempo, type Nieobecnosc } from '../src/core/nieobecnosci';
import { planTygodnia, przelicz, pusteDane, type ObiektKontroli, type WynikKontroli } from '../src/core/kontrole';
import { maPowod, poDrodze, rekomendacje, wgTras } from '../src/core/rekomendacje';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import type { StatMiesiaca } from '../src/core/statystyki';

const urlop = (od: string, doD: string, typ: Nieobecnosc['typ'] = 'urlop'): Nieobecnosc => ({ id: od, od, do: doD, typ, utworzono: '' });

describe('Dni robocze i współczynnik', () => {
  it('grudzień 2026: 21 dni roboczych (weekendy, Wigilia, 25.12; 26.12 to sobota)', () => {
    expect(dniRobocze('2026-12')).toHaveLength(21);
  });
  it('kwiecień 2026: Poniedziałek Wielkanocny 06.04 wolny', () => {
    expect(dniRobocze('2026-04')).not.toContain('2026-04-06');
    expect(dniRobocze('2026-04')).toHaveLength(21);
  });
  it('za każde pełne 5 dni roboczych urlopu / L4 odpada 1/4', () => {
    const o4 = obecnosc([urlop('2026-12-11', '2026-12-15'), urlop('2026-12-21', '2026-12-21', 'l4')], '2026-12');
    expect([o4.absencja, o4.cwiartki, o4.wsp, o4.doNastepnej]).toEqual([4, 0, 1, 1]); // 11–15.12 = pt, pn, wt (weekend nie liczy się)
    expect(obecnosc([urlop('2026-12-14', '2026-12-18')], '2026-12').wsp).toBe(0.75);
    expect(obecnosc([urlop('2026-12-07', '2026-12-11'), urlop('2026-12-14', '2026-12-16', 'l4'), urlop('2026-12-17', '2026-12-18', 'l4')], '2026-12').wsp).toBe(0.5);
    expect(obecnosc([urlop('2026-12-01', '2026-12-31')], '2026-12')).toMatchObject({ cwiartki: 4, wsp: 0, doNastepnej: 0 });
  });
  it('„Inne wolne” nie zmniejsza norm', () => {
    const o = obecnosc([urlop('2026-12-14', '2026-12-18', 'inne')], '2026-12');
    expect([o.wolne, o.absencja, o.wsp]).toEqual([5, 0, 1]);
  });
  it('urlop z poprzedniego miesiąca nie wpływa', () => {
    expect(obecnosc([urlop('2026-11-20', '2026-11-30')], '2026-12').wsp).toBe(1);
  });
});

describe('Cele norm i obiektów po odliczeniu', () => {
  const cfg = DEFAULT_CONFIG as Config;
  it('bez nieobecności = baza 9', () => {
    const c = celeMiesiaca(cfg, 1, 'dol');
    expect([c.bazaSuma, c.celSuma, c.korekta, c.redukcja]).toEqual([9, 9, false, 0]);
  });
  it('1/4 mniej: 9 → 6 (w dół, o 3 mniej), 7 matematycznie', () => {
    const d = celeMiesiaca(cfg, 0.75, 'dol');
    expect([d.celSuma, d.redukcja, d.doWyboru]).toEqual([6, 3, 3]);
    expect(d.dokladnieSuma).toBeCloseTo(6.75);
    expect(celeMiesiaca(cfg, 0.75, 'mat').celSuma).toBe(7);
  });
  it('wybór odpuszczeń ograniczony do redukcji, po sztukach w normie', () => {
    const c = celeMiesiaca(cfg, 0.75, 'dol', { rotacja: 2, obserwacja: 1, popoWlasna: 1 });
    expect(c.normy.find((n) => n.id === 'rotacja')).toMatchObject({ odpuszczone: 2, cel: 0 });
    expect(c.normy.find((n) => n.id === 'popoWlasna')).toMatchObject({ odpuszczone: 0, cel: 1 });
    expect([c.wybrano, c.doWyboru]).toEqual([3, 0]);
    expect(celeMiesiaca(cfg, 0.75, 'dol', ['drugaZmiana']).normy.find((n) => n.id === 'drugaZmiana')?.cel).toBe(0); // stary zapis
    const w = przelicz(pusteDane('2026-12'), cfg, undefined, undefined, { cele: Object.fromEntries(c.normy.map((n) => [n.id, n.cel])), celSuma: c.celSuma });
    expect(w.podsumowanie.normyCel).toBe(6);
    expect(w.normy.find((n) => n.norma.id === 'rotacja')).toMatchObject({ cel: 0, celBazowy: 2, brakuje: 0 });
  });
  it('obiekty: niepełny tydzień w setnych (1/20 za dzień)', () => {
    const ids = Array.from({ length: 25 }, (_, i) => i + 1);
    const o4 = obecnosc([urlop('2026-12-14', '2026-12-17')], '2026-12');
    expect([o4.wsp, o4.wspObiekty]).toEqual([1, 0.8]); // normy bez zmian, obiekty −4/20
    expect(celeObiektow(ids, o4.wspObiekty)).toMatchObject({ cel: 20, redukcja: 5, maxOdpuszczen: 5 });
    const o7 = obecnosc([urlop('2026-12-14', '2026-12-22')], '2026-12'); // 14–18, 21, 22 = 7 dni
    expect([o7.wsp, o7.wspObiekty]).toEqual([0.75, 0.65]);
    const c = celeObiektow(ids, o7.wspObiekty, [1, 2, 99]);
    expect([c.cel, c.redukcja, c.maxOdpuszczen, c.odpuszczone, c.doWyboru]).toEqual([16.25, 8.75, 8, [1, 2], 6]);
    expect(brakiObiektow(c, 15)).toBe(1.25);
    expect(brakiObiektow(c, 17)).toBe(0);
    expect(celeObiektow(ids, 1).redukcja).toBe(0);
  });
  it('tempo pomija dni wolne', () => {
    const t = tempo([urlop('2026-12-28', '2026-12-29')], '2026-12', '2026-12-28', 4, 2);
    expect(t.dni).toEqual(['2026-12-30', '2026-12-31']);
    expect(t.kontroliNaDzien).toBe(2);
    expect(najblizszyDzienPracy([urlop('2026-12-21', '2026-12-23')], '2026-12-19')).toBe('2026-12-28');
  });
});

describe('Plan tygodnia z urlopem', () => {
  it('dni wolne bez tras i norm', () => {
    const w = przelicz(pusteDane('2026-12'), { ...DEFAULT_CONFIG, obiekty: [{ idRof: 1, status: 'staly', nazwaKrotka: 'A', kontroleMiesieczne: true, trasa: 'T1' } as never] }, undefined);
    const p = planTygodnia(w, '2026-12-07', new Map([['2026-12-07', 'Urlop'], ['2026-12-08', 'Urlop'], ['2026-12-09', 'Urlop'], ['2026-12-10', 'Urlop'], ['2026-12-11', 'Urlop']]));
    expect(p.dni.filter((d) => d.wolne).length).toBe(5);
    expect(p.dni.filter((d) => d.wolne).every((d) => !d.trasy.length && !d.normy.length)).toBe(true);
  });
});

describe('Gdzie jechać', () => {
  const ob = (idRof: number, trasa: string, ostatnia?: string, braki = 0, cykl: ObiektKontroli['cykl'] = 'miesieczny'): ObiektKontroli => ({
    idRof, nazwa: `OB${idRof}`, trasa, cykl, ostatniaWizyta: ostatnia, brakuje: braki, status: 'W trakcie', notatki: {},
    pozycje: [{ pozycja: 'alkomat', stan: braki ? 'brak' : 'zrobione', daty: [] }],
  });
  const wynik = { okres: '2026-12', normy: [], alerty: [], czas: [], nieprzypisane: [], podsumowanie: { normyWykonane: 0, normyCel: 0, pozycjeBrak: 0, pozycjeRazem: 0 },
    obiekty: [ob(1, 'T1', '2026-12-02'), ob(2, 'T1'), ob(3, 'T1', '2026-12-15', 1), ob(4, 'Osobno', '2026-11-03', 0, 'dwumiesieczny'), ob(5, 'T2', '2026-12-18')] } as unknown as WynikKontroli;
  const stat = { obiekty: [{ kat: 'moj', idRof: 1, wizyty: 1, minuty: 60 }, { kat: 'moj', idRof: 3, wizyty: 2, minuty: 120 }, { kat: 'moj', idRof: 5, wizyty: 3, minuty: 300 }] } as unknown as StatMiesiaca;
  const cfg = { ...DEFAULT_CONFIG, obiekty: [{ idRof: 5, minGodzin: 16 }] } as unknown as Config;
  const lista = rekomendacje({ wynik, stat, cfg, sprawy: [{ id: 's', idRof: 1, rodzaj: 'inne', opis: 'odebrać klucze', wazne: false, status: 'otwarta', utworzono: '', historia: [] }], magazyn: { logistyka: [], mundury: [] }, dzis: '2026-12-20' });
  it('kolejność: nieodwiedzony > brak godzin > checklista/sprawy', () => {
    expect(lista.map((r) => r.idRof).slice(0, 2)).toEqual([2, 5]);
    expect(lista[0]).toMatchObject({ priorytet: 1, wymagaWizyty: true });
    expect(lista[1].brakGodzin).toBe(11);
    expect(lista.find((r) => r.idRof === 4)?.wymagaWizyty).toBe(false); // 2-mies., wizyta w listopadzie
    expect(lista.find((r) => r.idRof === 1)?.powod).toContain('odebrać klucze');
  });
  it('obiekt odpuszczony (urlop / L4) spada na koniec i nie wymaga wizyty', () => {
    const l = rekomendacje({ wynik, stat, cfg, sprawy: [], magazyn: { logistyka: [], mundury: [] }, dzis: '2026-12-20', odpuszczone: [2] });
    expect(l[l.length - 1]).toMatchObject({ idRof: 2, odpuszczony: true, wymagaWizyty: false });
    expect(maPowod(l[l.length - 1])).toBe(false);
  });
  it('po drodze i grupy tras', () => {
    const r2 = lista.find((r) => r.idRof === 2)!;
    expect(poDrodze(lista, r2).map((r) => r.idRof).sort()).toEqual([1, 3]);
    expect(poDrodze(lista, lista.find((r) => r.idRof === 4)!)).toEqual([]);
    expect(wgTras(lista.filter(maPowod))[0].trasa).toBe('T1');
  });
});
