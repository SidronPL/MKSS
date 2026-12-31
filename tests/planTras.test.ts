import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import type { ErpsWiersz } from '../src/core/erps';
import { przelicz, pusteDane } from '../src/core/kontrole';
import { planTras } from '../src/core/planTras';

const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA TEST', nazwaNotion: 'ALFA', trasa: 'Trasa A', kolejnoscTrasy: 2 },
    { idRof: 2, status: 'staly', nazwaRof: 'BETA TEST', nazwaNotion: 'BETA', trasa: 'Trasa A', kolejnoscTrasy: 1 },
    { idRof: 3, status: 'staly', nazwaRof: 'GAMMA TEST', nazwaNotion: 'GAMMA', trasa: 'Osobno', minGodzin: 4 },
    { idRof: 4, status: 'nieaktywny', nazwaNotion: 'DELTA', trasa: 'Trasa A' },
  ],
};

let n = 0;
function w(obiekt: string, data: string, od: string, doG: string): ErpsWiersz {
  return { idx: ++n, obiekt, typ: 'Kontrola wizerunku', inspektor: 'I', data, od, do: doG, minuty: 30, lokalizacjaZgodna: 'TAK' };
}

function plan(okres: string, dzis: string, wiersze: ErpsWiersz[] = [], extra: Partial<ReturnType<typeof pusteDane>> = {}, nieobecnosci: { id: string; od: string; do: string; typ: 'urlop'; utworzono: string }[] = []) {
  const dane = { ...pusteDane(okres), wiersze, ...extra };
  const wynik = przelicz(dane, cfg, undefined, undefined, { dzis });
  return planTras(wynik, cfg, dane, nieobecnosci, dzis);
}

describe('plan tras', () => {
  it('początek miesiąca: mała zaległość, wizyty rozłożone, suma norm bez zmian', () => {
    const p = plan('2026-12', '2026-12-01');
    expect(przelicz(pusteDane('2026-12'), cfg).podsumowanie.normyCel).toBe(10);
    expect(p.wizytZostalo).toBe(12); // 3 aktywne × 4
    expect(p.dni.length).toBeGreaterThan(0);
    expect(p.srednioDziennie).toBeGreaterThan(0);
    const pierwszy = p.dni[0];
    expect(pierwszy.data >= '2026-12-01').toBe(true);
    expect(pierwszy.wizyt).toBeLessThanOrEqual(3);
  });

  it('środek miesiąca: obiekt bez wizyt jest bardziej w tyle niż obiekt z wizytą', () => {
    const p = plan('2026-12', '2026-12-15', [w('ALFA TEST', '2026-12-03', '09:00', '09:30'), w('ALFA TEST', '2026-12-10', '09:00', '09:30')]);
    const alfa = p.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty)).find((o) => o.nazwa === 'ALFA');
    const beta = p.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty)).find((o) => o.nazwa === 'BETA');
    expect(beta).toBeTruthy();
    if (alfa && beta) expect(beta.zaleglosc).toBeGreaterThan(alfa.zaleglosc);
  });

  it('koniec miesiąca luzuje odstęp, żeby zdążyć z brakującymi wizytami', () => {
    const p = plan('2026-12', '2026-12-29', [w('GAMMA TEST', '2026-12-28', '09:00', '09:30')]);
    const dniGammy = p.dni.filter((d) => d.trasy.some((t) => t.obiekty.some((o) => o.nazwa === 'GAMMA'))).map((d) => d.data);
    expect(dniGammy.length).toBeGreaterThan(1);
  });

  it('odstęp: ta sama doba i przerwa do 4 h to jedna wizyta, kolejna wizyta nie jest planowana od razu następnego dnia na początku miesiąca', () => {
    const p = plan('2026-12', '2026-12-02', [
      w('ALFA TEST', '2026-12-01', '08:00', '08:20'),
      w('ALFA TEST', '2026-12-01', '11:00', '11:20'),
    ]);
    const wynik = przelicz({ ...pusteDane('2026-12'), wiersze: [w('ALFA TEST', '2026-12-01', '08:00', '08:20'), w('ALFA TEST', '2026-12-01', '11:00', '11:20')] }, cfg);
    expect(wynik.pokrycie.find((x) => x.idRof === 1)!.jest).toBe(1);
    const dniAlfa = p.dni.filter((d) => d.trasy.some((t) => t.obiekty.some((o) => o.nazwa === 'ALFA'))).map((d) => d.data);
    expect(dniAlfa.length).toBeGreaterThan(0);
    expect(dniAlfa[0] >= '2026-12-08').toBe(true); // odstęp ok. 31/4 ≈ 8 dni od wizyty 1.12
    for (let i = 1; i < dniAlfa.length; i++) expect(dniAlfa[i] > dniAlfa[i - 1]).toBe(true);
  });

  it('grupuje trasę i ustawia stałą kolejność z konfiguracji', () => {
    const p = plan('2026-12', '2026-12-01');
    const dzien = p.dni.find((d) => d.trasy.some((t) => t.trasa === 'Trasa A' && t.obiekty.length >= 2));
    expect(dzien).toBeTruthy();
    const grupa = dzien!.trasy.find((t) => t.trasa === 'Trasa A')!;
    expect(grupa.obiekty.map((o) => o.nazwa)).toEqual(['BETA', 'ALFA']);
  });

  it('obiekt z kompletem wizyt nie wchodzi do planu', () => {
    const wiersze = ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22'].map((d) => w('BETA TEST', d, '09:00', '09:30'));
    const p = plan('2026-12', '2026-12-23', wiersze);
    expect(p.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty)).some((o) => o.nazwa === 'BETA')).toBe(false);
  });

  it('pomija weekend, święto i nieobecność', () => {
    const p = plan('2026-12', '2026-12-23', [], {}, [{ id: 'u', od: '2026-12-23', do: '2026-12-23', typ: 'urlop', utworzono: '' }]);
    expect(p.dni.some((d) => d.data === '2026-12-23')).toBe(false); // urlop
    expect(p.dni.some((d) => d.data === '2026-12-25')).toBe(false); // święto
    expect(p.dni.some((d) => d.data === '2026-12-26')).toBe(false); // sobota
  });

  it('pominięcie dnia i obiektu przelicza plan', () => {
    const bez = plan('2026-12', '2026-12-01');
    const dzien = bez.dni[0].data;
    const zDniem = plan('2026-12', '2026-12-01', [], { planPominiecia: { dni: [dzien] } });
    expect(zDniem.dni.some((d) => d.data === dzien)).toBe(false);
    const zOb = plan('2026-12', '2026-12-01', [], { planPominiecia: { obiekty: [3] } });
    expect(zOb.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty)).some((o) => o.nazwa === 'GAMMA')).toBe(false);
  });

  it('luty i przełom roku', () => {
    const luty = plan('2026-02', '2026-02-27');
    expect(luty.dni.every((d) => d.data.startsWith('2026-02') && d.data <= '2026-02-28')).toBe(true);
    const gru = plan('2026-12', '2026-12-31');
    expect(gru.dni.every((d) => d.data.startsWith('2026-12'))).toBe(true);
    const sty = plan('2027-01', '2027-01-04');
    expect(sty.okres).toBe('2027-01');
    expect(sty.dni.every((d) => d.data.startsWith('2027-01'))).toBe(true);
  });

  it('minGodzin dokłada blok godzin w powodzie', () => {
    const p = plan('2026-12', '2026-12-15');
    const g = p.dni.flatMap((d) => d.trasy.flatMap((t) => t.obiekty)).find((o) => o.nazwa === 'GAMMA');
    expect(g?.powod).toContain('blok');
    expect(g?.blokGodzin).toBeGreaterThan(0);
  });

  it('stary zapis bez pominięć nadal układa plan', () => {
    const stare = { okres: '2026-12', importy: [], wiersze: [], trzezwosc: [], reczne: [], znaczniki: {}, decyzje: {}, notatki: {} };
    const wynik = przelicz(stare as ReturnType<typeof pusteDane>, cfg, undefined, undefined, { dzis: '2026-12-01' });
    expect(planTras(wynik, cfg, stare as ReturnType<typeof pusteDane>, [], '2026-12-01').wizytZostalo).toBe(12);
  });
});
