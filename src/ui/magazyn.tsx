// Zakładka „Magazyn”: kolejka logistyczna na obiekty, zamówienia mundurowe, braki rozmiarów, wnioski urlopowe.
// Wszystko lokalnie. Teksty do biura tylko do skopiowania – wysyłka zawsze ręczna.
import { mozliweDuble } from '../core/powiazania';
import { useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import {
  ELEMENTY_MUNDURU, KOLEJNOSC_LOG, KOLEJNOSC_MUNDUR, PRZEDMIOTY, RODZAJ_LOG, ROZMIARY_BLUZY, STATUS_LOG, STATUS_MUNDUR, URLOP,
  brakiRozmiarow, czyOtwartaLog, czyOtwartyMundur, czyUrlop, noweId, poTerminie, sortujLog, tekstRozmiarow, tekstZamowienia, zmienStatusLog, zmienStatusMundur,
  type Magazyn as MagazynDane, type PozycjaLog, type RodzajLog, type ZamowienieMundur,
} from '../core/magazyn';
import { czyOtwarta, sprawyObiektu } from '../core/sprawy';
import { idRofNotion } from '../core/notion';
import type { RozmiaryOsoby } from '../core/types';
import { nazwaCfg, useDaneNotion } from './pracownicy';
import { ostatnieMiesiace, raportMagazynu, type Czas } from '../core/raportMagazynu';
import { nazwaOkresuKrotka } from '../store/stan';

type Widok = 'kolejka' | 'mundury' | 'rozmiary' | 'urlopy' | 'raport';
const dzis = () => new Date().toISOString().slice(0, 10);
const dm = (d?: string) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '');

function Chip({ aktywny, onClick, children }: { aktywny: boolean; onClick: () => void; children: preact.ComponentChildren }) {
  return <button class={`chip ${aktywny ? 'aktywny' : ''}`} onClick={onClick}>{children}</button>;
}

export function Magazyn(ctx: Ctx) {
  const d = useDaneNotion(ctx.wersja);
  const [widok, setWidok] = useState<Widok>('kolejka');
  if (!d) return <div class="karta">…</div>;
  const nazwaOb = (idRof?: number, tekst?: string) => nazwaCfg(d.cfg.obiekty.find((o) => o.idRof === idRof)) || tekst || 'bez obiektu';
  const zapisz = async (m: MagazynDane) => { await stan.zapiszMagazyn(m); ctx.odswiez(); };
  const otwarteLog = d.magazyn.logistyka.filter((p) => czyOtwartaLog(p) && !czyUrlop(p));
  const otwarteMund = d.magazyn.mundury.filter(czyOtwartyMundur);
  const urlopy = d.magazyn.logistyka.filter(czyUrlop);
  const braki = brakiRozmiarow(d.ludzie);
  const kopiuj = async () => {
    const t = tekstZamowienia(d.magazyn.logistyka, d.magazyn.mundury, nazwaOb);
    if (!t) return ctx.setKomunikat('Brak pozycji „do zamówienia”.');
    await navigator.clipboard.writeText(t).then(() => ctx.setKomunikat('Skopiowano zamówienie – wklej do maila/SMS i wyślij ręcznie.'), () => prompt('Skopiuj:', t));
  };
  return (
    <>
      <div class="filtry">
        <Chip aktywny={widok === 'kolejka'} onClick={() => setWidok('kolejka')}>Kolejka ({otwarteLog.length})</Chip>
        <Chip aktywny={widok === 'mundury'} onClick={() => setWidok('mundury')}>Mundury ({otwarteMund.length})</Chip>
        <Chip aktywny={widok === 'rozmiary'} onClick={() => setWidok('rozmiary')}>Braki rozmiarów ({braki.length})</Chip>
        <Chip aktywny={widok === 'urlopy'} onClick={() => setWidok('urlopy')}>Urlopy ({urlopy.filter(czyOtwartaLog).length})</Chip>
        <Chip aktywny={widok === 'raport'} onClick={() => setWidok('raport')}>📊 Raport</Chip>
      </div>
      {widok === 'kolejka' && <Kolejka d={d} nazwaOb={nazwaOb} zapisz={zapisz} kopiuj={kopiuj} />}
      {widok === 'mundury' && <Mundury d={d} nazwaOb={nazwaOb} zapisz={zapisz} kopiuj={kopiuj} />}
      {widok === 'rozmiary' && <BrakiRozmiarow d={d} nazwaOb={nazwaOb} />}
      {widok === 'urlopy' && <Urlopy d={d} nazwaOb={nazwaOb} zapisz={zapisz} />}
      {widok === 'raport' && <Raport d={d} nazwaOb={nazwaOb} setKomunikat={ctx.setKomunikat} />}
      <p class="drobny">Dane startowe z Notion (Obiekty Logistyka, Kwestie Personalne). Zmiany w aplikacji zostają na telefonie – nie wracają do Notion; ponowny import z Notion nie nadpisuje pozycji zmienionych tutaj.</p>
    </>
  );
}

type Dane = NonNullable<ReturnType<typeof useDaneNotion>>;
interface P { d: Dane; nazwaOb: (idRof?: number, tekst?: string) => string; zapisz: (m: MagazynDane) => Promise<void>; kopiuj?: () => void }

// ---------- kolejka logistyczna ----------

function Kolejka({ d, nazwaOb, zapisz, kopiuj }: P) {
  const [rodzaj, setRodzaj] = useState<RodzajLog | ''>('');
  const [obiekt, setObiekt] = useState('');
  const [zamkniete, setZamkniete] = useState(false);
  const [nowa, setNowa] = useState(false);
  const lista = sortujLog(d.magazyn.logistyka.filter((p) => !czyUrlop(p)), dzis())
    .filter((p) => zamkniete || czyOtwartaLog(p))
    .filter((p) => !rodzaj || p.rodzaj === rodzaj)
    .filter((p) => !obiekt || String(p.idRof) === obiekt);
  const obiekty = [...new Set(d.magazyn.logistyka.map((p) => p.idRof).filter((x): x is number => x !== undefined))];
  const ustaw = (p: PozycjaLog) => zapisz({ ...d.magazyn, logistyka: d.magazyn.logistyka.map((x) => (x.id === p.id ? p : x)) });
  const usun = async (p: PozycjaLog) => { if (confirm(`Usunąć pozycję: ${p.tytul}?`)) await zapisz({ ...d.magazyn, logistyka: d.magazyn.logistyka.filter((x) => x.id !== p.id) }); };
  return (
    <>
      <div class="rzad">
        <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Anuluj' : '+ Nowa pozycja'}</button>
        <button onClick={kopiuj}>Kopiuj zamówienie do biura</button>
      </div>
      {nowa && <FormularzLog d={d} zapisz={async (p) => { await zapisz({ ...d.magazyn, logistyka: [...d.magazyn.logistyka, p] }); setNowa(false); }} />}
      <div class="filtry">
        <Chip aktywny={rodzaj === ''} onClick={() => setRodzaj('')}>Wszystko</Chip>
        {(Object.keys(RODZAJ_LOG) as RodzajLog[]).map((r) => <Chip aktywny={rodzaj === r} onClick={() => setRodzaj(r)}>{RODZAJ_LOG[r].ikona} {RODZAJ_LOG[r].nazwa}</Chip>)}
        <Chip aktywny={zamkniete} onClick={() => setZamkniete(!zamkniete)}>Pokaż zrobione</Chip>
      </div>
      <div class="formularz" style={{ margin: 0 }}>
        <select value={obiekt} onChange={(e) => setObiekt((e.target as HTMLSelectElement).value)}>
          <option value="">Obiekt: wszystkie</option>
          {obiekty.map((id) => <option value={String(id)}>{nazwaOb(id)}</option>)}
        </select>
      </div>
      {lista.map((p) => <KartaLog key={p.id} p={p} d={d} nazwaOb={nazwaOb} ustaw={ustaw} usun={usun} />)}
      {lista.length === 0 && <div class="karta">Brak pozycji.</div>}
    </>
  );
}

function KartaLog({ p, d, nazwaOb, ustaw, usun }: { p: PozycjaLog; d: Dane; nazwaOb: P['nazwaOb']; ustaw: (p: PozycjaLog) => void; usun: (p: PozycjaLog) => void }) {
  const [otw, setOtw] = useState(false);
  const [edycja, setEdycja] = useState(false);
  if (edycja) return (
    <div onClick={(e) => e.stopPropagation()}>
      <FormularzLog d={d} edytuj={p} zapisz={(n) => { ustaw(n); setEdycja(false); }} />
      <button onClick={() => setEdycja(false)}>Anuluj edycję</button>
    </div>
  );
  const sprawy = p.idRof !== undefined ? sprawyObiektu(d.sprawy, p.idRof).filter(czyOtwarta) : [];
  const nast = KOLEJNOSC_LOG[KOLEJNOSC_LOG.indexOf(p.status) + 1];
  return (
    <div class={`karta klik ${!czyOtwartaLog(p) ? 'wyszarz' : poTerminie(p, dzis()) ? 'ostrzezenie' : ''}`} onClick={() => setOtw(!otw)}>
      <div class="rzad miedzy" style={{ margin: 0 }}>
        <b>{RODZAJ_LOG[p.rodzaj].ikona} {nazwaOb(p.idRof, p.obiektTekst)}</b>
        <span class={`etykieta ${p.pilne ? 'zolty' : ''}`}>{p.pilne ? 'PILNE · ' : ''}{STATUS_LOG[p.status]}</span>
      </div>
      <p>{p.przedmioty.join(', ') || p.tytul}{p.ilosc ? ` × ${p.ilosc}` : ''}{p.pracownik ? ` · ${p.pracownik}` : ''}</p>
      <p class="drobny">{RODZAJ_LOG[p.rodzaj].nazwa}{p.termin ? ` · termin ${dm(p.termin)}` : ''}{p.urlopOd || p.urlopDo ? ` · urlop ${dm(p.urlopOd) || '?'}–${dm(p.urlopDo) || '?'}` : ''}{p.notionId ? ' · z Notion' : ''}{p.zmienionoLokalnie ? ' · zmienione tutaj' : ''}</p>
      {otw && (
        <div onClick={(e) => e.stopPropagation()}>
          {p.uwagi && <p class="drobny">{p.uwagi}</p>}
          {sprawy.length > 0 && <p class="drobny">📌 Sprawy obiektu: {sprawy.map((s) => s.opis).join(' · ')}</p>}
          <div class="rzad">
            {nast && <button class="glowny" onClick={() => ustaw(zmienStatusLog(p, nast))}>→ {STATUS_LOG[nast]}</button>}
            {p.status !== 'zrobione' && nast !== 'zrobione' && <button onClick={() => ustaw(zmienStatusLog(p, 'zrobione'))}>✓ Zrobione</button>}
            {p.status === 'zrobione' && <button onClick={() => ustaw(zmienStatusLog(p, 'do_zrobienia'))}>Otwórz ponownie</button>}
          </div>
          <select value={p.status} onChange={(e) => ustaw(zmienStatusLog(p, (e.target as HTMLSelectElement).value as PozycjaLog['status']))}>
            {KOLEJNOSC_LOG.map((s) => <option value={s}>{STATUS_LOG[s]}</option>)}
          </select>
          {p.historia.slice(-3).map((h) => <p class="drobny">{dm(h.kiedy.slice(0, 10))} {h.tekst}</p>)}
          <div class="rzad">
            <button onClick={() => setEdycja(true)}>✏️ Edytuj</button>
            <button class="niebezpieczny" onClick={() => usun(p)}>Usuń</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FormularzLog({ d, zapisz, urlop: urlopP, edytuj, idRofStart }: { d: Dane; zapisz: (p: PozycjaLog) => void; urlop?: boolean; edytuj?: PozycjaLog; idRofStart?: number }) {
  const urlop = urlopP || (!!edytuj && czyUrlop(edytuj));
  const [rodzaj, setRodzaj] = useState<RodzajLog>(edytuj?.rodzaj ?? (urlop ? 'odebrac' : 'zamowic'));
  const [idRof, setIdRof] = useState(edytuj?.idRof !== undefined ? String(edytuj.idRof) : idRofStart !== undefined ? String(idRofStart) : '');
  const [przedmioty, setPrzedmioty] = useState<string[]>(edytuj?.przedmioty ?? (urlop ? [URLOP] : []));
  const [ilosc, setIlosc] = useState(edytuj?.ilosc !== undefined ? String(edytuj.ilosc) : '');
  const [termin, setTermin] = useState(edytuj?.termin ?? '');
  const [pilne, setPilne] = useState(edytuj?.pilne ?? false);
  const [pracownik, setPracownik] = useState(edytuj?.pracownik ?? '');
  const [uwagi, setUwagi] = useState(edytuj?.uwagi ?? '');
  const [od, setOd] = useState(edytuj?.urlopOd ?? '');
  const [doD, setDoD] = useState(edytuj?.urlopDo ?? '');
  const [tytul, setTytul] = useState(edytuj?.tytul ?? '');
  const obiekty = d.cfg.obiekty.filter((o) => o.status !== 'nieaktywny').sort((a, b) => nazwaCfg(a).localeCompare(nazwaCfg(b), 'pl'));
  const ludzie = d.ludzie.filter((n) => !n.zwolniony && (!idRof || String(idRofNotion(n, d.cfg)) === idRof));
  const przelacz = (x: string) => setPrzedmioty(przedmioty.includes(x) ? przedmioty.filter((y) => y !== x) : [...przedmioty, x]);
  const ok = (!!idRof || (!!edytuj && !!edytuj.obiektTekst)) && (przedmioty.length > 0 || !!edytuj);
  const dodaj = () => {
    const ob = d.cfg.obiekty.find((o) => String(o.idRof) === idRof);
    if (edytuj) {
      zapisz({
        ...edytuj, tytul: tytul.trim() || edytuj.tytul, rodzaj, pilne, przedmioty, ilosc: ilosc ? Number(ilosc.replace(',', '.')) : undefined, termin: termin || undefined,
        urlopOd: od || undefined, urlopDo: doD || undefined, idRof: idRof ? Number(idRof) : edytuj.idRof, pracownik: pracownik || undefined, uwagi: uwagi || undefined,
        zmienionoLokalnie: true, historia: [...edytuj.historia, { kiedy: new Date().toISOString(), tekst: 'Edycja pozycji' }],
      });
      return;
    }
    const duble = mozliweDuble(przedmioty.join(', '), Number(idRof), d.sprawy, d.magazyn);
    if (duble.length && !confirm(`Na tym obiekcie jest już otwarte:\n- ${duble.join('\n- ')}\n\nDodać mimo to?`)) return;
    zapisz({
      id: noweId(), tytul: `${nazwaCfg(ob)} - ${przedmioty.join(', ')}${pracownik ? ` - ${pracownik}` : ''}`, rodzaj, status: 'do_zrobienia', pilne, przedmioty,
      ilosc: ilosc ? Number(ilosc) : undefined, termin: termin || undefined, urlopOd: od || undefined, urlopDo: doD || undefined, idRof: Number(idRof),
      pracownik: pracownik || undefined, uwagi: uwagi || undefined, utworzono: new Date().toISOString(), historia: [],
    });
  };
  return (
    <div class="karta formularz">
      <select value={rodzaj} onChange={(e) => setRodzaj((e.target as HTMLSelectElement).value as RodzajLog)}>
        {(Object.keys(RODZAJ_LOG) as RodzajLog[]).map((r) => <option value={r}>{RODZAJ_LOG[r].ikona} {RODZAJ_LOG[r].nazwa}</option>)}
      </select>
      <select value={idRof} onChange={(e) => setIdRof((e.target as HTMLSelectElement).value)}>
        <option value="">– obiekt –</option>
        {obiekty.map((o) => <option value={String(o.idRof)}>{nazwaCfg(o)}</option>)}
      </select>
      {edytuj && <input placeholder="Tytuł" value={tytul} onInput={(e) => setTytul((e.target as HTMLInputElement).value)} />}
      {!urlop && (
        <div class="filtry" style={{ flexWrap: 'wrap' }}>
          {[...PRZEDMIOTY, ...przedmioty.filter((x) => !PRZEDMIOTY.includes(x))].filter((x) => x !== URLOP).map((x) => <Chip aktywny={przedmioty.includes(x)} onClick={() => przelacz(x)}>{x}</Chip>)}
        </div>
      )}
      <select value={pracownik} onChange={(e) => setPracownik((e.target as HTMLSelectElement).value)}>
        <option value="">– pracownik (opcjonalnie) –</option>
        {pracownik && !ludzie.some((n) => n.nazwa === pracownik) && <option value={pracownik}>{pracownik}</option>}
        {ludzie.map((n) => <option value={n.nazwa}>{n.nazwa}</option>)}
      </select>
      {urlop ? (
        <div class="rzad">
          <label>Urlop od <input type="date" value={od} onInput={(e) => setOd((e.target as HTMLInputElement).value)} /></label>
          <label>do <input type="date" value={doD} onInput={(e) => setDoD((e.target as HTMLInputElement).value)} /></label>
        </div>
      ) : (
        <div class="rzad">
          <label>Ilość <input type="number" inputMode="numeric" value={ilosc} onInput={(e) => setIlosc((e.target as HTMLInputElement).value)} /></label>
          <label>Termin <input type="date" value={termin} onInput={(e) => setTermin((e.target as HTMLInputElement).value)} /></label>
        </div>
      )}
      <input placeholder="Uwagi (np. rozmiary)" value={uwagi} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} />
      <label class="rzad"><input type="checkbox" checked={pilne} onChange={() => setPilne(!pilne)} /> Pilne</label>
      <button class="glowny" disabled={!ok} onClick={dodaj}>{edytuj ? 'Zapisz zmiany' : 'Dodaj'}</button>
      {!ok && <p class="drobny">Wybierz obiekt{urlop ? '' : ' i co najmniej jeden przedmiot'}.</p>}
    </div>
  );
}

// ---------- mundury ----------

type FiltrMund = 'otwarte' | 'wszystkie' | ZamowienieMundur['status'];

function Mundury({ d, nazwaOb, zapisz, kopiuj }: P) {
  const [filtr, setFiltr] = useState<FiltrMund>('otwarte');
  const [nowa, setNowa] = useState(false);
  // karty zmienione w tej sesji zostają na liście (nawet po „Wydane”), żeby nie znikały spod palca
  const [ruszone, setRuszone] = useState<Set<string>>(new Set());
  const lista = d.magazyn.mundury
    .filter((z) => ruszone.has(z.id) || (filtr === 'wszystkie' ? true : filtr === 'otwarte' ? czyOtwartyMundur(z) : z.status === filtr))
    .sort((a, b) => a.pracownik.localeCompare(b.pracownik, 'pl') || (a.utworzono ?? '').localeCompare(b.utworzono ?? ''));
  const zaznacz = (id: string) => setRuszone(new Set([...ruszone, id]));
  const ustaw = async (z: ZamowienieMundur) => { zaznacz(z.id); await zapisz({ ...d.magazyn, mundury: d.magazyn.mundury.map((x) => (x.id === z.id ? z : x)) }); };
  const usun = async (z: ZamowienieMundur) => {
    if (!confirm(`Usunąć zamówienie: ${z.pracownik} - ${z.elementy.join(', ')}?`)) return;
    await zapisz({ ...d.magazyn, mundury: d.magazyn.mundury.filter((x) => x.id !== z.id) });
  };
  const licz = (s: ZamowienieMundur['status']) => d.magazyn.mundury.filter((z) => z.status === s).length;
  const zmienFiltr = (f: FiltrMund) => { setFiltr(f); setRuszone(new Set()); };
  return (
    <>
      <div class="rzad">
        <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Anuluj' : '+ Zamówienie mundurowe'}</button>
        <button onClick={kopiuj}>Kopiuj zamówienie do biura</button>
      </div>
      {nowa && <FormularzMunduru d={d} zapisz={async (z) => { await zapisz({ ...d.magazyn, mundury: [...d.magazyn.mundury, z] }); zaznacz(z.id); setNowa(false); }} />}
      <div class="filtry">
        <Chip aktywny={filtr === 'otwarte'} onClick={() => zmienFiltr('otwarte')}>Otwarte ({d.magazyn.mundury.filter(czyOtwartyMundur).length})</Chip>
        {KOLEJNOSC_MUNDUR.map((s) => <Chip aktywny={filtr === s} onClick={() => zmienFiltr(s)}>{STATUS_MUNDUR[s]} ({licz(s)})</Chip>)}
        <Chip aktywny={filtr === 'wszystkie'} onClick={() => zmienFiltr('wszystkie')}>Wszystkie ({d.magazyn.mundury.length})</Chip>
      </div>
      <p class="drobny">Stuknij kartę, żeby zmienić status (w obie strony), edytować lub usunąć. Kolejność: alfabetycznie po pracowniku.</p>
      {lista.map((z) => <KartaMunduru key={z.id} z={z} d={d} nazwaOb={nazwaOb} ustaw={ustaw} usun={usun} ruszona={ruszone.has(z.id)} />)}
      {lista.length === 0 && <div class="karta">Brak zamówień w tym filtrze.</div>}
    </>
  );
}

function KartaMunduru({ z, d, nazwaOb, ustaw, usun, ruszona }: { z: ZamowienieMundur; d: Dane; nazwaOb: P['nazwaOb']; ustaw: (z: ZamowienieMundur) => void; usun: (z: ZamowienieMundur) => void; ruszona: boolean }) {
  const [otw, setOtw] = useState(false);
  const [edycja, setEdycja] = useState(false);
  const i = KOLEJNOSC_MUNDUR.indexOf(z.status);
  const nast = KOLEJNOSC_MUNDUR[i + 1];
  const pop = i > 0 ? KOLEJNOSC_MUNDUR[i - 1] : undefined;
  return (
    <div class={`karta klik ${!czyOtwartyMundur(z) ? 'wyszarz' : ''}`} onClick={() => !edycja && setOtw(!otw)}>
      <div class="rzad miedzy" style={{ margin: 0 }}>
        <b>👕 {z.pracownik}</b>
        <span class={`etykieta ${ruszona ? 'zolty' : ''}`}>{STATUS_MUNDUR[z.status]}</span>
      </div>
      <p>{z.elementy.join(', ')}</p>
      <p class="drobny">{nazwaOb(z.idRof)} · {tekstRozmiarow(z.rozmiary) || 'brak rozmiarów!'}{z.dataZamowienia ? ` · zam. ${dm(z.dataZamowienia)}` : ''}{z.notionId ? ' · z Notion' : ''}{z.zmienionoLokalnie ? ' · zmienione tutaj' : ''}</p>
      {z.uwagi && !otw && <p class="drobny">{z.uwagi}</p>}
      {otw && !edycja && (
        <div onClick={(e) => e.stopPropagation()}>
          {z.uwagi && <p class="drobny">{z.uwagi}</p>}
          <div class="rzad">
            {pop && <button onClick={() => ustaw(zmienStatusMundur(z, pop))}>← {STATUS_MUNDUR[pop]}</button>}
            {nast && <button class="glowny" onClick={() => ustaw(zmienStatusMundur(z, nast))}>→ {STATUS_MUNDUR[nast]}</button>}
          </div>
          <label>Status
            <select value={z.status} onChange={(e) => ustaw(zmienStatusMundur(z, (e.target as HTMLSelectElement).value as ZamowienieMundur['status']))}>
              {KOLEJNOSC_MUNDUR.map((s) => <option value={s}>{STATUS_MUNDUR[s]}</option>)}
            </select>
          </label>
          {z.historia.slice(-3).map((h) => <p class="drobny">{dm(h.kiedy.slice(0, 10))} {h.tekst}</p>)}
          <div class="rzad">
            <button onClick={() => setEdycja(true)}>✏️ Edytuj</button>
            <button class="niebezpieczny" onClick={() => usun(z)}>Usuń</button>
          </div>
        </div>
      )}
      {edycja && (
        <div onClick={(e) => e.stopPropagation()}>
          <FormularzMunduru d={d} edytuj={z} zapisz={(nowe) => { ustaw(nowe); setEdycja(false); }} />
          <button onClick={() => setEdycja(false)}>Anuluj edycję</button>
        </div>
      )}
    </div>
  );
}

function FormularzMunduru({ d, zapisz, edytuj }: { d: Dane; zapisz: (z: ZamowienieMundur) => void; edytuj?: ZamowienieMundur }) {
  const [pracownik, setPracownik] = useState(edytuj?.pracownik ?? '');
  const [elementy, setElementy] = useState<string[]>(edytuj?.elementy ?? []);
  const [r, setR] = useState<RozmiaryOsoby>({ ...(edytuj?.rozmiary ?? {}) });
  const [uwagi, setUwagi] = useState(edytuj?.uwagi ?? '');
  const [dataZam, setDataZam] = useState(edytuj?.dataZamowienia ?? '');
  const ludzie = d.ludzie.filter((n) => !n.zwolniony || n.nazwa === edytuj?.pracownik).sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  const wybierz = (nazwa: string) => { setPracownik(nazwa); if (!edytuj) setR({ ...(ludzie.find((n) => n.nazwa === nazwa)?.rozmiary ?? {}) }); };
  const liczba = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));
  const ok = !!pracownik && elementy.length > 0;
  // elementy spoza listy (np. z Notion) też mają być widoczne i do odznaczenia
  const wszystkieElementy = [...ELEMENTY_MUNDURU, ...elementy.filter((x) => !ELEMENTY_MUNDURU.includes(x))];
  const brakNaLiscie = !!pracownik && !ludzie.some((n) => n.nazwa === pracownik);
  return (
    <div class="karta formularz">
      <select value={pracownik} onChange={(e) => wybierz((e.target as HTMLSelectElement).value)}>
        <option value="">– pracownik –</option>
        {brakNaLiscie && <option value={pracownik}>{pracownik}</option>}
        {ludzie.map((n) => <option value={n.nazwa}>{n.nazwa}</option>)}
      </select>
      <div class="filtry" style={{ flexWrap: 'wrap' }}>
        {wszystkieElementy.map((x) => <Chip aktywny={elementy.includes(x)} onClick={() => setElementy(elementy.includes(x) ? elementy.filter((y) => y !== x) : [...elementy, x])}>{x}</Chip>)}
      </div>
      <p class="drobny">Rozmiary{edytuj ? '' : ' (podpowiedź z karty Notion – sprawdź z pracownikiem)'}:</p>
      <div class="rzad">
        <label>Bluza <select value={r.bluza ?? ''} onChange={(e) => setR({ ...r, bluza: (e.target as HTMLSelectElement).value || undefined })}><option value="">–</option>{[...ROZMIARY_BLUZY, ...(r.bluza && !ROZMIARY_BLUZY.includes(r.bluza) ? [r.bluza] : [])].map((x) => <option>{x}</option>)}</select></label>
        <label>But <input inputMode="decimal" value={r.but ?? ''} onInput={(e) => setR({ ...r, but: liczba((e.target as HTMLInputElement).value) })} /></label>
      </div>
      <div class="rzad">
        <label>Pas cm <input inputMode="decimal" value={r.pas ?? ''} onInput={(e) => setR({ ...r, pas: liczba((e.target as HTMLInputElement).value) })} /></label>
        <label>Wzrost cm <input inputMode="decimal" value={r.wzrost ?? ''} onInput={(e) => setR({ ...r, wzrost: liczba((e.target as HTMLInputElement).value) })} /></label>
        <label>Kołnierzyk <input inputMode="decimal" value={r.kolnierzyk ?? ''} onInput={(e) => setR({ ...r, kolnierzyk: liczba((e.target as HTMLInputElement).value) })} /></label>
      </div>
      {edytuj && <label>Data zamówienia w biurze <input type="date" value={dataZam} onInput={(e) => setDataZam((e.target as HTMLInputElement).value)} /></label>}
      <input placeholder="Uwagi" value={uwagi} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} />
      <button class="glowny" disabled={!ok} onClick={() => {
        const n = ludzie.find((x) => x.nazwa === pracownik);
        const tytul = `${pracownik} - ${elementy.join(', ')}`;
        if (edytuj) {
          zapisz({
            ...edytuj, tytul, pracownik, idRof: n ? idRofNotion(n, d.cfg) ?? edytuj.idRof : edytuj.idRof, elementy, rozmiary: r,
            dataZamowienia: dataZam || undefined, uwagi: uwagi || undefined, zmienionoLokalnie: true,
            historia: [...edytuj.historia, { kiedy: new Date().toISOString(), tekst: 'Edycja zamówienia' }],
          });
          return;
        }
        zapisz({ id: noweId(), tytul, pracownik, idRof: n ? idRofNotion(n, d.cfg) : undefined, status: 'do_zamowienia', elementy, rozmiary: r, dataZgloszenia: dzis(), uwagi: uwagi || undefined, utworzono: new Date().toISOString(), historia: [] });
      }}>{edytuj ? 'Zapisz zmiany' : 'Dodaj zamówienie'}</button>
      <p class="drobny">Rozmiary zapisują się w zamówieniu. Karta pracownika w Notion się nie zmienia – przepisz je tam ręcznie, jeśli mają zostać na stałe.</p>
    </div>
  );
}

// ---------- braki rozmiarów ----------

function BrakiRozmiarow({ d, nazwaOb }: Pick<P, 'd' | 'nazwaOb'>) {
  const [obiekt, setObiekt] = useState('');
  const wszystkie = brakiRozmiarow(d.ludzie);
  const lista = wszystkie.filter((x) => !obiekt || String(idRofNotion(x.osoba, d.cfg)) === obiekt).sort((a, b) => nazwaOb(idRofNotion(a.osoba, d.cfg)).localeCompare(nazwaOb(idRofNotion(b.osoba, d.cfg)), 'pl') || a.osoba.nazwa.localeCompare(b.osoba.nazwa, 'pl'));
  const obiekty = [...new Set(wszystkie.map((x) => idRofNotion(x.osoba, d.cfg)).filter((x): x is number => x !== undefined))];
  const pelne = d.ludzie.filter((n) => !n.zwolniony).length - wszystkie.length;
  return (
    <>
      <p class="drobny">Aktywni pracownicy bez kompletu rozmiarów (bluza, but, pas, wzrost) na karcie Notion: {wszystkie.length}. Komplet: {pelne}.</p>
      <div class="formularz" style={{ margin: 0 }}>
        <select value={obiekt} onChange={(e) => setObiekt((e.target as HTMLSelectElement).value)}>
          <option value="">Obiekt: wszystkie</option>
          {obiekty.map((id) => <option value={String(id)}>{nazwaOb(id)}</option>)}
        </select>
      </div>
      {lista.map(({ osoba, braki }) => (
        <div class="karta">
          <div class="rzad miedzy" style={{ margin: 0 }}><b>{osoba.nazwa}</b><span class="drobny">{nazwaOb(idRofNotion(osoba, d.cfg), osoba.obiektGlownyNotion)}</span></div>
          <p class="drobny">Brak: <b class="czerwony">{braki.join(', ')}</b>{tekstRozmiarow(osoba.rozmiary) ? ` · jest: ${tekstRozmiarow(osoba.rozmiary)}` : ''}</p>
        </div>
      ))}
    </>
  );
}

// ---------- wnioski urlopowe ----------

function Urlopy({ d, nazwaOb, zapisz }: P) {
  const [nowa, setNowa] = useState(false);
  const lista = sortujLog(d.magazyn.logistyka.filter(czyUrlop), dzis());
  const ustaw = (p: PozycjaLog) => zapisz({ ...d.magazyn, logistyka: d.magazyn.logistyka.map((x) => (x.id === p.id ? p : x)) });
  const usun = async (p: PozycjaLog) => { if (confirm(`Usunąć pozycję: ${p.tytul}?`)) await zapisz({ ...d.magazyn, logistyka: d.magazyn.logistyka.filter((x) => x.id !== p.id) }); };
  return (
    <>
      <p class="drobny">W Notion wnioski urlopowe to pozycje bazy Obiekty Logistyka z przedmiotem „Wnioski urlopowe” (osobnej bazy „Wnioski Urlopowe” nie ma).</p>
      <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Anuluj' : '+ Wniosek urlopowy'}</button>
      {nowa && <FormularzLog d={d} urlop zapisz={async (p) => { await zapisz({ ...d.magazyn, logistyka: [...d.magazyn.logistyka, p] }); setNowa(false); }} />}
      {lista.map((p) => <KartaLog key={p.id} p={p} d={d} nazwaOb={nazwaOb} ustaw={ustaw} usun={usun} />)}
      {lista.length === 0 && <div class="karta">Brak wniosków.</div>}
    </>
  );
}

// ---------- raport ----------

const fmtCzas = (c: Czas) => (c.n ? `${c.srednio!.toLocaleString('pl-PL')} (max ${c.max})` : '–');

function Raport({ d, nazwaOb, setKomunikat }: Pick<P, 'd' | 'nazwaOb'> & { setKomunikat: (t: string) => void }) {
  const [wszystkie, setWszystkie] = useState(false);
  const r = raportMagazynu(d.magazyn, ostatnieMiesiace(dzis(), 6), dzis());
  const stare = r.otwarte.filter((o) => wszystkie || o.dniOtwarta >= 14 || o.poTerminie);
  const kopiuj = async () => {
    const m0 = r.miesiace[0];
    const t = [
      `Magazyn / logistyka – stan na ${dm(dzis())}.${dzis().slice(0, 4)}`,
      `Mundury (${nazwaOkresuKrotka(m0.okres)}): zgłoszone ${m0.mundury.zgloszone}, zamówione w biurze ${m0.mundury.zamowione}, wydane ${m0.mundury.wydane}; średni czas od zgłoszenia do wydania: ${fmtCzas(m0.mundury.czasRealizacji)} dni.`,
      `Otwarte mundury: ${r.otwarteMundury.filter((x) => x.liczba).map((x) => `${STATUS_MUNDUR[x.status]} ${x.liczba}`).join(', ') || 'brak'}.`,
      `Logistyka (${nazwaOkresuKrotka(m0.okres)}): nowe ${m0.logistyka.nowe}, zrobione ${m0.logistyka.zrobione}; po terminie teraz: ${r.poTerminie}.`,
      ...r.otwarte.filter((o) => o.dniOtwarta >= 14 || o.poTerminie).map((o) => `- ${o.opis} (${nazwaOb(o.idRof)}) – ${o.status}, od ${dm(o.odDnia)} (${o.dniOtwarta} dni)${o.poTerminie ? `, PO TERMINIE ${dm(o.termin)}` : ''}`),
    ].join('\n');
    await navigator.clipboard.writeText(t).then(() => setKomunikat('Skopiowano raport – wklej i wyślij ręcznie.'), () => prompt('Skopiuj:', t));
  };
  return (
    <>
      <div class="karta">
        <h3>Miesiąc po miesiącu</h3>
        <div class="tabela-owijka" style={{ border: 0 }}>
          <table>
            <thead><tr><th>Miesiąc</th><th class="liczba">👕 zgł.</th><th class="liczba">zam.</th><th class="liczba">wyd.</th><th class="liczba">dni do wyd.</th><th class="liczba">🚚 nowe</th><th class="liczba">zrob.</th><th class="liczba">dni</th></tr></thead>
            <tbody>
              {r.miesiace.map((m) => (
                <tr>
                  <td>{nazwaOkresuKrotka(m.okres)}</td>
                  <td class="liczba">{m.mundury.zgloszone}</td><td class="liczba">{m.mundury.zamowione}</td><td class="liczba">{m.mundury.wydane}</td><td class="liczba">{fmtCzas(m.mundury.czasRealizacji)}</td>
                  <td class="liczba">{m.logistyka.nowe}</td><td class="liczba">{m.logistyka.zrobione}</td><td class="liczba">{fmtCzas(m.logistyka.czasRealizacji)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="drobny">Daty: zgłoszenie i zamówienie w biurze z pozycji (data zamówienia ustawia się sama przy zmianie na „Zamówione w biurze”), wydanie i „zrobione” z historii zmian w aplikacji. „dni” = średnio (max) od zgłoszenia/utworzenia do wydania/zrobienia.</p>
        {(r.wydaneBezDaty > 0 || r.zrobioneBezDaty > 0) && <p class="drobny zolty">Bez daty zamknięcia (zamknięte jeszcze w Notion, nie liczone w miesiącach): mundury {r.wydaneBezDaty}, logistyka {r.zrobioneBezDaty}.</p>}
      </div>
      <div class="karta">
        <h3>Otwarte teraz</h3>
        <p class="drobny">👕 {r.otwarteMundury.filter((x) => x.liczba).map((x) => `${STATUS_MUNDUR[x.status]}: ${x.liczba}`).join(' · ') || 'brak'}</p>
        <p class="drobny">🚚 {r.otwarteLog.filter((x) => x.liczba).map((x) => `${STATUS_LOG[x.status]}: ${x.liczba}`).join(' · ') || 'brak'}{r.poTerminie ? <b class="czerwony"> · po terminie: {r.poTerminie}</b> : ''}</p>
      </div>
      <div class="karta">
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <h3>{wszystkie ? 'Wszystkie otwarte' : 'Wiszące ≥ 14 dni lub po terminie'} ({stare.length})</h3>
          <button class="przycisk maly" onClick={() => setWszystkie(!wszystkie)}>{wszystkie ? 'tylko stare' : 'wszystkie'}</button>
        </div>
        {stare.map((o) => (
          <p class={`drobny ${o.poTerminie ? 'czerwony' : ''}`}>{o.opis} · {nazwaOb(o.idRof)} · {o.status} · od {dm(o.odDnia)} (<b>{o.dniOtwarta} dni</b>){o.termin ? ` · termin ${dm(o.termin)}` : ''}</p>
        ))}
        {!stare.length && <p class="drobny ok">Nic nie wisi.</p>}
      </div>
      <button onClick={kopiuj}>Kopiuj raport (do maila / notatki)</button>
    </>
  );
}
