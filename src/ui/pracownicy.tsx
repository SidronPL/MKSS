// Pracownicy i obiekty z kart Notion (tylko odczyt) + stan kadrowy z ROF. Bez połączeń sieciowych: dane z importu JSON.
import { useEffect, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { Config, NotionObiekt, NotionPracownik, ObiektConfig } from '../core/types';
import type { ObiektStan } from '../core/analiza';
import { klucz } from '../core/text';
import { idRofNotion, kartaNotion, ludzieObiektuNotion, stanKadrowy } from '../core/notion';
import { RODZAJ_LOG, STATUS_LOG, STATUS_MUNDUR, pozycjeObiektu, tekstRozmiarow, type Magazyn } from '../core/magazyn';
import { czyOtwarta, sprawyObiektu, type Sprawa } from '../core/sprawy';
import { ETYKIETY_STATUSU, fmt } from './util';
import { FormularzObiektu, FormularzPracownika } from './edycja';
import { WyborObiektu } from './miesiacPlus';
import { AkcjeObiektu, DodajObiekt, idRofTekst } from './obiektyZarz';

function Chip({ aktywny, onClick, children }: { aktywny: boolean; onClick: () => void; children: preact.ComponentChildren }) {
  return <button class={`chip ${aktywny ? 'aktywny' : ''}`} onClick={onClick}>{children}</button>;
}

export const nazwaCfg = (o?: ObiektConfig) => (o ? o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof) : '');
const tel = (t: string) => `tel:${t.replace(/[^+\d]/g, '')}`;

interface DaneNotion {
  cfg: Config;
  ludzie: NotionPracownik[];
  obiekty: NotionObiekt[];
  magazyn: Magazyn;
  sprawy: Sprawa[];
  edycjeCfg: Record<string, unknown>; // obiekty z lokalnie zmienionymi ustawieniami
}

export function useDaneNotion(wersja: number): DaneNotion | undefined {
  const [d, setD] = useState<DaneNotion | undefined>();
  useEffect(() => {
    Promise.all([stan.wczytajConfig(), stan.wczytajNotion(), stan.wczytajNotionObiekty(), stan.wczytajMagazyn(), stan.wczytajSprawy(), stan.wczytajEdycje()])
      .then(([cfg, ludzie, obiekty, magazyn, sprawy, e]) => setD({ cfg, ludzie, obiekty, magazyn, sprawy, edycjeCfg: e.obiektyCfg }));
  }, [wersja]);
  return d;
}

// ======================= PRACOWNICY (karty Notion) =======================

type FiltrPom = '' | 'Różne obiekty' | 'Stały drugi obiekt';

export function PracownicyNotion({ ctx }: { ctx: Ctx }) {
  const d = useDaneNotion(ctx.wersja);
  const [szukaj, setSzukaj] = useState(ctx.fokusPracownik ?? '');
  const [szukane, setSzukane] = useState(ctx.fokusPracownik ?? '');
  const [limit, setLimit] = useState(40);
  useEffect(() => {
    const t = setTimeout(() => setSzukane(szukaj), 160);
    return () => clearTimeout(t);
  }, [szukaj]);
  const [obiekt, setObiekt] = useState<string>(''); // '' = wszystkie, 'brak' = bez obiektu, inaczej idRof
  const [auto, setAuto] = useState(false);
  const [pom, setPom] = useState<FiltrPom>('');
  const [zwolnieni, setZwolnieni] = useState(false);
  const [otwarty, setOtwarty] = useState<string | undefined>(ctx.fokusPracownik);
  const [pokazPesel, setPokazPesel] = useState<string | undefined>();
  const [edytowany, setEdytowany] = useState<string | undefined>(); // nazwa karty albo '+' dla nowej
  if (!d) return <div class="karta">…</div>;
  if (!d.ludzie.length) return <div class="karta"><h2>Brak kart pracowników</h2><p>Zaimportuj plik konfiguracja_start.json (Więcej → Import).</p></div>;
  const m = ctx.miesiac;
  const q = klucz(szukane);
  const idOb = (n: NotionPracownik) => idRofNotion(n, d.cfg);
  const lista = d.ludzie
    .filter((n) => zwolnieni || !n.zwolniony)
    .filter((n) => !auto || n.auto)
    .filter((n) => !pom || n.pomocnik === pom)
    .filter((n) => !obiekt || (obiekt === 'brak' ? idOb(n) === undefined : String(idOb(n)) === obiekt))
    .filter((n) => !q || (klucz(`${n.nazwa} ${n.obiektGlownyNotion} ${n.pomocnikObiekty}`).includes(q) || (/^\d{4,}$/.test(szukane.trim()) && !!n.pesel?.includes(szukane.trim()))))
    .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  const obiektyZLudzmi = [...new Set(d.ludzie.map(idOb).filter((x): x is number => x !== undefined))]
    .map((id) => d.cfg.obiekty.find((o) => o.idRof === id))
    .filter((o): o is ObiektConfig => !!o)
    .sort((a, b) => nazwaCfg(a).localeCompare(nazwaCfg(b), 'pl'));

  const panelOb = ctx.panel !== undefined ? d.cfg.obiekty.find((o) => o.idRof === ctx.panel) : undefined;
  return (
    <>
      {ctx.fokusPracownik && panelOb && <button class="wstecz" onClick={() => { ctx.otworzPracownika(undefined); ctx.ustawPanel(panelOb.idRof); }}>‹ Wróć do panelu: {nazwaCfg(panelOb)}</button>}
      <button class="glowny" onClick={() => setEdytowany(edytowany === '+' ? undefined : '+')}>{edytowany === '+' ? 'Anuluj' : '+ Dodaj pracownika'}</button>
      {edytowany === '+' && <FormularzPracownika cfg={d.cfg} ludzie={d.ludzie} magazyn={d.magazyn} anuluj={() => setEdytowany(undefined)} gotowe={(t) => { setEdytowany(undefined); ctx.setKomunikat(t); ctx.odswiez(); }} />}
      <input class="szukaj" type="search" placeholder="Szukaj: nazwisko, obiekt, PESEL" value={szukaj} onInput={(e) => setSzukaj((e.target as HTMLInputElement).value)} />
      <div class="formularz" style={{ margin: 0 }}>
        <WyborObiektu value={obiekt} onChange={setObiekt} obiekty={[...obiektyZLudzmi.map((o) => ({ id: String(o.idRof), nazwa: nazwaCfg(o) })), { id: 'brak', nazwa: 'bez obiektu głównego' }]} />
      </div>
      <div class="filtry">
        <Chip aktywny={auto} onClick={() => setAuto(!auto)}>🚗 Auto</Chip>
        <Chip aktywny={pom === 'Różne obiekty'} onClick={() => setPom(pom === 'Różne obiekty' ? '' : 'Różne obiekty')}>Pomocnik: różne</Chip>
        <Chip aktywny={pom === 'Stały drugi obiekt'} onClick={() => setPom(pom === 'Stały drugi obiekt' ? '' : 'Stały drugi obiekt')}>Pomocnik: stały 2. obiekt</Chip>
        <Chip aktywny={zwolnieni} onClick={() => setZwolnieni(!zwolnieni)}>Pokaż zwolnionych</Chip>
      </div>
      <p class="drobny">{lista.length} z {d.ludzie.length} kart Notion{m ? ` · godziny z ROF ${stan.nazwaOkresuKrotka(m.okres)}` : ' · godziny pojawią się po imporcie ROF'}</p>
      {lista.slice(0, limit).map((n) => {
        const ob = d.cfg.obiekty.find((o) => o.idRof === idOb(n));
        const os = m ? Object.values(m.analiza.osoby).find((o) => kartaNotion([n], o)) : undefined;
        const roz = otwarty === n.nazwa;
        const mundury = d.magazyn.mundury.filter((z) => z.pracownik === n.nazwa && z.status !== 'wydane');
        return (
          edytowany === n.nazwa ? <FormularzPracownika n={n} cfg={d.cfg} ludzie={d.ludzie} magazyn={d.magazyn} anuluj={() => setEdytowany(undefined)} gotowe={(t) => { setEdytowany(undefined); setOtwarty(undefined); ctx.setKomunikat(t); ctx.odswiez(); }} /> :
          <div class={`karta klik ${n.zwolniony ? 'wyszarz' : ''}`} onClick={() => setOtwarty(roz ? undefined : n.nazwa)}>
            <div class="rzad miedzy" style={{ margin: 0 }}>
              <b>{n.nazwa}{n.auto ? ' 🚗' : ''}</b>
              {os ? <span class="liczba">{fmt(os.rbg)} h</span> : n.stanowisko && <span class="etykieta">{n.stanowisko}</span>}
            </div>
            <p class="drobny">
              {ob ? nazwaCfg(ob) : n.obiektGlownyNotion || 'brak obiektu głównego'}
              {n.pomocnik ? ` · pomocnik: ${n.pomocnik}` : ''}
              {n.zwolniony ? ' · zwolniony' : ''}
              {n.edytowano ? ' · zmienione tutaj' : ''}
              {mundury.length ? ` · 👕 ${mundury.length} zam.` : ''}
            </p>
            {n.pomocnikObiekty && <p class="drobny">➕ {n.pomocnikObiekty}</p>}
            {roz && (
              <div onClick={(e) => e.stopPropagation()}>
                <p class="drobny">
                  PESEL: {n.pesel ? (pokazPesel === n.nazwa ? <b>{n.pesel}</b> : '•••••••' + n.pesel.slice(-4)) : 'brak na karcie Notion'}
                  {n.pesel && <button class="przycisk maly" style={{ marginLeft: 8 }} onClick={() => setPokazPesel(pokazPesel === n.nazwa ? undefined : n.nazwa)}>{pokazPesel === n.nazwa ? 'ukryj' : 'pokaż'}</button>}
                  {n.pesel && pokazPesel === n.nazwa && <button class="przycisk maly" style={{ marginLeft: 8 }} onClick={() => navigator.clipboard?.writeText(n.pesel!)}>kopiuj</button>}
                </p>
                {n.peselUwaga && <p class="drobny" style={{ color: 'var(--ostrz, #b45309)' }}>⚠ {n.peselUwaga}</p>}
                {os && n.pesel && os.pesel !== n.pesel && <p class="drobny" style={{ color: 'var(--ostrz, #b45309)' }}>⚠ PESEL w ROF inny niż na karcie Notion</p>}
                {n.stanowisko && <p class="drobny">Stanowisko: {n.stanowisko}</p>}
                {n.uwagi && <p class="drobny">Uwagi: {n.uwagi}</p>}
                <p class="drobny">Rozmiary: {tekstRozmiarow(n.rozmiary) || 'brak na karcie'}</p>
                {os && <p class="drobny">ROF: {os.typy.join('/') || 'brak typu'}{os.etat ? ' · etat' : ''}{os.niepelnospr ? ' · orzeczenie' : ''} · RBG {fmt(os.rbg)} h</p>}
                {mundury.map((z) => <p class="drobny">👕 {z.elementy.join(', ')} – {STATUS_MUNDUR[z.status]}</p>)}
                {n.edytowano && <p class="drobny">Zmienione w aplikacji: {n.edytowano.join(', ')}</p>}
                <div class="rzad">
                  {n.telefon && <a class="przycisk maly" href={tel(n.telefon)}>📞 {n.telefon}</a>}
                  <button class="przycisk maly" onClick={() => setEdytowany(n.nazwa)}>✏️ Edytuj</button>
                  {n.edytowano && n.kluczEdycji && <button class="przycisk maly" onClick={async () => {
                    if (!confirm(n.kluczEdycji!.startsWith('nowy:') ? `Usunąć kartę ${n.nazwa} dodaną w aplikacji?` : `Cofnąć zmiany i wrócić do danych z Notion dla ${n.nazwa}?`)) return;
                    await stan.przywrocPracownika(n.kluczEdycji!); ctx.odswiez();
                  }}>{n.kluczEdycji.startsWith('nowy:') ? 'Usuń kartę' : '↺ Wersja z Notion'}</button>}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {lista.length > limit && <button class="przycisk maly" onClick={() => setLimit(limit + 40)}>Pokaż kolejne karty ({lista.length - limit})</button>}
      {lista.length === 0 && <div class="karta">Nikt nie spełnia filtrów.</div>}
    </>
  );
}

// ======================= OBIEKTY: część wspólna karty =======================

/** Dane z Notion i z magazynu/spraw dla karty obiektu (z ROF i bez). */
export function SekcjaNotionObiektu({ d, idRof, ctx }: { d: DaneNotion; idRof: number; ctx: Ctx }) {
  const cfg = d.cfg.obiekty.find((o) => o.idRof === idRof);
  const karta = d.obiekty.find((o) => o.idRof === idRof || (cfg?.notionUrl && cfg.notionUrl.replace(/-/g, '').includes(o.id.replace(/-/g, ''))));
  const mag = pozycjeObiektu(d.magazyn, idRof);
  const sprawy = sprawyObiektu(d.sprawy, idRof).filter(czyOtwarta);
  const [edycja, setEdycja] = useState(false);
  const trasy = [...new Set(d.cfg.obiekty.map((o) => o.trasa ?? '').filter(Boolean))].sort();
  if (edycja && cfg) return <FormularzObiektu idRof={idRof} cfg={cfg} karta={karta} trasy={trasy} anuluj={() => setEdycja(false)} gotowe={(t) => { setEdycja(false); ctx.setKomunikat(t); ctx.odswiez(); }} />;
  const zmienione = !!karta?.edytowano || !!d.edycjeCfg[String(idRof)];
  return (
    <>
      <div class="karta">
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <h3>Karta obiektu{zmienione ? ' (zmienione tutaj)' : ' (Notion)'}</h3>
          {cfg && <button class="przycisk maly" onClick={() => setEdycja(true)}>✏️ Edytuj</button>}
        </div>
        {!karta && <p class="drobny">Brak karty w imporcie z Notion.</p>}
        {karta?.adres && <p>{karta.adres}</p>}
        <p class="drobny">
          Id Rof {idRof}{cfg?.idRofPolaczone?.length ? ` + połączone ${cfg.idRofPolaczone.join(', ')}` : ''}
          {cfg?.trasa || karta?.trasa ? ` · trasa ${cfg?.trasa ?? karta?.trasa}` : ''}
          {cfg?.kontroleMiesieczne ? ` · kontrola ${cfg.cykl === 'dwumiesieczny' ? 'co 2 miesiące' : 'co miesiąc'}` : ''}
          {cfg?.minGodzin ? ` · min. ${cfg.minGodzin} h/mies.` : ''}
        </p>
        {karta && (
          <>
            <p class="drobny">
              Instrukcja ochrony: <b class={karta.instrukcja.length ? '' : 'czerwony'}>{karta.instrukcja.join(', ') || 'brak statusu'}</b>
              {karta.dataInstrukcji ? ` (zatw. ${karta.dataInstrukcji})` : ''}
            </p>
            <p class="drobny">
              Teczka obiektowa: <b class={karta.teczka ? '' : 'czerwony'}>{karta.teczka ? 'aktualna' : 'NIEaktualna / brak'}</b> · dziennik szkoleń: <b class={karta.dziennikSzkolen ? '' : 'czerwony'}>{karta.dziennikSzkolen ? 'jest' : 'brak'}</b>
            </p>
            {karta.uwagi && <p class="drobny">Uwagi: {karta.uwagi}</p>}
          </>
        )}
        {karta && karta.stanKadrowy && (karta.edytowano?.includes('stanKadrowy')) && <p class="drobny">Stan kadrowy (wpisany): pracownicy {karta.stanKadrowy.pracownicy ?? '–'}, zlecenie {karta.stanKadrowy.zlecenie ?? '–'}, orzecz. etat {karta.stanKadrowy.orzeczeniEtat ?? '–'}, studenci {karta.stanKadrowy.studenci ?? '–'}, kwalifik. {karta.stanKadrowy.kwalifikowani ?? '–'}</p>}
        <div class="rzad">
          {cfg?.notionUrl && <a class="przycisk maly" href={cfg.notionUrl} target="_blank" rel="noopener">Karta w Notion</a>}
          {zmienione && <button class="przycisk maly" onClick={async () => {
            if (!confirm('Cofnąć zmiany obiektu wprowadzone w aplikacji i wrócić do danych z importu Notion?')) return;
            await stan.przywrocObiekt(idRof, karta?.kluczEdycji); ctx.odswiez();
          }}>↺ Wersja z Notion</button>}
        </div>
      </div>
      {(mag.logistyka.length > 0 || mag.mundury.length > 0 || sprawy.length > 0) && (
        <div class="karta">
          <h3>Do zrobienia na obiekcie</h3>
          {sprawy.map((s) => <p class="drobny">📌 {s.opis}{s.termin ? ` · do ${s.termin}` : ''}</p>)}
          {mag.logistyka.map((p) => <p class="drobny">{RODZAJ_LOG[p.rodzaj].ikona} {p.tytul} – {STATUS_LOG[p.status]}{p.termin ? ` · ${p.termin}` : ''}</p>)}
          {mag.mundury.map((z) => <p class="drobny">👕 {z.pracownik}: {z.elementy.join(', ')} – {STATUS_MUNDUR[z.status]}</p>)}
          <button class="przycisk maly" onClick={() => ctx.setZakladka('magazyn')}>Magazyn / logistyka ›</button>
        </div>
      )}
    </>
  );
}

// ======================= OBIEKTY bez ROF =======================

export function ObiektyNotion({ ctx }: { ctx: Ctx }) {
  const d = useDaneNotion(ctx.wersja);
  const [wybrany, setWybrany] = useState<number | undefined>();
  const [trasa, setTrasa] = useState('');
  const [dodaj, setDodaj] = useState(false);
  const [pokazNieakt, setPokazNieakt] = useState(false);
  if (!d) return <div class="karta">…</div>;
  if (!d.cfg.obiekty.length) return <div class="karta"><h2>Brak obiektów</h2><p>Zaimportuj konfiguracja_start.json (Więcej → Import).</p></div>;
  const aktywni = (id: number) => ludzieObiektuNotion(d.ludzie, d.cfg, id).filter((n) => !n.zwolniony);
  if (wybrany !== undefined) {
    const o = d.cfg.obiekty.find((x) => x.idRof === wybrany);
    if (!o) { setWybrany(undefined); return null; }
    const karta = d.obiekty.find((k) => k.idRof === wybrany);
    const ludzie = aktywni(wybrany);
    return (
      <>
        <button class="wstecz" onClick={() => setWybrany(undefined)}>‹ Obiekty</button>
        <button class="glowny" onClick={() => ctx.ustawPanel(wybrany)}>Panel obiektu: statystyki, braki, zamówienia ›</button>
        <div class="karta">
          <h2>{nazwaCfg(o)}</h2>
          {o.nazwaRof && <p class="drobny">{o.nazwaRof}</p>}
          <p class="drobny">{idRofTekst(o.idRof)} · {ETYKIETY_STATUSU[o.status ?? 'nieprzypisany']}</p>
          <AkcjeObiektu ctx={ctx} cfg={o} poUsunieciu={() => setWybrany(undefined)} />
          <p class="drobny">Stan kadrowy z ROF (etat, zlecenie, orzeczeni, godziny) pojawi się po imporcie eksportu ROF. Poniżej liczby wpisane w Notion{karta?.stanKadrowy.stanNa ? ` (stan na: ${karta.stanKadrowy.stanNa})` : ''}:</p>
          <div class="kafle">
            <div><b>{ludzie.length}</b><span>karty Notion</span></div>
            <div><b>{karta?.stanKadrowy.pracownicy ?? '–'}</b><span>ob. gł. (Notion)</span></div>
            <div><b>{karta?.stanKadrowy.zlecenie ?? '–'}</b><span>zlecenie</span></div>
            <div><b>{karta?.stanKadrowy.orzeczeniEtat ?? '–'}</b><span>orzecz. etat</span></div>
            <div><b>{karta?.stanKadrowy.studenci ?? '–'}</b><span>studenci</span></div>
            <div><b>{karta?.stanKadrowy.kwalifikowani ?? '–'}</b><span>kwalifik.</span></div>
          </div>
        </div>
        <SekcjaNotionObiektu d={d} idRof={wybrany} ctx={ctx} />
        <div class="karta">
          <h3>Przypisani – obiekt główny (Notion): {ludzie.length}</h3>
          {ludzie.map((n) => <p>{n.nazwa}{n.auto ? ' 🚗' : ''}{n.stanowisko && n.stanowisko !== 'GŁÓWNY' ? ` · ${n.stanowisko}` : ''}{n.telefon ? <> · <a href={tel(n.telefon)}>{n.telefon}</a></> : ''}</p>)}
        </div>
      </>
    );
  }
  const trasy = [...new Set(d.cfg.obiekty.map((o) => o.trasa ?? '').filter(Boolean))].sort();
  const nieakt = d.cfg.obiekty.filter((o) => o.status === 'nieaktywny').length;
  const lista = d.cfg.obiekty
    .filter((o) => (o.status === 'nieaktywny') === pokazNieakt && (!trasa || o.trasa === trasa))
    .sort((a, b) => Number(a.status === 'nieaktywny') - Number(b.status === 'nieaktywny') || (a.trasa ?? 'zz').localeCompare(b.trasa ?? 'zz', 'pl') || nazwaCfg(a).localeCompare(nazwaCfg(b), 'pl'));
  return (
    <>
      {dodaj ? <DodajObiekt ctx={ctx} trasy={trasy} istniejace={d.cfg.obiekty} gotowe={() => setDodaj(false)} /> : <button class="glowny" onClick={() => setDodaj(true)}>+ Dodaj obiekt</button>}
      <div class="filtry">
        <Chip aktywny={trasa === ''} onClick={() => setTrasa('')}>Wszystkie</Chip>
        {trasy.map((t) => <Chip aktywny={trasa === t} onClick={() => setTrasa(t)}>{t}</Chip>)}
        {nieakt > 0 && <Chip aktywny={pokazNieakt} onClick={() => setPokazNieakt(!pokazNieakt)}>Nieaktywne ({nieakt})</Chip>}
      </div>
      <p class="drobny">Obiekty z konfiguracji ({d.cfg.obiekty.length}). Godziny i stan kadrowy z ROF po imporcie eksportu.</p>
      {lista.map((o) => {
        const karta = d.obiekty.find((k) => k.idRof === o.idRof);
        const mag = pozycjeObiektu(d.magazyn, o.idRof);
        const otw = mag.logistyka.length + mag.mundury.length + sprawyObiektu(d.sprawy, o.idRof).filter(czyOtwarta).length;
        return (
          <div class={`karta klik ${o.status !== 'staly' ? 'wyszarz' : ''}`} onClick={() => setWybrany(o.idRof)}>
            <div class="rzad miedzy" style={{ margin: 0 }}>
              <b>{nazwaCfg(o)}</b>
              <span class="etykieta">{ETYKIETY_STATUSU[o.status ?? 'nieprzypisany']}</span>
            </div>
            <p class="drobny">
              {o.trasa ? `trasa ${o.trasa}` : 'bez trasy'}{o.kontroleMiesieczne ? ` · ${o.cykl === 'dwumiesieczny' ? 'co 2 mies.' : 'co miesiąc'}` : ''}
              {` · pracowników (Notion): ${aktywni(o.idRof).length}`}{otw ? ` · 📌 ${otw}` : ''}
              {karta && !karta.teczka ? ' · ⚠ teczka' : ''}{karta && !karta.instrukcja.includes('Wpisana do ewidencji z kompletem podpisów') ? ' · ⚠ instrukcja' : ''}
            </p>
          </div>
        );
      })}
    </>
  );
}

// ======================= OBIEKT z ROF: stan kadrowy =======================

export function StanKadrowyRof({ ctx, o }: { ctx: Ctx; o: ObiektStan }) {
  const m = ctx.miesiac!;
  const d = useDaneNotion(ctx.wersja);
  const [stu, setStu] = useState<{ pesele: Set<string>; zrodlo: string } | undefined | null>(null);
  useEffect(() => { stan.studenciZaOkres(m.okres).then((x) => setStu(x)); }, [m.okres, ctx.wersja]);
  const karta = d?.obiekty.find((k) => k.idRof === o.idRof);
  const s = stanKadrowy(m.analiza, o.idRof, stu?.pesele, karta);
  const rozb = m.analiza.alerty.filter((a) => a.kod.startsWith('NOTION_') && (a.idRof === o.idRof || (a.pesel && o.osobyWszystkie.includes(a.pesel))));
  const zNotion = d ? ludzieObiektuNotion(d.ludzie, d.cfg, o.idRof, m.analiza).filter((n) => !n.zwolniony) : [];
  const brakWRof = zNotion.filter((n) => !o.osobyGlowne.some((p) => kartaNotion([n], m.analiza.osoby[p])));
  return (
    <>
      <div class="karta">
        <h3>Stan kadrowy – obiekt główny (ROF {stan.nazwaOkresuKrotka(m.okres)})</h3>
        <div class="kafle">
          <div><b>{s.lacznie}</b><span>łącznie</span></div>
          <div><b>{s.etat}</b><span>etat</span></div>
          <div><b>{s.zlecenie}</b><span>zlecenie</span></div>
          <div><b>{s.orzeczeniEtat}</b><span>orzecz. z etatem</span></div>
          <div><b>{s.studenci ?? '–'}</b><span>studenci</span></div>
          <div><b>{s.kwalifikowani ?? '–'}</b><span>kwalifik.</span></div>
        </div>
        <p class="drobny">Godziny: obiekt razem {fmt(s.godzinyObiektu)} h (G i D) · osoby z ob. gł. tutaj {fmt(s.godzinyGlownych)} h.</p>
        <p class="drobny">
          Źródła: łącznie, etat, zlecenie, orzeczeni – ROF (Ob. gł. = G). Studenci – {stu ? stu.zrodlo : 'brak wykazu STU-IZP za ten miesiąc'}. Kwalifikowani – {s.kwalifikowani !== undefined ? 'liczba wpisana w Notion' : 'brak danych (pole w Notion puste, ROF tego nie zawiera)'}.
        </p>
      </div>
      {(rozb.length > 0 || brakWRof.length > 0) && (
        <div class="karta ostrzezenie">
          <h3>Rozbieżności ROF – Notion ({rozb.length + brakWRof.length})</h3>
          {rozb.map((a) => <p class="drobny">⚠ {a.opis}</p>)}
          {brakWRof.map((n) => <p class="drobny">⚠ {n.nazwa}: w Notion obiekt główny tutaj, w ROF {stan.nazwaOkresuKrotka(m.okres)} nie ma tu Ob. gł. = G.</p>)}
          <p class="drobny">Aplikacja niczego nie poprawia automatycznie. Rozstrzygnięcia: zakładka Alerty.</p>
        </div>
      )}
      {d && <SekcjaNotionObiektu d={d} idRof={o.idRof} ctx={ctx} />}
    </>
  );
}
