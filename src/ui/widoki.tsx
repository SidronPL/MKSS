import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import * as db from '../store/db';
import type { Alert, Config, NotionPracownik, ObiektConfig, StatusObiektu } from '../core/types';
import type { Osoba, ObiektStan } from '../core/analiza';
import type { Wykaz } from '../core/wykazy';
import { nazwaPliku, zapiszWykaz } from '../core/excel';
import { maskujPesel } from '../core/pesel';
import { klucz, pasujeWzorzec } from '../core/text';
import { ETYKIETY_POZIOMU, ETYKIETY_STATUSU, XLSX_MIME, fmt, indeksNotion, notionDla, zapiszPlik } from './util';

// ======================= wspólne =======================

export function ImportPliku({ ctx, etykieta = 'Importuj plik', akceptuj = '.xls,.xlsx,.json' }: { ctx: Ctx; etykieta?: string; akceptuj?: string }) {
  const [praca, setPraca] = useState(false);
  const obsluz = async (e: Event) => {
    const inp = e.target as HTMLInputElement;
    const pliki = [...(inp.files ?? [])];
    inp.value = '';
    setPraca(true);
    const wyniki: string[] = [];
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
        if (w.rodzaj === 'start') wyniki.push(`Konfiguracja: ${w.obiekty} obiektów, ${w.pracownicy} kart z Notion`);
      } catch (err) {
        wyniki.push(`${f.name}: ${(err as Error).message}`);
      }
    }
    setPraca(false);
    ctx.setKomunikat(wyniki.join(' · '));
    ctx.odswiez();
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
      <p class="drobny">Bez ROF działają: Kontrole (normy, obiekty, sprawy, plan, statystyki), lista pracowników z Notion (Ludzie) i lista obiektów (Obiekty). Do wykazów premii potrzebne są też wykazy STU-IZP i Orzeczeni z poprzedniego miesiąca.</p>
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
        <h3>Alerty do sprawdzenia</h3>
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

export function Alerty(ctx: Ctx) {
  const m = ctx.miesiac;
  const [poziom, setPoziom] = useState<'krytyczny' | 'ostrzezenie' | 'info' | 'wszystkie'>('krytyczny');
  const [tylkoOtwarte, setTylkoOtwarte] = useState(true);
  const [otwarty, setOtwarty] = useState<string>('');
  const [komentarz, setKomentarz] = useState('');
  if (!m) return <Pusto ctx={ctx} />;

  const lista = m.analiza.alerty
    .filter((a) => poziom === 'wszystkie' || a.poziom === poziom)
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
      if (a.poziom === 'krytyczny' && !komentarz.trim()) return ctx.setKomunikat('Alert krytyczny wymaga komentarza (co sprawdzono).');
      d[a.id] = { status, komentarz: komentarz.trim(), data: new Date().toISOString() };
    }
    await stan.zapiszDecyzje(d);
    setOtwarty('');
    setKomentarz('');
    ctx.odswiez();
  };
  return (
    <>
      <div class="filtry">
        {(['krytyczny', 'ostrzezenie', 'info', 'wszystkie'] as const).map((p) => (
          <Chip aktywny={poziom === p} onClick={() => setPoziom(p)}>{p === 'wszystkie' ? 'Wszystkie' : ETYKIETY_POZIOMU[p]}</Chip>
        ))}
        <Chip aktywny={tylkoOtwarte} onClick={() => setTylkoOtwarte(!tylkoOtwarte)}>Tylko otwarte</Chip>
      </div>
      {lista.length === 0 && <div class="karta">Brak alertów w tym widoku.</div>}
      {[...grupy].map(([kod, as]) => (
        <section>
          <h3 class="sekcja">{kod.replace(/_/g, ' ')} <span class="drobny">({as.length})</span></h3>
          {as.map((a) => {
            const d = m.decyzje[a.id];
            return (
              <div class={`karta alert ${a.poziom} ${d ? 'zamkniety' : ''}`} onClick={() => setOtwarty(otwarty === a.id ? '' : a.id)}>
                <p>{a.opis}</p>
                {d && <p class="drobny">✓ {d.status === 'wyjasnione' ? 'Wyjaśnione' : 'Zignorowane'}{d.komentarz ? `: ${d.komentarz}` : ''}</p>}
                {otwarty === a.id && (
                  <div class="akcje" onClick={(e) => e.stopPropagation()}>
                    {!d ? (
                      <>
                        <textarea placeholder={a.poziom === 'krytyczny' ? 'Komentarz (wymagany): co sprawdzono, z kim' : 'Komentarz (opcjonalnie)'} value={komentarz} onInput={(e) => setKomentarz((e.target as HTMLTextAreaElement).value)} />
                        <div class="rzad">
                          <button class="glowny" onClick={() => decyduj(a, 'wyjasnione')}>Wyjaśnione</button>
                          <button onClick={() => decyduj(a, 'zignorowane')}>Ignoruj</button>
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
  if (!m) return <ObiektyBezRof ctx={ctx} />;
  const ob = m.analiza.obiekty;
  const trasy = [...new Set(ob.map((o) => o.trasa ?? '').filter(Boolean))].sort();
  if (wybrany) {
    const o = ob.find((x) => x.idRof === wybrany);
    if (o) return <KartaObiektu ctx={ctx} o={o} wstecz={() => setWybrany(undefined)} />;
  }
  return (
    <>
      <div class="filtry">
        <Chip aktywny={trasa === ''} onClick={() => setTrasa('')}>Wszystkie</Chip>
        {trasy.map((t) => <Chip aktywny={trasa === t} onClick={() => setTrasa(t)}>{t}</Chip>)}
      </div>
      {ob.filter((o) => !trasa || o.trasa === trasa).map((o) => (
        <div class={`karta klik ${o.status === 'nie_moj' ? 'wyszarz' : ''}`} onClick={() => setWybrany(o.idRof)}>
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
    </>
  );
}

function KartaObiektu({ ctx, o, wstecz }: { ctx: Ctx; o: ObiektStan; wstecz: () => void }) {
  const m = ctx.miesiac!;
  const osoby = o.osobyWszystkie.map((p) => m.analiza.osoby[p]).sort((a, b) => (b.godzNaObiekcie[o.idRof] ?? 0) - (a.godzNaObiekcie[o.idRof] ?? 0));
  const notion = indeksNotion(m.notion);
  return (
    <>
      <button class="wstecz" onClick={wstecz}>‹ Obiekty</button>
      <div class="karta">
        <h2>{o.nazwaKrotka}</h2>
        <p class="drobny">{o.nazwa}</p>
        <p class="drobny">Id Rof {o.idRofs.join(' + ')} (nadrzędny {o.idRof}) · Adinfo {o.idAdinfo} · {ETYKIETY_STATUSU[o.status]}{o.trasa ? ` · trasa ${o.trasa}` : ''}</p>
        {o.notionUrl && <a class="przycisk" href={o.notionUrl} target="_blank" rel="noopener">Karta w Notion</a>}
        <div class="kafle">
          <div><b>{o.osobyGlowne.length}</b><span>ob. główny</span></div>
          <div><b>{o.etat}</b><span>etat</span></div>
          <div><b>{o.zlecenie}</b><span>zlecenie</span></div>
          <div><b>{o.orzeczeniEtat}</b><span>orzecz. etat</span></div>
        </div>
      </div>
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
  const [filtr, setFiltr] = useState<FiltrLudzi>('wszyscy');
  const [auto, setAuto] = useState(false);
  const [bezZwolnionych, setBezZwolnionych] = useState(true);
  const [wybrany, setWybrany] = useState<string | undefined>();
  const notion = useMemo(() => indeksNotion(m?.notion ?? []), [m]);
  if (!m) return <LudzieZNotion ctx={ctx} />;
  if (wybrany && m.analiza.osoby[wybrany]) return <KartaOsoby ctx={ctx} o={m.analiza.osoby[wybrany]} wstecz={() => setWybrany(undefined)} />;

  const kandydaci = new Set(m.analiza.kandydaciZmianyOb.map((k) => k.pesel));
  const q = klucz(szukaj);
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
      {lista.map((o) => {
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
      {lista.length === 0 && <div class="karta">Nikt nie spełnia filtrów.</div>}
    </>
  );
}

function KartaOsoby({ ctx, o, wstecz }: { ctx: Ctx; o: Osoba; wstecz: () => void }) {
  const m = ctx.miesiac!;
  const [pokazPesel, setPokazPesel] = useState(false);
  const n = notionDla(indeksNotion(m.notion), o);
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
        {n?.telefon && <a class="przycisk" href={`tel:${n.telefon.replace(/\s/g, '')}`}>📞 {n.telefon}</a>}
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
  return (
    <>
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
      {blok > 0 && <p class="blad">Najpierw wyjaśnij {blok} alert(y) krytyczne (zakładka Alerty).</p>}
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
                        {(['staly', 'sporadyczny', 'niedziele', 'nie_moj'] as const).map((s) => <option value={s}>{ETYKIETY_STATUSU[s]}</option>)}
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
        <p class="drobny">Dane są tylko na tym urządzeniu, zaszyfrowane (AES-256, klucz z PIN-u). Aplikacja nie łączy się z żadnym serwerem z danymi.</p>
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


// ======================= BEZ ROF: dane z Notion i konfiguracji =======================

function LudzieZNotion({ ctx }: { ctx: Ctx }) {
  const [lista, setLista] = useState<NotionPracownik[] | undefined>();
  const [szukaj, setSzukaj] = useState('');
  const [bezZwolnionych, setBezZwolnionych] = useState(true);
  const [auto, setAuto] = useState(false);
  useEffect(() => { stan.wczytajNotion().then(setLista); }, [ctx.wersja]);
  if (!lista) return <div class="karta">…</div>;
  if (!lista.length) return <Pusto ctx={ctx} />;
  const q = klucz(szukaj);
  const widoczni = lista
    .filter((n) => !q || klucz(`${n.nazwa} ${n.obiektGlownyNotion}`).includes(q))
    .filter((n) => !bezZwolnionych || !n.zwolniony)
    .filter((n) => !auto || n.auto)
    .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  return (
    <>
      <div class="karta">
        <p class="drobny">Pracownicy z kart Notion ({lista.length}). Godziny, posterunki i stawki pojawią się po imporcie eksportu ROF.</p>
        <input placeholder="Szukaj: nazwisko lub obiekt" value={szukaj} onInput={(e) => setSzukaj((e.target as HTMLInputElement).value)} />
      </div>
      <div class="filtry">
        <Chip aktywny={bezZwolnionych} onClick={() => setBezZwolnionych(!bezZwolnionych)}>Bez zwolnionych</Chip>
        <Chip aktywny={auto} onClick={() => setAuto(!auto)}>Z autem</Chip>
      </div>
      <p class="drobny">{widoczni.length} osób</p>
      {widoczni.map((n) => (
        <div class={`karta ${n.zwolniony ? 'wyszarz' : ''}`}>
          <div class="rzad miedzy" style={{ margin: 0 }}>
            <b>{n.nazwa}</b>
            {n.telefon && <a class="przycisk maly" style={{ marginTop: 0 }} href={`tel:${n.telefon.replace(/[^+\d]/g, '')}`}>📞 {n.telefon}</a>}
          </div>
          <p class="drobny">
            {n.obiektGlownyNotion || 'brak obiektu głównego'}
            {n.pomocnik ? ` · pomocnik: ${n.pomocnik}${n.pomocnikObiekty ? ` (${n.pomocnikObiekty})` : ''}` : ''}
            {n.auto ? ' · auto' : ''}
            {n.zwolniony ? ' · zwolniony' : ''}
          </p>
        </div>
      ))}
    </>
  );
}

function ObiektyBezRof({ ctx }: { ctx: Ctx }) {
  const [cfg, setCfg] = useState<Config | undefined>();
  const [ludzie, setLudzie] = useState<NotionPracownik[]>([]);
  useEffect(() => { stan.wczytajConfig().then(setCfg); stan.wczytajNotion().then(setLudzie); }, [ctx.wersja]);
  if (!cfg) return <div class="karta">…</div>;
  if (!cfg.obiekty.length) return <Pusto ctx={ctx} />;
  const STATUS: Record<string, string> = { staly: 'stały', sporadyczny: 'sporadyczny', niedziele: 'niedziele niehandlowe', nie_moj: 'nie mój' };
  const nazwa = (o: Config['obiekty'][number]) => o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
  const przypisani = (o: Config['obiekty'][number]) => {
    // dokładna zgodność nazwy (Notion / skrót / pełna nazwa ROF) - bez dopasowań częściowych, żeby "STO" nie łapało "STOEN"
    const k = [o.nazwaNotion, o.nazwaKrotka, o.nazwaRof].filter(Boolean).map((x) => klucz(x!));
    return ludzie.filter((n) => !n.zwolniony && n.obiektGlownyNotion && k.includes(klucz(n.obiektGlownyNotion))).length;
  };
  const lista = [...cfg.obiekty].sort((a, b) => (a.trasa ?? 'zz').localeCompare(b.trasa ?? 'zz', 'pl') || nazwa(a).localeCompare(nazwa(b), 'pl'));
  return (
    <>
      <div class="karta">
        <p class="drobny">Obiekty z konfiguracji ({cfg.obiekty.length}). Arkusze miesięczne i sprawy: zakładka Kontrole → Obiekty / Sprawy. Posterunki, godziny i obsada pojawią się po imporcie eksportu ROF.</p>
      </div>
      {lista.map((o) => (
        <div class={`karta ${o.status !== 'staly' ? 'wyszarz' : ''}`}>
          <b>{nazwa(o)}</b>
          <p class="drobny">
            {(o.status && STATUS[o.status]) ?? o.status ?? ""}{o.trasa ? ` · trasa ${o.trasa}` : ''}{o.kontroleMiesieczne ? ` · arkusz miesięczny (${o.cykl === 'dwumiesieczny' ? 'co 2 mies.' : 'co miesiąc'})` : ''}
            {przypisani(o) ? ` · pracowników (Notion): ${przypisani(o)}` : ''}
          </p>
          {o.nazwaRof && <p class="drobny">{o.nazwaRof}</p>}
        </div>
      ))}
    </>
  );
}
