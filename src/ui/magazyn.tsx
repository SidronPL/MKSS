// Zakładka „Magazyn”: kolejka logistyczna na obiekty, zamówienia mundurowe, braki rozmiarów, wnioski urlopowe.
// Wszystko lokalnie. Teksty do biura tylko do skopiowania – wysyłka zawsze ręczna.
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

type Widok = 'kolejka' | 'mundury' | 'rozmiary' | 'urlopy';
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
      </div>
      {widok === 'kolejka' && <Kolejka d={d} nazwaOb={nazwaOb} zapisz={zapisz} kopiuj={kopiuj} />}
      {widok === 'mundury' && <Mundury d={d} nazwaOb={nazwaOb} zapisz={zapisz} kopiuj={kopiuj} />}
      {widok === 'rozmiary' && <BrakiRozmiarow d={d} nazwaOb={nazwaOb} />}
      {widok === 'urlopy' && <Urlopy d={d} nazwaOb={nazwaOb} zapisz={zapisz} />}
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
      {lista.map((p) => <KartaLog p={p} d={d} nazwaOb={nazwaOb} ustaw={ustaw} />)}
      {lista.length === 0 && <div class="karta">Brak pozycji.</div>}
    </>
  );
}

function KartaLog({ p, d, nazwaOb, ustaw }: { p: PozycjaLog; d: Dane; nazwaOb: P['nazwaOb']; ustaw: (p: PozycjaLog) => void }) {
  const [otw, setOtw] = useState(false);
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
        </div>
      )}
    </div>
  );
}

function FormularzLog({ d, zapisz, urlop }: { d: Dane; zapisz: (p: PozycjaLog) => void; urlop?: boolean }) {
  const [rodzaj, setRodzaj] = useState<RodzajLog>(urlop ? 'odebrac' : 'zamowic');
  const [idRof, setIdRof] = useState('');
  const [przedmioty, setPrzedmioty] = useState<string[]>(urlop ? [URLOP] : []);
  const [ilosc, setIlosc] = useState('');
  const [termin, setTermin] = useState('');
  const [pilne, setPilne] = useState(false);
  const [pracownik, setPracownik] = useState('');
  const [uwagi, setUwagi] = useState('');
  const [od, setOd] = useState('');
  const [doD, setDoD] = useState('');
  const obiekty = [...d.cfg.obiekty].sort((a, b) => nazwaCfg(a).localeCompare(nazwaCfg(b), 'pl'));
  const ludzie = d.ludzie.filter((n) => !n.zwolniony && (!idRof || String(idRofNotion(n, d.cfg)) === idRof));
  const przelacz = (x: string) => setPrzedmioty(przedmioty.includes(x) ? przedmioty.filter((y) => y !== x) : [...przedmioty, x]);
  const ok = !!idRof && przedmioty.length > 0;
  const dodaj = () => {
    const ob = d.cfg.obiekty.find((o) => String(o.idRof) === idRof);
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
      {!urlop && (
        <div class="filtry" style={{ flexWrap: 'wrap' }}>
          {PRZEDMIOTY.filter((x) => x !== URLOP).map((x) => <Chip aktywny={przedmioty.includes(x)} onClick={() => przelacz(x)}>{x}</Chip>)}
        </div>
      )}
      <select value={pracownik} onChange={(e) => setPracownik((e.target as HTMLSelectElement).value)}>
        <option value="">– pracownik (opcjonalnie) –</option>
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
      <button class="glowny" disabled={!ok} onClick={dodaj}>Dodaj</button>
      {!ok && <p class="drobny">Wybierz obiekt{urlop ? '' : ' i co najmniej jeden przedmiot'}.</p>}
    </div>
  );
}

// ---------- mundury ----------

function Mundury({ d, nazwaOb, zapisz, kopiuj }: P) {
  const [wszystkie, setWszystkie] = useState(false);
  const [nowa, setNowa] = useState(false);
  const lista = d.magazyn.mundury
    .filter((z) => wszystkie || czyOtwartyMundur(z))
    .sort((a, b) => KOLEJNOSC_MUNDUR.indexOf(a.status) - KOLEJNOSC_MUNDUR.indexOf(b.status) || a.pracownik.localeCompare(b.pracownik, 'pl'));
  const ustaw = (z: ZamowienieMundur) => zapisz({ ...d.magazyn, mundury: d.magazyn.mundury.map((x) => (x.id === z.id ? z : x)) });
  const licz = KOLEJNOSC_MUNDUR.map((s) => [s, d.magazyn.mundury.filter((z) => z.status === s).length] as const).filter(([, n]) => n);
  return (
    <>
      <div class="rzad">
        <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Anuluj' : '+ Zamówienie mundurowe'}</button>
        <button onClick={kopiuj}>Kopiuj zamówienie do biura</button>
      </div>
      {nowa && <FormularzMunduru d={d} zapisz={async (z) => { await zapisz({ ...d.magazyn, mundury: [...d.magazyn.mundury, z] }); setNowa(false); }} />}
      <p class="drobny">{licz.map(([s, n]) => `${STATUS_MUNDUR[s]}: ${n}`).join(' · ')}</p>
      <div class="filtry"><Chip aktywny={wszystkie} onClick={() => setWszystkie(!wszystkie)}>Pokaż wydane</Chip></div>
      {lista.map((z) => {
        const nast = KOLEJNOSC_MUNDUR[KOLEJNOSC_MUNDUR.indexOf(z.status) + 1];
        return (
          <div class={`karta ${!czyOtwartyMundur(z) ? 'wyszarz' : ''}`}>
            <div class="rzad miedzy" style={{ margin: 0 }}>
              <b>👕 {z.pracownik}</b>
              <span class="etykieta">{STATUS_MUNDUR[z.status]}</span>
            </div>
            <p>{z.elementy.join(', ')}</p>
            <p class="drobny">{nazwaOb(z.idRof)} · {tekstRozmiarow(z.rozmiary) || 'brak rozmiarów!'}{z.dataZamowienia ? ` · zam. ${dm(z.dataZamowienia)}` : ''}</p>
            {z.uwagi && <details><summary class="drobny">Uwagi</summary><p class="drobny">{z.uwagi}</p></details>}
            <div class="rzad">
              {nast && <button class="przycisk maly" onClick={() => ustaw(zmienStatusMundur(z, nast))}>→ {STATUS_MUNDUR[nast]}</button>}
              {z.status === 'wydane' && <button class="przycisk maly" onClick={() => ustaw(zmienStatusMundur(z, 'do_zamowienia'))}>Otwórz ponownie</button>}
            </div>
          </div>
        );
      })}
      {lista.length === 0 && <div class="karta">Brak otwartych zamówień mundurowych.</div>}
    </>
  );
}

function FormularzMunduru({ d, zapisz }: { d: Dane; zapisz: (z: ZamowienieMundur) => void }) {
  const [pracownik, setPracownik] = useState('');
  const [elementy, setElementy] = useState<string[]>([]);
  const [r, setR] = useState<RozmiaryOsoby>({});
  const [uwagi, setUwagi] = useState('');
  const ludzie = d.ludzie.filter((n) => !n.zwolniony).sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  const wybierz = (nazwa: string) => { setPracownik(nazwa); setR({ ...(ludzie.find((n) => n.nazwa === nazwa)?.rozmiary ?? {}) }); };
  const liczba = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));
  const ok = !!pracownik && elementy.length > 0;
  return (
    <div class="karta formularz">
      <select value={pracownik} onChange={(e) => wybierz((e.target as HTMLSelectElement).value)}>
        <option value="">– pracownik –</option>
        {ludzie.map((n) => <option value={n.nazwa}>{n.nazwa}</option>)}
      </select>
      <div class="filtry" style={{ flexWrap: 'wrap' }}>
        {ELEMENTY_MUNDURU.map((x) => <Chip aktywny={elementy.includes(x)} onClick={() => setElementy(elementy.includes(x) ? elementy.filter((y) => y !== x) : [...elementy, x])}>{x}</Chip>)}
      </div>
      <p class="drobny">Rozmiary (podpowiedź z karty Notion – sprawdź z pracownikiem):</p>
      <div class="rzad">
        <label>Bluza <select value={r.bluza ?? ''} onChange={(e) => setR({ ...r, bluza: (e.target as HTMLSelectElement).value || undefined })}><option value="">–</option>{ROZMIARY_BLUZY.map((x) => <option>{x}</option>)}</select></label>
        <label>But <input inputMode="decimal" value={r.but ?? ''} onInput={(e) => setR({ ...r, but: liczba((e.target as HTMLInputElement).value) })} /></label>
      </div>
      <div class="rzad">
        <label>Pas cm <input inputMode="decimal" value={r.pas ?? ''} onInput={(e) => setR({ ...r, pas: liczba((e.target as HTMLInputElement).value) })} /></label>
        <label>Wzrost cm <input inputMode="decimal" value={r.wzrost ?? ''} onInput={(e) => setR({ ...r, wzrost: liczba((e.target as HTMLInputElement).value) })} /></label>
        <label>Kołnierzyk <input inputMode="decimal" value={r.kolnierzyk ?? ''} onInput={(e) => setR({ ...r, kolnierzyk: liczba((e.target as HTMLInputElement).value) })} /></label>
      </div>
      <input placeholder="Uwagi" value={uwagi} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} />
      <button class="glowny" disabled={!ok} onClick={() => {
        const n = ludzie.find((x) => x.nazwa === pracownik);
        zapisz({ id: noweId(), tytul: `${pracownik} - ${elementy.join(', ')}`, pracownik, idRof: n ? idRofNotion(n, d.cfg) : undefined, status: 'do_zamowienia', elementy, rozmiary: r, dataZgloszenia: dzis(), uwagi: uwagi || undefined, utworzono: new Date().toISOString(), historia: [] });
      }}>Dodaj zamówienie</button>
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
  return (
    <>
      <p class="drobny">W Notion wnioski urlopowe to pozycje bazy Obiekty Logistyka z przedmiotem „Wnioski urlopowe” (osobnej bazy „Wnioski Urlopowe” nie ma).</p>
      <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Anuluj' : '+ Wniosek urlopowy'}</button>
      {nowa && <FormularzLog d={d} urlop zapisz={async (p) => { await zapisz({ ...d.magazyn, logistyka: [...d.magazyn.logistyka, p] }); setNowa(false); }} />}
      {lista.map((p) => <KartaLog p={p} d={d} nazwaOb={nazwaOb} ustaw={ustaw} />)}
      {lista.length === 0 && <div class="karta">Brak wniosków.</div>}
    </>
  );
}
