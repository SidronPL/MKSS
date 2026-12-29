import { describe, expect, it } from 'vitest';
import { dopasujObiekt, mozliweDuble, podobne, powiazane } from '../src/core/powiazania';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';

const cfg: Config = { ...DEFAULT_CONFIG, obiekty: [
  { idRof: 1, nazwaNotion: 'ALFA', nazwaRof: 'ALFA Magazyn Centralny', status: 'staly' },
  { idRof: 2, nazwaNotion: 'BETA Północ', status: 'staly' },
  { idRof: 3, nazwaNotion: 'BETA Południe', status: 'staly' },
] };
const sp = (id: string, idRof: number, opis: string) => ({ id, idRof, rodzaj: 'inne', opis, wazne: false, status: 'otwarta', utworzono: '', historia: [] }) as never;
const lg = (id: string, idRof: number, przedmioty: string[]) => ({ id, idRof, tytul: `X - ${przedmioty.join(', ')}`, rodzaj: 'dostarczyc', status: 'do_zrobienia', pilne: true, przedmioty, utworzono: '', historia: [] }) as never;

describe('powiązania i duble', () => {
  it('dopasowanie nazwy obiektu: dokładne, jednoznaczne, bez zgadywania przy kilku', () => {
    expect(dopasujObiekt('alfa', cfg)).toBe(1);
    expect(dopasujObiekt('ALFA Magazyn Centralny', cfg)).toBe(1);
    expect(dopasujObiekt('BETA Północ', cfg)).toBe(2);
    expect(dopasujObiekt('BETA', cfg)).toBeUndefined();
    expect(dopasujObiekt('Nieznany', cfg)).toBeUndefined();
  });
  it('podobne opisy i duble na tym samym obiekcie', () => {
    expect(podobne('dowieźć książkę kluczy', 'Książka ewidencji kluczy')).toBe(true);
    expect(podobne('Latarka', 'Radiotelefon')).toBe(false);
    const m = { logistyka: [lg('L1', 1, ['Książka ewidencji kluczy'])], mundury: [] } as never;
    expect(mozliweDuble('książka kluczy', 1, [], m)).toHaveLength(1);
    expect(mozliweDuble('książka kluczy', 2, [], m)).toHaveLength(0);
    expect(powiazane('S1', [sp('S1', 1, 'dowieźć książkę kluczy')], m)).toEqual({ sprawy: ['S1'], logistyka: ['L1'] });
  });
});
