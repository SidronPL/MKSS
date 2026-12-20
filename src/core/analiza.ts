// Analiza zaimportowanego miesiąca: harmonogramy łączone, osoby, obiekty, stan kadrowy, alerty walidacji.
import type { Alert, Config, ObiektConfig, RofRow, StatusObiektu } from './types';
import { domyslnaNazwaKrotka, fmtGodz, parsujPozostale, type PozostalyObiekt } from './text';
import { maskujPesel } from './pesel';

export interface Grupa {
  idAdinfo: number;
  idRofs: number[];
  nadrzedny: number;
  niejednoznaczna: boolean;
}

export interface Osoba {
  pesel: string;
  nazwa: string;
  nazwisko: string;
  imie: string;
  wiersze: RofRow[];
  rbg: number; // suma Godz. ze wszystkich moich wierszy (G i D)
  l4: number;
  godzNaObiekcie: Record<number, number>; // klucz: Id Rof nadrzędny
  godzG: Record<number, number>;
  maG: boolean;
  etat: boolean; // ETAT lub godziny etatowe lub L4
  zlecenie: boolean;
  niepelnospr: boolean;
  typy: string[];
  obiektGlowny?: number;
  pozostale: PozostalyObiekt[];
}

export interface ObiektStan {
  idRof: number; // nadrzędny
  idRofs: number[];
  idAdinfo: number;
  nazwa: string;
  nazwaKrotka: string;
  status: StatusObiektu | 'nieprzypisany';
  trasa?: string;
  notionUrl?: string;
  osobyGlowne: string[]; // PESEL osób z tym obiektem jako głównym
  osobyWszystkie: string[];
  godziny: number;
  etat: number;
  zlecenie: number;
  orzeczeniEtat: number;
}

export interface SnapshotOsoby {
  nazwa: string;
  obiektGlowny?: number;
  stawki: Record<number, number>;
}
export type Snapshot = Record<string, SnapshotOsoby>;

export interface Analiza {
  okres: string;
  inspektor: string;
  grupy: Grupa[];
  osoby: Record<string, Osoba>;
  obiekty: ObiektStan[];
  alerty: Alert[];
  kandydaciZmianyOb: { pesel: string; nazwa: string; obecny: number; proponowany: number; godzObecny: number; godzProponowany: number }[];
  podsumowanie: { wiersze: number; osoby: number; obiekty: number; godziny: number };
}

export function analizuj(rows: RofRow[], okres: string, config: Config, poprzedni?: Snapshot): Analiza {
  const alerty: Alert[] = [];
  const add = (a: Omit<Alert, 'id'> & { klucz: string }) => {
    const { klucz, ...rest } = a;
    alerty.push({ ...rest, id: `${a.kod}:${okres}:${klucz}` });
  };
  const cfgObiekt = new Map<number, ObiektConfig>(config.obiekty.map((o) => [o.idRof, o]));

  // --- harmonogramy łączone (ten sam Id Adinfo) ---
  const poAdinfo = new Map<number, RofRow[]>();
  for (const r of rows) {
    if (!poAdinfo.has(r.idAdinfo)) poAdinfo.set(r.idAdinfo, []);
    poAdinfo.get(r.idAdinfo)!.push(r);
  }
  const grupy: Grupa[] = [];
  const nadrzednyDla = new Map<number, number>();
  for (const [idAdinfo, rs] of poAdinfo) {
    const idRofs = [...new Set(rs.map((r) => r.idRof))].sort((a, b) => a - b);
    let nadrzedny = idRofs[0];
    let niejednoznaczna = false;
    if (idRofs.length > 1) {
      const zG = idRofs.filter((id) => rs.some((r) => r.idRof === id && r.obGl === 'G'));
      const reczny = idRofs.map((id) => cfgObiekt.get(id)?.nadrzednyIdRof).find((x) => x && idRofs.includes(x));
      if (reczny) nadrzedny = reczny;
      else if (zG.length === 1) nadrzedny = zG[0];
      else {
        niejednoznaczna = true;
        add({
          klucz: String(idAdinfo), kod: 'GRUPA_NIEJEDNOZNACZNA', poziom: 'krytyczny', blokujeWykazy: true, idRof: idRofs[0],
          opis: `Harmonogram łączony (Id Adinfo ${idAdinfo}: Id Rof ${idRofs.join(', ')}): ${zG.length === 0 ? 'żaden' : 'więcej niż jeden'} Id Rof ma wiersze G. Wskaż obiekt nadrzędny w ustawieniach obiektu.`,
        });
      }
    }
    for (const id of idRofs) nadrzednyDla.set(id, nadrzedny);
    grupy.push({ idAdinfo, idRofs, nadrzedny, niejednoznaczna });
  }

  // --- walidacja wierszy ---
  const okresy = new Set(rows.map((r) => r.dataHarm.slice(0, 7)));
  if (okresy.size > 1) {
    add({ klucz: 'plik', kod: 'WIELE_OKRESOW', poziom: 'krytyczny', blokujeWykazy: true, opis: `Plik zawiera kilka dat harmonogramu: ${[...okresy].join(', ')}.` });
  }
  const inspektorzy = [...new Set(rows.map((r) => r.inspektor).filter(Boolean))];
  const inspektor = config.inspektor || inspektorzy[0] || '';
  for (const ins of inspektorzy) {
    if (config.inspektor && ins !== config.inspektor) {
      add({ klucz: ins, kod: 'INNY_INSPEKTOR', poziom: 'ostrzezenie', blokujeWykazy: false, opis: `W pliku są wiersze inspektora „${ins}”, a w ustawieniach jest „${config.inspektor}”.` });
    }
  }
  const uzupelnione: number[] = [];
  const duplikaty = new Map<string, RofRow[]>();
  for (const r of rows) {
    const braki: string[] = [];
    if (!r.idRof) braki.push('Id Rof');
    if (!r.idAdinfo) braki.push('Id Adinfo');
    if (!r.nazwisko) braki.push('Nazwisko');
    if (!r.peselRaw) braki.push('PESEL');
    if (!r.obGl) braki.push('Ob. gł.');
    if (braki.length) {
      add({ klucz: `w${r.idx}`, kod: 'BRAK_POLA', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [r.idx], opis: `Wiersz ${r.idx} (${r.nazwa || 'bez nazwiska'}): brak ${braki.join(', ')}.` });
    }
    if (r.obGl && r.obGl !== 'G' && r.obGl !== 'D') {
      add({ klucz: `w${r.idx}`, kod: 'OB_GL_NIEZNANE', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [r.idx], opis: `Wiersz ${r.idx} (${r.nazwa}): nieznana wartość Ob. gł. „${r.obGl}”.` });
    }
    if (r.peselRaw && !r.peselPoprawny) {
      add({ klucz: `w${r.idx}`, kod: 'PESEL_NIEPOPRAWNY', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [r.idx], pesel: r.pesel, opis: `Wiersz ${r.idx} (${r.nazwa}): PESEL niepoprawny nawet po uzupełnieniu zer (${maskujPesel(r.pesel)}).` });
    }
    if (r.peselUzupelniony && r.peselPoprawny) uzupelnione.push(r.idx);
    if (r.stawka === 0 && r.godz > 0) {
      add({ klucz: `w${r.idx}`, kod: 'STAWKA_0_GODZ', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [r.idx], pesel: r.pesel, idRof: r.idRof, opis: `${r.nazwa}: stawka 0 przy ${fmtGodz(r.godz)} h (${domyslnaNazwaKrotka(r.obiekt)}, ${r.obGl}, wiersz ${r.idx}).` });
    } else if (r.stawka === 0) {
      add({ klucz: `w${r.idx}`, kod: 'STAWKA_0', poziom: 'info', blokujeWykazy: false, wiersze: [r.idx], pesel: r.pesel, opis: `${r.nazwa}: stawka 0, 0 h (${domyslnaNazwaKrotka(r.obiekt)}, wiersz ${r.idx}).` });
    }
    if (!r.typZatr && r.godz > 0) {
      add({ klucz: `w${r.idx}`, kod: 'BRAK_TYPU_ZATR', poziom: 'ostrzezenie', blokujeWykazy: false, wiersze: [r.idx], pesel: r.pesel, opis: `${r.nazwa}: pusty Typ zatr. przy ${fmtGodz(r.godz)} h (ETAT ${fmtGodz(r.godzEtat)} / ZLEC ${fmtGodz(r.godzZlec)}), wiersz ${r.idx}.` });
    }
    if (Math.abs(r.godzEtat + r.godzZlec - r.godz) > 0.01) {
      add({ klucz: `w${r.idx}`, kod: 'SUMA_GODZ', poziom: 'krytyczny', blokujeWykazy: true, wiersze: [r.idx], pesel: r.pesel, opis: `${r.nazwa}: Godz. ${fmtGodz(r.godz)} ≠ ETAT ${fmtGodz(r.godzEtat)} + ZLEC ${fmtGodz(r.godzZlec)} (wiersz ${r.idx}).` });
    }
    if (r.obGl === 'G' && r.godz === 0 && r.l4 === 0) {
      add({ klucz: `w${r.idx}`, kod: 'ZERO_G', poziom: 'info', blokujeWykazy: false, wiersze: [r.idx], pesel: r.pesel, opis: `${r.nazwa}: wiersz G bez godzin i bez L4 (${domyslnaNazwaKrotka(r.obiekt)}).` });
    }
    const kd = `${r.idRof}|${r.pesel}|${r.posterunekRaw}|${r.obGl}`;
    if (!duplikaty.has(kd)) duplikaty.set(kd, []);
    duplikaty.get(kd)!.push(r);
  }
  if (uzupelnione.length) {
    add({ klucz: 'zbiorczo', kod: 'PESEL_UZUPELNIONY', poziom: 'info', blokujeWykazy: false, wiersze: uzupelnione, opis: `W ${uzupelnione.length} wierszach PESEL był zapisany jako liczba bez wiodących zer. Uzupełniono do 11 cyfr; suma kontrolna poprawna.` });
  }
  // Warianty pisowni posterunku (np. GŁÓWNY / GŁOWNY) bywają w ROF osobnymi posterunkami na tym samym obiekcie,
  // więc ich NIE scalamy. Informujemy tylko, gdzie występują.
  const warianty = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = `${r.idRof}|${r.posterunek}`;
    if (!warianty.has(k)) warianty.set(k, new Set());
    warianty.get(k)!.add(r.posterunekRaw);
  }
  for (const [k, set] of warianty) {
    if (set.size > 1) {
      const idRof = Number(k.split('|')[0]);
      const nazwa = domyslnaNazwaKrotka(rows.find((r) => r.idRof === idRof)?.obiekt ?? '');
      add({ klucz: k, kod: 'POSTERUNEK_WARIANTY', poziom: 'info', blokujeWykazy: false, idRof, opis: `${nazwa}: posterunki o podobnej nazwie traktowane jako osobne: ${[...set].join(' / ')}.` });
    }
  }
  for (const [kd, rs] of duplikaty) {
    if (rs.length > 1) {
      add({ klucz: kd, kod: 'DUPLIKAT', poziom: 'krytyczny', blokujeWykazy: true, wiersze: rs.map((r) => r.idx), pesel: rs[0].pesel, idRof: rs[0].idRof, opis: `${rs[0].nazwa}: ${rs.length} wiersze z tym samym Id Rof ${rs[0].idRof}, posterunkiem „${rs[0].posterunekRaw}” i Ob. gł. ${rs[0].obGl} (wiersze ${rs.map((r) => r.idx).join(', ')}).` });
    }
  }

  // --- osoby ---
  const osoby: Record<string, Osoba> = {};
  for (const r of rows) {
    const m = nadrzednyDla.get(r.idRof) ?? r.idRof;
    const o = (osoby[r.pesel] ??= {
      pesel: r.pesel, nazwa: r.nazwa, nazwisko: r.nazwisko, imie: r.imie, wiersze: [], rbg: 0, l4: 0,
      godzNaObiekcie: {}, godzG: {}, maG: false, etat: false, zlecenie: false, niepelnospr: false, typy: [], pozostale: [],
    });
    if (o.nazwa !== r.nazwa) {
      add({ klucz: r.pesel, kod: 'ROZNE_NAZWISKA', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: r.pesel, opis: `Ten sam PESEL ma różne nazwiska: „${o.nazwa}” i „${r.nazwa}”.` });
    }
    o.wiersze.push(r);
    o.rbg += r.godz;
    o.l4 += r.l4;
    o.godzNaObiekcie[m] = (o.godzNaObiekcie[m] ?? 0) + r.godz;
    if (r.obGl === 'G') {
      o.maG = true;
      o.godzG[m] = (o.godzG[m] ?? 0) + r.godz;
    }
    if (r.typZatr === 'ETAT' || r.godzEtat > 0 || r.l4 > 0) o.etat = true;
    if (r.typZatr === 'ZLEC' || r.godzZlec > 0) o.zlecenie = true;
    if (r.niepelnospr) o.niepelnospr = true;
    if (r.typZatr && !o.typy.includes(r.typZatr)) o.typy.push(r.typZatr);
    for (const p of parsujPozostale(r.pozostaleOb)) {
      if (!o.pozostale.some((x) => x.nazwa === p.nazwa && x.posterunek === p.posterunek)) o.pozostale.push(p);
    }
  }

  // --- obiekt główny + alerty zmian ---
  const kandydaci: Analiza['kandydaciZmianyOb'] = [];
  for (const o of Object.values(osoby)) {
    const g = Object.entries(o.godzG).map(([k, v]) => [Number(k), v] as const);
    if (g.length) {
      const max = Math.max(...g.map(([, v]) => v));
      const najlepsze = g.filter(([, v]) => v === max).map(([k]) => k);
      const prev = poprzedni?.[o.pesel]?.obiektGlowny;
      o.obiektGlowny = najlepsze.length > 1 && prev && najlepsze.includes(prev) ? prev : najlepsze.sort((a, b) => a - b)[0];
      if (g.length > 1) {
        add({ klucz: o.pesel, kod: 'WIELE_G', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: G na ${g.length} obiektach (${g.map(([k, v]) => `${nazwaObiektu(k, rows, cfgObiekt)} ${fmtGodz(v)} h`).join(', ')}). Obiekt główny: ${nazwaObiektu(o.obiektGlowny, rows, cfgObiekt)}.` });
      }
      // kandydat do zmiany obiektu głównego: więcej godzin na innym moim obiekcie niż na głównym
      const naGl = o.godzNaObiekcie[o.obiektGlowny] ?? 0;
      for (const [k, v] of Object.entries(o.godzNaObiekcie)) {
        const id = Number(k);
        if (id !== o.obiektGlowny && v > naGl) {
          kandydaci.push({ pesel: o.pesel, nazwa: o.nazwa, obecny: o.obiektGlowny, proponowany: id, godzObecny: naGl, godzProponowany: v });
        }
      }
    } else if (o.rbg > 0) {
      add({ klucz: o.pesel, kod: 'BRAK_G', poziom: 'info', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: ${fmtGodz(o.rbg)} h wyłącznie w wierszach D (obiekt główny u innego inspektora lub brak).` });
    }
    const p = poprzedni?.[o.pesel];
    if (poprzedni) {
      if (!p) {
        add({ klucz: o.pesel, kod: 'NOWA_OSOBA', poziom: 'info', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: nowa osoba względem poprzedniego miesiąca.` });
      } else {
        if (p.obiektGlowny && o.obiektGlowny && p.obiektGlowny !== o.obiektGlowny) {
          add({ klucz: o.pesel, kod: 'ZMIANA_OB_GL', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: zmiana obiektu głównego ${nazwaObiektu(p.obiektGlowny, rows, cfgObiekt)} → ${nazwaObiektu(o.obiektGlowny, rows, cfgObiekt)}.` });
        }
        for (const r of o.wiersze) {
          const sp = p.stawki[r.idRof];
          if (sp !== undefined && r.stawka > 0 && Math.abs(sp - r.stawka) > 0.001) {
            add({ klucz: `${o.pesel}|${r.idRof}`, kod: 'ZMIANA_STAWKI', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, idRof: r.idRof, opis: `${o.nazwa}: stawka na ${domyslnaNazwaKrotka(r.obiekt)} ${sp} → ${r.stawka}.` });
          }
        }
      }
    }
  }
  if (poprzedni) {
    for (const [pesel, p] of Object.entries(poprzedni)) {
      if (!osoby[pesel]) add({ klucz: pesel, kod: 'ODEJSCIE', poziom: 'info', blokujeWykazy: false, pesel, opis: `${p.nazwa}: był(a) w poprzednim miesiącu, brak w tym eksporcie.` });
    }
  }

  // --- obiekty i stan kadrowy ---
  const obiekty: ObiektStan[] = grupy.map((g) => {
    const rs = rows.filter((r) => g.idRofs.includes(r.idRof));
    const glowny = rs.find((r) => r.idRof === g.nadrzedny) ?? rs[0];
    const cfg = cfgObiekt.get(g.nadrzedny);
    const osGl = Object.values(osoby).filter((o) => o.obiektGlowny === g.nadrzedny);
    return {
      idRof: g.nadrzedny,
      idRofs: g.idRofs,
      idAdinfo: g.idAdinfo,
      nazwa: glowny.obiekt,
      nazwaKrotka: cfg?.nazwaKrotka || domyslnaNazwaKrotka(glowny.obiekt),
      status: cfg?.status ?? 'nieprzypisany',
      trasa: cfg?.trasa,
      notionUrl: cfg?.notionUrl,
      osobyGlowne: osGl.map((o) => o.pesel),
      osobyWszystkie: [...new Set(rs.map((r) => r.pesel))],
      godziny: rs.reduce((s, r) => s + r.godz, 0),
      etat: osGl.filter((o) => o.etat).length,
      zlecenie: osGl.filter((o) => !o.etat && o.zlecenie).length,
      orzeczeniEtat: osGl.filter((o) => o.etat && o.niepelnospr).length,
    };
  });
  for (const ob of obiekty) {
    if (ob.status === 'nieprzypisany') {
      add({ klucz: String(ob.idRof), kod: 'OBIEKT_BEZ_KARTY', poziom: 'ostrzezenie', blokujeWykazy: false, idRof: ob.idRof, opis: `${ob.nazwaKrotka} (Id Rof ${ob.idRofs.join(', ')}): obiekt bez karty w ustawieniach. Oznacz jako stały, sporadyczny, niedziele niehandlowe albo „nie mój”.` });
    }
  }
  obiekty.sort((a, b) => a.nazwaKrotka.localeCompare(b.nazwaKrotka, 'pl'));

  return {
    okres,
    inspektor,
    grupy,
    osoby,
    obiekty,
    alerty,
    kandydaciZmianyOb: kandydaci,
    podsumowanie: {
      wiersze: rows.length,
      osoby: Object.keys(osoby).length,
      obiekty: obiekty.length,
      godziny: rows.reduce((s, r) => s + r.godz, 0),
    },
  };
}

function nazwaObiektu(id: number | undefined, rows: RofRow[], cfg: Map<number, ObiektConfig>): string {
  if (!id) return '?';
  return cfg.get(id)?.nazwaKrotka || domyslnaNazwaKrotka(rows.find((r) => r.idRof === id)?.obiekt ?? String(id));
}

export function snapshot(a: Analiza): Snapshot {
  const s: Snapshot = {};
  for (const o of Object.values(a.osoby)) {
    const stawki: Record<number, number> = {};
    for (const r of o.wiersze) if (r.stawka > 0) stawki[r.idRof] = r.stawka;
    s[o.pesel] = { nazwa: o.nazwa, obiektGlowny: o.obiektGlowny, stawki };
  }
  return s;
}
