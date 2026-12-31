// „Gdzie jechać” (ranking najbliższych wizyt) i „Moje nieobecności” (urlop / L4 / inne wolne, cele norm po odliczeniu).
import { useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { MiesiacKontroli } from '../store/stan';
import { statystykaMiesiaca } from '../core/statystyki';
import { NORMA, POZYCJE, type NormaId, type ObiektKontroli } from '../core/kontrole';
import { planTras, tekstPlanuTras } from '../core/planTras';
import { OPIS_PRIORYTETU, maPowod, poDrodze, rekomendacje, wgTras, type Rekomendacja } from '../core/rekomendacje';
import {
  DNI_NA_CWIARTKE, TYP_NIEOBECNOSCI, czyWeekend, dniMiesiaca, fmtUlamek, najblizszyDzienPracy, nieobecnoscDnia, swieto, tempo,
  type Nieobecnosc, type TypNieobecnosci, type Zaokraglenie,
} from '../core/nieobecnosci';
import { RODZAJ, czyAlertowa, czyOtwarta, czyPoTerminie, sortujSprawy, type Sprawa } from '../core/sprawy';
import { czyOtwartaLog, poTerminie, type Magazyn } from '../core/magazyn';
import { powiazane } from '../core/powiazania';
import { PrzyciskTymczasowy } from './tymczasowy';

const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const DNI_KR = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const dzienTyg = (d: string) => DNI_KR[new Date(`${d}T12:00:00Z`).getUTCDay()];

export function dzisiaj(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Chip({ aktywny, onClick, children }: { aktywny: boolean; onClick: () => void; children: preact.ComponentChildren }) {
  return <button class={`chip ${aktywny ? 'aktywny' : ''}`} onClick={onClick}>{children}</button>;
}

/** Pasek: dziś wolne / tempo do końca miesiąca. Wspólny dla „Gdzie jechać” i „Nieobecności”. */
function KartaTempa({ m }: { m: MiesiacKontroli }) {
  const dzis = dzisiaj();
  if (m.okres < dzis.slice(0, 7)) return null;
  const odDnia = m.okres > dzis.slice(0, 7) ? `${m.okres}-01` : dzis;
  const brak = m.wynik.normy.reduce((s, n) => s + n.brakuje, 0);
  const brakPuli = Math.max(0, m.wynik.podsumowanie.normyCel - m.wynik.podsumowanie.normyWykonane);
  const brakOb = m.wynik.podsumowanie.pozycjeBrak; // kontrole obiektów po odliczeniu urlopu / L4
  const t = tempo(m.nieobecnosci, m.okres, odDnia, brakPuli, brakOb);
  return (
    <div class="karta">
      <h3>Tempo do końca miesiąca</h3>
      <div class="kafle">
        <div><b>{t.pozostaleRobocze}</b><span>dni pracy zostało</span></div>
        <div class={brakPuli ? 'zolty' : ''}><b>{brakPuli}</b><span>kontroli normowych brakuje</span></div>
        <div class={brakOb ? 'zolty' : ''}><b>{brakOb}</b><span>kontroli obiektów brakuje</span></div>
      </div>
      {t.pozostaleRobocze > 0 ? (
        <p class="drobny">Na 1 dzień pracy: <b>{fmtUlamek(t.kontroliNaDzien ?? 0)}</b> kontroli normowej i <b>{fmtUlamek(t.obiektowNaDzien ?? 0)}</b> kontroli obiektu. Dni pracy = robocze bez świąt i bez Twoich nieobecności.{m.celeObiektow.naObiekt ? ` Kontrole obiektów już po odliczeniu ${m.celeObiektow.naObiekt} na obiekt (urlop / L4).` : ''}{brak !== brakPuli ? ` (Po normach osobno brakuje ${brak} – wskaż w Nieobecnościach, które kontrole odpuszczasz.)` : ''}</p>
      ) : <p class="zolty">Brak dni pracy do końca miesiąca.</p>}
    </div>
  );
}

function PlanTrasKarty({ m, plan, pomin, komunikat, otworzPanel, odswiez }: { m: MiesiacKontroli; plan: ReturnType<typeof planTras>; pomin: (z: { dni?: string[]; obiekty?: number[] }) => Promise<void>; komunikat: (t: string) => void; otworzPanel: (id: number) => void; odswiez: () => void }) {
  const pominieteDni = m.dane.planPominiecia?.dni ?? [];
  const pominieteOb = m.dane.planPominiecia?.obiekty ?? [];
  const kopiuj = async (data?: string) => {
    const tekst = tekstPlanuTras(plan, data);
    try { await navigator.clipboard.writeText(tekst); komunikat('Skopiowano plan.'); }
    catch { komunikat('Nie udało się skopiować.'); }
  };
  return (
    <>
      <div class="karta">
        <h3>Plan tras</h3>
        <div class="kafle">
          <div class={plan.obiektyWTyle ? 'zolty' : ''}><b>{plan.obiektyWTyle}</b><span>obiektów w tyle</span></div>
          <div><b>{plan.wizytZostalo}</b><span>wizyt zostało</span></div>
          <div><b>{fmtUlamek(plan.srednioDziennie)}</b><span>średnio dziennie</span></div>
        </div>
        <p class="drobny">Wizyty jak w pokryciu: ta sama doba i przerwa do ok. 4 h to jedna wizyta. Plan od {dm(plan.od)} do końca miesiąca, tylko dni robocze bez Twoich nieobecności. Bez map - kolejność z pola trasy.</p>
        <div class="rzad">
          <button class="przycisk maly" onClick={() => kopiuj(plan.dni[0]?.data)}>Kopiuj plan dnia</button>
          <button class="przycisk maly" onClick={() => kopiuj()}>Kopiuj cały plan</button>
        </div>
        {(pominieteDni.length > 0 || pominieteOb.length > 0) && (
          <p class="drobny">Pominięte: {pominieteDni.map(dm).join(', ')}{pominieteDni.length && pominieteOb.length ? ' · ' : ''}{pominieteOb.length ? `${pominieteOb.length} obiektów` : ''} <button class="przycisk maly" onClick={() => pomin({ dni: [], obiekty: [] })}>Przywróć</button></p>
        )}
      </div>
      {plan.dni.map((d) => (
        <div class="karta">
          <div class="rzad miedzy" style={{ margin: 0 }}>
            <h3>{d.dzien} {dm(d.data)}</h3>
            <span class="etykieta">ok. {d.wizyt} wiz.</span>
          </div>
          {d.trasy.map((t) => (
            <div>
              <p class="drobny"><b>{t.trasa === 'Osobno' ? 'Osobno' : t.trasa}</b></p>
              {t.obiekty.map((o) => (
                <div class="wpis">
                  <div class="klik" onClick={() => otworzPanel(o.idRof)}>
                    <div><b>{o.nazwa}</b></div>
                    <div class="drobny">{o.powod}</div>
                  </div>
                  <span class="rzad" style={{ margin: 0 }}>
                    <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => pomin({ obiekty: [...pominieteOb, o.idRof] })}>Pomiń</button>
                    {m.config.obiekty.find((x) => x.idRof === o.idRof) && <PrzyciskTymczasowy cfg={m.config.obiekty.find((x) => x.idRof === o.idRof)!} odswiez={odswiez} komunikat={komunikat} />}
                  </span>
                </div>
              ))}
            </div>
          ))}
          <button class="przycisk maly" onClick={() => pomin({ dni: [...pominieteDni, d.data] })}>Pomiń dzień</button>
        </div>
      ))}
      {!plan.dni.length && <div class="karta ok">Brak dni do zaplanowania albo wszystkie obiekty mają komplet wizyt.</div>}
    </>
  );
}

// ======================= GDZIE JECHAĆ =======================

export function GdzieJechac({ m, sprawy, mag, otworzNieobecnosci, otworzPanel, odswiez, komunikat }: { m: MiesiacKontroli; sprawy: Sprawa[]; mag: Magazyn; otworzNieobecnosci: () => void; otworzPanel: (idRof: number) => void; odswiez: () => void; komunikat: (t: string) => void }) {
  const [tryb, setTryb] = useState<'ranking' | 'trasy'>('ranking');
  const [wszystkie, setWszystkie] = useState(false);
  const dzis = dzisiaj();
  const plan = planTras(m.wynik, m.config, m.dane, m.nieobecnosci, dzis, m.dane.wiersze, m.rofWiersze, m.rofPoprzedni);
  const pomin = async (zmiana: { dni?: string[]; obiekty?: number[] }) => {
    const obecne = m.dane.planPominiecia ?? {};
    await stan.zapiszKontrole({ ...m.dane, planPominiecia: { dni: zmiana.dni ?? obecne.dni, obiekty: zmiana.obiekty ?? obecne.obiekty } });
    odswiez();
  };
  if (!m.config.obiekty.length) return <div class="karta">Brak obiektów. Zaimportuj konfiguracja_start.json.</div>;

  const stat = statystykaMiesiaca(m.dane, m.config, { wynik: m.wynik });
  const lista = rekomendacje({ wynik: m.wynik, stat, cfg: m.config, sprawy, magazyn: mag, dzis });
  const zPowodem = lista.filter(maPowod);
  const widoczne = wszystkie ? lista : zPowodem.length ? zPowodem : lista.slice(0, 5);

  const dzisWolne = nieobecnoscDnia(m.nieobecnosci, dzis);
  const nastepny = najblizszyDzienPracy(m.nieobecnosci, dzis);
  const poKoncu = nastepny && !nastepny.startsWith(m.okres) && m.okres === dzis.slice(0, 7);

  return (
    <>
      <PlanTrasKarty m={m} plan={plan} pomin={pomin} komunikat={komunikat} otworzPanel={otworzPanel} odswiez={odswiez} />
      <OknoBrakow m={m} sprawy={sprawy} mag={mag} otworzPanel={otworzPanel} odswiez={odswiez} komunikat={komunikat} />
      {dzisWolne && (
        <div class="karta ostrzezenie">
          <b>Dziś: {TYP_NIEOBECNOSCI[dzisWolne.typ].nazwa}{dzisWolne.od !== dzisWolne.do ? ` (${dm(dzisWolne.od)}–${dm(dzisWolne.do)})` : ''}</b>
          <p class="drobny">Podpowiedzi dotyczą najbliższego dnia pracy: {nastepny ? `${dzienTyg(nastepny)} ${dm(nastepny)}` : 'brak w ciągu 60 dni'}.</p>
        </div>
      )}
      {!dzisWolne && nastepny && nastepny !== dzis && <p class="drobny">Dziś dzień wolny od pracy. Najbliższy dzień pracy: {dzienTyg(nastepny)} {dm(nastepny)}.</p>}
      {poKoncu && <p class="zolty">Najbliższy dzień pracy wypada już w kolejnym miesiącu – w tym miesiącu nie zdążysz z wizytami.</p>}
      {m.okres !== dzis.slice(0, 7) && <p class="drobny">Ranking dla miesiąca {stan.nazwaOkresuKrotka(m.okres)} (dni od wizyty liczone od dziś).</p>}

      <div class="filtry">
        <Chip aktywny={tryb === 'ranking'} onClick={() => setTryb('ranking')}>Ranking</Chip>
        <Chip aktywny={tryb === 'trasy'} onClick={() => setTryb('trasy')}>Wg tras</Chip>
        <Chip aktywny={wszystkie} onClick={() => setWszystkie(!wszystkie)}>Pokaż wszystkie ({lista.length})</Chip>
      </div>

      {tryb === 'ranking' && widoczne.map((r, i) => <KartaRek r={r} nr={i + 1} lista={lista} otworz={() => otworzPanel(r.idRof)} ob={m.wynik.obiekty.find((o) => o.idRof === r.idRof)} />)}

      {tryb === 'trasy' && wgTras(widoczne).map((g) => (
        <div class="karta">
          <div class="rzad miedzy" style={{ margin: 0 }}>
            <h3>{g.trasa.startsWith('Osobno: ') ? g.trasa.slice(8) : `🧭 ${g.trasa}`}</h3>
            <span class="etykieta">{g.trasa.startsWith('Osobno: ') ? 'osobno' : `${g.zPowodem}/${g.obiekty.length} z powodem`}</span>
          </div>
          {g.obiekty.map((r) => (
            <div class="wpis klik" onClick={() => otworzPanel(r.idRof)}>
              <div>
                <div><b>{r.nazwa}</b> › <span class="drobny">· {r.wizytyMies} wiz. · {r.dniOd === undefined ? 'brak wizyty 2 mies.' : `${r.dniOd} dni temu`}</span></div>
                <div class={`drobny ${r.wymagaWizyty ? 'zolty' : ''}`}>{r.powod}</div>
              </div>
            </div>
          ))}
          {!g.trasa.startsWith('Osobno: ') && g.zPowodem >= 2 && <p class="drobny ok">Jednym wyjazdem: {g.obiekty.filter(maPowod).slice(0, 3).map((r) => r.nazwa).join(' → ')}</p>}
        </div>
      ))}

      {m.wynik.obiekty.length > 0 && !zPowodem.length && <div class="karta ok">Wszystkie obiekty odwiedzone, checklisty i sprawy domknięte. Kolejność wg liczby wizyt i czasu od ostatniej.</div>}

      <KartaTempa m={m} />
      <div class="karta">
        <p class="drobny">
          Kolejność: 1) nieodwiedzone w cyklu (miesięczne – w tym miesiącu; dwumiesięczne – w tym i poprzednim), 2) mniej wizyt i dłużej od ostatniej,
          3) brak godzin do normy minimalnej (czas na obiekcie wg ERPS), 4) braki checklisty (alkomat, spotkanie, pilot, szkolenie) i sprawy / logistyka na miejscu.
          Wizyty wg ERPS – po imporcie nowego raportu ranking się aktualizuje. Twoje urlopy / L4 wyłączają dni z podpowiedzi.
        </p>
        <button class="przycisk maly" onClick={otworzNieobecnosci}>🏖 Moje nieobecności{m.obecnosc.wolne ? ` (${m.obecnosc.wolne} dni)` : ''}</button>
      </div>
    </>
  );
}

function KartaRek({ r, nr, lista, otworz, ob }: { r: Rekomendacja; nr: number; lista: Rekomendacja[]; otworz: () => void; ob?: ObiektKontroli }) {
  const szary = r.odpuszczony && !r.naMiejscu.length;
  const obok = poDrodze(lista, r);
  return (
    <div class={`karta klik ${(r.priorytet === 1 || r.priorytet === 5) && !szary ? 'ostrzezenie' : ''} ${szary ? 'wyszarz' : ''}`} onClick={otworz}>
      <div class="rzad miedzy" style={{ margin: 0 }}>
        <b>{nr}. {r.nazwa} ›</b>
        <span class={`etykieta ${(r.priorytet === 1 || r.priorytet === 5) && !szary ? 'zolty' : ''}`}>{szary ? 'Odpuszczony (urlop / L4)' : OPIS_PRIORYTETU[r.priorytet]}</span>
      </div>
      <p class="drobny" style={{ margin: '2px 0' }}>
        🧭 {r.trasa} · {r.wizytyMies} {r.wizytyMies === 1 ? 'wizyta' : 'wizyt'} w mies. · {r.dniOd === undefined ? 'brak wizyty w 2 mies.' : r.dniOd === 0 ? 'dziś' : `${r.dniOd} dni od wizyty`}
      </p>
      <p style={{ margin: '2px 0', fontSize: 14 }}>{r.powod}</p>
      {ob && (
        <p class="drobny" style={{ margin: '2px 0' }}>
          ✅ {ob.pozycje.map((p) => `${POZYCJE.find((x) => x.id === p.pozycja)!.skrot} ${p.stan === 'zrobione' ? '✓' : p.stan === 'poprzedni' ? '↺' : p.stan === 'nie_dotyczy' ? '–' : '·'}`).join('  ')}{ob.brakuje ? ' · stuknij, aby oznaczyć' : ''}
        </p>
      )}
      {obok.length > 0 && <p class="drobny ok" style={{ margin: '2px 0' }}>Po drodze z trasy {r.trasa}: {obok.map((x) => x.nazwa).join(', ')}</p>}
    </div>
  );
}

/** Okno na ekranie głównym: zgłoszone braki (kadrowe, wyposażenie, usterki), ważne i po terminie + pilna logistyka. */
function OknoBrakow({ m, sprawy, mag, otworzPanel, odswiez, komunikat }: { m: MiesiacKontroli; sprawy: Sprawa[]; mag: Magazyn; otworzPanel: (idRof: number) => void; odswiez: () => void; komunikat: (t: string) => void }) {
  const [wszystkie, setWszystkie] = useState(false);
  const dzis = dzisiaj();
  const nazwa = (id?: number) => { const o = m.config.obiekty.find((x) => x.idRof === id); return o ? o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(id) : undefined; };
  const wiersze = [
    ...sortujSprawy(sprawy.filter((s) => czyAlertowa(s, dzis)), dzis).map((s) => ({ id: s.id, idRof: s.idRof, ikona: RODZAJ[s.rodzaj].ikona, tekst: s.opis, obiekt: nazwa(s.idRof) ?? s.obiektTekst ?? 'ogólne', po: czyPoTerminie(s, dzis), termin: s.termin, rodzaj: RODZAJ[s.rodzaj].nazwa })),
    ...mag.logistyka.filter((l) => czyOtwartaLog(l) && (l.pilne || poTerminie(l, dzis))).map((l) => ({ id: l.id, idRof: l.idRof, ikona: '📦', tekst: l.przedmioty.join(', ') || l.tytul, obiekt: nazwa(l.idRof) ?? l.obiektTekst ?? '?', po: poTerminie(l, dzis), termin: l.termin, rodzaj: l.pilne ? 'pilne – logistyka' : 'logistyka po terminie' })),
  ];
  // ta sama rzecz jako sprawa i pozycja magazynu (ten sam obiekt, podobny opis) – jeden wiersz
  const pokazane: typeof wiersze = [];
  for (const w of wiersze) {
    const p = powiazane(w.id, sprawy, mag);
    if (pokazane.some((x) => p.sprawy.includes(x.id) || p.logistyka.includes(x.id))) continue;
    pokazane.push(w);
  }
  wiersze.length = 0;
  wiersze.push(...pokazane);
  if (!wiersze.length) return null;
  const odhacz = async (id: string, tekst: string) => {
    const n = await stan.zamknijZPowiazanymi(id);
    komunikat(`✓ Załatwione: ${tekst}${n > 1 ? ` (razem z ${n - 1} powiązaną pozycją)` : ''}. Cofniesz w Sprawach / Magazynie.`);
    odswiez();
  };
  const kadra = sprawy.filter((s) => czyOtwarta(s) && s.rodzaj === 'kadra').length;
  const wyp = sprawy.filter((s) => czyOtwarta(s) && s.rodzaj === 'wyposazenie').length;
  const widoczne = wszystkie ? wiersze : wiersze.slice(0, 5);
  return (
    <div class="karta ostrzezenie">
      <div class="rzad miedzy" style={{ margin: 0 }}>
        <h3>⚠ Braki na obiektach ({wiersze.length})</h3>
        <span class="drobny">👥 {kadra} · 🧰 {wyp}</span>
      </div>
      {widoczne.map((w) => (
        <div class={`wpis ${w.idRof !== undefined ? 'klik' : ''}`} onClick={() => w.idRof !== undefined && otworzPanel(w.idRof)}>
          <button class="przycisk maly" style={{ marginTop: 0, minWidth: 44 }} aria-label="Odhacz jako załatwione" onClick={(e) => { e.stopPropagation(); odhacz(w.id, `${w.obiekt}: ${w.tekst}`); }}>✓</button>
          <div style={{ flex: 1 }}>
            <div>{w.ikona} <b>{w.obiekt}</b>: {w.tekst}{w.idRof !== undefined ? ' ›' : ''}</div>
            <div class={`drobny ${w.po ? 'czerwony' : ''}`}>{w.rodzaj}{w.termin ? ` · termin ${dm(w.termin)}${w.po ? ' – PO TERMINIE' : ''}` : ''}</div>
          </div>
        </div>
      ))}
      {wiersze.length > 5 && <button class="przycisk maly" onClick={() => setWszystkie(!wszystkie)}>{wszystkie ? 'Zwiń' : `Pokaż wszystkie (${wiersze.length})`}</button>}
    </div>
  );
}

// ======================= NIEOBECNOŚCI =======================

export function Nieobecnosci({ ctx, m, odswiez }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void }) {
  const pocz = dzisiaj().startsWith(m.okres) ? dzisiaj() : `${m.okres}-01`;
  const [od, setOd] = useState(pocz);
  const [doD, setDo] = useState(pocz);
  const [typ, setTyp] = useState<TypNieobecnosci>('urlop');
  const [uwagi, setUwagi] = useState('');
  const ob = m.obecnosc;
  const c = m.cele;
  const co = m.celeObiektow;
  const wMies = m.nieobecnosci.filter((n) => n.od <= `${m.okres}-31` && n.do >= `${m.okres}-01`);

  const dodaj = async () => {
    const koniec = doD || od;
    if (!od || koniec < od) return ctx.setKomunikat('Data „do” nie może być przed „od”.');
    const kolizja = m.nieobecnosci.find((n) => n.od <= koniec && n.do >= od);
    if (kolizja && !confirm(`Zakres nachodzi na wpis ${TYP_NIEOBECNOSCI[kolizja.typ].nazwa} ${dm(kolizja.od)}–${dm(kolizja.do)}. Dodać mimo to? (Dzień liczy się raz.)`)) return;
    const n: Nieobecnosc = { id: crypto.randomUUID(), od, do: koniec, typ, uwagi: uwagi.trim() || undefined, utworzono: new Date().toISOString() };
    await stan.zapiszNieobecnosci([...m.nieobecnosci, n]);
    setUwagi('');
    ctx.setKomunikat(`Dodano: ${TYP_NIEOBECNOSCI[typ].nazwa} ${dm(od)}${koniec !== od ? `–${dm(koniec)}` : ''}.`);
    odswiez();
  };
  const usun = async (id: string) => {
    if (!confirm('Usunąć wpis nieobecności?')) return;
    await stan.zapiszNieobecnosci(m.nieobecnosci.filter((n) => n.id !== id));
    odswiez();
  };
  const ustawTryb = async (t: Zaokraglenie) => {
    const cfg = await stan.wczytajConfig();
    await stan.zapiszConfig({ ...cfg, zaokraglenieNorm: t });
    odswiez();
  };
  const odpusc = async (id: NormaId, zmiana: number) => {
    const obecne: Partial<Record<NormaId, number>> = Object.fromEntries(c.normy.filter((n) => n.odpuszczone).map((n) => [n.id, n.odpuszczone]));
    const n = c.normy.find((x) => x.id === id)!;
    const nowa = n.odpuszczone + zmiana;
    if (nowa < 0 || nowa > n.baza) return;
    const g = c.grupy.find((x) => x.id === n.grupa)!;
    if (zmiana > 0 && g.doWyboru <= 0) return ctx.setKomunikat(g.limit ? `Z grupy „${g.nazwa}” możesz odpuścić ${g.limit} – tyle wynika z pełnych 5 dni nieobecności.` : `Z „${g.nazwa}” przy tej nieobecności nic nie odpada (zaokrąglenie w dół).`);
    obecne[id] = nowa;
    await stan.zapiszKontrole({ ...m.dane, odpuszczone: obecne });
    odswiez();
  };
  const stanNormy = (id: NormaId) => m.wynik.normy.find((n) => n.norma.id === id);

  return (
    <>
      <div class="karta">
        <h3>Moje nieobecności – {stan.nazwaOkresuKrotka(m.okres)}</h3>
        <Kalendarz okres={m.okres} lista={m.nieobecnosci} />
        <div class="kafle">
          <div><b>{ob.robocze}</b><span>dni roboczych</span></div>
          <div class={ob.absencja ? 'zolty' : ''}><b>{ob.absencja}</b><span>urlop + L4 (robocze)</span></div>
          <div class={ob.cwiartki ? 'zolty' : ''}><b>−{ob.cwiartki}/4</b><span>odpada</span></div>
          <div><b>{fmtUlamek(ob.wsp)}</b><span>współczynnik</span></div>
        </div>
        <p class="drobny">
          Za każde pełne {DNI_NA_CWIARTKE} dni roboczych urlopu / L4 odpada 1/4 norm i kontroli obiektów: {ob.absencja} dni → {ob.cwiartki} × 1/4 → współczynnik {fmtUlamek(ob.wsp)}.
          {ob.cwiartki < 4 && ob.absencja > 0 ? ` Do kolejnej 1/4 brakuje ${ob.doNastepnej} dni.` : ''}
          {ob.wgTypu.inne ? ` Inne wolne (${ob.wgTypu.inne} dni) nie zmniejsza norm – tylko wyłącza dni z planu i tempa.` : ''} Weekendy i święta ustawowe nie są liczone.
        </p>
      </div>

      <div class="karta">
        <h3>Dodaj nieobecność</h3>
        <div class="rzad">
          <label>Od<input type="date" value={od} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setOd(v); if (!doD || doD < v) setDo(v); }} /></label>
          <label>Do<input type="date" value={doD} onInput={(e) => setDo((e.target as HTMLInputElement).value)} /></label>
        </div>
        <div class="filtry">
          {(Object.keys(TYP_NIEOBECNOSCI) as TypNieobecnosci[]).map((t) => <Chip aktywny={typ === t} onClick={() => setTyp(t)}>{TYP_NIEOBECNOSCI[t].nazwa}</Chip>)}
        </div>
        <label>Uwagi (opcjonalnie)<input value={uwagi} onInput={(e) => setUwagi((e.target as HTMLInputElement).value)} placeholder="np. urlop wypoczynkowy" /></label>
        <button class="glowny" onClick={dodaj}>Dodaj</button>
        {wMies.map((n) => (
          <div class="wpis">
            <div>
              <b>{TYP_NIEOBECNOSCI[n.typ].nazwa}</b> {dm(n.od)}{n.do !== n.od ? `–${dm(n.do)}` : ''}
              {n.uwagi && <div class="drobny">{n.uwagi}</div>}
            </div>
            <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => usun(n.id)}>✕</button>
          </div>
        ))}
        {!wMies.length && <p class="drobny">Brak nieobecności w tym miesiącu.</p>}
      </div>

      <div class="karta">
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <h3>Normy kontroli</h3>
          <b class={c.korekta ? 'zolty' : ''}>{c.celSuma}{c.korekta ? ` z ${c.bazaSuma}` : ''}</b>
        </div>
        <p class="drobny">Za każde pełne {DNI_NA_CWIARTKE} dni odpada 1/4 w każdej grupie osobno, zaokrąglone {c.tryb === 'dol' ? 'w dół' : 'matematycznie'}. Popołudniówki, nocki i druga zmiana to jedna pula (5 w miesiącu → 1 za każde 5 dni). Rotacja, obserwacja i prowokacja liczone osobno.{c.redukcja ? ` Razem o ${c.redukcja} ${c.redukcja === 1 ? 'kontrolę' : 'kontrole'} mniej.` : ''}</p>
        {c.korekta && c.grupy.map((g) => <p class="drobny">• {g.nazwa}: {g.baza} × 1/4 × {ob.cwiartki} = {fmtUlamek(g.baza * (1 - c.wsp))} → odpada <b>{g.limit}</b>{g.limit ? (g.doWyboru ? <span class="zolty"> (do wskazania {g.doWyboru})</span> : <span class="ok"> ✓</span>) : ''}</p>)}
        <div class="filtry">
          <Chip aktywny={c.tryb === 'dol'} onClick={() => ustawTryb('dol')}>Zaokrąglaj w dół</Chip>
          <Chip aktywny={c.tryb === 'mat'} onClick={() => ustawTryb('mat')}>Matematycznie</Chip>
        </div>
        {c.redukcja > 0 && <p><b>Wybierz, które odpuszczasz</b>{c.doWyboru ? <span class="zolty"> – do wskazania: {c.doWyboru}</span> : <span class="ok"> ✓</span>}</p>}
        <div class="tabela-owijka" style={{ border: 0 }}>
          <table>
            <thead><tr><th>Norma</th><th class="liczba">Baza</th><th class="liczba">× wsp.</th>{c.redukcja > 0 && <th class="liczba">Odpuść</th>}<th class="liczba">Cel</th><th class="liczba">Jest</th></tr></thead>
            <tbody>
              {c.normy.map((n) => (
                <tr>
                  <td>{NORMA[n.id].nazwa}</td>
                  <td class="liczba">{n.baza}</td>
                  <td class="liczba">{fmtUlamek(n.dokladnie)}</td>
                  {c.redukcja > 0 && (
                    <td class="liczba">
                      <span class="licznik">
                        <button disabled={!n.odpuszczone} onClick={() => odpusc(n.id, -1)} aria-label="mniej">−</button>
                        <b>{n.odpuszczone}</b>
                        <button disabled={n.odpuszczone >= n.baza || (c.grupy.find((g) => g.id === n.grupa)?.doWyboru ?? 0) <= 0} onClick={() => odpusc(n.id, 1)} aria-label="więcej">+</button>
                      </span>
                    </td>
                  )}
                  <td class="liczba"><b>{n.cel}</b></td>
                  <td class="liczba">{stanNormy(n.id)?.wykonano ?? 0}</td>
                </tr>
              ))}
              <tr><td><b>Razem</b></td><td class="liczba"><b>{c.bazaSuma}</b></td><td class="liczba"><b>{fmtUlamek(c.dokladnieSuma)}</b></td>{c.redukcja > 0 && <td class="liczba"><b>{c.wybrano}/{c.redukcja}</b></td>}<td class="liczba"><b>{c.celSuma}</b></td><td class="liczba"><b>{m.wynik.podsumowanie.normyWykonane}</b></td></tr>
            </tbody>
          </table>
        </div>
        {c.doWyboru > 0 && <p class="drobny">Dopóki nie wskażesz wszystkich, licznik łączny używa celu {c.celSuma}, a plan tygodnia podpowiada pełne normy.</p>}
      </div>

      <div class="karta">
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <h3>Kontrole obiektów</h3>
          <b class={co.naObiekt ? 'zolty' : ''}>−{co.naObiekt} na obiekt</b>
        </div>
        <p class="drobny">
          Obiektów nie odpuszczasz. Na każdym obiekcie za każde 5 dni urlopu / L4 możesz odpuścić 1 kontrolę w miesiącu (alkomat, spotkanie, test pilota lub szkolenie – dowolną).
          {' '}Liczone na Twoją korzyść: 4 dni = 1, 9–10 dni = 2, 14–15 = 3, 19+ = 4.
        </p>
        <p>Urlop + L4: <b>{co.absencja}</b> dni → na każdym obiekcie możesz odpuścić <b class={co.naObiekt ? 'zolty' : ''}>{co.naObiekt}</b> {co.naObiekt === 1 ? 'kontrolę' : 'kontrole'}.{co.doNastepnej ? <span class="drobny"> Do kolejnej brakuje {co.doNastepnej} {co.doNastepnej === 1 ? 'dnia' : 'dni'}.</span> : ''}</p>
        {co.naObiekt > 0 && (() => {
          const ob = m.wynik.obiekty;
          const pokryte = ob.reduce((s, o) => s + o.odpuszczone, 0);
          const zamkniete = ob.filter((o) => o.odpuszczone > 0 && o.brakuje === 0).length;
          return <p class="drobny">Braki obiektów: {ob.reduce((s, o) => s + o.brakujeBazowo, 0)} → po odliczeniu <b>{m.wynik.podsumowanie.pozycjeBrak}</b> (urlop / L4 pokrywa {pokryte}; obiekty zamknięte dzięki temu: {zamkniete}). Aplikacja odlicza sama – nie trzeba nic wybierać.</p>;
        })()}
      </div>
      <KartaTempa m={m} />
    </>
  );
}

function Kalendarz({ okres, lista }: { okres: string; lista: Nieobecnosc[] }) {
  const dni = dniMiesiaca(okres);
  const przesun = (new Date(`${dni[0]}T12:00:00Z`).getUTCDay() + 6) % 7; // poniedziałek = 0
  const dzis = dzisiaj();
  return (
    <div class="kal">
      {['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map((d) => <div class="kal-nag">{d}</div>)}
      {Array.from({ length: przesun }, () => <div />)}
      {dni.map((d) => {
        const n = nieobecnoscDnia(lista, d);
        const sw = swieto(d);
        const kl = n ? `wolne-${n.typ}` : sw ? 'swieto' : czyWeekend(d) ? 'weekend' : '';
        return (
          <div class={`kal-d ${kl} ${d === dzis ? 'dzis' : ''}`} title={n ? TYP_NIEOBECNOSCI[n.typ].nazwa : sw ?? ''}>
            <span>{+d.slice(8)}</span>
            <small>{n ? TYP_NIEOBECNOSCI[n.typ].skrot : sw ? 'św.' : ''}</small>
          </div>
        );
      })}
    </div>
  );
}
