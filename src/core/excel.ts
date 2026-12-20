// Odczyt list z poprzedniego miesiąca i zapis wykazów .xlsx (układ 1:1 z wzorami z listopada 2026).
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import type { PozycjaListy } from './types';
import type { Wykaz } from './wykazy';

export const MIESIACE = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

export function nazwaOkresu(okres: string): string {
  const [r, m] = okres.split('-').map(Number);
  return `${MIESIACE[m - 1]} ${r}`;
}

const KOLOR_IZP = 'FFFFF2CC';

/**
 * Czyta wykaz STU/IZP albo Orzeczeni (plik z poprzedniego miesiąca).
 * Wiersze z tłem FFF2CC w wykazie STU/IZP = IZP. Odczyt przez SheetJS (ExcelJS nie wczytuje komentarzy z tych plików).
 */
export async function czytajListe(buf: ArrayBuffer, rodzaj: 'STU-IZP' | 'ORZECZENI'): Promise<PozycjaListy[]> {
  const wb = XLSX.read(buf, { type: 'array', cellStyles: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const zakres = XLSX.utils.decode_range(ws['!ref'] ?? 'A1:A1');
  const out: PozycjaListy[] = [];
  for (let r = zakres.s.r; r <= zakres.e.r; r++) {
    const kom = (c: number) => ws[XLSX.utils.encode_cell({ r, c })];
    const txt = (c: number) => String(kom(c)?.v ?? '').trim();
    const nazwa = txt(3);
    const peselTxt = txt(4).replace(/\s/g, '').replace(/\.0+$/, '');
    if (!nazwa || !/^\d{9,11}$/.test(peselTxt)) continue;
    const rgb = String(kom(0)?.s?.fgColor?.rgb ?? '').toUpperCase();
    out.push({
      nazwa,
      pesel: peselTxt,
      obiekt: txt(5),
      typ: rodzaj === 'ORZECZENI' ? 'ORZ' : KOLOR_IZP.endsWith(rgb) && rgb.length >= 6 ? 'IZP' : 'STU',
    });
  }
  return out;
}

/** Komentarz komórki (do testów i podglądu). */
export function komentarzKomorki(buf: ArrayBuffer, adres: string): string {
  const wb = XLSX.read(buf, { type: 'array' });
  const c = wb.Sheets[wb.SheetNames[0]][adres];
  return (c?.c ?? []).map((x: { t: string }) => x.t).join('').trim();
}

const cienka: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' },
};
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

function formatujZakres(ws: ExcelJS.Worksheet, r1: number, r2: number, c1: number, c2: number, f: (c: ExcelJS.Cell) => void) {
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) f(ws.getCell(r, c));
}

export async function zapiszWykaz(w: Wykaz): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Rejon WAR8';
  const ws = wb.addWorksheet(nazwaOkresu(w.okres));
  const okresTxt = nazwaOkresu(w.okres);

  if (w.rodzaj === 'STU-IZP') {
    ws.columns = [4.44, 15.66, 15.66, 22.11, 15.66, 40, 15.66, 15.66].map((width) => ({ width }));
    ws.mergeCells('A1:H1');
    ws.getCell('A1').value = `WYKAZ PREMII ZA ZATRUDNIENIE I UTRZYMANIE STUDENTÓW / IZP - ${okresTxt}`;
    ws.getRow(1).height = 18.75;
    ws.getCell('A1').font = { name: 'Calibri', size: 14, bold: true };
    ws.getCell('A1').fill = fill('FFFF0000');
    const nag = ['L.P.', 'REJON', 'INSPEKTOR', 'NAZWISKO I IMIĘ  PRACOWNIKA', 'PESEL', 'Obiekt (AD INFO)', `min. ${w.pozycje.find((p) => p.typ === 'STU')?.prog ?? 100} RBG(TAK/NIE)`, 'Aktualne zaświadczenie (TAK/NIE)\nWYPEŁNIA PRACOWNIK DZIAŁU ZLECEŃ'];
    ws.getRow(2).values = nag;
    ws.getRow(2).height = 90;
    formatujZakres(ws, 2, 2, 1, 8, (c) => {
      c.font = { name: 'Calibri', size: 11, bold: true };
      c.fill = fill(Number(c.col) === 8 ? 'FF92D050' : 'FFFFFF00');
    });
    let r = 3;
    w.pozycje.forEach((p, i) => {
      const row = ws.getRow(r);
      row.values = [String(i + 1), w.rejon, w.inspektor, p.nazwa, p.pesel, p.obiekt, p.spelnia ? 'TAK' : 'NIE', ''];
      ws.getCell(r, 5).numFmt = '@';
      ws.getCell(r, 7).note = p.komentarz ?? '';
      if (p.typ === 'IZP') formatujZakres(ws, r, r, 1, 8, (c) => (c.fill = fill(KOLOR_IZP)));
      r++;
    });
    const ostatni = r - 1;
    formatujZakres(ws, 1, Math.max(ostatni, 2), 1, 8, (c) => {
      c.border = cienka;
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: Number(c.row) <= 2 };
      if (Number(c.row) > 2) c.font = { name: 'Calibri', size: 11 };
    });
    const leg = ostatni + 2;
    ws.mergeCells(leg, 2, leg, 8);
    ws.getCell(leg, 2).value = `Legenda: wiersze wyróżnione kolorem = IZP (inny zakład pracy), próg min. ${w.pozycje.find((p) => p.typ === 'IZP')?.prog ?? 80} RBG. Pozostali - studenci, próg min. ${w.pozycje.find((p) => p.typ === 'STU')?.prog ?? 100} RBG. RBG w komentarzu przy kolumnie TAK/NIE.`;
    ws.getCell(leg, 2).font = { name: 'Calibri', size: 9, color: { argb: 'FF555555' } };
    ws.getCell(leg, 2).alignment = { horizontal: 'center', wrapText: true };
    ws.getRow(leg).height = 28;
  } else {
    ws.columns = [4.66, 15.66, 15.66, 24.33, 15.66, 55.89, 15.66, 15.66].map((width) => ({ width }));
    ws.mergeCells('A1:H1');
    ws.mergeCells('A2:H2');
    ws.getCell('A1').value = 'Kolumna G oraz H - wypełnia Dział Rozliczeń PFRON';
    ws.getCell('A1').font = { name: 'Calibri', size: 22, bold: true };
    ws.getCell('A1').fill = fill('FF92D050');
    ws.getRow(1).height = 59.25;
    ws.getCell('A2').value = `WYKAZ PREMII ZA ZATRUDNIENIE I UTRZYMANIE POF ORZECZONYCH - ${okresTxt}`;
    ws.getCell('A2').font = { name: 'Calibri', size: 14, bold: true };
    ws.getCell('A2').fill = fill('FFFF0000');
    ws.getRow(2).height = 18.75;
    ws.getRow(3).values = ['L.P.', 'REJON', 'INSPEKTOR', 'NAZWISKO I IMIĘ  PRACOWNIKA', 'PESEL', 'Obiekt (AD INFO)', 'Pełne dofinansowanie (TAK/NIE)', 'STOPIEŃ NIEPEŁNOSPRAWNOŚCI'];
    ws.getRow(3).height = 45;
    formatujZakres(ws, 3, 3, 1, 8, (c) => {
      c.font = { name: 'Calibri', size: 11, bold: true };
      c.fill = fill(Number(c.col) >= 7 ? 'FF92D050' : 'FFFFFF00');
    });
    let r = 4;
    w.pozycje.forEach((p, i) => {
      ws.getRow(r).values = [String(i + 1), w.rejon, w.inspektor, p.nazwa, p.pesel, p.obiekt, '', ''];
      ws.getCell(r, 5).numFmt = '@';
      r++;
    });
    formatujZakres(ws, 1, Math.max(r - 1, 3), 1, 8, (c) => {
      c.border = cienka;
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: Number(c.row) <= 3 };
      if (Number(c.row) > 3) c.font = { name: 'Calibri', size: 11 };
    });
  }
  ws.views = [{ state: 'frozen', ySplit: w.rodzaj === 'STU-IZP' ? 2 : 3 }];
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export function nazwaPliku(w: Wykaz): string {
  const [r, m] = w.okres.split('-').map(Number);
  return `${w.rodzaj === 'STU-IZP' ? 'STU-IZP' : 'Orzeczeni'}_${MIESIACE[m - 1]}_${r}.xlsx`;
}
