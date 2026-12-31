// Eksport rejestru kontroli do .xlsx (archiwum / raport dla przełożonego). Sumy jako formuły Excela.
import ExcelJS from 'exceljs';
import { NORMA, POZYCJE, type WynikKontroli } from './kontrole';
import { MIESIACE } from './excel';
import { DK } from './etykiety';
import type { StatMiesiaca } from './statystyki';

const NAGLOWEK: Partial<ExcelJS.Style> = {
  font: { bold: true },
  fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } },
  border: { bottom: { style: 'thin' } },
};

function arkusz(wb: ExcelJS.Workbook, nazwa: string, kolumny: { header: string; width: number }[]): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(nazwa, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = kolumny.map((k) => ({ header: k.header, width: k.width }));
  ws.getRow(1).eachCell((c) => Object.assign(c, { style: { ...c.style, ...NAGLOWEK } }));
  return ws;
}

const dataPl = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

export function nazwaPlikuKontroli(okres: string): string {
  const [r, m] = okres.split('-').map(Number);
  return `Kontrole_${MIESIACE[m - 1]}_${r}.xlsx`;
}

export async function eksportujKontrole(w: WynikKontroli): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Rejon WAR8';

  // --- Licznik
  const l = arkusz(wb, 'Licznik norm', [{ header: 'Norma', width: 30 }, { header: 'Cel', width: 8 }, { header: 'Wykonano', width: 11 }, { header: 'Brakuje', width: 10 }]);
  const normy = w.normy.filter((n) => n.cel > 0 && n.norma.id !== 'pisma');
  normy.forEach((n, i) => {
    const r = i + 2;
    l.addRow([n.norma.nazwa, n.cel, n.wykonano, { formula: `MAX(0,B${r}-C${r})`, result: n.brakuje }]);
  });
  const pismaW = w.pisma.filter((p) => p.wyslane).length;
  l.addRow(['Pisma o zabezpieczenia (3 pisma = 1 w sumie)', 1, pismaW >= 3 ? 1 : 0, pismaW >= 3 ? 0 : 1]);
  const k = normy.length + 2;
  const sB = w.podsumowanie.normyCel, sC = w.podsumowanie.normyWykonane, sD = Math.max(0, sB - sC);
  const suma = l.addRow(['RAZEM', { formula: `SUM(B2:B${k})`, result: sB }, { formula: `SUMPRODUCT((C2:C${k}>B2:B${k})*B2:B${k}+(C2:C${k}<=B2:B${k})*C2:C${k})`, result: sC }, { formula: `SUM(D2:D${k})`, result: sD }]);
  suma.font = { bold: true };
  l.addRow([]);
  l.addRow(['Wykonano liczone unikalnie: popołudniówki, noce, druga zmiana – dni; pozostałe – obiekt + dzień. Doba 7:00–7:00. Popołudniówka tylko przy typie „Kontrola popołudniowa”.']).font = { italic: true, color: { argb: 'FF6B7280' } };
  l.addRow([w.warunekWeekendu.tekst]).font = { italic: true, color: { argb: w.warunekWeekendu.spelniony ? 'FF15803D' : 'FFB91C1C' } };
  l.addRow([]);
  l.addRow(['Pozycje poza licznikiem kontroli']).font = { bold: true };
  for (const r of w.rof) l.addRow([r.nazwa, r.termin, r.zrobione ? 'zrobione' : r.poTerminie ? 'po terminie' : 'brak', r.data ?? '', r.razem ? `${r.zrobioneIle}/${r.razem}` : '']);
  l.addRow(['Konwoje nieodrobione', w.konwoje.saldo]);
  l.addRow(['Pokrycie obiektów (pełne)', `${w.pokrycie.filter((p) => p.brakuje === 0).length}/${w.pokrycie.length}`]);
  for (const g of w.minGodzin) l.addRow([`Min. godzin: ${g.nazwa}`, g.min, g.jest, g.brakuje]);
  l.addRow(['Pisma wysłane', `${w.pisma.filter((p) => p.wyslane).length}/3`]);
  l.addRow(['Kopia do szefa', w.kopiaSzefa.termin, w.kopiaSzefa.data ? 'wysłana' : w.kopiaSzefa.poTerminie ? 'po terminie' : 'brak', w.kopiaSzefa.data ?? '']);

  // --- Kontrole (wszystkie wpisy)
  const kk = arkusz(wb, 'Kontrole', [{ header: 'Data rozliczenia', width: 15 }, { header: 'Od', width: 7 }, { header: 'Do', width: 7 }, { header: 'Rodzaj', width: 26 }, { header: 'Obiekt', width: 36 }, { header: 'Źródło', width: 9 }, { header: 'Status', width: 12 }, { header: 'Uwagi', width: 60 }]);
  const wpisy = w.normy.flatMap((n) => n.pozycje).sort((a, b) => (a.data + (a.od ?? '')).localeCompare(b.data + (b.od ?? '')));
  for (const z of wpisy) {
    kk.addRow([dataPl(z.data), z.od ?? '', z.do ?? '', NORMA[z.norma].nazwa, z.obiekt, z.zrodlo === 'erps' ? 'ERPS' : z.rowniezErps ? 'ręcznie (+ERPS)' : 'ręcznie', z.status === 'zaliczone' ? 'zaliczone' : 'do decyzji', z.powod ?? '']);
  }

  // --- Obiekty
  const kol = [{ header: 'Obiekt', width: 24 }, { header: 'Trasa', width: 14 }, { header: 'Cykl', width: 10 }];
  for (const p of POZYCJE) kol.push({ header: p.nazwa, width: 12 }, { header: 'Data', width: 14 });
  kol.push({ header: 'Status', width: 13 }, { header: 'Uwagi', width: 40 }, { header: 'Notatka ze spotkania', width: 80 });
  const o = arkusz(wb, 'Obiekty', kol);
  const obiekty = [...w.obiekty].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  for (const ob of obiekty) {
    const wiersz: (string | number)[] = [ob.nazwa, ob.trasa, ob.cykl === 'dwumiesieczny' ? '2-mies.' : 'mies.'];
    for (const p of POZYCJE) {
      const x = ob.pozycje.find((y) => y.pozycja === p.id)!;
      const t = x.stan === 'zrobione' ? 'TAK' : x.stan === 'poprzedni' ? 'TAK (pop. mies.)' : x.stan === 'nie_dotyczy' ? 'n/d' : 'NIE';
      wiersz.push(t, x.daty.map(dataPl).join(', '));
    }
    wiersz.push(ob.status, ob.notatki.uwagi ?? '', ob.notatki.notatkaSpotkania ?? '');
    const r = o.addRow(wiersz);
    r.alignment = { vertical: 'top', wrapText: true };
    POZYCJE.forEach((_, i) => {
      const c = r.getCell(4 + i * 2);
      if (c.value === 'NIE') c.font = { color: { argb: 'FFB91C1C' }, bold: true };
    });
  }
  const ost = obiekty.length + 1;
  const sumaO: (string | ExcelJS.CellFormulaValue)[] = ['Wykonano (TAK)', '', ''];
  POZYCJE.forEach((p, i) => {
    const lit = o.getColumn(4 + i * 2).letter;
    const wynik = obiekty.filter((ob) => ['zrobione', 'poprzedni'].includes(ob.pozycje.find((y) => y.pozycja === p.id)!.stan)).length;
    sumaO.push({ formula: `COUNTIF(${lit}2:${lit}${ost},"TAK*")`, result: wynik } as ExcelJS.CellFormulaValue, '');
  });
  o.addRow(sumaO).font = { bold: true };

  // --- Czas
  const c = arkusz(wb, 'Czas (ERPS)', [{ header: 'Dzień', width: 12 }, { header: 'Pierwsze wejście', width: 15 }, { header: 'Ostatnie wyjście', width: 15 }, { header: 'Na obiektach [h]', width: 15 }, { header: 'Biuro [h]', width: 11 }, { header: 'Rozpiętość [h]', width: 14 }, { header: 'Wizyt', width: 8 }]);
  const h2 = (m: number) => Math.round((m / 60) * 100) / 100;
  for (const d of w.czas) {
    const r = c.addRow([dataPl(d.data), d.pierwsze, d.ostatnie, h2(d.minutyNaObiektach), h2(d.minutyBiuro), h2(d.rozpietosc), d.wizyt]);
    [4, 5, 6].forEach((n) => (r.getCell(n).numFmt = '0.00'));
  }
  const kc = w.czas.length + 1;
  const godz = (f: (d: (typeof w.czas)[number]) => number) => Math.round(w.czas.reduce((x, d) => x + h2(f(d)), 0) * 100) / 100;
  const sc = c.addRow(['RAZEM', '', '', { formula: `SUM(D2:D${kc})`, result: godz((d) => d.minutyNaObiektach) }, { formula: `SUM(E2:E${kc})`, result: godz((d) => d.minutyBiuro) }, { formula: `SUM(F2:F${kc})`, result: godz((d) => d.rozpietosc) }, { formula: `SUM(G2:G${kc})`, result: w.czas.reduce((x, d) => x + d.wizyt, 0) }]);
  sc.font = { bold: true };
  [4, 5, 6].forEach((n) => (sc.getCell(n).numFmt = '0.00'));
  c.addRow([]);
  c.addRow(['Rozpiętość obejmuje dojazdy i przerwy, których ERPS nie rejestruje – to nie jest rozliczenie czasu pracy.']).font = { italic: true, color: { argb: 'FF6B7280' } };

  const rof = arkusz(wb, 'ROF', [{ header: 'Pozycja', width: 28 }, { header: 'Termin', width: 14 }, { header: 'Stan', width: 14 }, { header: 'Data', width: 14 }, { header: 'Uwagi', width: 40 }]);
  for (const r of w.rof) rof.addRow([r.nazwa, dataPl(r.termin), r.zrobione ? 'zrobione' : r.poTerminie ? 'po terminie' : 'brak', r.data ? dataPl(r.data) : '', r.razem ? `${r.zrobioneIle}/${r.razem}` : (r.uwagi ?? '')]);
  for (const o of w.wyplaty.obiekty) rof.addRow([o.nazwa, '', o.do15 && o.koniec ? 'obie tury' : o.do15 ? 'do 15.' : o.koniec ? 'do końca' : 'brak', o.do15 ? dataPl(o.do15) : '', o.koniec ? dataPl(o.koniec) : '']);

  const kw = arkusz(wb, 'Konwoje', [{ header: 'Data', width: 14 }, { header: 'Czas [min]', width: 12 }, { header: 'Uwagi', width: 40 }, { header: 'Odrobiono', width: 14 }, { header: 'Stan', width: 14 }]);
  for (const k of w.konwoje.wpisy) kw.addRow([dataPl(k.data), k.czasMin, k.uwagi, k.odrobiono ? dataPl(k.odrobiono) : '', k.odrobiono ? 'odrobiony' : 'nieodrobiony']);
  kw.addRow([]);
  kw.addRow(['Saldo nieodrobionych', w.konwoje.saldo]).font = { bold: true };

  const pk = arkusz(wb, 'Pokrycie', [{ header: 'Obiekt', width: 28 }, { header: 'Jest', width: 8 }, { header: 'Cel', width: 8 }, { header: 'Brakuje', width: 10 }]);
  for (const p of w.pokrycie) pk.addRow([p.nazwa, p.jest, p.cel, p.brakuje]);

  if (w.minGodzin.length) {
    const mg = arkusz(wb, 'Min. godzin', [{ header: 'Obiekt', width: 28 }, { header: 'Jest [h]', width: 10 }, { header: 'Min [h]', width: 10 }, { header: 'Brakuje [h]', width: 12 }]);
    for (const g of w.minGodzin) mg.addRow([g.nazwa, g.jest, g.min, g.brakuje]);
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

// ======================= statystyki (porównanie miesięcy) =======================

export function nazwaPlikuStatystyk(okresy: string[]): string {
  const f = (o: string) => { const [r, m] = o.split('-').map(Number); return `${MIESIACE[m - 1]}_${r}`; };
  return okresy.length === 1 ? `Statystyki_${f(okresy[0])}.xlsx` : `Statystyki_${f(okresy[0])}-${f(okresy[okresy.length - 1])}.xlsx`;
}

/** Arkusz „Miesiące” (miary + zmiana m/m formułami) i „Obiekty” (wizyty i godziny per miesiąc). */
export async function eksportujStatystyki(miesiace: StatMiesiaca[]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Rejon WAR8';
  const h = (m: number) => Math.round((m / 60) * 100) / 100;

  const m = arkusz(wb, 'Miesiące', [
    { header: 'Miesiąc', width: 16 }, { header: 'Dni z wpisami', width: 13 }, { header: 'Wizyty', width: 9 }, { header: 'Czynności', width: 11 },
    { header: 'Na obiektach [h]', width: 15 }, { header: 'Biuro [h]', width: 11 }, { header: 'Udział biura', width: 12 }, { header: 'Śr. wizyta [h]', width: 13 },
    { header: 'Moje obiekty odwiedzone', width: 14 }, { header: 'Kontrole norm', width: 13 }, { header: 'Normy', width: 8 },
    { header: 'Wizyty m/m', width: 11 }, { header: 'Obiekty [h] m/m', width: 15 }, { header: 'Biuro [h] m/m', width: 13 },
  ]);
  miesiace.forEach((s, i) => {
    const r = i + 2;
    const [rok, mc] = s.okres.split('-').map(Number);
    const p = miesiace[i - 1];
    const row = m.addRow([
      `${MIESIACE[mc - 1]} ${rok}`, s.dniPracy, s.wizyty, s.czynnosci, h(s.minutyObiekty), h(s.minutyBiuro),
      { formula: `IF(E${r}+F${r}=0,0,F${r}/(E${r}+F${r}))`, result: h(s.minutyObiekty) + h(s.minutyBiuro) ? h(s.minutyBiuro) / (h(s.minutyObiekty) + h(s.minutyBiuro)) : 0 },
      { formula: `IF(C${r}=0,0,E${r}/C${r})`, result: s.wizyty ? h(s.minutyObiekty) / s.wizyty : 0 },
      `${s.mojeOdwiedzone}/${s.mojeRazem}`, s.kontroleNorm ?? '', s.normy ?? '',
      p ? { formula: `C${r}-C${r - 1}`, result: s.wizyty - p.wizyty } : '',
      p ? { formula: `E${r}-E${r - 1}`, result: Math.round((h(s.minutyObiekty) - h(p.minutyObiekty)) * 100) / 100 } : '',
      p ? { formula: `F${r}-F${r - 1}`, result: Math.round((h(s.minutyBiuro) - h(p.minutyBiuro)) * 100) / 100 } : '',
    ]);
    [5, 6, 8, 13, 14].forEach((n) => (row.getCell(n).numFmt = '0.00'));
    row.getCell(7).numFmt = '0.0%';
  });
  m.addRow([]);
  m.addRow(['Źródło: raport ERPS. Wizyta = wpisy na tym samym obiekcie tego samego dnia (doba 7:00–7:00) z przerwą ≤ 15 min. Biuro = „Praca w biurze” lub obiekt „Biuro …”.']).font = { italic: true, color: { argb: 'FF6B7280' } };

  const kolumny = [{ header: 'Obiekt', width: 36 }, { header: 'Kategoria', width: 13 }];
  for (const s of miesiace) {
    const [rok, mc] = s.okres.split('-').map(Number);
    kolumny.push({ header: `${MIESIACE[mc - 1].slice(0, 3)} ${rok} wizyty`, width: 12 }, { header: `${MIESIACE[mc - 1].slice(0, 3)} ${rok} [h]`, width: 11 });
  }
  const o = arkusz(wb, 'Obiekty', kolumny);
  const KAT: Record<string, string> = { moj: 'mój', drugi: DK(), obcy: 'obcy', inne: 'inne', nieprzypisane: 'nieprzypisany' };
  const wszystkie = new Map<string, { nazwa: string; kat: string }>();
  for (const s of miesiace) for (const x of s.obiekty) if (!wszystkie.has(x.klucz)) wszystkie.set(x.klucz, { nazwa: x.nazwa, kat: x.kat });
  const kolejnosc = [...wszystkie.entries()].sort((a, b) => (a[1].kat === 'moj' ? 0 : 1) - (b[1].kat === 'moj' ? 0 : 1) || a[1].nazwa.localeCompare(b[1].nazwa, 'pl'));
  for (const [k, { nazwa, kat }] of kolejnosc) {
    const row: (string | number)[] = [nazwa, KAT[kat] ?? kat];
    for (const s of miesiace) { const x = s.obiekty.find((y) => y.klucz === k); row.push(x?.wizyty ?? 0, h(x?.minuty ?? 0)); }
    const r = o.addRow(row);
    miesiace.forEach((_, i) => (r.getCell(4 + i * 2).numFmt = '0.00'));
  }
  const ost = kolejnosc.length + 1;
  const suma: (string | ExcelJS.CellFormulaValue)[] = ['RAZEM', ''];
  miesiace.forEach((s, i) => {
    const lw = o.getColumn(3 + i * 2).letter, lh = o.getColumn(4 + i * 2).letter;
    suma.push({ formula: `SUM(${lw}2:${lw}${ost})`, result: s.obiekty.reduce((x, y) => x + y.wizyty, 0) }, { formula: `SUM(${lh}2:${lh}${ost})`, result: Math.round(s.obiekty.reduce((x, y) => x + h(y.minuty), 0) * 100) / 100 });
  });
  const rs = o.addRow(suma);
  rs.font = { bold: true };
  miesiace.forEach((_, i) => (rs.getCell(4 + i * 2).numFmt = '0.00'));

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
