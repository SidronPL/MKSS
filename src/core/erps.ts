// Odczyt raportu ERPS (czas pracy inspektora + ankiety). Tylko odczyt: nic nie jest poprawiane ani uzupełniane.
import * as XLSX from 'xlsx';
import { klucz } from './text';

export interface ErpsWiersz {
  idx: number; // numer wiersza w arkuszu (1 = nagłówek)
  obiekt: string; // nazwa obiektu dokładnie jak w ERPS (bez końcowych spacji)
  typ: string; // "Typ kontroli"
  inspektor: string;
  data: string; // RRRR-MM-DD
  od: string; // GG:MM
  do: string; // GG:MM
  minuty: number;
  lokalizacjaZgodna: string;
}

export interface ErpsTrzezwosc {
  obiekt: string;
  typ: string;
  data: string;
  od: string;
  pytanie: string;
  odpowiedz: string;
}

/** Wiersz arkusza ankiet. Pola opcjonalne przy starych zapisach. */
export interface ErpsAnkieta {
  obiekt: string;
  typ: string;
  inspektor?: string;
  data: string;
  od: string;
  pytanie: string;
  odpowiedz: string;
  uwagi?: string;
}

export interface ParsedErps {
  wiersze: ErpsWiersz[];
  trzezwosc: ErpsTrzezwosc[];
  ankiety: ErpsAnkieta[];
  inspektorzy: string[];
  okresy: string[];
  bledy: { wiersz: number; opis: string }[];
}

export class BladErps extends Error {}

const NAGLOWKI = { obiekt: 'Obiekt', typ: 'Typ kontroli', inspektor: 'Inspektor', data: 'Data', od: 'Wejście na obiekt', do: 'Wyjście z obiektu', czas: 'Czas trwania', lok: 'Lokalizacja zgodna' };

function wierszeArkusza(ws: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
}

function mapuj(naglowek: unknown[], wymagane: Record<string, string>): Record<string, number> | undefined {
  const idx: Record<string, number> = {};
  const k = naglowek.map((h) => klucz(String(h ?? '')));
  for (const [pole, nazwa] of Object.entries(wymagane)) {
    const i = k.indexOf(klucz(nazwa));
    if (i < 0) return undefined;
    idx[pole] = i;
  }
  return idx;
}

/** Szybkie rozpoznanie: czy skoroszyt jest raportem ERPS. */
export function czyErps(wb: XLSX.WorkBook): boolean {
  return wb.SheetNames.some((n) => {
    const w = wierszeArkusza(wb.Sheets[n])[0] ?? [];
    return !!mapuj(w, { obiekt: NAGLOWKI.obiekt, typ: NAGLOWKI.typ, data: NAGLOWKI.data });
  });
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Data jako RRRR-MM-DD. Akceptuje tekst ISO, DD.MM.RRRR, obiekt Date i numer seryjny Excela. */
export function dataTekst(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : undefined;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(s);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return undefined;
}

/** Godzina jako GG:MM. Akceptuje tekst "9:31", "09:31:00", Date i ułamek doby. */
export function godzinaTekst(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (v instanceof Date && !isNaN(v.getTime())) return `${pad(v.getHours())}:${pad(v.getMinutes())}`;
  if (typeof v === 'number') {
    const min = Math.round((v % 1) * 24 * 60);
    return `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
  }
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v).trim());
  return m && +m[1] < 24 && +m[2] < 60 ? `${pad(+m[1])}:${m[2]}` : undefined;
}

/** Czas trwania w minutach: "00:46:00", "0:46", liczba (ułamek doby). */
export function minutyTekst(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return Math.round(v * 24 * 60);
  if (v instanceof Date) return v.getHours() * 60 + v.getMinutes();
  const m = /^(\d+):(\d{2})(?::(\d{2}))?/.exec(String(v).trim());
  return m ? +m[1] * 60 + +m[2] + Math.round(+(m[3] ?? 0) / 60) : undefined;
}

export function naMinuty(g: string): number {
  const [h, m] = g.split(':').map(Number);
  return h * 60 + m;
}

const TRZEZWOSC = /trze[zź]w/i;

export function czytajErps(buf: ArrayBuffer): ParsedErps {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const bledy: ParsedErps['bledy'] = [];
  let wiersze: ErpsWiersz[] | undefined;
  const trzezwosc: ErpsTrzezwosc[] = [];
  const ankiety: ErpsAnkieta[] = [];

  for (const n of wb.SheetNames) {
    const rows = wierszeArkusza(wb.Sheets[n]);
    const nag = rows[0] ?? [];
    const czas = mapuj(nag, NAGLOWKI);
    if (czas && !wiersze) {
      wiersze = [];
      rows.slice(1).forEach((r, i) => {
        const idx = i + 2;
        const obiekt = String(r[czas.obiekt] ?? '').trim();
        const typ = String(r[czas.typ] ?? '').trim();
        if (!obiekt && !typ) return;
        const data = dataTekst(r[czas.data]);
        const od = godzinaTekst(r[czas.od]);
        const doG = godzinaTekst(r[czas.do]);
        if (!typ) { bledy.push({ wiersz: idx, opis: `Brak typu kontroli (${obiekt}) - do weryfikacji.` }); }

        if (!data || !od) { bledy.push({ wiersz: idx, opis: `Brak lub zły format daty/godziny (${obiekt}, ${typ}).` }); return; }
        const doF = doG ?? od;
        let minuty = minutyTekst(r[czas.czas]);
        if (minuty === undefined) {
          const d = naMinuty(doF) - naMinuty(od);
          minuty = d >= 0 ? d : d + 24 * 60;
        }
        wiersze!.push({ idx, obiekt, typ, inspektor: String(r[czas.inspektor] ?? '').trim(), data, od, do: doF, minuty, lokalizacjaZgodna: String(r[czas.lok] ?? '').trim() });
      });
      continue;
    }
    const ank = mapuj(nag, { obiekt: 'Obiekt', typ: 'Typ kontroli', data: 'Data', od: 'Rozpoczęcie', pytanie: 'Pytanie', odp: 'Odpowiedź (TAK/NIE)' });
    if (ank) {
      const uwagiIdx = nag.map((h) => klucz(String(h ?? ''))).indexOf(klucz('Uwagi'));
      const inspIdx = nag.map((h) => klucz(String(h ?? ''))).indexOf(klucz('Inspektor'));
      // typ, data i godzina są wpisane tylko w pierwszym wierszu ankiety: przenosimy je w dół w ramach tego samego obiektu
      let typ = '', data = '', od = '', ob = '', insp = '';
      for (const r of rows.slice(1)) {
        const obiekt = String(r[ank.obiekt] ?? '').trim();
        if (r[ank.typ]) { typ = String(r[ank.typ]).trim(); data = dataTekst(r[ank.data]) ?? ''; od = godzinaTekst(r[ank.od]) ?? ''; ob = obiekt; insp = inspIdx >= 0 ? String(r[inspIdx] ?? '').trim() : ''; }
        else if (obiekt !== ob) continue; // nowa grupa bez nagłówka: nie zgadujemy
        const pytanie = String(r[ank.pytanie] ?? '').split('\n')[0].trim();
        const odpowiedz = String(r[ank.odp] ?? '').trim();
        const uwagi = uwagiIdx >= 0 ? String(r[uwagiIdx] ?? '').trim() : '';
        if (data && pytanie) ankiety.push({ obiekt: obiekt || ob, typ, inspektor: insp || undefined, data, od, pytanie, odpowiedz, uwagi: uwagi || undefined });
        if (data && TRZEZWOSC.test(pytanie)) trzezwosc.push({ obiekt, typ, data, od, pytanie, odpowiedz });
      }
    }
  }
  if (!wiersze) throw new BladErps('To nie jest raport ERPS: brak arkusza z kolumnami Obiekt / Typ kontroli / Data / Wejście na obiekt / Wyjście z obiektu.');
  const inspektorzy = [...new Set(wiersze.map((w) => w.inspektor).filter(Boolean))];
  const okresy = [...new Set([...wiersze.map((w) => w.data.slice(0, 7)), ...ankiety.map((a) => a.data.slice(0, 7))])].sort();
  return { wiersze, trzezwosc, ankiety, inspektorzy, okresy, bledy };
}

/** Klucz deduplikacji wierszy ERPS między kolejnymi importami (np. raport za połowę i za cały miesiąc). */
export function kluczWiersza(w: Pick<ErpsWiersz, 'obiekt' | 'typ' | 'data' | 'od'>): string {
  return `${klucz(w.obiekt)}|${klucz(w.typ)}|${w.data}|${w.od}`;
}
