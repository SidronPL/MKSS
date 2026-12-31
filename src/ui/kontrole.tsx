// Zakładka „Kontrole”: licznik norm, checklista obiektów, decyzje, plan tygodnia, czas na obiektach.
import { useEffect, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { MiesiacKontroli } from '../store/stan';
import { ImportPliku } from './widoki';
import { XLSX_MIME, zapiszPlik } from './util';
import { eksportujKontrole, eksportujStatystyki, nazwaPlikuKontroli, nazwaPlikuStatystyk } from '../core/eksportKontroli';
import { MIARY, formatMiary, historiaObiektu, porownaj, statystykaMiesiaca, type KatStat, type StatMiesiaca } from '../core/statystyki';
import {
  NORMA, NORMY_WEEKEND, POZYCJE, etykietaTrasy, kluczAliasu, planTygodnia, poczatekTygodnia, tekstZestawienia, tekstLicznika, tekstPlanu,
  type AlertKontroli, type Konwoj, type NormaId, type ObiektKontroli, type PozycjaMies, type StanNormy, type WpisReczny,
} from '../core/kontrole';
import type { Config, KategoriaObiektu } from '../core/types';
import { DK } from '../core/etykiety';
import { RODZAJE, RODZAJE_ALERTOWE, RODZAJ, STATUS, czyOtwarta, czyPoTerminie, dodajNotatke, sortujSprawy, sprawyObiektu, tekstSpraw, zmienStatus, type RodzajSprawy, type Sprawa } from '../core/sprawy';
import { GdzieJechac, Nieobecnosci } from './gdzie';
import { PanelObiektu } from './panelObiektu';
import { mozliweDuble } from '../core/powiazania';
import { TYP_NIEOBECNOSCI, nieobecnoscDnia } from '../core/nieobecnosci';
import { RODZAJ_LOG, STATUS_LOG, STATUS_MUNDUR, czyOtwartaLog, czyOtwartyMundur, pozycjeObiektu, pustyMagazyn, type Magazyn as MagazynDane } from '../core/magazyn';
import { NAZWA_KALENDARZA, NAZWA_SKROTU, daneSkrotu, nazwaPlikuIcs, plikIcs, urlSkrotu, wydarzeniaPlanu } from '../core/kalendarz';

type Widok = 'gdzie' | 'nieobecnosci' | 'normy' | 'obiekty' | 'sprawy' | 'wyjasnij' | 'plan' | 'czas' | 'statystyki' | 'historia';

function dzisiaj(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

async function kopiuj(tekst: string, ctx: Ctx) {
  try {
    await navigator.clipboard.writeText(tekst);
    ctx.setKomunikat('Skopiowano do schowka.');
  } catch {
    const t = document.createElement('textarea');
    t.value = tekst;
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    ctx.setKomunikat(ok ? 'Skopiowano do schowka.' : 'Nie udało się skopiować – użyj „Udostępnij”.');
  }
}

async function udostepnij(tekst: string, tytul: string, ctx: Ctx) {
  // arkusz udostępniania iOS: użytkownik sam wybiera aplikację i sam wysyła
  if (navigator.share) {
    try { await navigator.share({ title: tytul, text: tekst }); } catch { /* anulowano */ }
  } else kopiuj(tekst, ctx);
}

export function Kontrole(ctx: Ctx) {
  const [okres, setOkres] = useState(stan.biezacyOkres());
  const [okresy, setOkresy] = useState<string[]>([]);
  const [m, setM] = useState<MiesiacKontroli | undefined>();
  const [widok, setWidok] = useState<Widok>('gdzie');
  const [wersja, setWersja] = useState(0);
  const [sprawy, setSprawy] = useState<Sprawa[]>([]);
  const [mag, setMag] = useState<MagazynDane>(pustyMagazyn());
  const odswiez = () => setWersja((v) => v + 1);

  useEffect(() => {
    stan.okresyKontroli().then((o) => {
      const b = stan.biezacyOkres();
      setOkresy([...new Set([...o, b, stan.okresPoprzedni(b)])].sort().reverse());
    });
    stan.wczytajSprawy().then(setSprawy);
    stan.wczytajMagazyn().then(setMag);
    stan.przeliczKontroleMiesiaca(okres).then(setM).catch((e) => ctx.setKomunikat(String(e?.message ?? e)));
  }, [okres, wersja, ctx.wersja]);

  if (!m) return <div class="karta">…</div>;
  const w = m.wynik;
  const doWyjasnienia = w.alerty.filter((a) => !a.decyzja && a.poziom !== 'info').length;
  const ostatni = new Date(+okres.slice(0, 4), +okres.slice(5, 7), 0);
  const dniDoKonca = okres === stan.biezacyOkres() ? ostatni.getDate() - new Date().getDate() + 1 : undefined;
  const otwarteSprawy = sprawy.filter(czyOtwarta).length;
  const poTerminie = sprawy.filter((x) => czyPoTerminie(x, dzisiaj())).length;
  const sp: SprawyCtx = { lista: sprawy, nazwa: nazwaSprawyFn(m.config), odswiez, mag };

  return (
    <>
      <div class="karta">
        <div class="rzad miedzy">
          <h2>Kontrole</h2>
          <div class="rzad" style={{ margin: 0, flexWrap: 'nowrap' }}>
            <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Poprzedni miesiąc" onClick={() => setOkres(stan.okresPoprzedni(okres))}>‹</button>
            <select value={okres} onChange={(e) => setOkres((e.target as HTMLSelectElement).value)} aria-label="Miesiąc kontroli">
              {[...new Set([...okresy, okres])].sort().reverse().map((o) => <option value={o}>{stan.nazwaOkresuKrotka(o)}</option>)}
            </select>
            <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Następny miesiąc" disabled={okres >= stan.okresNastepny(stan.biezacyOkres())} onClick={() => setOkres(stan.okresNastepny(okres))}>›</button>
          </div>
        </div>
        {okres !== stan.biezacyOkres() && (
          <p class={okres < stan.biezacyOkres() ? 'drobny' : 'zolty'}>
            {okres < stan.biezacyOkres() ? 'Miesiąc zamknięty – podgląd i korekty.' : 'Przyszły miesiąc – planowanie.'}{' '}
            <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => setOkres(stan.biezacyOkres())}>Wróć do bieżącego</button>
          </p>
        )}
        <div class="kafle">
          <div class={`klik ${w.podsumowanie.normyWykonane < w.podsumowanie.normyCel || !w.warunekWeekendu.spelniony ? 'zolty' : ''}`} onClick={() => setWidok('normy')}><b>{w.podsumowanie.normyWykonane}/{w.podsumowanie.normyCel}</b><span>normy{m.cele.korekta ? ` (baza ${m.cele.bazaSuma})` : ''}{!w.warunekWeekendu.spelniony ? ' · brak weekendu' : ''}</span></div>
          <div class={`klik ${w.podsumowanie.pozycjeBrak ? 'zolty' : ''}`} onClick={() => { ctx.ustawPanel(undefined); setWidok('obiekty'); }}><b>{w.podsumowanie.pozycjeBrak}</b><span>braki obiektów ›</span></div>
          <div class={`klik ${doWyjasnienia ? 'czerwony' : ''}`} onClick={() => ctx.setZakladka('wyjasnij')}><b>{doWyjasnienia}</b><span>do wyjaśnienia ›</span></div>
          {dniDoKonca !== undefined && <div><b>{dniDoKonca}</b><span>dni do końca</span></div>}
          {m.obecnosc.wolne > 0 && <div class="klik" onClick={() => setWidok('nieobecnosci')}><b>{m.obecnosc.wolne}</b><span>moje dni wolne</span></div>}
          {poTerminie > 0 && <div class="czerwony klik" onClick={() => setWidok('sprawy')}><b>{poTerminie}</b><span>sprawy po terminie</span></div>}
        </div>
        <p class="drobny">
          ERPS: {m.dane.importy.length ? m.dane.importy.map((i) => `${i.plik} (${new Date(i.zaimportowano).toLocaleDateString('pl-PL')})`).join(', ') : 'brak importu w tym miesiącu'} · ręcznych wpisów: {m.dane.reczne.length}
        </p>
      </div>
      <div class="filtry">
        {([['gdzie', '🧭 Gdzie jechać'], ['normy', 'Normy'], ['obiekty', 'Obiekty'], ['sprawy', `Sprawy${otwarteSprawy ? ` (${otwarteSprawy})` : ''}`], ['wyjasnij', `Do wyjaśnienia${doWyjasnienia ? ` (${doWyjasnienia})` : ''}`], ['plan', 'Plan tygodnia'], ['nieobecnosci', `🏖 Nieobecności${m.obecnosc.wolne ? ` (${m.obecnosc.wolne})` : ''}`], ['czas', 'Czas'], ['statystyki', 'Statystyki'], ['historia', 'Historia']] as [Widok, string][]).map(([id, e]) => (
          <button class={`chip ${widok === id && ctx.panel === undefined ? 'aktywny' : ''}`} onClick={() => { if (ctx.panel !== undefined) ctx.ustawPanel(undefined); setWidok(id); }}>{e}</button>
        ))}
      </div>
      {ctx.panel !== undefined && <PanelObiektu ctx={ctx} m={m} sp={sp} idRof={ctx.panel} okresy={okresy} />}
      {ctx.panel === undefined && <>
      {widok === 'gdzie' && <GdzieJechac m={m} sprawy={sprawy} mag={mag} otworzNieobecnosci={() => setWidok('nieobecnosci')} otworzPanel={ctx.ustawPanel} odswiez={sp.odswiez} komunikat={ctx.setKomunikat} />}
      {widok === 'nieobecnosci' && <Nieobecnosci ctx={ctx} m={m} odswiez={odswiez} />}
      {widok === 'normy' && <Normy ctx={ctx} m={m} odswiez={odswiez} otworzNieobecnosci={() => setWidok('nieobecnosci')} />}
      {widok === 'obiekty' && <Obiekty ctx={ctx} m={m} odswiez={odswiez} sp={sp} />}
      {widok === 'sprawy' && <Sprawy ctx={ctx} cfg={m.config} sp={sp} />}
      {widok === 'wyjasnij' && <Wyjasnij ctx={ctx} m={m} odswiez={odswiez} />}
      {widok === 'plan' && <Plan ctx={ctx} m={m} sp={sp} mag={mag} />}
      {widok === 'czas' && <Czas m={m} />}
      {widok === 'statystyki' && <Statystyki okres={okres} okresy={okresy} wersja={wersja} />}
      {widok === 'historia' && <Historia okresy={okresy} wersja={wersja} wybierz={(o) => { setOkres(o); setWidok('normy'); }} />}
      </>}
      <div class="karta">
        <p class="drobny">Raport ERPS (.xlsx) z maila: Udostępnij → Zapisz w Plikach → tutaj. Kolejne raporty z tego samego miesiąca są scalane bez duplikatów.</p>
        <ImportPliku ctx={{ ...ctx, odswiez: () => { ctx.odswiez(); odswiez(); } }} etykieta="Importuj raport ERPS" akceptuj=".xlsx,.xls,.json" />
      </div>
    </>
  );
}

// ======================= NORMY =======================

function Normy({ ctx, m, odswiez, otworzNieobecnosci }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void; otworzNieobecnosci: () => void }) {
  const [otwarta, setOtwarta] = useState<NormaId | ''>('');
  const [formularz, setFormularz] = useState<NormaId | ''>('');
  const usun = async (id: string) => {
    if (!confirm('Usunąć ręczny wpis?')) return;
    await stan.zapiszKontrole({ ...m.dane, reczne: m.dane.reczne.filter((r) => r.id !== id) });
    odswiez();
  };
  return (
    <>
      {(m.cele.korekta || m.celeObiektow.naObiekt > 0) && (
        <div class="karta ostrzezenie">
          <b>Cele po odliczeniu nieobecności: {m.wynik.podsumowanie.normyCel} z {m.cele.bazaSuma}</b>
          <p class="drobny">Urlop + L4: {m.obecnosc.absencja} dni roboczych → odpada {m.obecnosc.cwiartki}/4 (współczynnik {m.obecnosc.wsp.toLocaleString('pl-PL')}).{m.cele.doWyboru ? ` Wskaż jeszcze ${m.cele.doWyboru} ${m.cele.doWyboru === 1 ? 'kontrolę' : 'kontrole'} do odpuszczenia.` : ''}{m.celeObiektow.naObiekt ? ` Obiekty: na każdym możesz odpuścić ${m.celeObiektow.naObiekt} ${m.celeObiektow.naObiekt === 1 ? 'kontrolę' : 'kontrole'} (odliczane automatycznie).` : ''}</p>
          <button class="przycisk maly" onClick={otworzNieobecnosci}>Szczegóły i wybór</button>
        </div>
      )}
      <div class={`karta ${m.wynik.warunekWeekendu.spelniony ? '' : 'ostrzezenie'}`}>
        <div class="norma">
          <div>
            <h3>Weekend lub święto</h3>
            <p class="drobny">{m.wynik.warunekWeekendu.tekst}</p>
            {!m.wynik.warunekWeekendu.spelniony && m.wynik.warunekWeekendu.czteryWykonane && <p class="zolty">Wszystkie cztery normy są wykonane, ale żadna w weekend lub święto – miesiąc nie jest jeszcze kompletny.</p>}
            <p class="drobny">Dotyczy popołudniówki własnej, popołudniówki u drugiego kierownika, nocki własnej i nocki u drugiego kierownika. To warunek, nie osobna norma. Liczy się doba 7:00–7:00.</p>
          </div>
          <b class={m.wynik.warunekWeekendu.spelniony ? 'ok' : 'zolty'}>{m.wynik.warunekWeekendu.spelniony ? '✓' : 'brak'}</b>
        </div>
        <label>Plan weekendu (opcjonalnie, tylko podpowiedź planu)
          <select value={m.dane.planWeekend ?? ''} onChange={async (e) => {
            const v = (e.target as HTMLSelectElement).value as NormaId | '';
            await stan.zapiszKontrole({ ...m.dane, planWeekend: v || undefined });
            odswiez();
          }}>
            <option value="">bez wskazania</option>
            {NORMY_WEEKEND.map((id) => <option value={id}>{NORMA[id].nazwa}</option>)}
          </select>
        </label>
      </div>
      {m.wynik.normy.map((n: StanNormy, i) => (<>
        {n.celBazowy === 0 && (i === 0 || m.wynik.normy[i - 1].celBazowy > 0) && <h3 class="sekcja">Pozostałe wpisy rejestru (poza normą)</h3>}
        <div class="karta klik" onClick={() => setOtwarta(otwarta === n.norma.id ? '' : n.norma.id)}>
          <div class="norma">
            <div>
              <h3>{n.norma.nazwa}</h3>
              <p class="drobny">{n.norma.opis}{NORMY_WEEKEND.includes(n.norma.id) ? ' · jedna z czterech musi być w weekend lub święto' : ''}{n.pozycje.some((p) => p.status === 'do_decyzji') ? ` · do decyzji: ${n.pozycje.filter((p) => p.status === 'do_decyzji').length}` : ''}</p>
            </div>
            {n.cel === 0 && n.celBazowy > 0 ? <b class="ok">{n.wykonano} <small class="drobny">(odpuszczona – urlop / L4)</small></b> : n.cel > 0 ? <b class={n.brakuje ? 'zolty' : 'ok'}>{n.wykonano}/{n.cel}{n.cel !== n.celBazowy ? <small class="drobny"> (baza {n.celBazowy})</small> : ''}</b> : <b>{n.pozycje.length}</b>}
          </div>
          {n.cel > 0 && <div class={`pasek ${n.brakuje ? 'brak' : ''}`}><i style={{ width: `${Math.min(100, (100 * n.wykonano) / n.cel)}%` }} /></div>}
          {otwarta === n.norma.id && (
            <div onClick={(e) => e.stopPropagation()}>
              {n.pozycje.length === 0 && <p class="drobny">Brak wpisów.</p>}
              {n.pozycje.map((z) => (
                <div class={`wpis ${z.status}`}>
                  <div>
                    <div>{dm(z.data)} {z.od ? `${z.od}${z.do ? `–${z.do}` : ''}` : ''} · {z.obiekt}</div>
                    {z.powod && <div class="drobny">{z.status === 'do_decyzji' ? '⚠ ' : ''}{z.powod}</div>}
                  </div>
                  <div class="rzad" style={{ margin: 0, flexWrap: 'nowrap' }}>
                    <span class="zr">{z.zrodlo === 'erps' ? 'ERPS' : z.rowniezErps ? 'ręcznie = ERPS' : 'ręcznie'}</span>
                    {z.wpisId && <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => usun(z.wpisId!)}>✕</button>}
                  </div>
                </div>
              ))}
              {n.norma.jednostka === 'dzien' && <p class="drobny">Liczone dni (kilka obiektów tego samego wieczoru/nocy = 1).</p>}
              {formularz === n.norma.id ? (
                <OznaczNorme ctx={ctx} m={m} norma={n.norma.id} gotowe={() => { setFormularz(''); odswiez(); }} />
              ) : (
                <button class="glowny" style={{ marginTop: 8 }} onClick={() => setFormularz(n.norma.id)}>+ Oznacz kontrolę</button>
              )}
            </div>
          )}
        </div>
      </>))}
      <DodatkiNorm ctx={ctx} m={m} odswiez={odswiez} />
      <div class="rzad">
        <button onClick={() => kopiuj(tekstLicznika(m.wynik), ctx)}>Kopiuj licznik</button>
        <button onClick={() => setOtwarta('')}>Zwiń</button>
      </div>
    </>
  );
}

function DodatkiNorm({ ctx, m, odswiez }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void }) {
  const [rofForm, setRofForm] = useState<'do15' | 'koniec' | ''>('');
  const [rofData, setRofData] = useState(dzisiaj().startsWith(m.okres) ? dzisiaj() : `${m.okres}-01`);
  const [rofUwagi, setRofUwagi] = useState('');
  const [konForm, setKonForm] = useState(false);
  const [kData, setKData] = useState(dzisiaj());
  const [kCzas, setKCzas] = useState('60');
  const [kUwagi, setKUwagi] = useState('');
  const zapiszRof = async (id: 'do15' | 'koniec') => {
    if (!rofData) return ctx.setKomunikat('Podaj datę potwierdzenia.');
    const pole = id === 'do15' ? 'do15' : 'koniec';
    await stan.zapiszKontrole({ ...m.dane, rof: { ...m.dane.rof, [pole]: { data: rofData, uwagi: rofUwagi.trim() || undefined, utworzono: new Date().toISOString() } } });
    setRofForm('');
    setRofUwagi('');
    ctx.setKomunikat('Zapisano potwierdzenie ROF.');
    odswiez();
  };
  const cofnijRof = async (id: 'do15' | 'koniec') => {
    const rof = { ...m.dane.rof };
    delete rof[id === 'do15' ? 'do15' : 'koniec'];
    await stan.zapiszKontrole({ ...m.dane, rof });
    odswiez();
  };
  const dodajKonwoj = async () => {
    const czas = Number(kCzas);
    if (!kData || !Number.isFinite(czas) || czas <= 0) return ctx.setKomunikat('Podaj datę i czas trwania w minutach.');
    const w: Konwoj = { id: crypto.randomUUID(), data: kData, czasMin: Math.round(czas), uwagi: kUwagi.trim(), utworzono: new Date().toISOString() };
    await stan.zapiszKonwoje([...m.konwoje, w]);
    setKonForm(false);
    setKUwagi('');
    ctx.setKomunikat('Zapisano konwój do odrobienia.');
    odswiez();
  };
  const odrob = async (id: string) => {
    const d = dzisiaj();
    await stan.zapiszKonwoje(m.konwoje.map((k) => (k.id === id ? { ...k, odrobiono: d } : k)));
    odswiez();
  };
  const cofnijKon = async (id: string) => {
    await stan.zapiszKonwoje(m.konwoje.map((k) => (k.id === id ? { ...k, odrobiono: undefined } : k)));
    odswiez();
  };
  return (
    <>
      <h3 class="sekcja">ROF – poza licznikiem kontroli</h3>
      {m.wynik.rof.map((r) => (
        <div class={`karta ${r.poTerminie ? 'ostrzezenie' : ''}`}>
          <div class="norma">
            <div>
              <h3>{r.nazwa}</h3>
              <p class="drobny">Termin: {dm(r.termin)}{r.poTerminie ? ' · ' : ''}{r.poTerminie ? <span class="czerwony">po terminie</span> : ''}{r.zrobione && r.data ? ` · potwierdzono ${dm(r.data)}` : ''}</p>
              {r.uwagi && <p class="drobny">{r.uwagi}</p>}
            </div>
            <b class={r.zrobione ? 'ok' : r.poTerminie ? 'czerwony' : 'zolty'}>{r.zrobione ? '✓' : r.poTerminie ? 'po terminie' : 'brak'}</b>
          </div>
          {rofForm === r.id ? (
            <div class="formularz">
              <label>Data potwierdzenia<input type="date" value={rofData} onInput={(e) => setRofData((e.target as HTMLInputElement).value)} /></label>
              <label>Uwagi<input value={rofUwagi} onInput={(e) => setRofUwagi((e.target as HTMLInputElement).value)} /></label>
              <div class="rzad">
                <button class="glowny" onClick={() => zapiszRof(r.id)}>Zapisz</button>
                <button onClick={() => setRofForm('')}>Anuluj</button>
              </div>
            </div>
          ) : (
            <div class="rzad">
              {!r.zrobione && <button class="glowny" onClick={() => { setRofForm(r.id); setRofData(dzisiaj().startsWith(m.okres) ? dzisiaj() : `${m.okres}-15`); }}>Potwierdź</button>}
              {r.zrobione && <button onClick={() => cofnijRof(r.id)}>Cofnij potwierdzenie</button>}
            </div>
          )}
        </div>
      ))}

      <h3 class="sekcja">Konwoje do odrobienia</h3>
      <div class="karta">
        <div class="norma">
          <div>
            <h3>Saldo nieodrobionych</h3>
            <p class="drobny">Nieodrobione konwoje przechodzą na kolejne miesiące. Dane zostają na telefonie.</p>
          </div>
          <b class={m.wynik.konwoje.saldo ? 'zolty' : 'ok'}>{m.wynik.konwoje.saldo}</b>
        </div>
        {m.wynik.konwoje.wpisy.map((k) => (
          <div class="wpis">
            <div>
              <div>{dm(k.data)} · {k.czasMin} min{k.uwagi ? ` · ${k.uwagi}` : ''}</div>
              <div class="drobny">{k.odrobiono ? `odrobiono ${dm(k.odrobiono)}` : 'nieodrobiony'}</div>
            </div>
            {!k.odrobiono ? <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => odrob(k.id)}>Odrobiono</button> : <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => cofnijKon(k.id)}>Cofnij</button>}
          </div>
        ))}
        {!m.wynik.konwoje.wpisy.length && <p class="drobny">Brak wpisów.</p>}
        {konForm ? (
          <div class="formularz">
            <label>Data<input type="date" value={kData} onInput={(e) => setKData((e.target as HTMLInputElement).value)} /></label>
            <label>Czas trwania (min)<input inputMode="numeric" value={kCzas} onInput={(e) => setKCzas((e.target as HTMLInputElement).value)} /></label>
            <label>Uwagi<input value={kUwagi} onInput={(e) => setKUwagi((e.target as HTMLInputElement).value)} /></label>
            <div class="rzad">
              <button class="glowny" onClick={dodajKonwoj}>Zapisz</button>
              <button onClick={() => setKonForm(false)}>Anuluj</button>
            </div>
          </div>
        ) : <button class="glowny" style={{ marginTop: 8 }} onClick={() => setKonForm(true)}>+ Konwój</button>}
      </div>

      <h3 class="sekcja">Pokrycie obiektów</h3>
      <p class="drobny">Domyślnie {m.wynik.pokrycie[0]?.cel ?? 4} wizyty w miesiącu na każdy własny aktywny obiekt. Ta sama doba i przerwa do ok. 4 h = jedna wizyta. Najbardziej zaległe najpierw.</p>
      {m.wynik.pokrycie.map((p) => (
        <div class="karta">
          <div class="norma">
            <div>
              <h3>{p.nazwa}</h3>
              <p class="drobny">{p.brakuje ? `brakuje ${p.brakuje}` : 'jest'}</p>
            </div>
            <b class={p.brakuje ? 'zolty' : 'ok'}>{p.jest}/{p.cel}</b>
          </div>
          <div class={`pasek ${p.brakuje ? 'brak' : ''}`}><i style={{ width: `${Math.min(100, p.cel ? (100 * p.jest) / p.cel : 100)}%` }} /></div>
        </div>
      ))}
      {!m.wynik.pokrycie.length && <div class="karta">Brak własnych aktywnych obiektów.</div>}

      {m.wynik.minGodzin.length > 0 && <>
        <h3 class="sekcja">Minimalna liczba godzin na obiekcie</h3>
        {m.wynik.minGodzin.map((g) => (
          <div class="karta">
            <div class="norma">
              <div>
                <h3>{g.nazwa}</h3>
                <p class="drobny">{g.brakuje ? `brakuje ${g.brakuje} h` : 'norma godzinowa spełniona'}</p>
              </div>
              <b class={g.brakuje ? 'zolty' : 'ok'}>{g.jest}/{g.min} h</b>
            </div>
            <div class={`pasek ${g.brakuje ? 'brak' : ''}`}><i style={{ width: `${Math.min(100, g.min ? (100 * g.jest) / g.min : 100)}%` }} /></div>
          </div>
        ))}
      </>}
    </>
  );
}

function OznaczNorme({ ctx, m, norma, gotowe }: { ctx: Ctx; m: MiesiacKontroli; norma: NormaId; gotowe: () => void }) {
  const domyslna = dzisiaj().startsWith(m.okres) ? dzisiaj() : `${m.okres}-01`;
  const [data, setData] = useState(domyslna);
  const [od, setOd] = useState('');
  const [doG, setDo] = useState('');
  const [obiekt, setObiekt] = useState('');
  const [tekst, setTekst] = useState('');
  const [uwagi, setUwagi] = useState('');
  const moje = m.config.obiekty.filter((o) => o.status !== 'nie_moj' && o.status !== 'nieaktywny' && (o.kontroleMiesieczne || o.status !== 'staly'));
  const drugi = m.config.obiektyDrugi ?? [];

  const zapisz = async () => {
    if (!data.startsWith(m.okres)) return ctx.setKomunikat(`Data spoza miesiąca ${stan.nazwaOkresuKrotka(m.okres)} – zmień miesiąc u góry.`);
    const idRof = obiekt && obiekt !== 'inny' ? Number(obiekt.split(':')[1]) : undefined;
    const kat = obiekt.split(':')[0];
    if (norma === 'prowokacja' && kat === 'm' && !confirm('Prowokacja na własnym obiekcie – norma dotyczy obiektów innych kierowników. Zapisać mimo to?')) return;
    if ((norma === 'popoWlasna' || norma === 'nocWlasna') && kat === 'k' && !confirm(`Obiekt: ${DK()} przy normie „własna”. Zapisać mimo to?`)) return;
    if (norma === 'nocDrugi' && kat === 'm' && !confirm(`Własny obiekt przy normie „noc u ${DK()}”. Zapisać mimo to?`)) return;
    if (od && (norma === 'popoWlasna' || norma === 'popoDrugi') && !(od >= '17:00' && od <= '21:59') && !confirm('Godzina poza oknem 17:00–21:59 dnia roboczego. W dzień wolny popołudniówka liczy się o każdej godzinie. Zapisać mimo to?')) return;
    if (od && (norma === 'nocWlasna' || norma === 'nocDrugi') && !(od >= '22:00' || od <= '06:59') && !confirm('Godzina poza oknem 22:00–06:59. Zapisać mimo to?')) return;
    if (obiekt === 'inny' && !tekst.trim()) return ctx.setKomunikat('Wpisz nazwę obiektu.');
    const w: WpisReczny = { id: crypto.randomUUID(), norma, data, od: od || undefined, do: doG || undefined, idRof, obiektTekst: obiekt === 'inny' ? tekst.trim() : undefined, uwagi: uwagi.trim(), utworzono: new Date().toISOString() };
    await stan.zapiszKontrole({ ...m.dane, reczne: [...m.dane.reczne, w] });
    ctx.setKomunikat(`Zapisano: ${NORMA[norma].nazwa} ${dm(data)}.`);
    gotowe();
  };

  return (
    <div class="formularz">
      <div class="rzad">
        <label>Data{norma === 'nocWlasna' || norma === 'nocDrugi' ? ' (początek nocy)' : ''}<input type="date" value={data} onInput={(e) => setData((e.target as HTMLInputElement).value)} /></label>
      </div>
      <div class="rzad">
        <label>Od<input type="time" value={od} onInput={(e) => setOd((e.target as HTMLInputElement).value)} /></label>
        <label>Do<input type="time" value={doG} onInput={(e) => setDo((e.target as HTMLInputElement).value)} /></label>
      </div>
      <label>Obiekt
        <select value={obiekt} onChange={(e) => setObiekt((e.target as HTMLSelectElement).value)}>
          <option value="">— bez obiektu —</option>
          <optgroup label="Moje obiekty">{moje.map((o) => <option value={`m:${o.idRof}`}>{o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? o.idRof}</option>)}</optgroup>
          <optgroup label={`Obiekty: ${DK()}`}>{drugi.map((o) => <option value={`k:${o.idRof}`}>{o.nazwa}</option>)}</optgroup>
          <option value="inny">Inny obiekt (wpisz)…</option>
        </select>
      </label>
      {obiekt === 'inny' && <label>Nazwa obiektu<input value={tekst} onInput={(e) => setTekst((e.target as HTMLInputElement).value)} /></label>}
      <label>Uwagi<input value={uwagi} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} placeholder="np. kto na zmianie, ustalenia" /></label>
      <div class="rzad">
        <button class="glowny" onClick={zapisz}>Zapisz</button>
        <button onClick={gotowe}>Anuluj</button>
      </div>
    </div>
  );
}

// ======================= OBIEKTY =======================

const OPIS_STANU: Record<string, string> = { zrobione: '✓', poprzedni: '↺', brak: '·', nie_dotyczy: '–' };

/** Checklista obiektu z wielokrotnym wyborem: zaznacz kilka pozycji i oznacz je jednym przyciskiem. */
export function ChecklistaObiektu({ ctx, m, o, odswiez }: { ctx: Ctx; m: MiesiacKontroli; o: ObiektKontroli; odswiez: () => void }) {
  const [wybrane, setWybrane] = useState<PozycjaMies[]>([]);
  const [data, setData] = useState(dzisiaj().startsWith(m.okres) ? dzisiaj() : `${m.okres}-01`);
  const [uwagiKorekty, setUwagiKorekty] = useState('');
  const poz = (id: PozycjaMies) => o.pozycje.find((p) => p.pozycja === id)!;
  const przelacz = (id: PozycjaMies) => setWybrane(wybrane.includes(id) ? wybrane.filter((x) => x !== id) : [...wybrane, id]);
  const ustaw = async (lista: PozycjaMies[], stanZn: 'zrobione' | 'nie_dotyczy' | 'nie_wykonano' | null, dataZn?: string) => {
    if (stanZn === 'zrobione' && !(dataZn ?? '').startsWith(m.okres)) return ctx.setKomunikat('Data spoza wybranego miesiąca.');
    if (stanZn === 'nie_wykonano' && !uwagiKorekty.trim()) return ctx.setKomunikat('Wpisz, dlaczego wpis z ERPS jest błędny.');
    const z = { ...m.dane.znaczniki };
    let ile = 0;
    for (const id of lista) {
      const k = `${o.idRof}:${id}`;
      if (stanZn === null) { delete z[k]; ile++; continue; }
      if (stanZn === 'zrobione' && poz(id).zrodlo === 'erps') continue; // już zrobione wg ERPS
      z[k] = { stan: stanZn, data: stanZn === 'zrobione' ? dataZn : undefined, uwagi: stanZn === 'nie_wykonano' ? uwagiKorekty.trim() : undefined, utworzono: new Date().toISOString() };
      ile++;
    }
    await stan.zapiszKontrole({ ...m.dane, znaczniki: z });
    setWybrane([]);
    setUwagiKorekty('');
    ctx.setKomunikat(`${o.nazwa}: zapisano ${ile} ${ile === 1 ? 'pozycję' : 'pozycje'}.`);
    odswiez();
  };
  const jedna = wybrane.length === 1 ? poz(wybrane[0]) : undefined;
  const zErps = wybrane.filter((id) => poz(id).zrodlo === 'erps');
  const doOznaczenia = wybrane.filter((id) => poz(id).zrodlo !== 'erps');
  const reczne = wybrane.filter((id) => m.dane.znaczniki[`${o.idRof}:${id}`]);
  const brakujace = o.pozycje.filter((p) => p.stan === 'brak').map((p) => p.pozycja);
  return (
    <>
      <div class="poz">
        {o.pozycje.map((p) => {
          const def = POZYCJE.find((x) => x.id === p.pozycja)!;
          return (
            <button class={`${p.stan} ${wybrane.includes(p.pozycja) ? 'wybrana' : ''}`} onClick={() => przelacz(p.pozycja)}>
              <span>{wybrane.includes(p.pozycja) ? '☑' : OPIS_STANU[p.stan]} {def.skrot}</span>
              <small>{p.korekta ? 'korekta' : p.daty.length ? p.daty.map(dm).join(',') : ' '}</small>
            </button>
          );
        })}
      </div>
      {!wybrane.length && brakujace.length > 1 && <button class="przycisk maly" onClick={() => setWybrane(brakujace)}>Zaznacz wszystkie brakujące ({brakujace.length})</button>}
      {wybrane.length > 0 && (
        <div class="formularz">
          <p><b>Wybrane: {wybrane.map((id) => POZYCJE.find((x) => x.id === id)!.nazwa).join(', ')}</b></p>
          {jedna?.korekta && <p class="zolty">Wpis z ERPS oznaczony jako niewykonany: {jedna.korekta}</p>}
          {zErps.length > 0 && <p class="drobny">Już zrobione wg ERPS: {zErps.map((id) => `${POZYCJE.find((x) => x.id === id)!.skrot} ${poz(id).daty.map(dm).join(',')}`).join(' · ')}{jedna ? '. Jeśli wpis w ERPS jest błędny, oznacz „Nie wykonano” z wyjaśnieniem.' : ''}</p>}
          {jedna?.zrodlo === 'erps' && <label>Wyjaśnienie korekty<input value={uwagiKorekty} onInput={(e) => setUwagiKorekty((e.target as HTMLInputElement).value)} placeholder="np. pomyłka typu w ERPS" /></label>}
          {doOznaczenia.length > 0 && <label>Data wykonania<input type="date" value={data} onInput={(e) => setData((e.target as HTMLInputElement).value)} /></label>}
          <div class="rzad">
            {doOznaczenia.length > 0 && <button class="glowny" onClick={() => ustaw(doOznaczenia, 'zrobione', data)}>✓ Oznacz zrobione ({doOznaczenia.length})</button>}
            {jedna?.zrodlo === 'erps' && <button onClick={() => ustaw(wybrane, 'nie_wykonano')}>Nie wykonano</button>}
            <button onClick={() => ustaw(wybrane, 'nie_dotyczy')}>Nie dotyczy</button>
            {reczne.length > 0 && <button class="niebezpieczny" onClick={() => ustaw(reczne, null)}>Usuń oznaczenie ({reczne.length})</button>}
            <button onClick={() => setWybrane([])}>Anuluj</button>
          </div>
        </div>
      )}
    </>
  );
}

function Obiekty({ ctx, m, odswiez, sp }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void; sp: SprawyCtx }) {
  const [filtr, setFiltr] = useState<'braki' | 'wszystkie'>('braki');
  const [sprawyDla, setSprawyDla] = useState<number | undefined>();
  const [notatkiDla, setNotatkiDla] = useState<number | undefined>();
  const lista = m.wynik.obiekty.filter((o) => filtr === 'wszystkie' || o.brakuje > 0);

  if (!m.wynik.obiekty.length) return <div class="karta">Brak obiektów z arkuszem miesięcznym. Zaimportuj konfiguracja_start.json (wersja 2).</div>;
  return (
    <>
      <div class="filtry">
        <button class={`chip ${filtr === 'braki' ? 'aktywny' : ''}`} onClick={() => setFiltr('braki')}>Z brakami ({m.wynik.obiekty.filter((o) => o.brakuje).length})</button>
        <button class={`chip ${filtr === 'wszystkie' ? 'aktywny' : ''}`} onClick={() => setFiltr('wszystkie')}>Wszystkie ({m.wynik.obiekty.length})</button>
      </div>
      <p class="drobny">✓ zrobione · ↺ w poprzednim miesiącu (cykl 2-mies.) · – nie dotyczy. Zaznacz jedną lub kilka pozycji, potem „Oznacz zrobione”.</p>
      {lista.map((o) => {
        return (
          <div class="karta">
            <div class="rzad miedzy" style={{ margin: 0 }}>
              <h3>{o.nazwa}</h3>
              <span class={`etykieta ${o.status === 'Zrobione' ? 'ok' : o.status === 'W trakcie' ? 'zolty' : ''}`}>{o.status}</span>
            </div>
            <p class="drobny">{o.trasa}{o.cykl === 'dwumiesieczny' ? ' · cykl 2-mies.' : ''}{o.ostatniaWizyta ? ` · ostatnia wizyta wg ERPS: ${dm(o.ostatniaWizyta)}` : ''}</p>
            {o.odpuszczone > 0 && <p class="drobny zolty">Urlop / L4: z {o.brakujeBazowo} {o.brakujeBazowo === 1 ? 'braku' : 'braków'} {o.odpuszczone} odpuszczon{o.odpuszczone === 1 ? 'y' : 'e'} – {o.brakuje ? `zostaje ${o.brakuje} (dowolna z brakujących)` : 'obiekt zamknięty'}.</p>}
            <ChecklistaObiektu key={o.idRof} ctx={ctx} m={m} o={o} odswiez={odswiez} />
            {sprawyObiektu(sp.lista, o.idRof).length > 0 && sprawyDla !== o.idRof && (
              <p class="drobny">📌 {sprawyObiektu(sp.lista, o.idRof).map((x) => `${RODZAJ[x.rodzaj].ikona} ${x.opis}${x.termin ? ` (do ${dm(x.termin)})` : ''}`).join(' · ')}</p>
            )}
            {sprawyDla !== o.idRof && <LogistykaObiektu ctx={ctx} sp={sp} idRof={o.idRof} krotko />}
            <div class="rzad">
              <button class="przycisk maly" onClick={() => { setSprawyDla(undefined); setNotatkiDla(notatkiDla === o.idRof ? undefined : o.idRof); }}>
                {notatkiDla === o.idRof ? 'Zwiń notatki' : `Notatki${o.notatki.notatkaSpotkania || o.notatki.uwagi ? ' ●' : ''}`}
              </button>
              <button class="przycisk maly" onClick={() => { setNotatkiDla(undefined); setSprawyDla(sprawyDla === o.idRof ? undefined : o.idRof); }}>
                {sprawyDla === o.idRof ? 'Zwiń sprawy' : `📌 Sprawy${sprawyObiektu(sp.lista, o.idRof).length ? ` (${sprawyObiektu(sp.lista, o.idRof).length})` : ''}`}
              </button>
            </div>
            {notatkiDla === o.idRof && <NotatkiObiektu ctx={ctx} m={m} o={o} odswiez={odswiez} />}
            {sprawyDla === o.idRof && (
              <div class="formularz">
                {sortujSprawy(sprawyObiektu(sp.lista, o.idRof), dzisiaj()).map((x) => <KartaSprawy ctx={ctx} s={x} sp={sp} bezObiektu />)}
                <LogistykaObiektu ctx={ctx} sp={sp} idRof={o.idRof} />
                <FormularzSprawy ctx={ctx} cfg={m.config} sp={sp} idRof={o.idRof} />
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

export function NotatkiObiektu({ ctx, m, o, odswiez }: { ctx: Ctx; m: MiesiacKontroli; o: ObiektKontroli; odswiez: () => void }) {
  const [uwagi, setUwagi] = useState(o.notatki.uwagi ?? '');
  const [notatka, setNotatka] = useState(o.notatki.notatkaSpotkania ?? '');
  const zapisz = async () => {
    await stan.zapiszKontrole({ ...m.dane, notatki: { ...m.dane.notatki, [String(o.idRof)]: { uwagi: uwagi.trim() || undefined, notatkaSpotkania: notatka.trim() || undefined } } });
    ctx.setKomunikat(`Zapisano notatki: ${o.nazwa}.`);
    odswiez();
  };
  const ustawCykl = async (cykl: 'miesieczny' | 'dwumiesieczny') => {
    const c = await stan.wczytajConfig();
    await stan.zapiszConfig({ ...c, obiekty: c.obiekty.map((x) => (x.idRof === o.idRof ? { ...x, cykl } : x)) });
    odswiez();
  };
  return (
    <div class="formularz">
      <label>Notatka ze spotkania (do skopiowania do ERPS)<textarea rows={5} value={notatka} onInput={(e) => setNotatka((e.target as HTMLTextAreaElement).value)} /></label>
      <label>Uwagi<textarea rows={2} value={uwagi} onInput={(e) => setUwagi((e.target as HTMLTextAreaElement).value)} /></label>
      <div class="rzad">
        <button class="glowny" onClick={zapisz}>Zapisz notatki</button>
        {notatka && <button onClick={() => kopiuj(notatka, ctx)}>Kopiuj notatkę</button>}
      </div>
      <label>Cykl kontroli obiektu
        <select value={o.cykl} onChange={(e) => ustawCykl((e.target as HTMLSelectElement).value as 'miesieczny' | 'dwumiesieczny')}>
          <option value="miesieczny">miesięczny</option>
          <option value="dwumiesieczny">dwumiesięczny</option>
        </select>
      </label>
    </div>
  );
}

// ======================= DO WYJAŚNIENIA =======================

export function Wyjasnij({ ctx, m, odswiez }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void }) {
  const [otwarty, setOtwarty] = useState('');
  const [komentarz, setKomentarz] = useState('');
  const [pokazZamkniete, setPokazZamkniete] = useState(false);
  const przypisania = m.wynik.alerty.filter((a) => a.nazwaErps);
  const normowe = m.wynik.alerty.filter((a) => !a.nazwaErps && (pokazZamkniete || !a.decyzja));
  const propozycje = przypisania.filter((a) => a.propozycja?.pewnosc === 'propozycja');
  const moje = m.config.obiekty.filter((o) => o.status !== 'nie_moj' && o.status !== 'nieaktywny');

  const przypisz = async (nazwy: string[], kat: KategoriaObiektu, idRof?: (n: string) => number | undefined) => {
    const c = await stan.wczytajConfig();
    const aliasy = { ...(c.aliasyErps ?? {}) };
    for (const n of nazwy) aliasy[kluczAliasu(n)] = { kat, idRof: idRof?.(n) };
    await stan.zapiszConfig({ ...c, aliasyErps: aliasy });
    ctx.setKomunikat(`Przypisano ${nazwy.length} nazw(y). Przypisanie obowiązuje też w kolejnych miesiącach.`);
    odswiez();
  };
  const decyduj = async (a: AlertKontroli, status: 'zalicz' | 'odrzuc' | 'para' | null) => {
    const d = { ...m.dane.decyzje };
    if (status === null) delete d[a.id];
    else {
      d[a.id] = { status, komentarz: komentarz.trim(), data: new Date().toISOString() };
    }
    await stan.zapiszKontrole({ ...m.dane, decyzje: d });
    setOtwarty('');
    setKomentarz('');
    odswiez();
    ctx.odswiez(); // licznik dzwonka
  };

  return (
    <>
      {przypisania.length > 0 && <h3 class="sekcja">Obiekty z ERPS bez przypisania ({przypisania.length})</h3>}
      {propozycje.length > 0 && (
        <div class="karta">
          <p>Propozycje „obiekt: {DK()}” (wspólne słowo w nazwie lub adresie): {propozycje.map((a) => a.nazwaErps).join(', ')}.</p>
          <button class="glowny" onClick={() => przypisz(propozycje.map((a) => a.nazwaErps!), 'drugi', (n) => propozycje.find((a) => a.nazwaErps === n)?.propozycja?.idRof)}>Zatwierdź wszystkie jako: {DK()}</button>
        </div>
      )}
      {przypisania.map((a) => (
        <div class="karta alert ostrzezenie">
          <p><b>{a.nazwaErps}</b></p>
          <p class="drobny">{a.propozycja?.pewnosc === 'propozycja' ? `Propozycja: ${DK()} – ${a.propozycja.powod}` : 'Brak dopasowania'}</p>
          <div class="rzad">
            <button onClick={() => przypisz([a.nazwaErps!], 'drugi', () => (a.propozycja?.kat === 'drugi' ? a.propozycja.idRof : undefined))}>{DK()}</button>
            <button onClick={() => przypisz([a.nazwaErps!], 'obcy')}>Obcy (inny kierownik)</button>
            <button onClick={() => przypisz([a.nazwaErps!], 'inne')}>Nieobiektowe</button>
          </div>
          <select onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) przypisz([a.nazwaErps!], 'moj', () => Number(v)); }}>
            <option value="">Mój obiekt…</option>
            {moje.map((o) => <option value={o.idRof}>{o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? o.idRof}</option>)}
          </select>
        </div>
      ))}

      <div class="rzad miedzy">
        <h3 class="sekcja">Wpisy ERPS do decyzji</h3>
        <button class={`chip ${pokazZamkniete ? 'aktywny' : ''}`} onClick={() => setPokazZamkniete(!pokazZamkniete)}>Pokaż rozstrzygnięte</button>
      </div>
      {normowe.length === 0 && <div class="karta">Brak wpisów do decyzji.</div>}
      {normowe.map((a) => (
        <div class={`karta alert ${a.poziom} ${a.decyzja ? 'zamkniety' : ''}`} onClick={() => setOtwarty(otwarty === a.id ? '' : a.id)}>
          <p>{a.opis}</p>
          {a.decyzja && <p class="drobny">✓ {a.decyzja.status === 'para' ? 'Zaliczone jako para (mieszana)' : a.decyzja.status === 'zalicz' ? 'Zaliczone' : 'Odrzucone'}{a.decyzja.komentarz ? `: ${a.decyzja.komentarz}` : ''}</p>}
          {otwarty === a.id && (
            <div class="akcje" onClick={(e) => e.stopPropagation()}>
              {!a.decyzja ? (
                <>
                  <textarea placeholder="Komentarz (opcjonalnie)" value={komentarz} onInput={(e) => setKomentarz((e.target as HTMLTextAreaElement).value)} />
                  <div class="rzad">
                    {a.para && <button class="glowny" onClick={() => decyduj(a, 'para')}>Zalicz jako parę (mieszana)</button>}
                    <button class={a.para ? '' : 'glowny'} onClick={() => decyduj(a, 'zalicz')}>{a.para ? 'Zalicz pojedynczo' : 'Zalicz do normy'}</button>
                    <button onClick={() => decyduj(a, 'odrzuc')}>Nie zaliczaj</button>
                  </div>
                </>
              ) : (
                <button onClick={() => decyduj(a, null)}>Cofnij decyzję</button>
              )}
            </div>
          )}
        </div>
      ))}
      {m.wynik.nieprzypisane.some((n) => !n.istotne) && (
        <details class="karta">
          <summary>Pozostałe nazwy z ERPS bez przypisania (bez wpływu na normy i checklistę)</summary>
          {m.wynik.nieprzypisane.filter((n) => !n.istotne).map((n) => (
            <div class="wpis">
              <span>{n.nazwa} <span class="drobny">({n.wierszy})</span></span>
              <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => przypisz([n.nazwa], 'inne')}>Nieobiektowe</button>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

// ======================= PLAN =======================

function Plan({ ctx, m, sp, mag }: { ctx: Ctx; m: MiesiacKontroli; sp: SprawyCtx; mag: MagazynDane }) {
  const [start, setStart] = useState(poczatekTygodnia(dzisiaj()));
  const [instrukcja, setInstrukcja] = useState(false);
  const wolne = new Map<string, string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(`${start}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i);
    const ds = d.toISOString().slice(0, 10);
    const n = nieobecnoscDnia(m.nieobecnosci, ds);
    if (n) wolne.set(ds, TYP_NIEOBECNOSCI[n.typ].nazwa);
  }
  const p = planTygodnia(m.wynik, start, wolne);
  const tekst = tekstPlanu(p);
  const nazwaObMag = (id?: number) => (id === undefined ? '' : m.config.obiekty.find((o) => o.idRof === id)?.nazwaNotion ?? m.config.obiekty.find((o) => o.idRof === id)?.nazwaKrotka ?? String(id));
  const wyd = wydarzeniaPlanu(p, sp.lista, sp.nazwa, dzisiaj(), mag.logistyka.filter(czyOtwartaLog).map((x) => ({ id: x.id, tytul: x.tytul, termin: x.termin, obiekt: nazwaObMag(x.idRof), rodzaj: RODZAJ_LOG[x.rodzaj].nazwa })));
  return (
    <>
      <div class="karta">
        <label>Tydzień od (poniedziałek)<input type="date" value={start} onInput={(e) => setStart((e.target as HTMLInputElement).value)} /></label>
        <p class="drobny">Propozycja z braków w wybranym miesiącu. Twoje urlopy / L4 (zakładka Nieobecności) są wyłączone z planu. Nie uwzględnia grafików ani kalendarza – do korekty przed wpisaniem do kalendarza.</p>
        <p class={m.wynik.warunekWeekendu.spelniony ? 'ok' : 'zolty'}>{m.wynik.warunekWeekendu.tekst}</p>
        {p.uwagi.map((u) => <p class="zolty">{u}</p>)}
      </div>
      {p.dni.filter((d) => d.trasy.length || d.normy.length || d.wolne).map((d) => (
        <div class={`karta dzien ${d.wolne ? 'wolny' : ''}`}>
          <h3>{d.dzien} {dm(d.data)}{d.wolne ? ` – 🏖 ${d.wolne}` : ''}</h3>
          <ul>
            {d.trasy.map((t) => <li>{etykietaTrasy(t) && <b>{etykietaTrasy(t)}</b>}{t.obiekty.map((o) => `${o.nazwa} (${o.brakuje.join(', ')})`).join('; ')}
              {t.obiekty.flatMap((o) => (o.idRof !== undefined ? sprawyObiektu(sp.lista, o.idRof) : []).map((x) => <div class="drobny">📌 {o.nazwa}: {RODZAJ[x.rodzaj].nazwa.toLowerCase()} – {x.opis}</div>))}
              {t.obiekty.flatMap((o) => (o.idRof !== undefined ? pozycjeObiektu(sp.mag, o.idRof).logistyka.filter((x) => x.rodzaj !== 'zamowic') : []).map((x) => <div class="drobny">{RODZAJ_LOG[x.rodzaj].ikona} {o.nazwa}: {RODZAJ_LOG[x.rodzaj].nazwa.toLowerCase()} – {x.przedmioty.join(', ') || x.tytul}</div>))}
            </li>)}
            {d.normy.map((n) => <li>{n}</li>)}
          </ul>
        </div>
      ))}
      {!p.dni.some((d) => d.trasy.length || d.normy.length) && <div class="karta ok">Brak braków do zaplanowania.</div>}
      <div class="karta">
        <div class="rzad">
          <button class="glowny" onClick={() => kopiuj(tekst, ctx)}>Kopiuj plan</button>
          <button onClick={() => udostepnij(tekst, 'Plan kontroli', ctx)}>Udostępnij…</button>
        </div>
        <h3>Kalendarz iCloud</h3>
        <p class="drobny">{wyd.length} wydarzeń ({dm(p.od)}–{dm(p.do)}): trasy (każdy obiekt osobno, cały dzień, z „przy okazji” ze spraw), normy z oknem godzinowym (popołudniówka 17:00–22:00, noce 22:00–6:00; pozostałe cały dzień), terminy spraw (zaległe na pierwszy dzień). Tylko nazwy obiektów i czynności – bez danych osobowych.</p>
        <div class="rzad">
          <button class="glowny" disabled={!wyd.length} onClick={() => { window.location.href = urlSkrotu(daneSkrotu(p, wyd)); }}>Do kalendarza (Skrót)</button>
          <button disabled={!wyd.length} onClick={() => zapiszPlik(new Blob([plikIcs(wyd)], { type: 'text/calendar' }), nazwaPlikuIcs(p), 'text/calendar')}>Plik .ics</button>
          <button class="przycisk maly" onClick={() => setInstrukcja(!instrukcja)}>{instrukcja ? 'Zwiń' : 'Jak ustawić Skrót?'}</button>
        </div>
        {instrukcja && <InstrukcjaSkrotu />}
        <h3>Rejestr miesiąca</h3>
        <p class="drobny">Arkusz .xlsx (licznik z formułami, wszystkie kontrole, arkusze obiektów z notatkami, czas) albo tekst do wklejenia. Wysyłasz zawsze sam.</p>
        <div class="rzad">
          <button class="glowny" onClick={async () => { const b = await eksportujKontrole(m.wynik); await zapiszPlik(b, nazwaPlikuKontroli(m.okres), XLSX_MIME); }}>Pobierz .xlsx</button>
        </div>
        <div class="rzad">
          <button onClick={() => kopiuj(tekstZestawienia(m.wynik), ctx)}>Kopiuj zestawienie</button>
          <button onClick={() => udostepnij(tekstZestawienia(m.wynik), `Kontrole ${m.okres}`, ctx)}>Udostępnij…</button>
        </div>
      </div>
    </>
  );
}

// ======================= CZAS =======================

function Czas({ m }: { m: MiesiacKontroli }) {
  const c = m.wynik.czas;
  if (!c.length) return <div class="karta">Brak danych ERPS w tym miesiącu.</div>;
  const suma = c.reduce((s, d) => s + d.minutyNaObiektach, 0);
  const sumaR = c.reduce((s, d) => s + d.rozpietosc, 0);
  const sumaB = c.reduce((s, d) => s + d.minutyBiuro, 0);
  return (
    <>
      <div class="karta">
        <div class="kafle">
          <div><b>{c.length}</b><span>dni z wpisami</span></div>
          <div><b>{hm(suma)}</b><span>na obiektach</span></div>
          <div><b>{hm(sumaB)}</b><span>w biurze</span></div>
          <div><b>{hm(sumaR)}</b><span>pierwsze–ostatnie</span></div>
        </div>
        <p class="drobny">Fakty: godziny wejścia i wyjścia z ERPS (wizyty o tych samych godzinach liczone raz). Biuro = typ „Praca w biurze” lub obiekt „Biuro …” – liczone osobno, nie jako obiekt. Interpretacja: „pierwsze–ostatnie” obejmuje dojazdy i przerwy, których ERPS nie rejestruje – to nie jest rozliczenie czasu pracy.</p>
      </div>
      <div class="tabela-owijka">
        <table>
          <thead><tr><th>Dzień</th><th>Od</th><th>Do</th><th class="liczba">Na obiektach</th><th class="liczba">Biuro</th><th class="liczba">Rozpiętość</th><th class="liczba">Wizyt</th></tr></thead>
          <tbody>
            {c.map((d) => (
              <tr>
                <td>{dm(d.data)} <span class="drobny">{['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'][new Date(`${d.data}T12:00:00`).getDay()]}</span></td>
                <td>{d.pierwsze}</td><td>{d.ostatnie}</td>
                <td class="liczba">{hm(d.minutyNaObiektach)}</td><td class="liczba">{d.minutyBiuro ? hm(d.minutyBiuro) : '–'}</td><td class="liczba">{hm(d.rozpietosc)}</td><td class="liczba">{d.wizyt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}



// ======================= HISTORIA =======================

interface WierszHistorii {
  okres: string;
  normy: string;
  braki: number;
  razem: number;
  doWyjasnienia: number;
  kontroli: number;
  erps: boolean;
  braki_norm: string[];
}

function Historia({ okresy, wersja, wybierz }: { okresy: string[]; wersja: number; wybierz: (o: string) => void }) {
  const [wiersze, setWiersze] = useState<WierszHistorii[] | undefined>();
  useEffect(() => {
    Promise.all(okresy.map((o) => stan.przeliczKontroleMiesiaca(o))).then((ms) =>
      setWiersze(ms.map(({ okres, wynik, dane }) => ({
        okres,
        normy: `${wynik.podsumowanie.normyWykonane}/${wynik.podsumowanie.normyCel}`,
        braki: wynik.podsumowanie.pozycjeBrak,
        razem: wynik.podsumowanie.pozycjeRazem,
        doWyjasnienia: wynik.alerty.filter((a) => !a.decyzja && a.poziom !== 'info').length,
        kontroli: wynik.normy.reduce((x, n) => x + n.pozycje.filter((p) => p.status === 'zaliczone').length, 0),
        erps: dane.importy.length > 0,
        braki_norm: wynik.normy.filter((n) => n.brakuje > 0).map((n) => `${n.norma.nazwa} ${n.wykonano}/${n.cel}`),
      }))));
  }, [okresy.join(','), wersja]);
  if (!wiersze) return <div class="karta">…</div>;
  return (
    <>
      <p class="drobny">Każdy miesiąc ma osobny licznik i osobne arkusze obiektów – nowy miesiąc zaczyna się od zera. Dotknij miesiąca, żeby go otworzyć (podgląd i korekty).</p>
      {wiersze.map((w) => (
        <div class="karta klik" onClick={() => wybierz(w.okres)}>
          <div class="norma">
            <div>
              <h3>{stan.nazwaOkresuKrotka(w.okres)}{w.okres === stan.biezacyOkres() ? ' (bieżący)' : ''}</h3>
              <p class="drobny">kontroli: {w.kontroli} · braki obiektów: {w.braki}/{w.razem}{w.doWyjasnienia ? ` · do wyjaśnienia: ${w.doWyjasnienia}` : ''} · ERPS: {w.erps ? 'tak' : 'brak'}</p>
              {w.braki_norm.length > 0 && <p class="drobny zolty">Brakuje: {w.braki_norm.join(', ')}</p>}
            </div>
            <b class={w.braki_norm.length ? 'zolty' : 'ok'}>{w.normy}</b>
          </div>
        </div>
      ))}
    </>
  );
}


// ======================= STATYSTYKI =======================

const KAT_ETYKIETA: Record<string, string> = { moj: 'Moje', get drugi() { return DK(); }, obce: 'Obce i inne', wszystkie: 'Wszystkie' };
type FiltrKat = 'moj' | 'drugi' | 'obce' | 'wszystkie';
const pasujeKat = (k: KatStat, f: FiltrKat) => f === 'wszystkie' || (f === 'obce' ? !['moj', 'drugi'].includes(k) : k === f);

function Zmiana({ v, m }: { v?: number; m: (typeof MIARY)[number] }) {
  if (v === undefined) return <span class="drobny">–</span>;
  if (Math.abs(v) < 1e-9) return <span class="drobny">bez zmian</span>;
  return <span>{v > 0 ? '▲' : '▼'} {formatMiary(m, v, true)}</span>;
}

function Slupki({ tytul, wiersze, fmt }: { tytul: string; wiersze: { etykieta: string; v: number; aktywny?: boolean }[]; fmt: (v: number) => string }) {
  const max = Math.max(1, ...wiersze.map((w) => w.v));
  return (
    <div class="slupki">
      <h3>{tytul}</h3>
      {wiersze.map((w) => (
        <div class={`slupek ${w.aktywny ? 'aktywny' : ''}`} title={`${w.etykieta}: ${fmt(w.v)}`}>
          <span class="et">{w.etykieta}</span>
          <span class="tor"><span class="pasek" style={{ width: `${(w.v / max) * 100}%` }} /></span>
          <span class="wart">{fmt(w.v)}</span>
        </div>
      ))}
    </div>
  );
}

function Statystyki({ okres, okresy, wersja }: { okres: string; okresy: string[]; wersja: number }) {
  const [ms, setMs] = useState<MiesiacKontroli[] | undefined>();
  const [baza, setBaza] = useState<string>('');
  const [zakres, setZakres] = useState<'caly' | 'doDnia' | ''>('');
  const [filtr, setFiltr] = useState<FiltrKat>('moj');
  const [obiekt, setObiekt] = useState<string | undefined>();

  useEffect(() => {
    const lista = [...new Set([...okresy, okres])].sort();
    Promise.all(lista.map((o) => stan.przeliczKontroleMiesiaca(o))).then(setMs);
  }, [okresy.join(','), okres, wersja]);

  if (!ms) return <div class="karta">…</div>;
  const nast = (o: string) => ms.find((y) => y.okres === stan.okresNastepny(o))?.dane;
  const pelne: StatMiesiaca[] = ms.map((x) => statystykaMiesiaca(x.dane, x.config, { wynik: x.wynik, nastepny: nast(x.okres) }));
  const zDanymi = pelne.filter((s) => s.maErps);
  const biezacy = ms.find((x) => x.okres === okres)!;
  const st = pelne.find((s) => s.okres === okres)!;
  const kandydaci = pelne.filter((s) => s.okres < okres && s.maErps).map((s) => s.okres).reverse();
  const okresBazy = baza && baza !== okres ? baza : kandydaci[0];
  const mBazy = ms.find((x) => x.okres === okresBazy);

  // miesiąc w toku: domyślnie porównanie narastająco do tego samego dnia
  const wToku = okres === stan.biezacyOkres();
  const ostatniMies = new Date(+okres.slice(0, 4), +okres.slice(5, 7), 0).getDate();
  const niepelny = st.ostatniDzienDanych !== undefined && Number(st.ostatniDzienDanych.slice(8, 10)) < ostatniMies;
  const tryb = zakres || (wToku && st.maErps ? 'doDnia' : 'caly');
  const doDnia = tryb === 'doDnia' && st.ostatniDzienDanych ? Number(st.ostatniDzienDanych.slice(8, 10)) : undefined;
  const a = doDnia ? statystykaMiesiaca(biezacy.dane, biezacy.config, { doDnia, nastepny: nast(okres) }) : st;
  const b = mBazy ? (doDnia ? statystykaMiesiaca(mBazy.dane, mBazy.config, { doDnia, nastepny: nast(mBazy.okres) }) : pelne.find((s) => s.okres === okresBazy)) : undefined;
  const por = porownaj(a, b);

  const obiektyBazy = new Map((b?.obiekty ?? []).map((o) => [o.klucz, o]));
  const obiekty = a.obiekty.filter((o) => pasujeKat(o.kat, filtr));
  const brakWizyt = obiekty.filter((o) => o.kat === 'moj' && o.wizyty === 0);
  const nazwaKr = (o: string) => stan.nazwaOkresuKrotka(o);
  const miesiacKr = (o: string) => nazwaKr(o).slice(0, 3) + ' ' + o.slice(2, 4);
  const detal = obiekt ? historiaObiektu(zDanymi, obiekt) : [];
  const detalNazwa = obiekt ? (pelne.flatMap((s) => s.obiekty).find((o) => o.klucz === obiekt)?.nazwa ?? obiekt) : '';

  if (!st.maErps && !zDanymi.length) return <div class="karta">Brak danych ERPS – zaimportuj raport, żeby zobaczyć statystyki.</div>;

  return (
    <>
      <div class="karta">
        <h3>Porównanie miesięcy</h3>
        <div class="rzad">
          <label class="drobny">Porównaj z{' '}
            <select value={okresBazy ?? ''} onChange={(e) => setBaza((e.target as HTMLSelectElement).value)} aria-label="Miesiąc do porównania">
              {!kandydaci.length && <option value="">brak wcześniejszych danych</option>}
              {kandydaci.map((o) => <option value={o}>{nazwaKr(o)}</option>)}
            </select>
          </label>
        </div>
        <div class="filtry" style={{ padding: 0 }}>
          <button class={`chip ${tryb === 'caly' ? 'aktywny' : ''}`} onClick={() => setZakres('caly')}>Całe miesiące</button>
          <button class={`chip ${tryb === 'doDnia' ? 'aktywny' : ''}`} disabled={!st.ostatniDzienDanych} onClick={() => setZakres('doDnia')}>
            Do tego samego dnia{st.ostatniDzienDanych ? ` (1–${Number(st.ostatniDzienDanych.slice(8, 10))})` : ''}
          </button>
        </div>
        {!st.maErps && <p class="zolty">Brak raportu ERPS za {nazwaKr(okres)} – wartości 0.</p>}
        {st.maErps && tryb === 'caly' && niepelny && <p class="drobny zolty">Uwaga: {nazwaKr(okres)} ma dane ERPS tylko do {dm(st.ostatniDzienDanych!)}{wToku ? '' : ' (brak raportu za końcówkę miesiąca?)'} – porównanie całych miesięcy zaniża ten miesiąc. Użyj „Do tego samego dnia”.</p>}
        <div class="tabela-owijka" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Miara</th><th class="liczba">{miesiacKr(okres)}</th><th class="liczba">{okresBazy ? miesiacKr(okresBazy) : '–'}</th><th class="liczba">Zmiana</th></tr></thead>
            <tbody>
              {por.filter((r) => !(doDnia && (r.miara.id === 'kontroleNorm'))).map((r) => (
                <tr>
                  <td>{r.miara.nazwa}{r.miara.id === 'mojeOdwiedzone' ? <span class="drobny"> /{a.mojeRazem}</span> : null}</td>
                  <td class="liczba">{formatMiary(r.miara, r.teraz)}</td>
                  <td class="liczba">{formatMiary(r.miara, r.wczesniej)}</td>
                  <td class="liczba"><Zmiana v={r.roznica} m={r.miara} />{r.procent !== undefined && Math.abs(r.roznica ?? 0) > 1e-9 ? <span class="drobny"> ({r.procent > 0 ? '+' : '−'}{Math.round(Math.abs(r.procent) * 100)}%)</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="drobny">Fakty: godziny z ERPS. Założenia: wizyta = wpisy na tym samym obiekcie tego samego dnia (doba 7:00–7:00) z przerwą ≤ 15 min; biuro = „Praca w biurze” lub obiekt „Biuro …”; udział biura = biuro / (obiekty + biuro), bez dojazdów. Strzałki pokazują kierunek zmiany, nie ocenę.</p>
      </div>

      {zDanymi.length > 0 && (
        <div class="karta">
          <h3>Trend – wszystkie miesiące z ERPS</h3>
          <Slupki tytul="Czas na obiektach [h:mm]" fmt={(v) => hm(Math.round(v))} wiersze={zDanymi.map((s) => ({ etykieta: miesiacKr(s.okres), v: s.minutyObiekty, aktywny: s.okres === okres }))} />
          <Slupki tytul="Czas w biurze [h:mm]" fmt={(v) => hm(Math.round(v))} wiersze={zDanymi.map((s) => ({ etykieta: miesiacKr(s.okres), v: s.minutyBiuro, aktywny: s.okres === okres }))} />
          <Slupki tytul="Wizyty na obiektach" fmt={(v) => String(v)} wiersze={zDanymi.map((s) => ({ etykieta: miesiacKr(s.okres), v: s.wizyty, aktywny: s.okres === okres }))} />
          <Slupki tytul="Udział biura [%]" fmt={(v) => `${Math.round(v * 1000) / 10}%`} wiersze={zDanymi.map((s) => ({ etykieta: miesiacKr(s.okres), v: s.udzialBiura, aktywny: s.okres === okres }))} />
          <button class="przycisk" onClick={async () => { const buf = await eksportujStatystyki(zDanymi); await zapiszPlik(buf, nazwaPlikuStatystyk(zDanymi.map((s) => s.okres)), XLSX_MIME); }}>Pobierz statystyki .xlsx</button>
        </div>
      )}

      <div class="karta">
        <h3>Obiekty – {nazwaKr(okres)}{doDnia ? ` (1–${doDnia})` : ''}</h3>
        <div class="filtry" style={{ padding: 0 }}>
          {(['moj', 'drugi', 'obce', 'wszystkie'] as FiltrKat[]).map((f) => (
            <button class={`chip ${filtr === f ? 'aktywny' : ''}`} onClick={() => setFiltr(f)}>{KAT_ETYKIETA[f]} ({a.obiekty.filter((o) => pasujeKat(o.kat, f) && o.wizyty > 0).length})</button>
          ))}
        </div>
        {filtr === 'moj' && brakWizyt.length > 0 && <p class="drobny zolty">Bez wizyty w ERPS: {brakWizyt.length} – {brakWizyt.map((o) => o.nazwa).join(', ')}</p>}
        <p class="drobny">Dotknij obiektu, żeby zobaczyć jego historię miesiąc po miesiącu.</p>
      </div>
      <div class="tabela-owijka">
        <table>
          <thead><tr><th>Obiekt</th><th class="liczba">Wizyty</th><th class="liczba">Czas</th><th class="liczba">Zmiana czasu{okresBazy ? ` vs ${miesiacKr(okresBazy)}` : ''}</th><th>Ostatnia</th></tr></thead>
          <tbody>
            {obiekty.filter((o) => o.wizyty > 0).map((o) => {
              const p = obiektyBazy.get(o.klucz);
              return (
                <tr class={`klik ${obiekt === o.klucz ? 'wybrany' : ''}`} onClick={() => setObiekt(obiekt === o.klucz ? undefined : o.klucz)}>
                  <td>{o.nazwa}{o.kat === 'nieprzypisane' ? <span class="drobny"> (nieprzypisany)</span> : null}</td>
                  <td class="liczba">{o.wizyty}</td>
                  <td class="liczba">{hm(o.minuty)}</td>
                  <td class="liczba">{b ? <Zmiana v={o.minuty - (p?.minuty ?? 0)} m={MIARY.find((x) => x.id === 'minutyObiekty')!} /> : '–'}</td>
                  <td>{o.ostatnia ? dm(o.ostatnia) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {obiekt && (
        <div class="karta">
          <div class="rzad miedzy"><h3>{detalNazwa}</h3><button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => setObiekt(undefined)}>Zamknij</button></div>
          <div class="tabela-owijka">
            <table>
              <thead><tr><th>Miesiąc</th><th class="liczba">Wizyty</th><th class="liczba">Dni</th><th class="liczba">Czynn.</th><th class="liczba">Czas</th><th class="liczba">Śr.</th></tr></thead>
              <tbody>
                {detal.map(({ okres: o, o: x }) => (
                  <tr class={o === okres ? 'wybrany' : ''}>
                    <td>{miesiacKr(o)}</td>
                    <td class="liczba">{x?.wizyty ?? 0}</td>
                    <td class="liczba">{x?.dni ?? 0}</td>
                    <td class="liczba">{x?.czynnosci ?? 0}</td>
                    <td class="liczba">{hm(x?.minuty ?? 0)}</td>
                    <td class="liczba">{x?.wizyty ? hm(Math.round(x.minuty / x.wizyty)) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Slupki tytul="Czas na obiekcie [h:mm]" fmt={(v) => hm(Math.round(v))} wiersze={detal.map(({ okres: o, o: x }) => ({ etykieta: miesiacKr(o), v: x?.minuty ?? 0, aktywny: o === okres }))} />
        </div>
      )}
    </>
  );
}


// ======================= SPRAWY =======================

export interface SprawyCtx {
  lista: Sprawa[];
  mag: MagazynDane; // logistyka i mundury – pokazywane razem ze sprawami obiektu
  nazwa: (s: Sprawa) => string;
  odswiez: () => void;
}

function nazwaSprawyFn(cfg: Config) {
  return (s: Sprawa): string => {
    if (s.idRof !== undefined) {
      const o = cfg.obiekty.find((x) => x.idRof === s.idRof);
      if (o) return o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
      const k = cfg.obiektyDrugi.find((x) => x.idRof === s.idRof);
      if (k) return `${k.nazwa} (${DK()})`;
    }
    return s.obiektTekst || 'Ogólne';
  };
}

export function FormularzSprawy({ ctx, cfg, sp, idRof, rodzajStart, gotowe }: { ctx: Ctx; cfg: Config; sp: SprawyCtx; idRof?: number; rodzajStart?: RodzajSprawy; gotowe?: () => void }) {
  const [obiekt, setObiekt] = useState<string>(idRof !== undefined ? String(idRof) : '');
  const [tekstObiektu, setTekstObiektu] = useState('');
  const [rodzaj, setRodzaj] = useState<RodzajSprawy>(rodzajStart ?? 'zamowienie');
  const [opis, setOpis] = useState('');
  const [termin, setTermin] = useState('');
  const [wazne, setWazne] = useState(rodzajStart === 'kadra');
  const zapisz = async () => {
    if (!opis.trim()) return ctx.setKomunikat('Wpisz, czego dotyczy sprawa.');
    const teraz = new Date().toISOString();
    const id = obiekt && obiekt !== 'inne' ? Number(obiekt) : undefined;
    const duble = mozliweDuble(opis, id, sp.lista, sp.mag);
    if (duble.length && !confirm(`Na tym obiekcie jest już otwarte:\n- ${duble.join('\n- ')}\n\nDodać mimo to?`)) return;
    await stan.zapiszSprawe({
      id: `S${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      idRof: id, obiektTekst: id === undefined ? tekstObiektu.trim() || undefined : undefined,
      rodzaj, opis: opis.trim(), termin: termin || undefined, wazne, status: 'otwarta', utworzono: teraz,
      historia: [{ kiedy: teraz, tekst: 'utworzono' }],
    });
    setOpis(''); setTermin(''); setWazne(false);
    ctx.setKomunikat(RODZAJE_ALERTOWE.includes(rodzaj) ? 'Dodano – widać w oknie „Braki na obiektach” na ekranie głównym.' : 'Dodano sprawę.');
    sp.odswiez();
    gotowe?.();
  };
  const moje = cfg.obiekty.filter((o) => o.status !== 'sporadyczny' || o.kontroleMiesieczne);
  return (
    <div class="formularz">
      <p><b>Nowa sprawa</b></p>
      {idRof === undefined && (
        <label>Obiekt
          <select value={obiekt} onChange={(e) => setObiekt((e.target as HTMLSelectElement).value)}>
            <option value="">— ogólna (bez obiektu) —</option>
            <optgroup label="Moje">{cfg.obiekty.filter((o) => o.status !== 'nieaktywny').map((o) => <option value={String(o.idRof)}>{o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? o.idRof}</option>)}</optgroup>
            {cfg.obiektyDrugi.length > 0 && <optgroup label={DK()}>{cfg.obiektyDrugi.map((o) => <option value={String(o.idRof)}>{o.nazwa}</option>)}</optgroup>}
            <option value="inne">inny (wpisz)…</option>
          </select>
        </label>
      )}
      {(obiekt === 'inne' || (obiekt === '' && idRof === undefined)) && <label>{obiekt === 'inne' ? 'Nazwa obiektu' : 'Etykieta (opcjonalnie)'}<input value={tekstObiektu} onInput={(e) => setTekstObiektu((e.target as HTMLInputElement).value)} /></label>}
      <label>Rodzaj
        <select value={rodzaj} onChange={(e) => setRodzaj((e.target as HTMLSelectElement).value as RodzajSprawy)}>
          {RODZAJE.map((r) => <option value={r.id}>{r.ikona} {r.nazwa}</option>)}
        </select>
      </label>
      <label>{rodzaj === 'kadra' ? 'Czego brakuje (stanowisko, zmiana, ile osób)' : rodzaj === 'wyposazenie' ? 'Czego brakuje (sprzęt, ilość)' : 'Co trzeba zrobić'}<textarea rows={2} value={opis} onInput={(e) => setOpis((e.target as HTMLTextAreaElement).value)} placeholder={rodzaj === 'kadra' ? 'np. brak 1 osoby na nocki od 01.01, wakat dowódcy zmiany' : rodzaj === 'wyposazenie' ? 'np. latarka, radiotelefon, książka ewidencji kluczy' : 'np. zamówić 2 gaśnice GP-6, legitymacje dla nowych'} /></label>
      <label>Termin (opcjonalnie)<input type="date" value={termin} onInput={(e) => setTermin((e.target as HTMLInputElement).value)} /></label>
      <label class="rzad" style={{ alignItems: 'center' }}><input type="checkbox" checked={wazne} onChange={(e) => setWazne((e.target as HTMLInputElement).checked)} style={{ width: 'auto' }} /> Ważne</label>
      <button class="glowny" onClick={zapisz}>Dodaj sprawę</button>
      {moje.length === 0 && <p class="drobny">Brak obiektów w konfiguracji.</p>}
    </div>
  );
}

export function KartaSprawy({ ctx, s, sp, bezObiektu }: { ctx: Ctx; s: Sprawa; sp: SprawyCtx; bezObiektu?: boolean }) {
  const [otwarta, setOtwarta] = useState(false);
  const [notatka, setNotatka] = useState('');
  const dzis = dzisiaj();
  const po = czyPoTerminie(s, dzis);
  const zapisz = async (n: Sprawa) => { await stan.zapiszSprawe(n); setNotatka(''); sp.odswiez(); };
  return (
    <div class={`sprawa ${po ? 'po' : ''} ${s.status === 'zalatwiona' ? 'zamknieta' : ''}`}>
      <div class="klik" onClick={() => setOtwarta(!otwarta)}>
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <b>{RODZAJ[s.rodzaj].ikona} {bezObiektu ? '' : `${sp.nazwa(s)}: `}{s.opis}</b>
          {s.wazne && czyOtwarta(s) && <span class="etykieta zolty">ważne</span>}
        </div>
        <p class="drobny">
          {RODZAJ[s.rodzaj].nazwa} · {STATUS[s.status]}
          {s.termin ? <span class={po ? 'czerwony' : ''}> · termin {dm(s.termin)}{po ? ' – PO TERMINIE' : ''}</span> : null}
          {s.zamknieto ? ` · załatwiono ${dm(s.zamknieto.slice(0, 10))}` : ''}
        </p>
      </div>
      {otwarta && (
        <div>
          <ul class="drobny">{s.historia.map((h) => <li>{new Date(h.kiedy).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} – {h.tekst}</li>)}</ul>
          <label>Notatka / postęp<input value={notatka} onInput={(e) => setNotatka((e.target as HTMLInputElement).value)} placeholder="np. zamówione u dostawcy, dostawa pt" /></label>
          <div class="rzad">
            {notatka.trim() && <button onClick={() => zapisz(dodajNotatke(s, notatka.trim()))}>Dodaj notatkę</button>}
            {s.status === 'otwarta' && <button onClick={() => zapisz(zmienStatus(s, 'w_toku', undefined, notatka.trim() || undefined))}>W toku</button>}
            {s.status !== 'zalatwiona' && <button class="glowny" onClick={() => zapisz(zmienStatus(s, 'zalatwiona', undefined, notatka.trim() || undefined))}>Załatwione</button>}
            {s.status === 'zalatwiona' && <button onClick={() => zapisz(zmienStatus(s, 'otwarta', undefined, 'otwarto ponownie'))}>Otwórz ponownie</button>}
            <button class="niebezpieczny" onClick={async () => { if (confirm('Usunąć sprawę bez śladu? (Zwykle lepiej „Załatwione”.)')) { await stan.usunSprawe(s.id); sp.odswiez(); ctx.setKomunikat('Usunięto sprawę.'); } }}>Usuń</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Sprawy({ ctx, cfg, sp }: { ctx: Ctx; cfg: Config; sp: SprawyCtx }) {
  const [filtr, setFiltr] = useState<RodzajSprawy | 'wszystkie'>('wszystkie');
  const [zamkniete, setZamkniete] = useState(false);
  const [nowa, setNowa] = useState(false);
  const dzis = dzisiaj();
  const pasuje = (s: Sprawa) => filtr === 'wszystkie' || s.rodzaj === filtr;
  const otwarte = sortujSprawy(sp.lista.filter((s) => czyOtwarta(s) && pasuje(s)), dzis);
  const zam = sp.lista.filter((s) => !czyOtwarta(s) && pasuje(s)).sort((a, b) => (b.zamknieto ?? '').localeCompare(a.zamknieto ?? ''));
  const tekst = tekstSpraw(sp.lista, sp.nazwa, dzis, filtr === 'wszystkie' ? undefined : filtr);
  return (
    <>
      <div class="karta">
        <p class="drobny">Sprawy nie zerują się co miesiąc – wiszą do „Załatwione”. Otwarte pokazują się przy obiekcie, w planie tygodnia („przy okazji”) i w kalendarzu.</p>
        <div class="rzad">
          <button class="glowny" onClick={() => setNowa(!nowa)}>{nowa ? 'Zwiń' : '+ Nowa sprawa'}</button>
          <button onClick={() => kopiuj(tekst, ctx)}>Kopiuj listę</button>
          <button onClick={() => udostepnij(tekst, 'Sprawy', ctx)}>Udostępnij…</button>
        </div>
        {nowa && <FormularzSprawy ctx={ctx} cfg={cfg} sp={sp} />}
      </div>
      {(sp.mag.logistyka.some(czyOtwartaLog) || sp.mag.mundury.some(czyOtwartyMundur)) && (
        <div class="karta">
          <p>📦 Magazyn / logistyka: otwartych pozycji <b>{sp.mag.logistyka.filter(czyOtwartaLog).length}</b>, zamówień mundurowych <b>{sp.mag.mundury.filter(czyOtwartyMundur).length}</b>. Przy obiektach pokazują się razem ze sprawami.</p>
          <button class="przycisk maly" onClick={() => ctx.setZakladka('magazyn')}>Otwórz Magazyn ›</button>
        </div>
      )}
      <div class="filtry">
        <button class={`chip ${filtr === 'wszystkie' ? 'aktywny' : ''}`} onClick={() => setFiltr('wszystkie')}>Wszystkie ({sp.lista.filter(czyOtwarta).length})</button>
        {RODZAJE.map((r) => {
          const n = sp.lista.filter((s) => czyOtwarta(s) && s.rodzaj === r.id).length;
          return n || filtr === r.id ? <button class={`chip ${filtr === r.id ? 'aktywny' : ''}`} onClick={() => setFiltr(r.id)}>{r.ikona} {r.nazwa} ({n})</button> : null;
        })}
      </div>
      <div class="karta">
        {otwarte.length ? otwarte.map((s) => <KartaSprawy ctx={ctx} s={s} sp={sp} />) : <p class="ok">Brak otwartych spraw.</p>}
      </div>
      {zam.length > 0 && (
        <div class="karta">
          <button class="przycisk maly" onClick={() => setZamkniete(!zamkniete)}>{zamkniete ? 'Zwiń załatwione' : `Załatwione (${zam.length})`}</button>
          {zamkniete && zam.map((s) => <KartaSprawy ctx={ctx} s={s} sp={sp} />)}
        </div>
      )}
    </>
  );
}

function InstrukcjaSkrotu() {
  return (
    <div class="formularz drobny">
      <p><b>Jednorazowo na iPhonie</b> (Kalendarz i Skróty to aplikacje Apple – dane idą tylko do Twojego iCloud):</p>
      <ol>
        <li>Kalendarz → Kalendarze → Dodaj kalendarz → konto iCloud → nazwa <b>{NAZWA_KALENDARZA}</b>.</li>
        <li>Skróty → + → nazwa skrótu dokładnie <b>{NAZWA_SKROTU}</b>.</li>
        <li>Akcja „Pobierz słownik z” → <i>Wejście skrótu</i>.</li>
        <li>„Pobierz wartość słownika” klucz <b>od</b> → „Pobierz daty z” (wynik) → zmienna <i>Od</i>. To samo dla klucza <b>do</b> → zmienna <i>Do</i>.</li>
        <li>„Znajdź wydarzenia kalendarza”: Kalendarz jest {NAZWA_KALENDARZA}, Data początku jest pomiędzy <i>Od</i> a <i>Do</i> (dodaj 1 dzień do <i>Do</i>: „Dostosuj datę” +1 dzień).</li>
        <li>„Usuń wydarzenia” (znalezione) – iOS zapyta o potwierdzenie.</li>
        <li>„Pobierz wartość słownika” klucz <b>wydarzenia</b> → „Powtórz z każdym”. W środku „Pobierz wartość słownika”: <b>tytul</b>, <b>notatki</b>, <b>caly</b>.</li>
        <li>„Jeżeli” <b>caly</b> jest prawdą: „Dodaj nowe wydarzenie” – kalendarz {NAZWA_KALENDARZA}, cały dzień, początek i koniec = <b>data</b> (przez „Pobierz daty z”), tytuł, notatki.</li>
        <li>„W przeciwnym razie”: „Dodaj nowe wydarzenie” – kalendarz {NAZWA_KALENDARZA}, bez „cały dzień”, początek = <b>poczatek</b>, koniec = <b>koniec</b> (oba przez „Pobierz daty z”; format „RRRR-MM-DD GG:MM”, noc kończy się następnego dnia), tytuł, notatki.</li>
      </ol>
      <p>Potem przycisk „Do kalendarza (Skrót)” otwiera Skróty z planem; skrót podmienia tylko wydarzenia kalendarza {NAZWA_KALENDARZA} w danym tygodniu, więc ponowne wysłanie aktualizuje plan bez duplikatów. Inne kalendarze nie są ruszane.</p>
      <p>Bez Skrótu: „Plik .ics” → Kalendarz → „Dodaj wszystkie” (wybierz {NAZWA_KALENDARZA}). Ponowny import tego samego tygodnia może zdublować wydarzenia.</p>
    </div>
  );
}

/** Pozycje magazynu/logistyki przypięte do obiektu – razem ze sprawami. */
export function LogistykaObiektu({ ctx, sp, idRof, krotko }: { ctx: Ctx; sp: SprawyCtx; idRof: number; krotko?: boolean }) {
  const { logistyka, mundury } = pozycjeObiektu(sp.mag, idRof);
  if (!logistyka.length && !mundury.length) return null;
  if (krotko) return <p class="drobny">📦 {[...logistyka.map((x) => `${RODZAJ_LOG[x.rodzaj].ikona} ${x.przedmioty.join(', ') || x.tytul}`), ...mundury.map((z) => `👕 ${z.pracownik}`)].join(' · ')}</p>;
  return (
    <div class="karta">
      <b>📦 Magazyn / logistyka</b>
      {logistyka.map((x) => <p class="drobny">{RODZAJ_LOG[x.rodzaj].ikona} {x.przedmioty.join(', ') || x.tytul}{x.ilosc ? ` × ${x.ilosc}` : ''} – {STATUS_LOG[x.status]}</p>)}
      {mundury.map((z) => <p class="drobny">👕 {z.pracownik}: {z.elementy.join(', ')} – {STATUS_MUNDUR[z.status]}</p>)}
      <button class="przycisk maly" onClick={() => ctx.setZakladka('magazyn')}>Zmień status w Magazynie ›</button>
    </div>
  );
}
