import { describe, expect, it } from 'vitest';
import { brakiRozmiarow, pustyMagazyn, scalZNotion, zmienStatusLog, type PozycjaLog } from '../src/core/magazyn';
import { ludzieObiektuNotion, rozbieznosciNotion, stanKadrowy } from '../src/core/notion';
import { bladSekretu } from '../src/ui/App';
import type { Config, NotionPracownik } from '../src/core/types';

// Dane syntetyczne – bez danych osobowych.
const poz = (notionId: string, status: PozycjaLog['status'] = 'do_zrobienia'): PozycjaLog => ({
  id: 'n-' + notionId, notionId, tytul: 'Test ' + notionId, rodzaj: 'dostarczyc', status, pilne: false, przedmioty: ['Książka służby'], utworzono: '2026-11-01T00:00:00Z', historia: [],
});

describe('Magazyn – scalanie z Notion', () => {
  it('dodaje nowe, aktualizuje niezmienione, nie rusza zmienionych lokalnie', () => {
    const lok = pustyMagazyn();
    lok.logistyka = [poz('a'), zmienStatusLog(poz('b'), 'w_aucie', '2026-12-01T10:00:00Z')];
    const w = scalZNotion(lok, { logistyka: [{ ...poz('a'), status: 'zrobione' }, poz('b', 'zrobione'), poz('c')] });
    expect(w.nowe).toBe(1);
    expect(w.zaktualizowane).toBe(1);
    expect(w.pominieteZmienione).toBe(1);
    expect(w.magazyn.logistyka.find((p) => p.notionId === 'b')?.status).toBe('w_aucie');
    expect(w.magazyn.logistyka.find((p) => p.notionId === 'a')?.status).toBe('zrobione');
  });
  it('ponowny import tych samych danych nic nie zmienia', () => {
    const w1 = scalZNotion(pustyMagazyn(), { logistyka: [poz('x')] });
    const w2 = scalZNotion(w1.magazyn, { logistyka: [poz('x')] });
    expect([w2.nowe, w2.zaktualizowane, w2.pominieteZmienione]).toEqual([0, 0, 0]);
  });
  it('braki rozmiarów tylko u aktywnych', () => {
    const ludzie: NotionPracownik[] = [
      { nazwa: 'Osoba A', auto: false, zwolniony: false, rozmiary: { bluza: 'L', but: 43, pas: 90, wzrost: 180 } },
      { nazwa: 'Osoba B', auto: false, zwolniony: false, rozmiary: { bluza: 'XL' } },
      { nazwa: 'Osoba C', auto: false, zwolniony: true },
    ] as NotionPracownik[];
    const b = brakiRozmiarow(ludzie);
    expect(b.map((x) => x.osoba.nazwa)).toEqual(['Osoba B']);
    expect(b[0].braki).toEqual(['but', 'pas', 'wzrost']);
  });
});

describe('Notion vs ROF', () => {
  const cfg = { obiekty: [
    { idRof: 1, nazwaKrotka: 'ALFA', nazwaNotion: 'ALFA' },
    { idRof: 2, nazwaKrotka: 'BETA', nazwaNotion: 'BETA', idRofPolaczone: [3] },
  ] } as unknown as Config;
  const osoba = (pesel: string, nazwa: string, gl: number, x: Record<string, unknown> = {}) => ({ pesel, nazwa, obiektGlowny: gl, rbg: 100, etat: false, zlecenie: true, niepelnospr: false, godzNaObiekcie: { [gl]: 100 }, ...x });
  const a = {
    grupy: [],
    osoby: {
      p1: osoba('p1', 'Kowal Jan', 1, { etat: true, zlecenie: false, niepelnospr: true }),
      p2: osoba('p2', 'Nowak Ewa', 1),
      p3: osoba('p3', 'Lis Adam', 2),
    },
    obiekty: [{ idRof: 1, godziny: 250, osobyGlowne: ['p1', 'p2'] }, { idRof: 2, godziny: 100, osobyGlowne: ['p3'] }],
  } as never;
  const ludzie = [
    { nazwa: 'Jan Kowal', zwolniony: false, obiektGlownyIdRof: 1 },
    { nazwa: 'Ewa Nowak', zwolniony: false, obiektGlownyIdRof: 2 },
    { nazwa: 'Adam Lis', zwolniony: true },
    { nazwa: 'Ola Kot', zwolniony: false, obiektGlownyIdRof: 3 },
  ] as NotionPracownik[];
  it('alerty: inny obiekt główny, zwolniony z godzinami, brak relacji – bez nadpisywania', () => {
    const al = rozbieznosciNotion(a, ludzie, cfg, (id) => String(id));
    expect(al.map((x) => x.kod).sort()).toEqual(['NOTION_OB_GL_BRAK', 'NOTION_OB_GL_ROZNY', 'NOTION_ZWOLNIONY_W_ROF']);
    expect(al.every((x) => !x.blokujeWykazy)).toBe(true);
    expect(ludzie[1].obiektGlownyIdRof).toBe(2);
  });
  it('stan kadrowy wyłącznie po obiekcie głównym ROF', () => {
    const s = stanKadrowy(a, 1, new Set(['p2']));
    expect(s).toMatchObject({ lacznie: 2, etat: 1, zlecenie: 1, orzeczeniEtat: 1, studenci: 1, godzinyObiektu: 250, godzinyGlownych: 200 });
    expect(s.kwalifikowani).toBeUndefined();
    expect(stanKadrowy(a, 1).studenci).toBeUndefined();
  });
  it('PESEL: dopasowanie karty po PESEL i alert przy różnicy', () => {
    const zPeselem = [{ nazwa: 'Inne Nazwisko', zwolniony: false, obiektGlownyIdRof: 1, pesel: 'p1' }, { nazwa: 'Ewa Nowak', zwolniony: false, obiektGlownyIdRof: 1, pesel: 'p9' }] as NotionPracownik[];
    const al = rozbieznosciNotion(a, zPeselem, cfg, (id) => String(id));
    expect(al.filter((x) => x.kod === 'NOTION_PESEL_ROZNY').map((x) => x.pesel)).toEqual(['p2']);
    expect(al.some((x) => x.pesel === 'p1' && x.kod.startsWith('NOTION_OB_GL'))).toBe(false);
  });
  it('osoby z Notion przypisane do obiektu (z Id Rof połączonym)', () => {
    expect(ludzieObiektuNotion(ludzie, cfg, 2).map((n) => n.nazwa)).toEqual(['Ewa Nowak', 'Ola Kot']);
  });
});

describe('PIN / hasło', () => {
  it('PIN: same cyfry, min. 6', () => {
    expect(bladSekretu('123456', 'pin')).toBe('');
    expect(bladSekretu('12345', 'pin')).not.toBe('');
    expect(bladSekretu('12a456', 'pin')).not.toBe('');
  });
  it('hasło: min. 10 znaków z literą', () => {
    expect(bladSekretu('Kontrola-2026!', 'haslo')).toBe('');
    expect(bladSekretu('krotkie1', 'haslo')).not.toBe('');
    expect(bladSekretu('1234567890123', 'haslo')).not.toBe('');
  });
});
