import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import { przelicz, pusteDane, tekstLicznika, type DaneKontroli } from '../src/core/kontrole';
import { CEL_MAX, CEL_MIN, MAX_ZNAKOW, MIN_ZNAKOW, PROG_PODOBIENSTWA, kluczZdania, notatkiMiesiaca, pismaMiesiaca, podobienstwo, terminKopii, trojkaOtwarcia, trojkaZamkniecia, zdaniaTekstu } from '../src/core/generator';

const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', nazwaNotion: 'ALFA', kontroleMiesieczne: true },
    { idRof: 2, status: 'staly', nazwaRof: 'BETA SERWIS WARSZAWA ul.PRÓBNA 1', nazwaNotion: 'BETA', kontroleMiesieczne: true },
    { idRof: 3, status: 'staly', nazwaRof: 'GAMMA WARSZAWA ul.ZIELONA 2', nazwaNotion: 'GAMMA', kontroleMiesieczne: true },
    { idRof: 4, status: 'staly', nazwaRof: 'DELTA WARSZAWA ul.PRÓBNA 8', nazwaNotion: 'DELTA', kontroleMiesieczne: true },
    { idRof: 5, status: 'staly', nazwaRof: 'EPSILON WARSZAWA ul.PRÓBNA 9', nazwaNotion: 'EPSILON', kontroleMiesieczne: true },
    { idRof: 6, status: 'staly', nazwaRof: 'ZETA WARSZAWA ul.PRÓBNA 10', nazwaNotion: 'ZETA', kontroleMiesieczne: true },
  ],
};

const ctx = (dane: DaneKontroli, poprzednie: DaneKontroli[] = []) => ({ cfg, okres: dane.okres, dane, poprzednie });

describe('notatki ze spotkań', () => {
  it('zakres 350-560, zwykle 400-480, i stałe ziarno', () => {
    expect([MIN_ZNAKOW, MAX_ZNAKOW, CEL_MIN, CEL_MAX]).toEqual([350, 560, 400, 480]);
    const a = notatkiMiesiaca(ctx(pusteDane('2026-12')));
    const b = notatkiMiesiaca(ctx(pusteDane('2026-12')));
    expect(a.map((n) => n.tekst)).toEqual(b.map((n) => n.tekst));
    const dlugosci = a.map((n) => n.tekst.length);
    for (const n of a) {
      expect(n.zrodlo).toBe('propozycja');
      expect(n.tekst.length).toBeGreaterThanOrEqual(MIN_ZNAKOW);
      expect(n.tekst.length).toBeLessThanOrEqual(MAX_ZNAKOW);
    }
    expect(dlugosci.filter((d) => d >= CEL_MIN && d <= CEL_MAX).length, dlugosci.join(',')).toBeGreaterThanOrEqual(Math.ceil(dlugosci.length / 2));
  });

  it('inna wersja zmienia tekst, a notatki obiektów i miesięcy są poniżej progu', () => {
    const dane = pusteDane('2026-12');
    const pierwsza = notatkiMiesiaca(ctx(dane));
    const druga = notatkiMiesiaca(ctx({ ...dane, notatkiGen: { '1': { wersja: 1 } } }));
    expect(druga[0].tekst).not.toBe(pierwsza[0].tekst);
    for (let i = 0; i < pierwsza.length; i++) {
      for (let j = i + 1; j < pierwsza.length; j++) expect(podobienstwo(pierwsza[i].tekst, pierwsza[j].tekst)).toBeLessThan(PROG_PODOBIENSTWA);
    }
    const poprzedni = { ...pusteDane('2026-11'), notatkiGen: Object.fromEntries(pierwsza.map((n) => [String(n.idRof), { tekst: n.tekst }])) };
    const nastepny = notatkiMiesiaca(ctx(pusteDane('2027-01'), [poprzedni]));
    for (const n of nastepny) for (const s of pierwsza) expect(podobienstwo(n.tekst, s.tekst)).toBeLessThan(PROG_PODOBIENSTWA);
  });

  it('notatka z ERPS zastępuje propozycję', () => {
    const dane: DaneKontroli = {
      ...pusteDane('2026-12'),
      ankiety: [{ obiekt: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', typ: 'Spotkanie z klientem', data: '2026-12-08', od: '10:00', pytanie: 'Wprowadź krótkie podsumowanie/notkę po spotkaniu !', odpowiedz: 'TAK', uwagi: 'Krótka notatka z obchodu i ustaleń na grudzień.' }],
    };
    const n = notatkiMiesiaca(ctx(dane)).find((x) => x.idRof === 1)!;
    expect(n).toMatchObject({ zrodlo: 'erps', data: '2026-12-08', tekst: 'Krótka notatka z obchodu i ustaleń na grudzień.' });
    expect(n.znakow).toBeLessThan(MIN_ZNAKOW);
  });

  it('zdania, otwarcia i zamknięcia nie powtarzają się między obiektami, bez wyliczeń z dwukropkiem', () => {
    const notatki = notatkiMiesiaca(ctx(pusteDane('2026-12')));
    const zdania = new Set<string>(), otwarcia = new Set<string>(), zamkniecia = new Set<string>();
    for (const n of notatki) {
      expect(n.tekst.toLowerCase()).not.toContain('punktem odniesienia');
      expect(n.tekst).not.toMatch(/:\s/);
      for (const z of zdaniaTekstu(n.tekst)) {
        const k = kluczZdania(z), o = trojkaOtwarcia(z), c = trojkaZamkniecia(z);
        expect(zdania.has(k), k).toBe(false);
        expect(otwarcia.has(o), o).toBe(false);
        expect(zamkniecia.has(c), c).toBe(false);
        zdania.add(k); otwarcia.add(o); zamkniecia.add(c);
      }
    }
  });

  it('bez danych notatka nie nazywa problemu, a obiekt sporadyczny jest pomijany', () => {
    const bez = notatkiMiesiaca(ctx(pusteDane('2026-12')));
    expect(bez).toHaveLength(6);
    for (const n of bez) expect(n.tekst.toLowerCase()).not.toMatch(/kamer|ogrodzen|oświetl|oswietl|przeciwpożar|bram/);
    const zDanymi = notatkiMiesiaca(ctx({
      ...pusteDane('2026-12'),
      ankiety: [{ obiekt: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', typ: 'Kontrola', data: '2026-12-04', od: '09:00', pytanie: 'Czy monitoring CCTV działa?', odpowiedz: 'NIE' }],
    })).find((n) => n.idRof === 1)!;
    expect(zDanymi.tekst.toLowerCase()).toMatch(/monitoring|kamer/);
    expect(zDanymi.tekst).toContain('nie potwierdziła sprawności monitoringu');
    const zUwaga = notatkiMiesiaca(ctx({
      ...pusteDane('2026-12'),
      ankiety: [{ obiekt: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', typ: 'Kontrola', data: '2026-12-04', od: '09:00', pytanie: 'Czy monitoring CCTV działa?', odpowiedz: 'NIE', uwagi: 'obraz z kamery przy wjeździe był nieczytelny' }],
    })).find((n) => n.idRof === 1)!;
    expect(zUwaga.tekst).toContain('obraz z kamery przy wjeździe był nieczytelny');
    const pisma = pismaMiesiaca(ctx({
      ...pusteDane('2026-12'),
      ankiety: [{ obiekt: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', typ: 'Kontrola', data: '2026-12-04', od: '09:00', pytanie: 'Czy monitoring CCTV działa?', odpowiedz: 'NIE', uwagi: 'obraz z kamery przy wjeździe był nieczytelny' }],
      pisma: { idRof: [1, 2, 3] },
    }));
    for (const tekst of [zDanymi.tekst, zUwaga.tekst, bez.map((n) => n.tekst).join(' '), ...pisma.map((p) => p.tekst)]) {
      expect(tekst.toLowerCase()).not.toContain('albo notatki');
      expect(tekst.toLowerCase()).not.toContain('albo kontrola');
      expect(tekst.toLowerCase()).not.toContain('w ankiecie albo');
    }
    expect(pisma[0].tekst).toContain('obraz z kamery przy wjeździe był nieczytelny');
    const sporad = notatkiMiesiaca({ ...ctx(pusteDane('2026-12')), cfg: { ...cfg, obiekty: cfg.obiekty.map((o) => o.idRof === 2 ? { ...o, status: 'sporadyczny' as const } : { ...o, status: 'staly' as const }) } });
    expect(sporad.some((n) => n.idRof === 2)).toBe(false);
  });

  it('ostrzeżenie o podobieństwie dopiero przy ok. 80% powtórzonych ciągów', () => {
    const tekst = 'Na spotkaniu z klientem przeszliśmy bieżący stan ochrony i sprawy z ostatnich obchodów. Rozmowa dotyczyła codziennej służby i kontaktu w sprawach zgłaszanych na bieżąco.';
    const dane = { ...pusteDane('2026-12'), notatkiGen: { '1': { tekst }, '2': { tekst } } };
    const notatki = notatkiMiesiaca(ctx(dane));
    expect(notatki.find((n) => n.idRof === 1)?.podobna).toBeTruthy();
    const inne = notatkiMiesiaca(ctx({ ...pusteDane('2026-12'), notatkiGen: { '1': { tekst: 'Krótka własna notatka o spokojnej rozmowie i dalszej obserwacji obiektu bez powtórzeń.' } } }));
    expect(inne.find((n) => n.idRof === 1)?.podobna).toBeUndefined();
  });

  it('edycja poniżej 350 znaków zostaje zapisana do ostrzeżenia w widoku', () => {
    const dane = { ...pusteDane('2026-12'), notatkiGen: { '1': { tekst: 'Za krótka notatka po edycji.' } } };
    const n = notatkiMiesiaca(ctx(dane)).find((x) => x.idRof === 1)!;
    expect(n.zrodlo).toBe('edycja');
    expect(n.znakow).toBeLessThan(MIN_ZNAKOW);
  });
});

describe('pisma o zabezpieczenia', () => {
  it('wybiera 3 różne obiekty z uwagami i omija ostatnie 3 miesiące', () => {
    const ank = (obiekt: string, pytanie: string) => ({ obiekt, typ: 'Kontrola', data: '2026-11-04', od: '09:00', pytanie, odpowiedz: 'NIE', uwagi: 'usterka' });
    const dane: DaneKontroli = {
      ...pusteDane('2026-12'),
      ankiety: [
        ank('ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', 'Czy monitoring CCTV działa?'),
        ank('BETA SERWIS WARSZAWA ul.PRÓBNA 1', 'Czy ogrodzenie jest kompletne?'),
        ank('GAMMA WARSZAWA ul.ZIELONA 2', 'Czy oświetlenie jest sprawne?'),
        ank('DELTA WARSZAWA ul.PRÓBNA 8', 'Czy porządek jest zachowany?'),
        ank('EPSILON WARSZAWA ul.PRÓBNA 9', 'Czy monitoring CCTV działa?'),
        ank('ZETA WARSZAWA ul.PRÓBNA 10', 'Czy ogrodzenie jest kompletne?'),
      ],
    };
    const poprzednie = [
      { ...pusteDane('2026-11'), pisma: { idRof: [1, 2, 3] } },
      { ...pusteDane('2026-10'), pisma: { idRof: [1] } },
      { ...pusteDane('2026-09'), pisma: { idRof: [2] } },
    ];
    const pisma = pismaMiesiaca(ctx(dane, poprzednie));
    expect(pisma).toHaveLength(3);
    expect(new Set(pisma.map((p) => p.idRof)).size).toBe(3);
    expect(pisma.every((p) => ![1, 2, 3].includes(p.idRof))).toBe(true);
    for (let i = 0; i < pisma.length; i++) for (let j = i + 1; j < pisma.length; j++) {
      expect(podobienstwo(pisma[i].tekst, pisma[j].tekst)).toBeLessThan(PROG_PODOBIENSTWA);
    }
  });

  it('licznik 0/3, suma 11, kopia do 20. także w lutym i na przełomie roku', () => {
    expect(terminKopii('2026-02')).toBe('2026-02-20');
    expect(terminKopii('2026-12')).toBe('2026-12-20');
    expect(terminKopii('2027-01')).toBe('2027-01-20');
    const puste = przelicz(pusteDane('2026-12'), cfg, undefined, undefined, { dzis: '2026-12-21' });
    expect(puste.normy.find((n) => n.norma.id === 'pisma')).toMatchObject({ cel: 3, wykonano: 0 });
    expect(puste.podsumowanie.normyCel).toBe(11);
    expect(puste.kopiaSzefa).toMatchObject({ termin: '2026-12-20', poTerminie: true });
    const ids = puste.pisma.map((p) => p.idRof);
    const pelne = przelicz({ ...pusteDane('2026-12'), pisma: { idRof: ids, wyslane: Object.fromEntries(ids.map((id) => [String(id), '2026-12-18'])), kopiaSzefa: '2026-12-19' } }, cfg, undefined, undefined, { dzis: '2026-12-21' });
    expect(pelne.normy.find((n) => n.norma.id === 'pisma')!.wykonano).toBe(3);
    expect(pelne.podsumowanie.normyWykonane).toBe(1);
    expect(pelne.kopiaSzefa.poTerminie).toBe(false);
    expect(tekstLicznika(pelne)).toContain('Pisma o zabezpieczenia: 3/3');
    const luty = przelicz(pusteDane('2026-02'), cfg, undefined, undefined, { dzis: '2026-02-20' });
    expect(luty.kopiaSzefa).toMatchObject({ termin: '2026-02-20', poTerminie: false });
  });

  it('pismo nazywa konkretny problem własnymi słowami i miesiącem, a bez danych jest do uzupełnienia', () => {
    const dane: DaneKontroli = {
      ...pusteDane('2026-12'),
      ankiety: [
        { obiekt: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', typ: 'Kontrola', data: '2026-12-04', od: '09:00', pytanie: 'Czy monitoring CCTV działa?', odpowiedz: 'NIE' },
        { obiekt: 'BETA SERWIS WARSZAWA ul.PRÓBNA 1', typ: 'Kontrola', data: '2026-11-18', od: '10:00', pytanie: 'Czy ogrodzenie jest kompletne?', odpowiedz: 'TAK', uwagi: 'przerwa przy bramie' },
        { obiekt: 'GAMMA WARSZAWA ul.ZIELONA 2', typ: 'Kontrola', data: '2026-12-09', od: '18:00', pytanie: 'Czy oświetlenie jest sprawne?', odpowiedz: 'NIE' },
      ],
      pisma: { idRof: [1, 2, 3] },
    };
    const pisma = pismaMiesiaca(ctx(dane));
    expect(pisma.map((p) => p.doUzupelnienia)).toEqual([false, false, false]);
    expect(pisma[0].tekst).toMatch(/W grudniu/);
    expect(pisma[0].tekst.toLowerCase()).toMatch(/kamer|monitoring/);
    expect(pisma[0].tekst).not.toContain('Czy monitoring CCTV działa?');
    expect(pisma[1].tekst).toMatch(/W listopadzie/);
    expect(pisma[1].tekst.toLowerCase()).toMatch(/ogrodzen|bram/);
    expect(pisma[2].tekst.toLowerCase()).toMatch(/oświetl|oswietl|zmroku|widoczn|świat/);
    expect(pisma[0].tekst.toLowerCase()).toMatch(/obraz|kamer|zapis/);
    expect(pisma[2].uzasadnienie.toLowerCase()).toMatch(/świat|zmroku|obchód|oświet/);
    expect(new Set(pisma.map((p) => p.otwarcie)).size).toBe(3);
    expect(new Set(pisma.map((p) => p.uzasadnienie)).size).toBe(3);
    expect(new Set(pisma.map((p) => p.zakonczenie)).size).toBe(3);
    const puste = pismaMiesiaca(ctx({ ...pusteDane('2026-12'), pisma: { idRof: [4, 5, 6] } }));
    expect(puste.every((p) => p.doUzupelnienia && p.tekst.includes('Do uzupełnienia'))).toBe(true);
  });
});
