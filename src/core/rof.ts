// Odczyt eksportu ROF Simple (.xls / .xlsx). Tylko odczyt i normalizacja: żadnych poprawek danych.
import * as XLSX from 'xlsx';
import type { RofRow } from './types';
import { normalizujPesel } from './pesel';
import { klucz, liczba, normalizujPosterunek } from './text';

const KOLUMNY = {
  idRof: 'Id Rof',
  idAdinfo: 'Id Adinfo',
  inspektor: 'Inspektor',
  obiekt: 'Obiekt',
  typObiektu: 'Typ obiektu',
  posterunek: 'Posterunek',
  imie: 'Imię',
  nazwisko: 'Nazwisko',
  pesel: 'Pesel',
  obGl: 'Ob. gł.',
  pozostaleOb: 'Pozostałe ob.',
  stawka: 'Stawka',
  dataHarm: 'Data harmonogramu',
  godz: 'Godz.',
  godzEtat: 'Godz. ETAT',
  godzZlec: 'Godz. ZLEC',
  kwota: 'Kwota harm.',
  l4: 'l_4',
  urlop: 'u',
  wyplata: 'Wypłata',
  typZatr: 'Typ zatr.',
  uwagi: 'Uwagi',
  niepelnospr: 'Niepełnospr.',
} as const;

const WYMAGANE: (keyof typeof KOLUMNY)[] = [
  'idRof', 'idAdinfo', 'obiekt', 'imie', 'nazwisko', 'pesel', 'obGl', 'stawka', 'godz', 'godzEtat', 'godzZlec', 'typZatr', 'niepelnospr', 'l4', 'dataHarm',
];

export class BladFormatu extends Error {}

export interface ParsedRof {
  arkusz: string;
  rows: RofRow[];
  bledyKomorek: { wiersz: number; kolumna: string; wartosc: string }[];
  okresy: string[];
}

export function czytajRof(buf: ArrayBuffer): ParsedRof {
  const wb = XLSX.read(buf, { type: 'array', cellDates: false, cellNF: false, cellText: false });
  const arkusz = wb.SheetNames.includes('Simple') ? 'Simple' : wb.SheetNames[0];
  const ws = wb.Sheets[arkusz];
  const tab = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' });
  if (tab.length < 2) throw new BladFormatu('Arkusz jest pusty.');
  const naglowki = (tab[0] as unknown[]).map((h) => klucz(String(h)));
  const poz = {} as Record<keyof typeof KOLUMNY, number>;
  for (const [k, nazwa] of Object.entries(KOLUMNY) as [keyof typeof KOLUMNY, string][]) {
    poz[k] = naglowki.indexOf(klucz(nazwa));
  }
  const brak = WYMAGANE.filter((k) => poz[k] < 0).map((k) => KOLUMNY[k]);
  if (brak.length) throw new BladFormatu(`To nie jest eksport ROF Simple albo zmienił się format. Brak kolumn: ${brak.join(', ')}.`);

  const bledyKomorek: ParsedRof['bledyKomorek'] = [];
  const rows: RofRow[] = [];
  for (let i = 1; i < tab.length; i++) {
    const r = tab[i] as unknown[];
    if (!r || r.every((c) => c === '' || c === null || c === undefined)) continue;
    const get = (k: keyof typeof KOLUMNY) => (poz[k] >= 0 ? r[poz[k]] : '');
    const txt = (k: keyof typeof KOLUMNY) => String(get(k) ?? '').trim();
    const num = (k: keyof typeof KOLUMNY) => {
      const v = liczba(get(k));
      if (Number.isNaN(v)) {
        bledyKomorek.push({ wiersz: i + 1, kolumna: KOLUMNY[k], wartosc: String(get(k)) });
        return 0;
      }
      return v;
    };
    const p = normalizujPesel(get('pesel'));
    const imie = txt('imie');
    const nazwisko = txt('nazwisko');
    rows.push({
      idx: i + 1,
      idRof: Math.round(num('idRof')),
      idAdinfo: Math.round(num('idAdinfo')),
      inspektor: txt('inspektor'),
      obiekt: txt('obiekt'),
      typObiektu: txt('typObiektu'),
      posterunek: normalizujPosterunek(txt('posterunek')),
      posterunekRaw: txt('posterunek'),
      imie,
      nazwisko,
      nazwa: `${nazwisko} ${imie}`.trim(),
      pesel: p.pesel,
      peselRaw: p.raw,
      peselUzupelniony: p.uzupelniony,
      peselPoprawny: p.poprawny,
      obGl: txt('obGl').toUpperCase(),
      pozostaleOb: txt('pozostaleOb'),
      stawka: num('stawka'),
      dataHarm: txt('dataHarm'),
      godz: num('godz'),
      godzEtat: num('godzEtat'),
      godzZlec: num('godzZlec'),
      kwota: num('kwota'),
      l4: num('l4'),
      urlop: num('urlop'),
      wyplata: num('wyplata'),
      typZatr: txt('typZatr').toUpperCase(),
      uwagi: txt('uwagi'),
      niepelnospr: txt('niepelnospr').toUpperCase() === 'T',
    });
  }
  const okresy = [...new Set(rows.map((r) => okresZDaty(r.dataHarm)).filter(Boolean))].sort();
  return { arkusz, rows, bledyKomorek, okresy };
}

/** "2026-11-01" albo numer seryjny Excela → "2026-11". */
export function okresZDaty(d: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(d);
  if (m) return `${m[1]}-${m[2]}`;
  const n = Number(d);
  if (Number.isFinite(n) && n > 30000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
