import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import * as db from '../store/db';
import type { Alert, Config, ObiektConfig, StatusObiektu } from '../core/types';
import type { Osoba, ObiektStan } from '../core/analiza';
import type { Wykaz } from '../core/wykazy';
import { nazwaPliku, zapiszWykaz } from '../core/excel';
import { maskujPesel } from '../core/pesel';
import { klucz, pasujeWzorzec } from '../core/text';
import { ETYKIETY_POZIOMU, ETYKIETY_STATUSU, XLSX_MIME, fmt, indeksNotion, notionDla, zapiszPlik } from './util';
import { ObiektyNotion, PracownicyNotion, StanKadrowyRof, useDaneNotion } from './pracownicy';
import { FormularzPracownika } from './edycja';
import { AkcjeObiektu, DodajObiekt, NoweZRof, idRofTekst } from './obiektyZarz';
import { WERSJA, bladSekretu, ustawRodzajSekretu, type RodzajSekretu } from './App';

// ======================= wspólne =======================

export function ImportPliku({ ctx, etykieta = 'Importuj plik', akceptuj = '.xls,.xlsx,.json' }: { ctx: Ctx; etykieta?: string; akceptuj?: string }) {
  const [praca, setPraca] = useState(false);
  const obsluz = async (e: Event) => {
    const inp = e.target as HTMLInputElement;
    const pliki = [...(inp.files ?? [])];
    inp.value = '';
    setPraca(true);
    const wyniki: string[] = [];
    let przypomnij = '';
    for (const f of pliki) {
      try {
        let w = await stan.importujPlik(f);
        if (w.rodzaj === 'potwierdz-nadpisanie') {
          if (confirm(`Za ${stan.nazwaOkresuKrotka(w.okres)} jest już inny import ROF. Zastąpić go plikiem „${w.plik}”?`)) w = await stan.importujPlik(f, { nadpisz: true });
          else { wyniki.push(`${f.name}: pominięto`); continue; }
        }
        if (w.rodzaj === 'rof') { wyniki.push(`ROF ${stan.nazwaOkresuKrotka(w.okres)}: ${w.wiersze} wierszy${w.nadpisano ? ' (zastąpiono)' : ''}`); ctx.setOkres(w.okres); }
        if (w.rodzaj === 'duplikat') wyniki.push(`${f.name}: ten plik był już zaimportowany`);
        if (w.rodzaj === 'lista') wyniki.push(`Wykaz ${w.lista} za ${stan.nazwaOkresuKrotka(w.okres)}: ${w.pozycje} pozycji`);
        if (w.rodzaj === 'migracja') wyniki.push(`Przeniesienie z Notion (${w.miesiace.map(stan.nazwaOkresuKrotka).join(', ')}): wpisów ${w.wpisow}, oznaczeń ${w.znacznikow}, notatek ${w.notatek}${w.pominieto ? `, pominięto istniejące: ${w.pominieto}` : ''}`);
        if (w.rodzaj === 'erps') wyniki.push(`ERPS ${w.okresy.map(stan.nazwaOkresuKrotka).join(', ')}: ${w.wierszy} wpisów, nowych ${w.nowych}${w.bledow ? `, pominięte z błędem: ${w.bledow}` : ''}. ${w.normowych ? `Wpisów liczonych do norm: ${w.normowych}.` : 'Brak typów normowych (rotacja, popołudniowa, nocna, obserwacja, prowokacja) – wizyty wieczorne są w „Do wyjaśnienia”, czas i statystyki uzupełnione.'}`);
        if (w.rodzaj === 'start') {
          wyniki.push(`Konfiguracja: ${w.obiekty} obiektów, ${w.pracownicy} kart pracowników, ${w.kartyObiektow} kart obiektów, logistyka ${w.logistyka}, mundury ${w.mundury} (nowe ${w.nowe}, zaktualizowane ${w.zaktualizowane}${w.pominieteZmienione ? `, zostawione zmienione w aplikacji ${w.pominieteZmienione}` : ''}). PESEL: ${w.pesele.z}${w.pesele.dopelnione ? ` (dopełnione zera: ${w.pesele.dopelnione})` : ''}${w.pesele.bledne.length ? ` – DO SPRAWDZENIA (błędny PESEL): ${w.pesele.bledne.join(', ')}` : ''}. USUŃ teraz plik ${f.name} z Plików.`);
          przypomnij = f.name;
        }
        if (w.rodzaj === 'migracja') przypomnij = f.name;
      } catch (err) {
        wyniki.push(`${f.name}: ${(err as Error).message}`);
      }
    }
    setPraca(false);
    ctx.setKomunikat(wyniki.join(' · '));
    ctx.odswiez();
    if (przypomnij) {
      alert(`Zaimportowano. Plik „${przypomnij}” zawiera dane pracowników bez szyfrowania.\n\nUsuń go teraz: Pliki → Ostatnie → przytrzymaj plik → Usuń, a potem opróżnij „Ostatnio usunięte”. Jeśli był w załączniku maila lub w iCloud Drive – usuń też tam.`);
    }
  };
  return (
    <label class={`przycisk glowny ${praca ? 'wylaczony' : ''}`}>
      {praca ? 'Wczytywanie…' : etykieta}
      <input type="file" accept={akceptuj} multiple hidden onChange={obsluz} disabled={praca} />
    </label>
  );
}

function Pusto({ ctx }: { ctx: Ctx }) {
  return (
    <div class="karta">
      <h2>Ta zakładka wymaga eksportu ROF</h2>
      <p>Dane tej zakładki (posterunki, godziny, stawki, alerty, wykazy premii) pochodzą z miesięcznego eksportu ROF (.xls). Ze Sparka/Poczty: załącznik → Udostępnij → Zachowaj w Plikach, potem „Importuj plik”.</p>
      <p class="drobny">Bez ROF działają: Kontrole (normy, obiekty, sprawy, plan, statystyki), karty pracowników z Notion (Kadra), obiekty z kartami Notion (Obiekty) i Magazyn. Do wykazów premii potrzebne są też wykazy STU-IZP i Orzeczeni z poprzedniego miesiąca.</p>
      <ImportPliku ctx={ctx} />
    </div>
  );
}

function Chip({ aktywny, onClick, children }: { aktywny: boolean; onClick: () => void; children: preact.ComponentChildren }) {
  return <button class={`chip ${aktywny ? 'aktywny' : ''}`} onClick={onClick}>{children}</button>;
}

function nazwaOb(ctx: Ctx, idRof?: number): string {
  if (!idRof || !ctx.miesiac) return '–';
  return ctx.miesiac.analiza.obiekty.find((o) => o.idRof === idRof)?.nazwaKrotka ?? String(idRof);
}

// ======================= START =======================

export function Start(ctx: Ctx) {
  const m = ctx.miesiac;
  const [ostatniaKopia, setOstatniaKopia] = useState<string | undefined>();
  useEffect(() => { db.meta().then((x) => setOstatniaKopia(x?.ostatniaKopia)); }, [m]);
  const dniOdKopii = ostatniaKopia ? Math.floor((Date.now() - Date.parse(ostatniaKopia)) / 86400000) : undefined;

  if (!m) return <Pusto ctx={ctx} />;
  const a = m.analiza;
  const otwarte = (p: string) => a.alerty.filter((x) => x.poziom === p && !m.decyzje[x.id]).length;
  const blok = stan.blokady(m);
  return (
    <>
      {(dniOdKopii === undefined || dniOdKopii >= 7) && (
        <div class="karta ostrzezenie" onClick={() => ctx.setZakladka('wiecej')}>
          Kopia zapasowa: {dniOdKopii === undefined ? 'nigdy nie wykonana' : `${dniOdKopii} dni temu`}. Dane są tylko na tym telefonie – zrób kopię (Więcej → Kopia).
        </div>
      )}
      <div class="karta">
        <h2>{stan.nazwaOkresuKrotka(m.okres)}</h2>
        <p class="drobny">Plik: {m.import.plik} · {new Date(m.import.zaimportowano).toLocaleString('pl-PL')}</p>
        <div class="kafle">
          <div><b>{a.podsumowanie.osoby}</b><span>osób</span></div>
          <div><b>{a.podsumowanie.obiekty}</b><span>obiektów</span></div>
          <div><b>{fmt(a.podsumowanie.godziny)}</b><span>godzin</span></div>
          <div><b>{a.podsumowanie.wiersze}</b><span>wierszy</span></div>
        </div>
      </div>
      <div class="karta klik" onClick={() => ctx.setZakladka('alerty')}>
        <h3>Weryfikacja eksportu ROF (szczegóły ›)</h3>
        <div class="kafle">
          <div class={otwarte('krytyczny') ? 'czerwony' : ''}><b>{otwarte('krytyczny')}</b><span>krytyczne</span></div>
          <div class={otwarte('ostrzezenie') ? 'zolty' : ''}><b>{otwarte('ostrzezenie')}</b><span>ostrzeżenia</span></div>
          <div><b>{a.alerty.filter((x) => x.poziom === 'info').length}</b><span>info</span></div>
        </div>
        <p class={blok ? 'blad' : 'ok'}>{blok ? `Wykazy zablokowane: ${blok} alert(y) krytyczne bez decyzji.` : 'Brak blokad – wykazy można generować.'}</p>
      </div>
      {a.kandydaciZmianyOb.length > 0 && (
        <div class="karta klik" onClick={() => ctx.setZakladka('ludzie')}>
          <h3>Kandydaci do zmiany obiektu głównego: {a.kandydaciZmianyOb.length}</h3>
          <p class="drobny">Więcej godzin na innym obiekcie niż na obiekcie głównym.</p>
        </div>
      )}
      <div class="karta">
        <ImportPliku ctx={ctx} />
      </div>
    </>
  );
}

// ======================= ALERTY =======================

export function Alerty(ctx: Ctx & { tylkoBlokujace?: boolean }) {
  const m = ctx.miesiac;
  const [poziom, setPoziom] = useState<'krytyczny' | 'ostrzezenie' | 'info' | 'wszystkie'>('krytyczny');
  const [tylkoOtwarte, setTylkoOtwarte] = useState(true);
  const [otwarty, setOtwarty] = useState<string>('');
  const [komentarz, setKomentarz] = useState('');
  if (!m) return <Pusto ctx={ctx} />;

  const lista = m.analiza.alerty
    .filter((a) => (ctx.tylkoBlokujace ? a.blokujeWykazy : poziom === 'wszystkie' || a.poziom === poziom))
    .filter((a) => !tylkoOtwarte || !m.decyzje[a.id]);
  const grupy = new Map<string, Alert[]>();
  for (const a of lista) {
    if (!grupy.has(a.kod)) grupy.set(a.kod, []);
    grupy.get(a.kod)!.push(a);
  }
  const decyduj = async (a: Alert, status: 'wyjasnione' | 'zignorowane' | null) => {
    const d = { ...m.decyzje };
    if (status === null) delete d[a.id];
    else {
      d[a.id] = { status, komentarz: komentarz.trim(), data: new Date().toISOString() };
    }
    await stan.zapiszDecyzje(d);
    setOtwarty('');
    setKomentarz('');
    ctx.odswiez();
  };
  return (
    <>
      {!ctx.tylkoBlokujace && <div class="filtry">
        {(['krytyczny', 'ostrzezenie', 'info', 'wszystkie'] as const).map((p) => (
          <Chip aktywny={poziom === p} onClick={() => setPoziom(p)}>{p === 'wszystkie' ? 'Wszystkie' : ETYKIETY_POZIOMU[p]}</Chip>
        ))}
        <Chip aktywny={tylkoOtwarte} onClick={() => setTylkoOtwarte(!tylkoOtwarte)}>Tylko otwarte</Chip>
      </div>}
      {lista.length === 0 && <div class="karta">Brak alertów w tym widoku.</div>}
      {[...grupy].map(([kod, as]) => (
        <section>
          <h3 class="sekcja">{kod.replace(/_/g, ' ')} <span class="drobny">({as.length})</span></h3>
          {as.map((a) => {
            const d = m.decyzje[a.id];
            return (
              <div class={`karta alert ${a.poziom} ${d ? 'zamkniety' : ''}`} onClick={() => setOtwarty(otwarty === a.id ? '' : a.id)}>
                <p>{a.opis}</p>
                {d && <p class="drobny">✓ {d.status === 'wyjasnione' ? 'Zatwierdzone' : 'Odrzucone'}{d.komentarz ? `: ${d.komentarz}` : ''}</p>}
                {otwarty === a.id && (
                  <div class="akcje" onClick={(e) => e.stopPropagation()}>
                    {!d ? (
                      <>
                        <textarea placeholder="Komentarz (opcjonalnie)" value={komentarz} onInput={(e) => setKomentarz((e.target as HTMLTextAreaElement).value)} />
                        <div class="rzad">
                          <button class="glowny" onClick={() => decyduj(a, 'wyjasnione')}>Zatwierdź</button>
                          <button onClick={() => decyduj(a, 'zignorowane')}>Odrzuć</button>
                        </div>
                      </>
                    ) : (
                      <button onClick={() => decyduj(a, null)}>Otwórz ponownie</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}

// ======================= OBIEKTY =======================

export function Obiekty(ctx: Ctx) {
  const m = ctx.miesiac;
  const [wybrany, setWybrany] = useState<number | undefined>();
  const [trasa, setTrasa] = useState<string>('');
  const [dodaj, setDodaj] = useState(false);
  const [pokazNieakt, setPokazNieakt] = useState(false);
  if (!m) return <ObiektyNotion ctx={ctx} />;
  const nieakt = m.analiza.obiekty.filter((o) => o.status === 'nieaktywny').length + m.config.obiekty.filter((o) => o.status === 'nieaktywny' && !m.analiza.obiekty.some((x) => x.idRofs.includes(o.idRof))).length;
  const widac = (st?: string) => (st === 'nieaktywny') === pokazNieakt;
  const ob = m.analiza.obiekty.filter((o) => o.status !== 'nieprzypisany');
  const trasy = [...new Set(m.config.obiekty.map((o) => o.trasa ?? '').filter(Boolean))].sort();
  if (wybrany) {
    const o = ob.find((x) => x.idRof === wybrany);
    if (o) return <KartaObiektu ctx={ctx} o={o} wstecz={() => setWybrany(undefined)} />;
  }
  const wRof = new Set(m.analiza.obiekty.flatMap((o) => o.idRofs));
  const pozaRof = m.config.obiekty.filter((o) => !wRof.has(o.idRof) && !(o.idRofPolaczone ?? []).some((x) => wRof.has(x)) && o.status !== 'nie_moj' && widac(o.status));
  const kolejnosc = (s: string) => (s === 'nieaktywny' ? 2 : s === 'nie_moj' ? 1 : 0);
  return (
    <>
      <NoweZRof ctx={ctx} />
      {dodaj ? <DodajObiekt ctx={ctx} trasy={trasy} istniejace={m.config.obiekty} gotowe={() => setDodaj(false)} /> : <button class="glowny" onClick={() => setDodaj(true)}>+ Dodaj obiekt</button>}
      <div class="filtry">
        <Chip aktywny={trasa === ''} onClick={() => setTrasa('')}>Wszystkie</Chip>
        {trasy.map((t) => <Chip aktywny={trasa === t} onClick={() => setTrasa(t)}>{t}</Chip>)}
        {nieakt > 0 && <Chip aktywny={pokazNieakt} onClick={() => setPokazNieakt(!pokazNieakt)}>Nieaktywne ({nieakt})</Chip>}
      </div>
      {ob.filter((o) => widac(o.status) && (!trasa || o.trasa === trasa)).sort((a, b) => kolejnosc(a.status) - kolejnosc(b.status)).map((o) => (
        <div class={`karta klik ${o.status === 'nie_moj' || o.status === 'nieaktywny' ? 'wyszarz' : ''}`} onClick={() => setWybrany(o.idRof)}>
          <div class="rzad miedzy">
            <b>{o.nazwaKrotka}</b>
            <span class={`etykieta ${o.status}`}>{ETYKIETY_STATUSU[o.status]}</span>
          </div>
          <p class="drobny">
            Id Rof {o.idRofs.join(' + ')} · Adinfo {o.idAdinfo}{o.trasa ? ` · ${o.trasa}` : ''}
          </p>
          <p>
            Ob. gł.: <b>{o.osobyGlowne.length}</b> (etat {o.etat}, zlec. {o.zlecenie}, orzecz. etat {o.orzeczeniEtat}) · wszystkich {o.osobyWszystkie.length} · {fmt(o.godziny)} h
          </p>
        </div>
      ))}
      {pozaRof.filter((o) => !trasa || o.trasa === trasa).length > 0 && <h3 class="sekcja">Bez danych w tym eksporcie ROF</h3>}
      {pozaRof.filter((o) => !trasa || o.trasa === trasa).sort((a, b) => kolejnosc(a.status ?? '') - kolejnosc(b.status ?? '')).map((o) => (
        <div class={`karta klik ${o.status === 'nieaktywny' ? 'wyszarz' : ''}`} onClick={() => ctx.ustawPanel(o.idRof)}>
          <div class="rzad miedzy">
            <b>{o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof}</b>
            <span class={`etykieta ${o.status ?? ''}`}>{ETYKIETY_STATUSU[o.status ?? 'nieprzypisany']}</span>
          </div>
          <p class="drobny">{idRofTekst(o.idRof)}{o.trasa ? ` · ${o.trasa}` : ''} · panel obiektu ›</p>
        </div>
      ))}
    </>
  );
}

function KartaObiektu({ ctx, o, wstecz }: { ctx: Ctx; o: ObiektStan; wstecz: () => void }) {
  const m = ctx.miesiac!;
  const osoby = o.osobyWszystkie.map((p) => m.analiza.osoby[p]).sort((a, b) => (b.godzNaObiekcie[o.idRof] ?? 0) - (a.godzNaObiekcie[o.idRof] ?? 0));
  const notion = indeksNotion(m.notion);
  const cfgOb = m.config.obiekty.find((x) => x.idRof === o.idRof);
  return (
    <>
      <button class="wstecz" onClick={wstecz}>‹ Obiekty</button>
      <button class="glowny" onClick={() => ctx.ustawPanel(o.idRof)}>Panel obiektu: statystyki, braki, zamówienia ›</button>
      <div class="karta">
        <h2>{o.nazwaKrotka}</h2>
        <p class="drobny">{o.nazwa}</p>
        <p class="drobny">Id Rof {o.idRofs.join(' + ')} (nadrzędny {o.idRof}) · Adinfo {o.idAdinfo} · {ETYKIETY_STATUSU[o.status]}{o.trasa ? ` · trasa ${o.trasa}` : ''}</p>
        {cfgOb && <AkcjeObiektu ctx={ctx} cfg={cfgOb} poUsunieciu={wstecz} />}
      </div>
      <StanKadrowyRof ctx={ctx} o={o} />
      <h3>Osoby na obiekcie ({osoby.length}) – ★ obiekt główny</h3>
      <div class="tabela-owijka">
        <table>
          <thead><tr><th>Osoba</th><th>G/D</th><th>h tu</th><th>RBG</th><th>Typ</th></tr></thead>
          <tbody>
            {osoby.map((x) => {
              const wiersze = x.wiersze.filter((r) => o.idRofs.includes(r.idRof));
              const n = notionDla(notion, x);
              return (
                <tr class={n?.zwolniony ? 'wyszarz' : ''}>
                  <td>{x.nazwa}{x.obiektGlowny === o.idRof ? ' ★' : ''}{n?.auto ? ' 🚗' : ''}</td>
                  <td>{[...new Set(wiersze.map((r) => r.obGl))].join('/')}</td>
                  <td class="liczba">{fmt(x.godzNaObiekcie[o.idRof] ?? 0)}</td>
                  <td class="liczba">{fmt(x.rbg)}</td>
                  <td>{x.typy.join('/') || '?'}{x.niepelnospr ? ' O' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="drobny">★ obiekt główny · 🚗 auto (Notion) · O orzeczenie · szare = zwolniony (Notion)</p>
    </>
  );
}

// ======================= LUDZIE =======================

type FiltrLudzi = 'wszyscy' | 'pomocnicy' | 'kandydaci' | 'bezG';

export function Ludzie(ctx: Ctx) {
  const m = ctx.miesiac;
  const [szukaj, setSzukaj] = useState('');
  const [szukane, setSzukane] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSzukane(szukaj), 160);
    return () => clearTimeout(t);
  }, [szukaj]);
  const [filtr, setFiltr] = useState<FiltrLudzi>('wszyscy');
  const [auto, setAuto] = useState(false);
  const [bezZwolnionych, setBezZwolnionych] = useState(true);
  const [wybrany, setWybrany] = useState<string | undefined>();
  const [zRof, setZRof] = useState(false);
  const notion = useMemo(() => indeksNotion(m?.notion ?? []), [m]);
  const przelacznik = m && (
    <div class="filtry">
      <Chip aktywny={!zRof} onClick={() => setZRof(false)}>Karty pracowników (Notion)</Chip>
      <Chip aktywny={zRof} onClick={() => setZRof(true)}>Godziny {stan.nazwaOkresuKrotka(m.okres)} (ROF)</Chip>
    </div>
  );
  if (!m || !zRof) return <>{przelacznik}<PracownicyNotion ctx={ctx} /></>;
  if (wybrany && m.analiza.osoby[wybrany]) return <KartaOsoby ctx={ctx} o={m.analiza.osoby[wybrany]} wstecz={() => setWybrany(undefined)} />;

  const kandydaci = new Set(m.analiza.kandydaciZmianyOb.map((k) => k.pesel));
  const q = klucz(szukane);
  const lista = Object.values(m.analiza.osoby)
    .filter((o) => !q || klucz(o.nazwa).includes(q))
    .filter((o) => {
      const n = notionDla(notion, o);
      if (auto && !n?.auto) return false;
      if (bezZwolnionych && n?.zwolniony) return false;
      if (filtr === 'pomocnicy') return !!n?.pomocnik || Object.keys(o.godzNaObiekcie).length > 1;
      if (filtr === 'kandydaci') return kandydaci.has(o.pesel);
      if (filtr === 'bezG') return !o.maG;
      return true;
    })
    .sort((a, b) => (filtr === 'pomocnicy' ? a.rbg - b.rbg : a.nazwa.localeCompare(b.nazwa, 'pl')));

  return (
    <>
      {przelacznik}
      <input class="szukaj" type="search" placeholder="Szukaj nazwiska" value={szukaj} onInput={(e) => setSzukaj((e.target as HTMLInputElement).value)} />
      <div class="filtry">
        <Chip aktywny={filtr === 'wszyscy'} onClick={() => setFiltr('wszyscy')}>Wszyscy</Chip>
        <Chip aktywny={filtr === 'pomocnicy'} onClick={() => setFiltr('pomocnicy')}>Pomocnicy</Chip>
        <Chip aktywny={filtr === 'kandydaci'} onClick={() => setFiltr('kandydaci')}>Zmiana ob. gł. ({kandydaci.size})</Chip>
        <Chip aktywny={filtr === 'bezG'} onClick={() => setFiltr('bezG')}>Tylko D</Chip>
        <Chip aktywny={auto} onClick={() => setAuto(!auto)}>🚗 Auto</Chip>
        <Chip aktywny={bezZwolnionych} onClick={() => setBezZwolnionych(!bezZwolnionych)}>Bez zwolnionych</Chip>
      </div>
      {filtr === 'pomocnicy' && <p class="drobny">Posortowane od najmniejszej liczby godzin w miesiącu (najwięcej wolnego czasu).</p>}
      {lista.slice(0, 40).map((o) => {
        const n = notionDla(notion, o);
        const k = m.analiza.kandydaciZmianyOb.find((x) => x.pesel === o.pesel);
        return (
          <div class="karta klik wiersz-osoby" onClick={() => setWybrany(o.pesel)}>
            <div class="rzad miedzy">
              <b>{o.nazwa}{n?.auto ? ' 🚗' : ''}</b>
              <span class="liczba">{fmt(o.rbg)} h</span>
            </div>
            <p class="drobny">
              {nazwaOb(ctx, o.obiektGlowny)}{o.typy.length ? ` · ${o.typy.join('/')}` : ''}{n?.pomocnik ? ` · pomocnik: ${n.pomocnik}` : ''}
              {k ? ` · ↻ ${nazwaOb(ctx, k.proponowany)} ${fmt(k.godzProponowany)} h > ${fmt(k.godzObecny)} h` : ''}
            </p>
            {n?.telefon && <a class="przycisk maly" href={`tel:${n.telefon.replace(/\s/g, '')}`} onClick={(e) => e.stopPropagation()}>📞 {n.telefon}</a>}
          </div>
        );
      })}
      {lista.length > 40 && <p class="drobny">Pokazano 40 z {lista.length}. Zawęź wyszukiwanie, żeby zobaczyć pozostałych.</p>}
      {lista.length === 0 && <div class="karta">Nikt nie spełnia filtrów.</div>}
    </>
  );
}

function KartaOsoby({ ctx, o, wstecz }: { ctx: Ctx; o: Osoba; wstecz: () => void }) {
  const m = ctx.miesiac!;
  const [pokazPesel, setPokazPesel] = useState(false);
  const [edycja, setEdycja] = useState(false);
  const dn = useDaneNotion(ctx.wersja);
  const n = notionDla(indeksNotion(m.notion), o);
  if (edycja && dn) {
    const karta = n ? dn.ludzie.find((x) => x.kluczEdycji === n.kluczEdycji) ?? n : undefined;
    return (
      <>
        <button class="wstecz" onClick={() => setEdycja(false)}>‹ {o.nazwa}</button>
        <FormularzPracownika n={karta ?? { nazwa: o.nazwa, pesel: o.pesel, auto: false, pomocnik: '', pomocnikObiekty: '', zwolniony: false, telefon: '', obiektGlownyNotion: '' }} nowa={!karta} cfg={dn.cfg} ludzie={dn.ludzie} magazyn={dn.magazyn}
          anuluj={() => setEdycja(false)} gotowe={(t) => { setEdycja(false); ctx.setKomunikat(t); ctx.odswiez(); }} />
      </>
    );
  }
  return (
    <>
      <button class="wstecz" onClick={wstecz}>‹ Ludzie</button>
      <div class="karta">
        <h2>{o.nazwa}</h2>
        <p onClick={() => setPokazPesel(!pokazPesel)} class="klik">PESEL: <code>{pokazPesel ? o.pesel : maskujPesel(o.pesel)}</code> <span class="drobny">(dotknij)</span></p>
        <p>Obiekt główny: <b>{nazwaOb(ctx, o.obiektGlowny)}</b> · RBG <b>{fmt(o.rbg)}</b>{o.l4 ? ` · L4 ${fmt(o.l4)}` : ''}</p>
        <p class="drobny">{o.typy.join('/') || 'brak typu'}{o.etat ? ' · etat' : ''}{o.niepelnospr ? ' · orzeczenie' : ''}</p>
        {n && (
          <p class="drobny">
            Notion: {n.auto ? 'auto' : 'bez auta'}{n.pomocnik ? ` · pomocnik (${n.pomocnik})` : ''}{n.zwolniony ? ' · ZWOLNIONY' : ''}{n.pomocnikObiekty ? ` · ${n.pomocnikObiekty}` : ''}
          </p>
        )}
        <div class="rzad">
          {n?.telefon && <a class="przycisk" href={`tel:${n.telefon.replace(/\s/g, '')}`}>📞 {n.telefon}</a>}
          <button onClick={() => setEdycja(true)}>{n ? '✏️ Edytuj kartę pracownika' : '+ Utwórz kartę pracownika'}</button>
        </div>
        <p class="drobny">Godziny, stawki i obiekty z ROF są tylko do odczytu (źródło: eksport ROF).</p>
      </div>
      <div class="tabela-owijka">
        <table>
          <thead><tr><th>Obiekt</th><th>G/D</th><th>Post.</th><th>h</th><th>Stawka</th></tr></thead>
          <tbody>
            {o.wiersze.map((r) => (
              <tr>
                <td>{nazwaOb(ctx, m.analiza.grupy.find((g) => g.idRofs.includes(r.idRof))?.nadrzedny)}</td>
                <td>{r.obGl}</td>
                <td>{r.posterunekRaw}</td>
                <td class="liczba">{fmt(r.godz)}</td>
                <td class={`liczba ${r.stawka === 0 ? 'czerwony' : ''}`}>{r.stawka}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {o.pozostale.length > 0 && (
        <div class="karta">
          <h3>Pozostałe obiekty (raport kontrolny, nie wchodzi do RBG)</h3>
          {o.pozostale.map((p) => <p class="drobny">{p.nazwa} · {p.posterunek}{p.godz !== undefined ? ` · ${fmt(p.godz)} h` : ''}</p>)}
        </div>
      )}
    </>
  );
}

// ======================= WYKAZY =======================

export function Wykazy(ctx: Ctx) {
  const m = ctx.miesiac;
  if (!m) return <Pusto ctx={ctx} />;
  const blok = stan.blokady(m);
  return (
    <>
      {blok > 0 && (
        <div class="karta ostrzezenie">
          <h3>Do sprawdzenia przed wykazem ({blok})</h3>
          <p class="drobny">Błędy w eksporcie ROF, które blokują generowanie wykazów. Stuknij pozycję → „Zatwierdź” albo „Odrzuć” (komentarz opcjonalny).</p>
          <Alerty {...ctx} tylkoBlokujace />
        </div>
      )}
      <PanelWykazu ctx={ctx} rodzaj="STU-IZP" />
      <PanelWykazu ctx={ctx} rodzaj="ORZECZENI" />
    </>
  );
}

function PanelWykazu({ ctx, rodzaj }: { ctx: Ctx; rodzaj: 'STU-IZP' | 'ORZECZENI' }) {
  const m = ctx.miesiac!;
  const [baza, setBaza] = useState<stan.ListaZapisana | undefined>();
  const [zatwierdzona, setZatwierdzona] = useState<stan.ListaZapisana | undefined>();
  const [wykaz, setWykaz] = useState<Wykaz | undefined>();
  useEffect(() => {
    stan.listaBazowa(m.okres, rodzaj).then(setBaza);
    stan.listaZaOkres(m.okres, rodzaj).then(setZatwierdzona);
    setWykaz(undefined);
  }, [m, rodzaj]);
  const blok = stan.blokady(m);
  const tytul = rodzaj === 'STU-IZP' ? 'Studenci / IZP' : 'Orzeczeni';
  const prev = stan.okresPoprzedni(m.okres);

  const generuj = () => setWykaz(stan.generuj(m, rodzaj, baza?.pozycje ?? []));
  const pobierz = async () => {
    if (!wykaz) return;
    await zapiszPlik(await zapiszWykaz(wykaz), nazwaPliku(wykaz), XLSX_MIME);
  };
  const zatwierdz = async () => {
    if (!wykaz) return;
    if (!confirm(`Zapisać ten wykaz jako listę za ${stan.nazwaOkresuKrotka(m.okres)}? Będzie bazą dla kolejnego miesiąca.`)) return;
    await stan.zatwierdzWykaz(wykaz);
    setZatwierdzona(await stan.listaZaOkres(m.okres, rodzaj));
    ctx.setKomunikat('Zapisano listę.');
  };

  return (
    <div class="karta">
      <h2>{tytul}</h2>
      <p class="drobny">
        Baza: {baza ? `lista za ${stan.nazwaOkresuKrotka(prev)} (${baza.pozycje.length} poz., ${baza.zrodlo === 'plik' ? baza.plik : 'wygenerowana'})` : `brak listy za ${stan.nazwaOkresuKrotka(prev)}`}
        {zatwierdzona ? ` · zatwierdzona lista za ${stan.nazwaOkresuKrotka(m.okres)}: ${zatwierdzona.pozycje.length} poz.` : ''}
      </p>
      {!baza && <p class="zolty">Bez listy bazowej {rodzaj === 'STU-IZP' ? 'na wykazie będą tylko stali studenci, a reszta trafi do kandydatów' : 'na wykazie będą tylko stałe wyjątki, a reszta trafi do kandydatów'}. Zaimportuj wykaz z poprzedniego miesiąca (nazwa pliku z miesiącem, np. „{rodzaj === 'STU-IZP' ? 'STU-IZP' : 'Orzeczeni'}_{stan.nazwaOkresuKrotka(prev).replace(' ', '_')}.xlsx”).</p>}
      {blok > 0 && <p class="blad">Najpierw rozstrzygnij {blok} pozycje „Do sprawdzenia przed wykazem” (u góry tej zakładki).</p>}
      <div class="rzad">
        <button class="glowny" disabled={blok > 0} onClick={generuj}>Generuj</button>
        <ImportPliku ctx={ctx} etykieta="Wczytaj listę" akceptuj=".xlsx" />
      </div>
      {wykaz && (
        <>
          <h3>Pozycje: {wykaz.pozycje.length}</h3>
          <div class="tabela-owijka">
            <table>
              <thead><tr><th>#</th><th>Nazwisko i imię</th><th>Obiekt</th>{rodzaj === 'STU-IZP' && <><th>RBG</th><th>G</th></>}</tr></thead>
              <tbody>
                {wykaz.pozycje.map((p, i) => (
                  <tr class={p.typ === 'IZP' ? 'izp' : ''}>
                    <td>{i + 1}</td>
                    <td>{p.nazwa}{p.uwagaWewnetrzna ? <div class="drobny">{p.uwagaWewnetrzna}</div> : null}</td>
                    <td class="drobny">{p.obiekt}</td>
                    {rodzaj === 'STU-IZP' && <><td class="liczba">{fmt(p.rbg ?? 0)}</td><td class={p.spelnia ? 'ok' : 'czerwony'}>{p.spelnia ? 'TAK' : 'NIE'}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {wykaz.usunieci.length > 0 && (
            <details open>
              <summary>Usunięci względem bazy ({wykaz.usunieci.length})</summary>
              {wykaz.usunieci.map((u) => <p class="drobny">{u.nazwa}: {u.powod}</p>)}
            </details>
          )}
          {wykaz.kandydaci.length > 0 && (
            <details open>
              <summary>Kandydaci – do decyzji, nie dopisani ({wykaz.kandydaci.length})</summary>
              {wykaz.kandydaci.map((u) => <p class="drobny">{u.nazwa}: {u.powod}</p>)}
            </details>
          )}
          {wykaz.alerty.length > 0 && (
            <details>
              <summary>Uwagi ({wykaz.alerty.length})</summary>
              {wykaz.alerty.map((a) => <p class={`drobny ${a.poziom === 'ostrzezenie' ? 'zolty' : ''}`}>{a.opis}</p>)}
            </details>
          )}
          <div class="rzad">
            <button class="glowny" onClick={pobierz}>Pobierz .xlsx</button>
            <button onClick={zatwierdz}>Zatwierdź jako listę</button>
          </div>
          <p class="drobny">Plik zapisuje się przez arkusz udostępniania. Aplikacja niczego nie wysyła.</p>
        </>
      )}
    </div>
  );
}

// ======================= WIĘCEJ =======================

export function Wiecej(ctx: Ctx) {
  const [config, setConfig] = useState<Config | undefined>();
  const [zmienione, setZmienione] = useState(false);
  useEffect(() => { stan.wczytajConfig().then(setConfig); }, [ctx.miesiac]);

  const eksport = async () => {
    const k = await db.eksportujKopie();
    const d = new Date().toISOString().slice(0, 10);
    await zapiszPlik(new Blob([JSON.stringify(k)], { type: 'application/json' }), `RejonWAR8_kopia_${d}.json`, 'application/json');
    ctx.setKomunikat('Kopia zapisana (zaszyfrowana tym samym PIN-em). Trzymaj ją w iCloud Drive / Plikach.');
  };
  const przywroc = async (e: Event) => {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    if (!confirm('Przywrócenie kopii zastąpi WSZYSTKIE dane na tym telefonie. Kontynuować?')) return;
    const pin = prompt('PIN, którym zaszyfrowano kopię:') ?? '';
    try {
      const ok = await db.przywrocKopie(JSON.parse(await f.text()), pin);
      ctx.setKomunikat(ok ? 'Przywrócono kopię.' : 'Błędny PIN kopii – nic nie zmieniono.');
      ctx.odswiez();
    } catch (err) {
      ctx.setKomunikat((err as Error).message);
    }
  };
  const zapiszCfg = async () => {
    if (!config) return;
    await stan.zapiszConfig(config);
    setZmienione(false);
    ctx.setKomunikat('Zapisano ustawienia. Przeliczono miesiąc.');
    ctx.odswiez();
  };
  const linie = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const upd = (p: Partial<Config>) => { setConfig({ ...config!, ...p }); setZmienione(true); };
  const ustawObiekt = (idRof: number, p: Partial<ObiektConfig>) => {
    const obiekty = [...config!.obiekty];
    const i = obiekty.findIndex((o) => o.idRof === idRof);
    if (i >= 0) obiekty[i] = { ...obiekty[i], ...p };
    else obiekty.push({ idRof, ...p });
    upd({ obiekty });
  };

  return (
    <>
      <div class="karta">
        <h2>Import</h2>
        <p class="drobny">ROF (.xls/.xlsx), wykazy z poprzedniego miesiąca (.xlsx), konfiguracja startowa (.json).</p>
        <ImportPliku ctx={ctx} />
      </div>
      <div class="karta">
        <h2>Kopia zapasowa</h2>
        <p class="drobny">Plik kopii jest zaszyfrowany Twoim PIN-em. Bez PIN-u nie da się go odczytać.</p>
        <div class="rzad">
          <button class="glowny" onClick={eksport}>Zapisz kopię</button>
          <label class="przycisk">Przywróć z kopii<input type="file" accept=".json" hidden onChange={przywroc} /></label>
        </div>
      </div>
      {config && (
        <div class="karta">
          <h2>Ustawienia</h2>
          <label>Rejon <input value={config.rejon} onInput={(e) => upd({ rejon: (e.target as HTMLInputElement).value })} /></label>
          <label>Inspektor (puste = z ROF) <input value={config.inspektor} onInput={(e) => upd({ inspektor: (e.target as HTMLInputElement).value })} /></label>
          <label>Drugi kierownik (norma „noc u …”) <input value={config.drugiKierownik ?? ''} placeholder="np. inicjał i nazwisko" onInput={(e) => upd({ drugiKierownik: (e.target as HTMLInputElement).value })} /></label>
          <div class="rzad">
            <label>Próg student <input type="number" value={config.progStudent} onInput={(e) => upd({ progStudent: Number((e.target as HTMLInputElement).value) })} /></label>
            <label>Próg IZP <input type="number" value={config.progIzp} onInput={(e) => upd({ progIzp: Number((e.target as HTMLInputElement).value) })} /></label>
            <label>Wiek ostrz. <input type="number" value={config.wiekStudentaMax} onInput={(e) => upd({ wiekStudentaMax: Number((e.target as HTMLInputElement).value) })} /></label>
          </div>
          <label>Stali studenci (Nazwisko Imię, jeden w linii)<textarea rows={5} value={config.staliStudenci.join('\n')} onInput={(e) => upd({ staliStudenci: linie((e.target as HTMLTextAreaElement).value) })} /></label>
          <label>Nie są studentami<textarea rows={3} value={config.nieStudenci.join('\n')} onInput={(e) => upd({ nieStudenci: linie((e.target as HTMLTextAreaElement).value) })} /></label>
          <label>Stali orzeczeni<textarea rows={3} value={config.staliOrzeczeni.join('\n')} onInput={(e) => upd({ staliOrzeczeni: linie((e.target as HTMLTextAreaElement).value) })} /></label>
          <label>Wykluczenia (samo nazwisko albo Nazwisko Imię)
            <textarea rows={6} value={config.wykluczenia.map((w) => w.wzorzec).join('\n')} onInput={(e) => {
              const wz = linie((e.target as HTMLTextAreaElement).value);
              upd({ wykluczenia: wz.map((w) => config.wykluczenia.find((x) => x.wzorzec === w) ?? { wzorzec: w, zatwierdzonePesele: [] }) });
            }} />
          </label>
          {ctx.miesiac && <PotwierdzWykluczenia ctx={ctx} config={config} upd={upd} />}
          {ctx.miesiac && (
            <>
              <h3>Obiekty z bieżącego miesiąca</h3>
              {ctx.miesiac.analiza.obiekty.map((o) => {
                const c = config.obiekty.find((x) => x.idRof === o.idRof);
                return (
                  <div class="obiekt-cfg">
                    <b>{o.nazwaKrotka}</b> <span class="drobny">({o.idRofs.join('+')})</span>
                    <div class="rzad">
                      <select value={c?.status ?? ''} onChange={(e) => ustawObiekt(o.idRof, { status: ((e.target as HTMLSelectElement).value || undefined) as StatusObiektu })}>
                        <option value="">– bez karty –</option>
                        {(['staly', 'sporadyczny', 'niedziele', 'nie_moj', 'nieaktywny'] as const).map((s) => <option value={s}>{ETYKIETY_STATUSU[s]}</option>)}
                      </select>
                      <input placeholder="nazwa w wykazach" value={c?.nazwaKrotka ?? ''} onInput={(e) => ustawObiekt(o.idRof, { nazwaKrotka: (e.target as HTMLInputElement).value || undefined })} />
                    </div>
                  </div>
                );
              })}
            </>
          )}
          <button class="glowny" disabled={!zmienione} onClick={zapiszCfg}>Zapisz ustawienia</button>
        </div>
      )}
      <div class="karta">
        <h2>Bezpieczeństwo</h2>
        <p class="drobny">Dane są tylko na tym urządzeniu, zaszyfrowane (AES-256, klucz z PIN-u/hasła). Aplikacja nie łączy się z żadnym serwerem z danymi.</p>
        <ZmianaHasla ctx={ctx} />
        <p class="drobny">Wersja aplikacji: <b>{WERSJA}</b></p>
        <button class="niebezpieczny" onClick={async () => {
          if (confirm('Usunąć WSZYSTKIE dane z tego telefonu? Bez kopii nie da się ich odzyskać.') && confirm('Na pewno?')) {
            await db.wyczyscWszystko();
            location.reload();
          }
        }}>Usuń wszystkie dane</button>
      </div>
    </>
  );
}

function PotwierdzWykluczenia({ ctx, config, upd }: { ctx: Ctx; config: Config; upd: (p: Partial<Config>) => void }) {
  const m = ctx.miesiac!;
  const doPotw: { w: string; o: Osoba }[] = [];
  for (const w of config.wykluczenia) {
    for (const o of Object.values(m.analiza.osoby)) {
      if (pasujeWzorzec(w.wzorzec, o.nazwisko, o.imie) && !w.zatwierdzonePesele.includes(o.pesel)) doPotw.push({ w: w.wzorzec, o });
    }
  }
  if (!doPotw.length) return null;
  return (
    <div class="karta ostrzezenie">
      <h3>Wykluczenia do potwierdzenia</h3>
      <p class="drobny">Po potwierdzeniu wykluczenie działa po PESEL. Nowa osoba o tym samym nazwisku pojawi się jako alert.</p>
      {doPotw.map(({ w, o }) => (
        <div class="rzad miedzy">
          <span>{o.nazwa} <span class="drobny">({nazwaOb(ctx, o.obiektGlowny)}) ← „{w}”</span></span>
          <button onClick={() => upd({ wykluczenia: config.wykluczenia.map((x) => (x.wzorzec === w ? { ...x, zatwierdzonePesele: [...x.zatwierdzonePesele, o.pesel] } : x)) })}>To ta osoba</button>
        </div>
      ))}
    </div>
  );
}

function ZmianaHasla({ ctx }: { ctx: Ctx }) {
  const [otw, setOtw] = useState(false);
  const [rodzaj, setRodzaj] = useState<RodzajSekretu>('haslo');
  const [stare, setStare] = useState('');
  const [nowe, setNowe] = useState('');
  const [nowe2, setNowe2] = useState('');
  const [praca, setPraca] = useState(false);
  const [blad, setBlad] = useState('');
  if (!otw) return <button onClick={() => setOtw(true)}>Zmień PIN / ustaw hasło</button>;
  const zmien = async () => {
    const b = bladSekretu(nowe, rodzaj) || (nowe !== nowe2 ? 'Nowe wpisy się różnią.' : '');
    if (b) return setBlad(b);
    setPraca(true);
    const ok = await db.zmienHaslo(stare, nowe).catch(() => false);
    setPraca(false);
    if (!ok) return setBlad('Obecny PIN/hasło jest błędny – nic nie zmieniono.');
    ustawRodzajSekretu(rodzaj);
    setOtw(false); setStare(''); setNowe(''); setNowe2(''); setBlad('');
    ctx.setKomunikat('Zmieniono. Dane przeszyfrowane nowym kluczem. Stare kopie zapasowe otwiera nadal STARY PIN/hasło – zrób nową kopię.');
  };
  const typ = rodzaj === 'pin' ? 'numeric' : 'text';
  return (
    <div class="formularz">
      <input type="password" placeholder="Obecny PIN / hasło" autoComplete="current-password" value={stare} onInput={(e) => setStare((e.target as HTMLInputElement).value)} />
      <div class="filtry">
        <button type="button" class={`chip ${rodzaj === 'pin' ? 'aktywny' : ''}`} onClick={() => setRodzaj('pin')}>Nowy: PIN</button>
        <button type="button" class={`chip ${rodzaj === 'haslo' ? 'aktywny' : ''}`} onClick={() => setRodzaj('haslo')}>Nowy: hasło</button>
      </div>
      <input type="password" inputMode={typ} autoCapitalize="off" autoComplete="new-password" placeholder={rodzaj === 'pin' ? 'Nowy PIN (min. 6 cyfr)' : 'Nowe hasło (min. 10 znaków, litera)'} value={nowe} onInput={(e) => setNowe((e.target as HTMLInputElement).value)} />
      <input type="password" inputMode={typ} autoCapitalize="off" autoComplete="new-password" placeholder="Powtórz nowe" value={nowe2} onInput={(e) => setNowe2((e.target as HTMLInputElement).value)} />
      {blad && <p class="blad">{blad}</p>}
      <div class="rzad">
        <button class="glowny" disabled={praca} onClick={zmien}>{praca ? 'Przeszyfrowuję…' : 'Zmień'}</button>
        <button onClick={() => setOtw(false)}>Anuluj</button>
      </div>
    </div>
  );
}
