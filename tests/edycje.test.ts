import { describe, expect, it } from 'vitest';
import { pusteEdycje, roznica, zastosujCfg, zastosujObiekty, zastosujPracownikow } from '../src/core/edycje';
import { DEFAULT_CONFIG, type NotionObiekt, type NotionPracownik } from '../src/core/types';

const jan: NotionPracownik = { id: 'a1', nazwa: 'Jan Testowy', auto: false, pomocnik: '', pomocnikObiekty: '', zwolniony: false, telefon: '500', obiektGlownyNotion: 'X', uwagi: 'stare' };
const ob: NotionObiekt = { id: 'o1', nazwa: 'X', idRof: 1, aktywny: true, instrukcja: [], teczka: false, dziennikSzkolen: false, stanKadrowy: { pracownicy: 3 } };

describe('edycje lokalne (nakładka na Notion)', () => {
  it('różnica: tylko zmienione pola, wyczyszczone = null, puste nowe pole pomijane', () => {
    const z = roznica(jan, { ...jan, telefon: '600', uwagi: undefined, stanowisko: '' });
    expect(z).toEqual({ telefon: '600', uwagi: null });
  });
  it('nakładka przeżywa ponowny import i oznacza pola', () => {
    const e = pusteEdycje();
    e.pracownicy.a1 = roznica(jan, { ...jan, telefon: '600', uwagi: undefined });
    const ponownyImport = [{ ...jan, obiektGlownyNotion: 'Y' }];
    const [w] = zastosujPracownikow(ponownyImport, e);
    expect(w.telefon).toBe('600');
    expect(w.uwagi).toBeUndefined();
    expect(w.obiektGlownyNotion).toBe('Y'); // pola nieedytowane idą z Notion
    expect(w.edytowano).toEqual(['telefon', 'uwagi']);
    expect(w.kluczEdycji).toBe('a1');
  });
  it('karta bez id: klucz po nazwie, zmiana nazwiska trzyma się klucza', () => {
    const bezId = { ...jan, id: undefined };
    const e = pusteEdycje();
    e.pracownicy['nazwa:Jan Testowy'] = { nazwa: 'Jan Nowak' };
    expect(zastosujPracownikow([bezId], e)[0].nazwa).toBe('Jan Nowak');
  });
  it('nowa karta dodana w aplikacji', () => {
    const e = pusteEdycje();
    e.pracownicy['nowy:1'] = { nazwa: 'Anna Nowa', telefon: '1' };
    const l = zastosujPracownikow([jan], e);
    expect(l).toHaveLength(2);
    expect(l[1]).toMatchObject({ nazwa: 'Anna Nowa', zwolniony: false, kluczEdycji: 'nowy:1' });
  });
  it('obiekt: karta Notion + karta utworzona w aplikacji bez duplikatu', () => {
    const e = pusteEdycje();
    e.obiekty.o1 = { teczka: true };
    e.obiekty['rof:1'] = { adres: 'dubel' };
    e.obiekty['rof:2'] = { adres: 'Nowa 1', nazwa: 'Z' };
    const l = zastosujObiekty([ob], e);
    expect(l).toHaveLength(2);
    expect(l[0].teczka).toBe(true);
    expect(l[1]).toMatchObject({ idRof: 2, adres: 'Nowa 1' });
  });
  it('ustawienia obiektu: trasa i min. godzin', () => {
    const cfg = { ...DEFAULT_CONFIG, obiekty: [{ idRof: 1, trasa: 'A', minGodzin: 16 }] };
    const e = pusteEdycje();
    e.obiektyCfg['1'] = { trasa: 'B', minGodzin: null };
    expect(zastosujCfg(cfg, e).obiekty[0]).toEqual({ idRof: 1, trasa: 'B' });
  });
});

describe('obiekty dodane / usunięte w aplikacji', () => {
  it('dodany obiekt przetrwa reimport, usunięty znika, edycja dodanego zastępuje go', async () => {
    const { zastosujCfg, pusteEdycje } = await import('../src/core/edycje');
    const cfg = { obiekty: [{ idRof: 1, nazwaKrotka: 'A', status: 'staly' }, { idRof: 2, nazwaKrotka: 'B', status: 'staly' }] } as never;
    const e = { ...pusteEdycje(), obiektyDodane: { '-5': { idRof: -5, nazwaKrotka: 'Nowy', status: 'staly' } }, obiektyUsuniete: [2] } as never;
    const w = zastosujCfg(cfg, e).obiekty;
    expect(w.map((o) => o.idRof)).toEqual([1, -5]);
    const e2 = { ...pusteEdycje(), obiektyDodane: { '1': { idRof: 1, nazwaKrotka: 'A', status: 'nieaktywny' } } } as never;
    expect(zastosujCfg(cfg, e2).obiekty.find((o) => o.idRof === 1)?.status).toBe('nieaktywny');
  });
});
