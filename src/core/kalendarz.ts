// Plan tygodnia + terminy spraw → wydarzenia kalendarza (iCloud). Dwie drogi, obie zatwierdzasz sam:
//  1) Skrót iOS „WAR8 Kalendarz” (shortcuts://) – podmienia wydarzenia w kalendarzu „WAR8” w zakresie tygodnia,
//  2) plik .ics – „Dodaj wszystkie” w Kalendarzu (bez aktualizacji – ponowny import może zdublować).
// Do wydarzeń trafiają tylko nazwy obiektów i czynności – żadnych danych osobowych.
import type { PlanTygodnia } from './kontrole';
import { RODZAJ, czyOtwarta, czyPoTerminie, sprawyObiektu, type Sprawa } from './sprawy';

export const NAZWA_SKROTU = 'WAR8 Kalendarz';
export const NAZWA_KALENDARZA = 'WAR8';

export interface Wydarzenie {
  uid: string;
  data: string; // RRRR-MM-DD
  tytul: string;
  notatki: string;
  od?: string; // GG:MM – wydarzenie z godzinami (czas warszawski); brak = całodniowe
  do?: string; // GG:MM; gdy ≤ od – kończy się następnego dnia
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const dataPl = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/** Otwarta pozycja logistyki z terminem (bez danych osobowych – tytuł i obiekt). */
export interface TerminLogistyki { id: string; tytul: string; termin?: string; obiekt: string; rodzaj: string }

export function wydarzeniaPlanu(p: PlanTygodnia, sprawy: Sprawa[], nazwaSprawy: (s: Sprawa) => string, dzis: string, logistyka: TerminLogistyki[] = []): Wydarzenie[] {
  const w: Wydarzenie[] = [];
  const dodaj = (data: string, tytul: string, notatki: string, od?: string, doG?: string) => w.push({ uid: `war8-${data.replace(/-/g, '')}-${hash(tytul)}@rejon-war8`, data, tytul, notatki, od, do: doG });
  const naPlanie = new Set<string>();

  for (const d of p.dni) {
    for (const t of d.trasy) {
      const nazwy = t.obiekty.map((o) => o.nazwa).join(', ');
      const linie: string[] = [];
      for (const o of t.obiekty) {
        linie.push(`${o.nazwa}: ${o.brakuje.join(', ')}`);
        if (o.idRof !== undefined) for (const s of sprawyObiektu(sprawy, o.idRof)) { linie.push(`  przy okazji: ${RODZAJ[s.rodzaj].nazwa.toLowerCase()} – ${s.opis}${s.termin ? ` (do ${dataPl(s.termin)})` : ''}`); naPlanie.add(s.id); }
      }
      dodaj(d.data, t.trasa.startsWith('Osobno:') ? `WAR8: ${nazwy}` : `WAR8: ${t.trasa} – ${nazwy}`, linie.join('\n'));
    }
    const okna = d.normyOkna ?? d.normy.map((tekst) => ({ tekst, od: undefined, do: undefined }));
    for (const n of okna) dodaj(d.data, `WAR8 norma: ${n.tekst}`, n.od ? 'Propozycja z licznika norm – okno normy; przesuń w kalendarzu, jeśli trzeba.' : 'Propozycja z licznika norm – bez stałego okna godzinowego (godzina wg grafiku); przesuń w kalendarzu, jeśli trzeba.', n.od, n.do);
  }
  // terminy spraw w zakresie tygodnia + zaległe na pierwszy dzień
  for (const s of sprawy.filter(czyOtwarta)) {
    const po = czyPoTerminie(s, dzis);
    if (!(s.termin && s.termin >= p.od && s.termin <= p.do) && !po) continue;
    const data = s.termin && s.termin >= p.od ? s.termin : p.od;
    dodaj(data, `WAR8 ${po ? 'ZALEGŁE' : 'termin'}: ${nazwaSprawy(s)} – ${s.opis}`, `${RODZAJ[s.rodzaj].nazwa}${s.termin ? `, termin ${dataPl(s.termin)}` : ''}${naPlanie.has(s.id) ? ' (obiekt jest też na trasie w tym tygodniu)' : ''}`);
  }
  // terminy logistyki (otwarte) w zakresie tygodnia + zaległe na pierwszy dzień
  const byly = new Set<string>();
  for (const l of logistyka) {
    if (!l.termin) continue;
    const kl = `${l.termin}|${l.obiekt}|${l.rodzaj}`;
    if (byly.has(kl)) continue; // ten sam obiekt i rodzaj tego dnia – jedno wydarzenie
    byly.add(kl);
    const po = l.termin < dzis;
    if (!(l.termin >= p.od && l.termin <= p.do) && !po) continue;
    dodaj(l.termin >= p.od ? l.termin : p.od, `WAR8 ${po ? 'ZALEGŁE' : 'termin'} logistyka: ${l.obiekt ? `${l.obiekt} – ` : ''}${l.rodzaj.toLowerCase()}`, `Termin ${dataPl(l.termin)}. Szczegóły w aplikacji (Magazyn).`);
  }
  return w.sort((a, b) => a.data.localeCompare(b.data) || (a.od ?? '').localeCompare(b.od ?? ''));
}

const nast = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
/** Data końca wydarzenia z godzinami (okno przez północ → następny dzień). */
export function dataKonca(e: Wydarzenie): string {
  return e.od && e.do && e.do <= e.od ? nast(e.data) : e.data;
}

// ---------- Skrót iOS ----------

export function daneSkrotu(p: PlanTygodnia, w: Wydarzenie[]): string {
  return JSON.stringify({ kalendarz: NAZWA_KALENDARZA, od: p.od, do: p.do, wydarzenia: w.map((e) => (e.od && e.do
    ? { data: e.data, tytul: e.tytul, notatki: e.notatki, caly: false, poczatek: `${e.data} ${e.od}`, koniec: `${dataKonca(e)} ${e.do}` }
    : { data: e.data, tytul: e.tytul, notatki: e.notatki, caly: true })) });
}

export function urlSkrotu(json: string): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(NAZWA_SKROTU)}&input=text&text=${encodeURIComponent(json)}`;
}

// ---------- .ics (RFC 5545) ----------

function esc(t: string): string {
  return t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Zawijanie linii do 75 bajtów UTF-8 (kontynuacja od spacji). */
function zawin(linia: string): string {
  const enc = new TextEncoder();
  if (enc.encode(linia).length <= 75) return linia;
  const out: string[] = [];
  let cur = '', lim = 75;
  for (const ch of linia) {
    if (enc.encode(cur + ch).length > lim) { out.push(cur); cur = ''; lim = 74; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

// Strefa Europe/Warsaw (reguły UE od 1996: ostatnia niedziela marca / października).
const VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Warsaw',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'];

export function plikIcs(w: Wydarzenie[], teraz = new Date()): string {
  const stamp = teraz.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rejon WAR8//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${NAZWA_KALENDARZA}`];
  if (w.some((e) => e.od && e.do)) l.push(...VTIMEZONE);
  const dt = (d: string, g: string) => `${d.replace(/-/g, '')}T${g.replace(':', '')}00`;
  for (const e of w) {
    const czas = e.od && e.do
      ? [`DTSTART;TZID=Europe/Warsaw:${dt(e.data, e.od)}`, `DTEND;TZID=Europe/Warsaw:${dt(dataKonca(e), e.do)}`, 'TRANSP:OPAQUE']
      : [`DTSTART;VALUE=DATE:${e.data.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${nast(e.data).replace(/-/g, '')}`, 'TRANSP:TRANSPARENT'];
    l.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp}`, ...czas, `SUMMARY:${esc(e.tytul)}`, `DESCRIPTION:${esc(e.notatki)}`, 'END:VEVENT');
  }
  l.push('END:VCALENDAR');
  return l.map(zawin).join('\r\n') + '\r\n';
}

export function nazwaPlikuIcs(p: PlanTygodnia): string {
  return `WAR8_plan_${p.od}_${p.do}.ics`;
}
