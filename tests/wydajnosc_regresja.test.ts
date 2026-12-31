import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import type { ErpsWiersz } from '../src/core/erps';
import { przelicz, pusteDane } from '../src/core/kontrole';
import { dniPracy } from '../src/core/czasDnia';

const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA TEST', nazwaNotion: 'ALFA', kontroleMiesieczne: true },
    { idRof: 2, status: 'staly', nazwaRof: 'BETA TEST', nazwaNotion: 'BETA', kontroleMiesieczne: true },
  ],
};

const wiersze: ErpsWiersz[] = [
  { idx: 1, obiekt: 'ALFA TEST', typ: 'Kontrola popołudniowa', inspektor: 'I', data: '2026-12-08', od: '18:00', do: '18:40', minuty: 40, lokalizacjaZgodna: 'TAK' },
  { idx: 2, obiekt: 'BETA TEST', typ: 'Kontrola wizerunku', inspektor: 'I', data: '2026-12-09', od: '09:00', do: '09:30', minuty: 30, lokalizacjaZgodna: 'TAK' },
  { idx: 3, obiekt: 'ALFA TEST', typ: 'Kontrola nocna', inspektor: 'I', data: '2026-12-10', od: '22:10', do: '22:50', minuty: 40, lokalizacjaZgodna: 'TAK' },
];

describe('regresja wyników przy pominięciu generatora', () => {
  it('normy, pokrycie i czas są takie same z generatorem i bez niego', () => {
    const dane = { ...pusteDane('2026-12'), wiersze, pisma: { wyslane: { '1': '2026-12-12' } } };
    const pelny = przelicz(dane, cfg, undefined, undefined, { dzis: '2026-12-15' });
    const lekki = przelicz(dane, cfg, undefined, undefined, { dzis: '2026-12-15', generator: false });
    expect(lekki.podsumowanie).toEqual(pelny.podsumowanie);
    expect(lekki.normy.map((n) => [n.norma.id, n.wykonano, n.cel, n.brakuje])).toEqual(pelny.normy.map((n) => [n.norma.id, n.wykonano, n.cel, n.brakuje]));
    expect(lekki.pokrycie).toEqual(pelny.pokrycie);
    expect(lekki.czas).toEqual(pelny.czas);
    expect(dniPracy(wiersze)).toEqual(dniPracy(wiersze));
    expect(lekki.pisma.map((p) => [p.idRof, p.tekst, p.wyslane])).toEqual(pelny.pisma.map((p) => [p.idRof, p.tekst, p.wyslane]));
    expect(lekki.notatkiSpotkan).toEqual([]);
    expect(pelny.notatkiSpotkan.length).toBeGreaterThan(0);
  });
});
