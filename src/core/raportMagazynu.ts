// Raport magazynu: liczby i daty z zamówień mundurowych i pozycji logistyki. Tylko odczyt.
// Fakty: daty zapisane w pozycjach (zgłoszenie, zamówienie w biurze, termin) i historia zmian statusu w aplikacji.
// Brak daty (np. pozycja zamknięta jeszcze w Notion) = „brak daty” – nie zgadujemy.
import { czyOtwartaLog, czyOtwartyMundur, czyUrlop, KOLEJNOSC_LOG, KOLEJNOSC_MUNDUR, poTerminie, STATUS_LOG, STATUS_MUNDUR, type Magazyn, type PozycjaLog, type StatusLog, type StatusMundur, type ZamowienieMundur } from './magazyn';
import type { WpisHistorii } from './sprawy';

const DZIEN = 86400000;
const dni = (od: string, doD: string) => Math.round((Date.parse(`${doD.slice(0, 10)}T12:00:00Z`) - Date.parse(`${od.slice(0, 10)}T12:00:00Z`)) / DZIEN);

/** Data (RRRR-MM-DD) ostatniego wejścia w status – z pola status albo z tekstu „A → B” (starsze wpisy). */
export function dataStatusu(h: WpisHistorii[], status: string, etykieta: string): string | undefined {
  for (let i = h.length - 1; i >= 0; i--) {
    const w = h[i];
    if (w.status === status || (!w.status && w.tekst.endsWith(`→ ${etykieta}`))) return w.kiedy.slice(0, 10);
  }
  return undefined;
}

export const startMunduru = (z: ZamowienieMundur) => z.dataZgloszenia ?? z.utworzono.slice(0, 10);
export const zamowienieMunduru = (z: ZamowienieMundur) => z.dataZamowienia ?? dataStatusu(z.historia, 'zamowione', STATUS_MUNDUR.zamowione);
export const wydanieMunduru = (z: ZamowienieMundur) => dataStatusu(z.historia, 'wydane', STATUS_MUNDUR.wydane);
export const zrobienieLog = (p: PozycjaLog) => dataStatusu(p.historia, 'zrobione', STATUS_LOG.zrobione);

export interface Czas { n: number; srednio?: number; max?: number }
const czas = (x: number[]): Czas => (x.length ? { n: x.length, srednio: Math.round((x.reduce((s, v) => s + v, 0) / x.length) * 10) / 10, max: Math.max(...x) } : { n: 0 });

export interface MiesiacRaportu {
  okres: string;
  mundury: { zgloszone: number; zamowione: number; wydane: number; czasRealizacji: Czas; czasBiura: Czas };
  logistyka: { nowe: number; zrobione: number; czasRealizacji: Czas };
}

export interface OtwartaPozycja { id: string; rodzaj: 'mundur' | 'logistyka'; opis: string; idRof?: number; status: string; odDnia: string; dniOtwarta: number; termin?: string; poTerminie: boolean }

export interface RaportMagazynu {
  miesiace: MiesiacRaportu[]; // od najnowszego
  otwarteMundury: { status: StatusMundur; liczba: number }[];
  otwarteLog: { status: StatusLog; liczba: number }[];
  otwarte: OtwartaPozycja[]; // od najstarszej
  poTerminie: number;
  wydaneBezDaty: number; // zamknięte bez zapisanej daty (np. z Notion)
  zrobioneBezDaty: number;
}

const wOkresie = (d: string | undefined, okres: string) => !!d && d.startsWith(okres);

export function raportMagazynu(m: Magazyn, okresy: string[], dzis: string): RaportMagazynu {
  const log = m.logistyka.filter((p) => !czyUrlop(p));
  const miesiace = okresy.map((okres): MiesiacRaportu => {
    const wyd = m.mundury.filter((z) => wOkresie(wydanieMunduru(z), okres));
    const zam = m.mundury.filter((z) => wOkresie(zamowienieMunduru(z), okres));
    const zr = log.filter((p) => wOkresie(zrobienieLog(p), okres));
    return {
      okres,
      mundury: {
        zgloszone: m.mundury.filter((z) => wOkresie(startMunduru(z), okres)).length,
        zamowione: zam.length,
        wydane: wyd.length,
        czasRealizacji: czas(wyd.map((z) => dni(startMunduru(z), wydanieMunduru(z)!))),
        czasBiura: czas(m.mundury.map((z) => { const a = zamowienieMunduru(z); const b = dataStatusu(z.historia, 'do_odbioru', STATUS_MUNDUR.do_odbioru); return a && b && wOkresie(b, okres) ? dni(a, b) : undefined; }).filter((x): x is number => x !== undefined)),
      },
      logistyka: {
        nowe: log.filter((p) => wOkresie(p.utworzono, okres)).length,
        zrobione: zr.length,
        czasRealizacji: czas(zr.map((p) => dni(p.utworzono, zrobienieLog(p)!))),
      },
    };
  });
  const otwarte: OtwartaPozycja[] = [
    ...m.mundury.filter(czyOtwartyMundur).map((z): OtwartaPozycja => ({ id: z.id, rodzaj: 'mundur', opis: `👕 ${z.pracownik}: ${z.elementy.join(', ')}`, idRof: z.idRof, status: STATUS_MUNDUR[z.status], odDnia: startMunduru(z), dniOtwarta: dni(startMunduru(z), dzis), poTerminie: false })),
    ...log.filter(czyOtwartaLog).map((p): OtwartaPozycja => ({ id: p.id, rodzaj: 'logistyka', opis: p.tytul, idRof: p.idRof, status: STATUS_LOG[p.status], odDnia: p.utworzono.slice(0, 10), dniOtwarta: dni(p.utworzono, dzis), termin: p.termin, poTerminie: poTerminie(p, dzis) })),
  ].sort((a, b) => a.odDnia.localeCompare(b.odDnia));
  return {
    miesiace,
    otwarteMundury: KOLEJNOSC_MUNDUR.filter((s) => s !== 'wydane').map((status) => ({ status, liczba: m.mundury.filter((z) => z.status === status).length })),
    otwarteLog: KOLEJNOSC_LOG.filter((s) => s !== 'zrobione').map((status) => ({ status, liczba: log.filter((p) => p.status === status).length })),
    otwarte,
    poTerminie: otwarte.filter((o) => o.poTerminie).length,
    wydaneBezDaty: m.mundury.filter((z) => z.status === 'wydane' && !wydanieMunduru(z)).length,
    zrobioneBezDaty: log.filter((p) => p.status === 'zrobione' && !zrobienieLog(p)).length,
  };
}

/** Ostatnie n miesięcy (RRRR-MM), od bieżącego wstecz. */
export function ostatnieMiesiace(dzis: string, n = 6): string[] {
  const [r, mm] = dzis.slice(0, 7).split('-').map(Number);
  return Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(r, mm - 1 - i, 1)); return d.toISOString().slice(0, 7); });
}
