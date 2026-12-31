import { describe, expect, it } from 'vitest';
import { celeMiesiaca, celeObiektow, dniRobocze, najblizszyDzienPracy, obecnosc, tempo, type Nieobecnosc } from '../src/core/nieobecnosci';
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
  it('bez nieobecności = baza 11', () => {
    const c = celeMiesiaca(cfg, 1, 'dol');
    expect([c.bazaSuma, c.celSuma, c.korekta, c.redukcja]).toEqual([11, 11, false, 0]);
  });
  it('8 dni (1 × 5 pełnych): odpada tylko 1 – z puli popołudniówek / nocek', () => {
    const o8 = obecnosc([urlop('2026-12-07', '2026-12-16')], '2026-12'); // 7–11, 14–16 = 8 dni
    expect([o8.absencja, o8.cwiartki, o8.wsp]).toEqual([8, 1, 0.75]);
    const d = celeMiesiaca(cfg, o8.wsp, 'dol');
    expect([d.celSuma, d.redukcja, d.doWyboru]).toEqual([10, 1, 1]);
    expect(d.grupy.find((g) => g.id === 'wieczor')).toMatchObject({ baza: 5, limit: 1 });
    expect(d.grupy.filter((g) => g.id !== 'wieczor').every((g) => g.limit === 0)).toBe(true); // rotacja 2 × 1/4 = 0,5 → 0
  });
  it('kolejne ćwiartki: 10 dni → 4, 15 dni → 5, 20 dni → 9 (w dół w każdej grupie)', () => {
    expect(celeMiesiaca(cfg, 0.5, 'dol').redukcja).toBe(4); // pula 2 + rotacja 1 + prowokacja 1
    expect(celeMiesiaca(cfg, 0.25, 'dol').redukcja).toBe(5); // pula 3 + rotacja 1 + prowokacja 1
    expect(celeMiesiaca(cfg, 0, 'dol').celSuma).toBe(0);
    expect(celeMiesiaca(cfg, 0.75, 'mat').redukcja).toBe(3); // matematycznie: pula 1 + rotacja 0,5→1 + prowokacja 0,5→1
  });
  it('wybór odpuszczeń ograniczony limitem grupy, po sztukach', () => {
    const c = celeMiesiaca(cfg, 0.75, 'dol', { rotacja: 2, popoWlasna: 1, nocWlasna: 1 });
    expect(c.normy.find((n) => n.id === 'rotacja')).toMatchObject({ odpuszczone: 0, cel: 2 });
    expect(c.normy.find((n) => n.id === 'popoWlasna')).toMatchObject({ odpuszczone: 1, cel: 0 });
    expect(c.normy.find((n) => n.id === 'nocWlasna')).toMatchObject({ odpuszczone: 0, cel: 1 });
    expect([c.wybrano, c.doWyboru]).toEqual([1, 0]);
    expect(celeMiesiaca(cfg, 0.75, 'dol', ['drugaZmiana']).normy.find((n) => n.id === 'drugaZmiana')?.cel).toBe(0); // stary zapis
    const w = przelicz(pusteDane('2026-12'), cfg, undefined, undefined, { cele: Object.fromEntries(c.normy.map((n) => [n.id, n.cel])), celSuma: c.celSuma });
    expect(w.podsumowanie.normyCel).toBe(10);
    expect(w.normy.find((n) => n.norma.id === 'popoWlasna')).toMatchObject({ cel: 0, celBazowy: 1, brakuje: 0 });
  });
  it('obiekty: na każdym obiekcie 1 kontrola za 5 dni, na korzyść (9–10 dni = 2)', () => {
    expect([0, 3, 4, 5, 8, 9, 10, 13, 14, 19, 25].map((d) => celeObiektow(d).naObiekt)).toEqual([0, 0, 1, 1, 1, 2, 2, 2, 3, 4, 4]);
    expect(celeObiektow(5).doNastepnej).toBe(4); // do 9 dni
    expect(celeObiektow(19).doNastepnej).toBe(0);
  });
  it('obiekty: odliczenie w checkliście – braki maleją, obiekt zamyka się przy pokryciu', () => {
    const cfgOb = { ...cfg, obiekty: [{ idRof: 1, kontroleMiesieczne: true, nazwaKrotka: 'A' }] } as Config;
    const dane = pusteDane('2026-12');
    dane.znaczniki['1:alkomat'] = { stan: 'zrobione', data: '2026-12-02' };
    dane.znaczniki['1:spotkanie'] = { stan: 'zrobione', data: '2026-12-02' };
    const bez = przelicz(dane, cfgOb).obiekty[0];
    expect([bez.brakuje, bez.status]).toEqual([2, 'W trakcie']);
    const jeden = przelicz(dane, cfgOb, undefined, undefined, { odpuszczeniaNaObiekt: 1 }).obiekty[0];
    expect([jeden.brakujeBazowo, jeden.odpuszczone, jeden.brakuje, jeden.status]).toEqual([2, 1, 1, 'W trakcie']);
    const dwa = przelicz(dane, cfgOb, undefined, undefined, { odpuszczeniaNaObiekt: 2 });
    expect([dwa.obiekty[0].brakuje, dwa.obiekty[0].status, dwa.podsumowanie.pozycjeBrak]).toEqual([0, 'Zrobione', 0]);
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
  it('kolejność: nieodwiedzony > sprawa na miejscu (niepilna) > brak godzin > checklista', () => {
    expect(lista.map((r) => r.idRof).slice(0, 3)).toEqual([2, 1, 5]);
    expect(lista[0]).toMatchObject({ priorytet: 1, wymagaWizyty: true });
    expect(lista[1]).toMatchObject({ priorytet: 6 });
    expect(lista[2].brakGodzin).toBe(11);
    expect(lista.find((r) => r.idRof === 4)?.wymagaWizyty).toBe(false); // 2-mies., wizyta w listopadzie
    expect(lista.find((r) => r.idRof === 1)?.powod).toContain('odebrać klucze');
  });
  it('obiekt odpuszczony (urlop / L4) spada na koniec i nie wymaga wizyty', () => {
    const l = rekomendacje({ wynik, stat, cfg, sprawy: [], magazyn: { logistyka: [], mundury: [] }, dzis: '2026-12-20', odpuszczone: [2] });
    expect(l[l.length - 1]).toMatchObject({ idRof: 2, odpuszczony: true, wymagaWizyty: false });
    expect(maPowod(l[l.length - 1])).toBe(false);
  });
  it('pilna sprawa na miejscu idzie na samą górę, także przy urlopie', () => {
    const l = rekomendacje({ wynik, stat, cfg, sprawy: [{ id: 'x', idRof: 3, rodzaj: 'inne', opis: 'dowieźć książkę', status: 'otwarta', wazne: true, utworzono: '2026-12-01', historia: [] } as never], magazyn: { logistyka: [], mundury: [] }, dzis: '2026-12-20', odpuszczone: [3] });
    expect(l[0]).toMatchObject({ idRof: 3, priorytet: 5 });
    expect(maPowod(l[0])).toBe(true);
  });
  it('po drodze i grupy tras', () => {
    const r2 = lista.find((r) => r.idRof === 2)!;
    expect(poDrodze(lista, r2).map((r) => r.idRof).sort()).toEqual([1, 3]);
    expect(poDrodze(lista, lista.find((r) => r.idRof === 4)!)).toEqual([]);
    expect(wgTras(lista.filter(maPowod))[0].trasa).toBe('T1');
  });
});
