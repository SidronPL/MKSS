import { describe, expect, it } from 'vitest';
import { ostatnieMiesiace, raportMagazynu } from '../src/core/raportMagazynu';
import { zmienStatusMundur, type ZamowienieMundur } from '../src/core/magazyn';

const z0: ZamowienieMundur = { id: 'm1', tytul: 't', pracownik: 'Test Osoba', status: 'do_zamowienia', elementy: ['Polar'], rozmiary: {}, dataZgloszenia: '2026-11-02', utworzono: '2026-11-02T08:00:00Z', historia: [] };

describe('raport magazynu', () => {
  it('daty z historii, automatyczna data zamówienia, czas realizacji', () => {
    const a = zmienStatusMundur(z0, 'zamowione', '2026-11-05T10:00:00Z');
    expect(a.dataZamowienia).toBe('2026-11-05');
    const b = zmienStatusMundur(zmienStatusMundur(a, 'do_odbioru', '2026-11-20T10:00:00Z'), 'wydane', '2026-12-03T10:00:00Z');
    const stary: ZamowienieMundur = { ...z0, id: 'm2', status: 'wydane' }; // z Notion, bez historii
    const r = raportMagazynu({ logistyka: [], mundury: [b, stary] }, ostatnieMiesiace('2026-12-20', 2), '2026-12-20');
    expect(r.miesiace.map((m) => m.okres)).toEqual(['2026-12', '2026-11']);
    expect(r.miesiace[0].mundury).toMatchObject({ wydane: 1, czasRealizacji: { n: 1, srednio: 31, max: 31 } });
    expect(r.miesiace[1].mundury).toMatchObject({ zgloszone: 2, zamowione: 1, czasBiura: { n: 1, srednio: 15 } });
    expect(r.wydaneBezDaty).toBe(1);
  });
  it('otwarte od najstarszej z liczbą dni', () => {
    const r = raportMagazynu({ logistyka: [], mundury: [z0] }, ['2026-12'], '2026-12-20');
    expect(r.otwarte[0]).toMatchObject({ dniOtwarta: 48, status: 'Do zamówienia' });
  });
});
