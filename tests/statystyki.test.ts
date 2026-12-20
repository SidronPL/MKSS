import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import type { ErpsWiersz } from '../src/core/erps';
import { pusteDane, czasPracy } from '../src/core/kontrole';
import { porownaj, statystykaMiesiaca, historiaObiektu, czyBiuro } from '../src/core/statystyki';
import { eksportujStatystyki } from '../src/core/eksportKontroli';

// Dane syntetyczne: fikcyjne obiekty.
const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', nazwaNotion: 'ALFA', kontroleMiesieczne: true },
    { idRof: 2, status: 'staly', nazwaRof: 'BETA SERWIS WARSZAWA ul.PRÓBNA 1', nazwaNotion: 'BETA', kontroleMiesieczne: true },
  ],
  obiektyDrugi: [],
};
let n = 0;
function w(obiekt: string, typ: string, data: string, od: string, doG: string): ErpsWiersz {
  const [a, b] = [od, doG].map((g) => +g.slice(0, 2) * 60 + +g.slice(3));
  return { idx: ++n, obiekt, typ, inspektor: 'T', data, od, do: doG, minuty: b >= a ? b - a : b + 1440 - a, lokalizacjaZgodna: 'TAK' };
}
const ALFA = 'ALFA LOGISTYKA TESTOWA 5 WARSZAWA';

describe('statystyki', () => {
  const lis = { ...pusteDane('2026-11'), wiersze: [
    w(ALFA, 'Kontrola wizerunku', '2026-11-03', '10:00', '10:20'),
    w(ALFA, 'Inspektor_stan obiektu_CCTV', '2026-11-03', '10:25', '10:40'), // przerwa 5 min → ta sama wizyta
    w(ALFA, 'Szkolenie', '2026-11-03', '14:00', '14:30'), // druga wizyta
    w(ALFA, 'Kontrola nocna', '2026-11-01', '02:00', '02:30'), // doba 7–7 → 31.10, poza listopadem
    w('Biuro Testowa 1', 'Praca w biurze', '2026-11-04', '12:00', '15:00'),
    w('Biuro Testowa 1', 'Inne czynnosci służbowe', '2026-11-04', '14:00', '16:00'), // nakłada się → 4 h
    w('Nieznany Obiekt', 'Prowokacja', '2026-11-20', '18:00', '18:45'),
  ] };
  const paz = { ...pusteDane('2026-10'), wiersze: [w(ALFA, 'Kontrola wizerunku', '2026-10-05', '09:00', '10:00'), w('X', 'Praca w biurze', '2026-10-06', '09:00', '10:00')] };

  it('wizyty, czas, biuro', () => {
    const s = statystykaMiesiaca(lis, cfg);
    const alfa = s.obiekty.find((o) => o.klucz === 'moj:1')!;
    expect(alfa).toMatchObject({ wizyty: 2, czynnosci: 3, minuty: 65, dni: 1 });
    expect(s.minutyBiuro).toBe(240);
    expect(s.dniBiuro).toBe(1);
    expect(s.wizyty).toBe(3);
    expect(s.minutyObiekty).toBe(110);
    expect(s.udzialBiura).toBeCloseTo(240 / 350);
    expect(s.mojeOdwiedzone).toBe(1);
    expect(s.mojeRazem).toBe(2);
    expect(s.obiekty.find((o) => o.kat === 'nieprzypisane')?.nazwa).toBe('Nieznany Obiekt');
    expect(s.dniPracy).toBe(3);
  });

  it('wpis 1. dnia przed 7:00 należy do poprzedniego miesiąca', () => {
    // import dzieli po dacie z ERPS, więc wiersz leży w danych listopada – liczy się do października
    const s = statystykaMiesiaca(paz, cfg, { nastepny: lis });
    expect(s.obiekty.find((o) => o.klucz === 'moj:1')).toMatchObject({ wizyty: 2, minuty: 90, ostatnia: '2026-10-31' });
  });

  it('narastająco do dnia', () => {
    const s = statystykaMiesiaca(lis, cfg, { doDnia: 4 });
    expect(s.wizyty).toBe(2);
    expect(s.minutyBiuro).toBe(240);
  });

  it('porównanie m/m', () => {
    const r = porownaj(statystykaMiesiaca(lis, cfg), statystykaMiesiaca(paz, cfg));
    const czas = r.find((x) => x.miara.id === 'minutyObiekty')!;
    expect(czas).toMatchObject({ teraz: 110, wczesniej: 60, roznica: 50 });
    expect(czas.procent).toBeCloseTo(50 / 60);
    expect(r.find((x) => x.miara.id === 'minutyBiuro')!.roznica).toBe(180);
    const h = historiaObiektu([statystykaMiesiaca(paz, cfg), statystykaMiesiaca(lis, cfg)], 'moj:1');
    expect(h.map((x) => x.o?.minuty)).toEqual([60, 65]);
  });

  it('czas dnia rozdziela biuro', () => {
    expect(czyBiuro({ obiekt: 'Biuro Testowa 2', typ: 'Inne czynnosci służbowe' })).toBe(true);
    const d = czasPracy(lis.wiersze).find((x) => x.data === '2026-11-04')!;
    expect(d).toMatchObject({ minutyNaObiektach: 0, minutyBiuro: 240 });
  });

  it('eksport xlsx', async () => {
    const buf = await eksportujStatystyki([statystykaMiesiaca(paz, cfg), statystykaMiesiaca(lis, cfg)]);
    expect(buf.byteLength).toBeGreaterThan(1000);
  });
});
