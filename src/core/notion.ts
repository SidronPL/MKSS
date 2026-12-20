// Dane z Notion (tylko odczyt) zestawione z eksportem ROF. Rozbieżności są alertami – aplikacja niczego nie nadpisuje.
import type { Analiza, Osoba } from './analiza';
import type { Alert, Config, NotionObiekt, NotionPracownik } from './types';
import { klucz, kluczOsoby } from './text';

/** Id Rof nadrzędny (harmonogram łączony) dla dowolnego Id Rof z grupy. */
export function nadrzedny(a: Analiza | undefined, idRof: number | undefined): number | undefined {
  if (idRof === undefined) return undefined;
  return a?.grupy.find((g) => g.idRofs.includes(idRof))?.nadrzedny ?? idRof;
}

/** Karta Notion dla osoby z ROF: dopasowanie po imieniu i nazwisku (kolejność bez znaczenia). */
export function kartaNotion(ludzie: NotionPracownik[], o: Pick<Osoba, 'nazwa'> & { pesel?: string }): NotionPracownik | undefined {
  if (o.pesel) {
    const zPeselu = ludzie.find((n) => n.pesel === o.pesel);
    if (zPeselu) return zPeselu;
  }
  const k = kluczOsoby(o.nazwa);
  return ludzie.find((n) => kluczOsoby(n.nazwa) === k);
}

/** Id Rof obiektu głównego karty Notion: z relacji, a gdy jej brak – po nazwie obiektu z konfiguracji. */
export function idRofNotion(n: NotionPracownik, cfg: Config): number | undefined {
  if (n.obiektGlownyIdRof) return n.obiektGlownyIdRof;
  if (!n.obiektGlownyNotion) return undefined;
  const k = klucz(n.obiektGlownyNotion);
  return cfg.obiekty.find((o) => [o.nazwaNotion, o.nazwaKrotka, o.nazwaRof].some((x) => x && klucz(x) === k))?.idRof;
}

/**
 * Porównanie obiektu głównego: ROF (Ob. gł. = G, liczone przez analizę) vs relacja „Obiekt główny” w Notion.
 * Tylko alerty do sprawdzenia – bez automatycznych poprawek w żadnym źródle.
 */
export function rozbieznosciNotion(a: Analiza, ludzie: NotionPracownik[], cfg: Config, nazwaOb: (idRof?: number) => string): Alert[] {
  const alerty: Alert[] = [];
  if (!ludzie.length) return alerty;
  const maPesele = ludzie.some((n) => n.pesel); // stary plik bez PESEL – nie zgłaszamy braków
  for (const o of Object.values(a.osoby)) {
    const n = kartaNotion(ludzie, o);
    if (!n) continue; // brak karty – osobny temat (nowa osoba), nie rozbieżność
    if (n.pesel && n.pesel !== o.pesel) {
      alerty.push({ id: `NOTION_PESEL:${o.pesel}`, kod: 'NOTION_PESEL_ROZNY', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: PESEL na karcie Notion (${n.pesel}) inny niż w ROF (${o.pesel}). Sprawdź, który jest poprawny – aplikacja niczego nie zmienia.` });
    } else if (!n.pesel && maPesele) {
      alerty.push({ id: `NOTION_PESEL_BRAK:${o.pesel}`, kod: 'NOTION_PESEL_BRAK', poziom: 'info', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: karta Notion bez PESEL (dopasowano po nazwisku).` });
    }
    if (n.zwolniony && o.rbg > 0) {
      alerty.push({ id: `NOTION_ZWOLNIONY:${o.pesel}`, kod: 'NOTION_ZWOLNIONY_W_ROF', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, opis: `${o.nazwa}: w Notion oznaczony(a) jako zwolniony(a), a w ROF ma ${o.rbg} h w tym miesiącu.` });
    }
    if (o.obiektGlowny === undefined) continue;
    const zNotion = nadrzedny(a, idRofNotion(n, cfg));
    if (zNotion === undefined) {
      alerty.push({ id: `NOTION_OB_GL_BRAK:${o.pesel}`, kod: 'NOTION_OB_GL_BRAK', poziom: 'info', blokujeWykazy: false, pesel: o.pesel, idRof: o.obiektGlowny, opis: `${o.nazwa}: w ROF obiekt główny ${nazwaOb(o.obiektGlowny)}, w Notion karta bez obiektu głównego${n.obiektGlownyNotion ? ` („${n.obiektGlownyNotion}” – obiekt spoza konfiguracji)` : ''}.` });
      continue;
    }
    if (zNotion !== o.obiektGlowny) {
      alerty.push({ id: `NOTION_OB_GL:${o.pesel}:${o.obiektGlowny}:${zNotion}`, kod: 'NOTION_OB_GL_ROZNY', poziom: 'ostrzezenie', blokujeWykazy: false, pesel: o.pesel, idRof: o.obiektGlowny, opis: `${o.nazwa}: obiekt główny w ROF – ${nazwaOb(o.obiektGlowny)}, w Notion – ${nazwaOb(zNotion)}. Aplikacja niczego nie zmienia: popraw źródło, które jest nieaktualne.` });
    }
  }
  return alerty;
}

export interface StanKadrowy {
  lacznie: number;
  etat: number;
  zlecenie: number;
  orzeczeniEtat: number;
  studenci?: number; // undefined = brak wykazu STU-IZP za okres
  kwalifikowani?: number; // undefined = brak źródła danych
  godzinyObiektu: number; // suma Godz. ze wszystkich wierszy ROF obiektu (G i D)
  godzinyGlownych: number; // godziny osób z tym obiektem głównym, przepracowane na tym obiekcie
}

/** Stan kadrowy wyłącznie po obiekcie głównym (ROF). Studenci – z wykazu STU-IZP (po PESEL), kwalifikowani – z Notion, jeśli wpisani. */
export function stanKadrowy(a: Analiza, idRof: number, studenciPesel?: Set<string>, kartaObiektu?: NotionObiekt): StanKadrowy {
  const ob = a.obiekty.find((o) => o.idRof === idRof);
  const gl = (ob?.osobyGlowne ?? []).map((p) => a.osoby[p]).filter(Boolean);
  return {
    lacznie: gl.length,
    etat: gl.filter((o) => o.etat).length,
    zlecenie: gl.filter((o) => !o.etat && o.zlecenie).length,
    orzeczeniEtat: gl.filter((o) => o.etat && o.niepelnospr).length,
    studenci: studenciPesel ? gl.filter((o) => studenciPesel.has(o.pesel)).length : undefined,
    kwalifikowani: kartaObiektu?.stanKadrowy.kwalifikowani,
    godzinyObiektu: ob?.godziny ?? 0,
    godzinyGlownych: gl.reduce((s, o) => s + (o.godzNaObiekcie[idRof] ?? 0), 0),
  };
}

/** Osoby z kart Notion, których obiekt główny (relacja) to ten obiekt. */
export function ludzieObiektuNotion(ludzie: NotionPracownik[], cfg: Config, idRof: number, a?: Analiza): NotionPracownik[] {
  const cel = nadrzedny(a, idRof);
  return ludzie.filter((n) => {
    const id = idRofNotion(n, cfg);
    return id !== undefined && (id === idRof || nadrzedny(a, id) === cel || cfg.obiekty.find((o) => o.idRof === idRof)?.idRofPolaczone?.includes(id));
  });
}
