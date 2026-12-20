// Wykazy premii: STU/IZP i Orzeczeni. Czyste funkcje: wejście = analiza miesiąca + lista z poprzedniego miesiąca + konfiguracja.
import type { Alert, Config, PozycjaListy } from './types';
import type { Analiza, Osoba } from './analiza';
import { fmtGodz, pasujeWzorzec } from './text';
import { koniecOkresu, wiek } from './pesel';

export interface PozycjaWykazu {
  nazwa: string;
  pesel: string;
  obiekt: string; // kolumna F
  typ: 'STU' | 'IZP' | 'ORZ';
  rbg?: number;
  prog?: number;
  spelnia?: boolean; // kolumna G (STU/IZP)
  komentarz?: string;
  uwagaWewnetrzna?: string; // tylko w aplikacji, nie w pliku
}

export interface RaportOsoby {
  nazwa: string;
  pesel: string;
  powod: string;
  rbg?: number;
  wiek?: number;
}

export interface Wykaz {
  rodzaj: 'STU-IZP' | 'ORZECZENI';
  okres: string;
  rejon: string;
  inspektor: string;
  pozycje: PozycjaWykazu[];
  usunieci: RaportOsoby[];
  kandydaci: RaportOsoby[];
  alerty: Alert[];
}

// ---------- wspólne ----------

export function nazwyObiektowZListy(lista: PozycjaListy[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const p of lista) {
    const m = /^(.*)\((\d+)\)\s*$/.exec(p.obiekt);
    if (m) out[Number(m[2])] = m[1].trim();
  }
  return out;
}

function tekstObiektu(a: Analiza, idRof: number | undefined, config: Config, nauczone: Record<number, string>): string {
  if (!idRof) return '';
  const ob = a.obiekty.find((o) => o.idRof === idRof || o.idRofs.includes(idRof));
  if (!ob) return '';
  const cfg = config.obiekty.find((o) => o.idRof === ob.idRof)?.nazwaKrotka;
  return `${cfg || nauczone[ob.idAdinfo] || ob.nazwaKrotka} (${ob.idAdinfo})`;
}

function wykluczenie(config: Config, o: { pesel: string; nazwisko: string; imie: string }): { wzorzec: string; potwierdzone: boolean } | undefined {
  for (const w of config.wykluczenia) {
    if (w.zatwierdzonePesele.includes(o.pesel)) return { wzorzec: w.wzorzec, potwierdzone: true };
  }
  for (const w of config.wykluczenia) {
    if (pasujeWzorzec(w.wzorzec, o.nazwisko, o.imie)) return { wzorzec: w.wzorzec, potwierdzone: false };
  }
  return undefined;
}

/** Rozbija "Nazwisko Imię" z wykazu na części (nazwisko może być dwuczłonowe z łącznikiem, imię to ostatni wyraz). */
function rozbij(nazwa: string): { nazwisko: string; imie: string } {
  const t = nazwa.trim().split(/\s+/);
  if (t.length < 2) return { nazwisko: t[0] ?? '', imie: '' };
  return { nazwisko: t.slice(0, -1).join(' '), imie: t[t.length - 1] };
}

function naLiscie(lista: string[], nazwisko: string, imie: string): boolean {
  return lista.some((w) => pasujeWzorzec(w, nazwisko, imie));
}

function znajdzPoNazwie(a: Analiza, wzorzec: string): Osoba[] {
  return Object.values(a.osoby).filter((o) => pasujeWzorzec(wzorzec, o.nazwisko, o.imie));
}

function alertFactory(okres: string, rodzaj: string, alerty: Alert[]) {
  return (kod: string, klucz: string, poziom: Alert['poziom'], opis: string, pesel?: string) =>
    alerty.push({ id: `${kod}:${okres}:${rodzaj}:${klucz}`, kod, poziom, opis, blokujeWykazy: false, pesel });
}

// ---------- STU / IZP ----------

export function wykazStuIzp(a: Analiza, poprzednia: PozycjaListy[], config: Config): Wykaz {
  const alerty: Alert[] = [];
  const alert = alertFactory(a.okres, 'STU', alerty);
  const nauczone = nazwyObiektowZListy(poprzednia);
  const dzien = koniecOkresu(a.okres);
  const stu: PozycjaWykazu[] = [];
  const izp: PozycjaWykazu[] = [];
  const usunieci: RaportOsoby[] = [];
  const naWykazie = new Set<string>();

  const dodaj = (typ: 'STU' | 'IZP', nazwa: string, pesel: string, o: Osoba | undefined, obiektPoprzedni: string, uwaga?: string) => {
    const prog = typ === 'STU' ? config.progStudent : config.progIzp;
    const rbg = o?.rbg ?? 0;
    const poz: PozycjaWykazu = {
      typ, nazwa: o?.nazwa ?? nazwa, pesel,
      obiekt: (o && tekstObiektu(a, o.obiektGlowny, config, nauczone)) || obiektPoprzedni,
      rbg, prog, spelnia: rbg >= prog,
      komentarz: `RBG = ${fmtGodz(rbg)} (${typ === 'STU' ? `próg ${prog}` : `próg IZP ${prog}`})`,
      uwagaWewnetrzna: uwaga,
    };
    (typ === 'STU' ? stu : izp).push(poz);
    naWykazie.add(pesel);
  };

  for (const p of poprzednia) {
    if (p.typ !== 'STU' && p.typ !== 'IZP') continue;
    const pesel = p.pesel.padStart(11, '0');
    const o = a.osoby[pesel];
    const { nazwisko, imie } = o ?? rozbij(p.nazwa);
    const staly = p.typ === 'STU' && naLiscie(config.staliStudenci, nazwisko, imie);
    const wyk = wykluczenie(config, { pesel, nazwisko, imie });
    if (pesel !== p.pesel) {
      alert('PESEL_NAPRAWIONY_Z_LISTY', pesel, 'info', `${p.nazwa}: PESEL na poprzedniej liście miał ${p.pesel.length} cyfr (brak wiodącego zera). W nowym wykazie jest poprawny, 11-cyfrowy.`, pesel);
    }
    if (naWykazie.has(pesel)) {
      alert('DUPLIKAT_NA_LISCIE', pesel, 'ostrzezenie', `${p.nazwa}: osoba występuje na poprzedniej liście więcej niż raz.`, pesel);
      continue;
    }
    if (wyk) {
      usunieci.push({ nazwa: p.nazwa, pesel, powod: `wykluczenie (${wyk.wzorzec})` });
      if (!wyk.potwierdzone) alert('WYKLUCZENIE_POTWIERDZ', pesel, 'ostrzezenie', `${p.nazwa}: wykluczony(a) wzorcem „${wyk.wzorzec}”. Potwierdź, że chodzi o tę osobę.`, pesel);
      continue;
    }
    if (p.typ === 'STU' && naLiscie(config.nieStudenci, nazwisko, imie)) {
      usunieci.push({ nazwa: p.nazwa, pesel, powod: 'na liście „nie są studentami”' });
      alert('NIE_STUDENT_NA_LISCIE', pesel, 'ostrzezenie', `${p.nazwa}: był(a) w sekcji studentów, a jest na liście „nie są studentami”. Usunięto.`, pesel);
      continue;
    }
    const powod = !o ? 'brak w eksporcie ROF' : o.rbg <= 0 ? '0 h' : !o.maG ? 'brak wiersza G na moich obiektach' : '';
    if (powod) {
      if (staly) {
        dodaj('STU', p.nazwa, pesel, o, p.obiekt, `stały wyjątek mimo: ${powod}`);
        alert('STALY_WYJATEK_BEZ_GODZIN', pesel, 'ostrzezenie', `${p.nazwa}: stały wyjątek pozostaje na liście, choć ${powod}.`, pesel);
      } else {
        usunieci.push({ nazwa: p.nazwa, pesel, powod, rbg: o?.rbg });
      }
      continue;
    }
    dodaj(p.typ, p.nazwa, pesel, o, p.obiekt);
  }

  // stali studenci spoza poprzedniej listy
  for (const w of config.staliStudenci) {
    const os = znajdzPoNazwie(a, w);
    if (os.length === 0) {
      if (!stu.some((x) => { const r = rozbij(x.nazwa); return pasujeWzorzec(w, r.nazwisko, r.imie); })) {
        alert('STALY_STUDENT_BRAK', w, 'ostrzezenie', `${w}: stały wyjątek, ale brak na poprzedniej liście i w eksporcie. Nie dopisano (brak PESEL).`);
      }
      continue;
    }
    if (os.length > 1) {
      alert('STALY_STUDENT_NIEJEDNOZNACZNY', w, 'ostrzezenie', `${w}: w eksporcie jest ${os.length} osób pasujących do wzorca. Nie dopisano automatycznie.`);
      continue;
    }
    const o = os[0];
    if (naWykazie.has(o.pesel) || wykluczenie(config, o)) continue;
    dodaj('STU', o.nazwa, o.pesel, o, '', 'dopisano jako stały wyjątek');
    alert('STALY_STUDENT_DOPISANY', o.pesel, 'info', `${o.nazwa}: dopisano jako stały wyjątek (nie było na poprzedniej liście).`, o.pesel);
  }

  // walidacja wieku studentów
  for (const p of stu) {
    const w = wiek(p.pesel, dzien);
    if (w !== undefined && w >= config.wiekStudentaMax) {
      alert('STUDENT_26', p.pesel, 'ostrzezenie', `${p.nazwa}: student w wieku ${w} lat (≥ ${config.wiekStudentaMax}). Sprawdź uprawnienia.`, p.pesel);
    }
  }

  // kandydaci (tylko raport)
  const kandydaci: RaportOsoby[] = [];
  for (const o of Object.values(a.osoby)) {
    if (naWykazie.has(o.pesel) || !o.maG || o.rbg <= 0) continue;
    const w = wiek(o.pesel, dzien);
    if (w === undefined || w >= config.wiekStudentaMax) continue;
    if (wykluczenie(config, o) || naLiscie(config.nieStudenci, o.nazwisko, o.imie)) continue;
    kandydaci.push({ nazwa: o.nazwa, pesel: o.pesel, wiek: w, rbg: o.rbg, powod: `wiek ${w}, RBG ${fmtGodz(o.rbg)}, ${tekstObiektu(a, o.obiektGlowny, config, nauczone)}` });
  }
  kandydaci.sort((x, y) => x.nazwa.localeCompare(y.nazwa, 'pl'));

  return { rodzaj: 'STU-IZP', okres: a.okres, rejon: config.rejon, inspektor: a.inspektor, pozycje: [...stu, ...izp], usunieci, kandydaci, alerty };
}

// ---------- ORZECZENI ----------

export function kwalifikujeOrzeczony(o: Osoba): { ok: boolean; powod: string } {
  if (!o.etat) return { ok: false, powod: 'brak etatu (zlecenie)' };
  if (!o.niepelnospr) return { ok: false, powod: 'brak flagi Niepełnospr. = T' };
  if (!o.maG) return { ok: false, powod: 'brak wiersza G na moich obiektach' };
  if (!(o.rbg > 0 || o.l4 > 0)) return { ok: false, powod: '0 h i 0 L4' };
  return { ok: true, powod: '' };
}

export function wykazOrzeczeni(a: Analiza, poprzednia: PozycjaListy[], config: Config): Wykaz {
  const alerty: Alert[] = [];
  const alert = alertFactory(a.okres, 'ORZ', alerty);
  const nauczone = nazwyObiektowZListy(poprzednia);
  const pozycje: PozycjaWykazu[] = [];
  const usunieci: RaportOsoby[] = [];
  const naWykazie = new Set<string>();

  const dodaj = (nazwa: string, pesel: string, o: Osoba | undefined, obiektPoprzedni: string, uwaga?: string) => {
    pozycje.push({ typ: 'ORZ', nazwa: o?.nazwa ?? nazwa, pesel, obiekt: (o && tekstObiektu(a, o.obiektGlowny, config, nauczone)) || obiektPoprzedni, uwagaWewnetrzna: uwaga });
    naWykazie.add(pesel);
  };

  for (const p of poprzednia) {
    const pesel = p.pesel.padStart(11, '0');
    if (naWykazie.has(pesel)) continue;
    const o = a.osoby[pesel];
    const { nazwisko, imie } = o ?? rozbij(p.nazwa);
    const wyk = wykluczenie(config, { pesel, nazwisko, imie });
    if (wyk) {
      usunieci.push({ nazwa: p.nazwa, pesel, powod: `wykluczenie (${wyk.wzorzec})` });
      if (!wyk.potwierdzone) alert('WYKLUCZENIE_POTWIERDZ', pesel, 'ostrzezenie', `${p.nazwa}: wykluczony(a) wzorcem „${wyk.wzorzec}”. Potwierdź, że chodzi o tę osobę.`, pesel);
      continue;
    }
    if (naLiscie(config.staliOrzeczeni, nazwisko, imie)) {
      dodaj(p.nazwa, pesel, o, p.obiekt, 'stały wyjątek');
      if (!o) alert('STALY_ORZ_BRAK_W_ROF', pesel, 'ostrzezenie', `${p.nazwa}: stały wyjątek, brak w eksporcie ROF. Pozostaje na liście z obiektem z poprzedniego miesiąca.`, pesel);
      else if (!kwalifikujeOrzeczony(o).ok) alert('STALY_ORZ_POZA_REGULA', pesel, 'info', `${p.nazwa}: na liście jako stały wyjątek (reguła ogólna: ${kwalifikujeOrzeczony(o).powod}).`, pesel);
      continue;
    }
    if (!o) {
      usunieci.push({ nazwa: p.nazwa, pesel, powod: 'brak w eksporcie ROF' });
      continue;
    }
    const k = kwalifikujeOrzeczony(o);
    if (!k.ok) {
      usunieci.push({ nazwa: p.nazwa, pesel, powod: k.powod, rbg: o.rbg });
      continue;
    }
    dodaj(p.nazwa, pesel, o, p.obiekt);
  }

  for (const w of config.staliOrzeczeni) {
    const os = znajdzPoNazwie(a, w);
    if (os.length === 1 && !naWykazie.has(os[0].pesel) && !wykluczenie(config, os[0])) {
      dodaj(os[0].nazwa, os[0].pesel, os[0], '', 'dopisano jako stały wyjątek');
      alert('STALY_ORZ_DOPISANY', os[0].pesel, 'info', `${os[0].nazwa}: dopisano jako stały wyjątek.`, os[0].pesel);
    } else if (os.length > 1) {
      alert('STALY_ORZ_NIEJEDNOZNACZNY', w, 'ostrzezenie', `${w}: w eksporcie jest ${os.length} osób pasujących do wzorca.`);
    }
  }

  const kandydaci: RaportOsoby[] = [];
  for (const o of Object.values(a.osoby)) {
    if (naWykazie.has(o.pesel) || wykluczenie(config, o)) continue;
    if (kwalifikujeOrzeczony(o).ok) {
      kandydaci.push({ nazwa: o.nazwa, pesel: o.pesel, rbg: o.rbg, powod: `etat, flaga T, ${tekstObiektu(a, o.obiektGlowny, config, nauczone)}, ${fmtGodz(o.rbg)} h${o.l4 ? `, L4 ${fmtGodz(o.l4)}` : ''}` });
    }
  }
  kandydaci.sort((x, y) => x.nazwa.localeCompare(y.nazwa, 'pl'));

  return { rodzaj: 'ORZECZENI', okres: a.okres, rejon: config.rejon, inspektor: a.inspektor, pozycje, usunieci, kandydaci, alerty };
}
