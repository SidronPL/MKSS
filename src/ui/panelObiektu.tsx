// Panel obiektu: wszystko o jednym obiekcie w jednym miejscu – statystyki, pracownicy, braki (alertowe),
// zamówienia / logistyka, checklista. Zapis lokalny; nic nie jest wysyłane.
import { useEffect, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { MiesiacKontroli } from '../store/stan';
import { historiaObiektu, statystykaMiesiaca, type StatObiektu } from '../core/statystyki';
import { rekomendacje, OPIS_PRIORYTETU } from '../core/rekomendacje';
import { ludzieObiektuNotion } from '../core/notion';
import { RODZAJE_ALERTOWE, czyOtwarta, sortujSprawy, type RodzajSprawy } from '../core/sprawy';
import { STATUS_MUNDUR, czyOtwartyMundur } from '../core/magazyn';
import { ChecklistaObiektu, FormularzSprawy, KartaSprawy, LogistykaObiektu, NotatkiObiektu, type SprawyCtx } from './kontrole';
import { FormularzLog } from './magazyn';
import { FormularzObiektu } from './edycja';
import { PrzyciskTymczasowy } from './tymczasowy';
import { useDaneNotion } from './pracownicy';
import { AkcjeObiektu, idRofTekst } from './obiektyZarz';
import { ChecklistaDokumentow, TrendObsady } from './miesiacPlus';

const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const tel = (t: string) => `tel:${t.replace(/[^+\d]/g, '')}`;
const dzisiaj = () => new Date().toISOString().slice(0, 10);

type Formularz = '' | RodzajSprawy | 'logistyka' | 'edycja' | 'notatki';

export function PanelObiektu({ ctx, m, sp, idRof, okresy }: { ctx: Ctx; m: MiesiacKontroli; sp: SprawyCtx; idRof: number; okresy: string[] }) {
  const d = useDaneNotion(ctx.wersja);
  const [form, setForm] = useState<Formularz>('');
  const [hist, setHist] = useState<{ okres: string; o?: StatObiektu }[] | undefined>();
  const [zamkniete, setZamkniete] = useState(false);
  const odswiez = () => { sp.odswiez(); ctx.odswiez(); };

  useEffect(() => {
    const lista = [...new Set([...okresy, m.okres])].sort().slice(-6);
    Promise.all(lista.map((o) => stan.przeliczKontroleMiesiaca(o, { generator: false })))
      .then((ms) => setHist(historiaObiektu(ms.map((x) => statystykaMiesiaca(x.dane, x.config, { wynik: x.wynik })), `moj:${idRof}`).reverse()));
  }, [idRof, m.okres, okresy.join(','), ctx.wersja]);

  const cfg = m.config.obiekty.find((o) => o.idRof === idRof);
  const ob = m.wynik.obiekty.find((o) => o.idRof === idRof);
  const nazwa = cfg?.nazwaNotion ?? cfg?.nazwaKrotka ?? cfg?.nazwaRof ?? String(idRof);
  const zamknij = () => ctx.ustawPanel(undefined);
  if (!cfg) return <div class="karta"><button class="wstecz" onClick={zamknij}>‹ Wróć</button><p>Brak obiektu {idRof} w konfiguracji.</p></div>;

  const stat = statystykaMiesiaca(m.dane, m.config, { wynik: m.wynik });
  const so = stat.obiekty.find((x) => x.klucz === `moj:${idRof}`);
  const rek = ob ? rekomendacje({ wynik: m.wynik, stat, cfg: m.config, sprawy: sp.lista, magazyn: sp.mag, dzis: dzisiaj() }).find((r) => r.idRof === idRof) : undefined;
  const karta = d?.obiekty.find((k) => k.idRof === idRof);
  const ludzie = d ? ludzieObiektuNotion(d.ludzie, d.cfg, idRof).filter((n) => !n.zwolniony).sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl')) : [];
  const sprawy = sortujSprawy(sp.lista.filter((s) => s.idRof === idRof && czyOtwarta(s)), dzisiaj());
  const alertowe = sprawy.filter((s) => RODZAJE_ALERTOWE.includes(s.rodzaj));
  const inne = sprawy.filter((s) => !RODZAJE_ALERTOWE.includes(s.rodzaj));
  const zalatwione = sp.lista.filter((s) => s.idRof === idRof && !czyOtwarta(s)).sort((a, b) => (b.zamknieto ?? '').localeCompare(a.zamknieto ?? ''));
  const mundury = sp.mag.mundury.filter((z) => z.idRof === idRof && czyOtwartyMundur(z));
  const godz = (so?.minuty ?? 0) / 60;
  const trasy = [...new Set(m.config.obiekty.map((o) => o.trasa ?? '').filter(Boolean))].sort();
  const sk = karta?.stanKadrowy;

  if (form === 'edycja') return (
    <>
      <button class="wstecz" onClick={() => setForm('')}>‹ {nazwa}</button>
      <FormularzObiektu idRof={idRof} cfg={cfg} karta={karta} trasy={trasy} anuluj={() => setForm('')} gotowe={(t) => { setForm(''); ctx.setKomunikat(t); odswiez(); }} />
    </>
  );

  return (
    <>
      <button class="wstecz" onClick={zamknij}>‹ Wróć do listy</button>
      <div class="karta">
        <div class="rzad miedzy" style={{ margin: 0 }}>
          <h2>{nazwa}</h2>
          {ob && <span class={`etykieta ${ob.status === 'Zrobione' ? 'ok' : ob.status === 'W trakcie' ? 'zolty' : ''}`}>{ob.status}</span>}
        </div>
        {karta?.adres && <p class="drobny">{karta.adres}</p>}
        <p class="drobny">🧭 {cfg.trasa ?? 'bez trasy'}{cfg.kontroleMiesieczne ? ` · kontrola ${cfg.cykl === 'dwumiesieczny' ? 'co 2 mies.' : 'co miesiąc'}` : ''}{cfg.minGodzin ? ` · min. ${cfg.minGodzin} h/mies.` : ''} · {idRofTekst(idRof)}</p>
        {rek && <p class={rek.priorytet === 1 || rek.priorytet === 5 ? 'zolty' : 'drobny'}>{OPIS_PRIORYTETU[rek.priorytet]}: {rek.powody.join(' · ')}</p>}
        <div class="rzad">
          <button class="przycisk maly" onClick={() => setForm('edycja')}>✏️ Edytuj obiekt</button>
          {cfg.notionUrl && <a class="przycisk maly" href={cfg.notionUrl} target="_blank" rel="noopener">Notion</a>}
        </div>
        <div class="rzad">
          <button class={cfg.status === 'staly' || (!cfg.status && cfg.kontroleMiesieczne) ? 'glowny' : ''} onClick={async () => { await stan.zapiszObiekt(idRof, karta, { ...cfg, status: 'staly' }); ctx.setKomunikat('Obiekt stały.'); odswiez(); }}>Stały</button>
          <button class={cfg.status === 'sporadyczny' || cfg.status === 'niedziele' ? 'glowny' : ''} onClick={async () => { await stan.zapiszObiekt(idRof, karta, { ...cfg, status: 'sporadyczny' }); ctx.setKomunikat('Obiekt sporadyczny - bez notatek i pism.'); odswiez(); }}>Sporadyczny</button>
        </div>
        <PrzyciskTymczasowy cfg={cfg} odswiez={odswiez} komunikat={ctx.setKomunikat} />
        <p class="drobny">Stały obiekt ma stałego pracownika i regularny grafik. Sporadyczny, także niedzielny i tymczasowy, nie dostaje planu, pokrycia, notatek ani pism.{cfg.status === 'sporadyczny' && cfg.doKiedy ? ` Tymczasowy do ${cfg.doKiedy.slice(8, 10)}.${cfg.doKiedy.slice(5, 7)}; potem jak nieaktywny.` : ''}</p>
        <AkcjeObiektu ctx={ctx} cfg={cfg} poUsunieciu={zamknij} />
        {cfg.status === 'nieaktywny' && <p class="zolty">Obiekt nieaktywny – nie liczy się do kontroli ani rankingu.</p>}
      </div>

      {ob && (
        <div class="karta">
          <div class="rzad miedzy" style={{ margin: 0 }}>
            <h3>✅ Kontrola obiektu – {stan.nazwaOkresuKrotka(m.okres)}</h3>
            <span class={`etykieta ${ob.status === 'Zrobione' ? 'ok' : ob.status === 'W trakcie' ? 'zolty' : ''}`}>{ob.brakuje ? `brakuje ${ob.brakuje}` : 'komplet'}</span>
          </div>
          {ob.odpuszczone > 0 && <p class="drobny zolty">Urlop / L4: {ob.odpuszczone} odpuszczon{ob.odpuszczone === 1 ? 'a' : 'e'} – wystarczy {ob.brakuje} z brakujących.</p>}
          <ChecklistaObiektu key={idRof} ctx={ctx} m={m} o={ob} odswiez={odswiez} />
          <p class="drobny">Zaznacz jedną lub kilka pozycji (np. alkomat + spotkanie + pilot) i „Oznacz zrobione”. Spotkanie, pilot i szkolenie z ERPS wpisują się same po imporcie raportu.</p>
        </div>
      )}

      {/* --- braki alertowe i zgłoszenia --- */}
      <div class={`karta ${alertowe.length ? 'ostrzezenie' : ''}`}>
        <h3>⚠ Braki i zapotrzebowanie ({alertowe.length})</h3>
        <p class="drobny">Zgłoszone tutaj braki widać w oknie „Braki na obiektach” na ekranie głównym, aż oznaczysz je jako załatwione.</p>
        <div class="rzad">
          <button class={form === 'kadra' ? 'glowny' : ''} onClick={() => setForm(form === 'kadra' ? '' : 'kadra')}>👥 Brak kadrowy</button>
          <button class={form === 'wyposazenie' ? 'glowny' : ''} onClick={() => setForm(form === 'wyposazenie' ? '' : 'wyposazenie')}>🧰 Brak wyposażenia</button>
          <button class={form === 'usterka' ? 'glowny' : ''} onClick={() => setForm(form === 'usterka' ? '' : 'usterka')}>🔧 Usterka</button>
        </div>
        <div class="rzad">
          <button class={form === 'logistyka' ? 'glowny' : ''} onClick={() => setForm(form === 'logistyka' ? '' : 'logistyka')}>📦 Zamówienie / logistyka</button>
          <button class={form === 'zamowienie' ? 'glowny' : ''} onClick={() => setForm(form === 'zamowienie' ? '' : 'zamowienie')}>📌 Inna sprawa</button>
        </div>
        {(form === 'kadra' || form === 'wyposazenie' || form === 'usterka' || form === 'zamowienie') && (
          <FormularzSprawy key={form} ctx={ctx} cfg={m.config} sp={sp} idRof={idRof} rodzajStart={form} gotowe={() => setForm('')} />
        )}
        {form === 'logistyka' && d && (
          <FormularzLog d={d} idRofStart={idRof} zapisz={async (p) => { await stan.zapiszMagazyn({ ...d.magazyn, logistyka: [...d.magazyn.logistyka, p] }); setForm(''); ctx.setKomunikat('Dodano pozycję w Magazynie (kolejka logistyczna).'); odswiez(); }} />
        )}
        {alertowe.map((s) => <KartaSprawy ctx={ctx} s={s} sp={sp} bezObiektu />)}
        {inne.map((s) => <KartaSprawy ctx={ctx} s={s} sp={sp} bezObiektu />)}
        {!sprawy.length && <p class="drobny ok">Brak otwartych zgłoszeń.</p>}
        {zalatwione.length > 0 && <button class="przycisk maly" onClick={() => setZamkniete(!zamkniete)}>{zamkniete ? 'Zwiń załatwione' : `Załatwione (${zalatwione.length})`}</button>}
        {zamkniete && zalatwione.map((s) => <KartaSprawy ctx={ctx} s={s} sp={sp} bezObiektu />)}
      </div>
      <LogistykaObiektu ctx={ctx} sp={sp} idRof={idRof} />

      {/* --- statystyki --- */}
      <div class="karta">
        <h3>📊 Statystyki – {stan.nazwaOkresuKrotka(m.okres)}</h3>
        <div class="kafle">
          <div class={!so?.wizyty ? 'zolty' : ''}><b>{so?.wizyty ?? 0}</b><span>wizyt</span></div>
          <div class={cfg.minGodzin && godz < cfg.minGodzin ? 'zolty' : ''}><b>{hm(so?.minuty ?? 0)}</b><span>czas{cfg.minGodzin ? ` (min ${cfg.minGodzin} h)` : ''}</span></div>
          <div><b>{so?.dni ?? 0}</b><span>dni z wizytą</span></div>
          <div><b>{ob?.ostatniaWizyta ? dm(ob.ostatniaWizyta) : '–'}</b><span>ostatnia wizyta</span></div>
          <div class={ob?.brakuje ? 'zolty' : ''}><b>{ob ? ob.brakuje : '–'}</b><span>braki checklisty</span></div>
        </div>
        {hist && hist.length > 1 && (
          <div class="tabela-owijka" style={{ border: 0 }}>
            <table>
              <thead><tr><th>Miesiąc</th><th class="liczba">Wizyty</th><th class="liczba">Dni</th><th class="liczba">Czas</th></tr></thead>
              <tbody>{hist.map((h) => <tr><td>{stan.nazwaOkresuKrotka(h.okres)}</td><td class="liczba">{h.o?.wizyty ?? 0}</td><td class="liczba">{h.o?.dni ?? 0}</td><td class="liczba">{hm(h.o?.minuty ?? 0)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        <p class="drobny">Wizyty i czas wg raportów ERPS.</p>
        <div class="rzad">
          <button class="przycisk maly" onClick={() => setForm(form === 'notatki' ? '' : 'notatki')}>📝 Notatki / spotkanie</button>
        </div>
        {form === 'notatki' && ob && <NotatkiObiektu ctx={ctx} m={m} o={ob} odswiez={odswiez} />}
      </div>

      {/* --- pracownicy --- */}
      <div class="karta">
        <h3>👥 Pracownicy – obiekt główny ({ludzie.length})</h3>
        {sk && (
          <p class="drobny">Stan wg Notion{sk.stanNa ? ` (${sk.stanNa})` : ''}: pracownicy {sk.pracownicy ?? '–'}, zlecenie {sk.zlecenie ?? '–'}, orzecz. etat {sk.orzeczeniEtat ?? '–'}, studenci {sk.studenci ?? '–'}, kwalifik. {sk.kwalifikowani ?? '–'}</p>
        )}
        {ludzie.map((n) => {
          const zam = mundury.filter((z) => z.pracownik === n.nazwa);
          return (
            <div class="wpis">
              <div class="klik" onClick={() => ctx.otworzPracownika(n.nazwa)}>
                <b>{n.nazwa}</b>{n.auto ? ' 🚗' : ''} <span class="drobny">{n.stanowisko ?? ''}{zam.length ? ` · 👕 ${zam.map((z) => STATUS_MUNDUR[z.status]).join(', ')}` : ''} ›</span>
              </div>
              {n.telefon && <a class="przycisk maly" style={{ marginTop: 0 }} href={tel(n.telefon)}>📞</a>}
            </div>
          );
        })}
        {!ludzie.length && <p class="drobny">Brak kart pracowników z tym obiektem głównym (Notion).</p>}
        <p class="drobny">Stuknij nazwisko – otworzy się karta w Kadrze (z przyciskiem powrotu tutaj).</p>
      </div>
      <div class="rzad">
        <button class="przycisk maly" onClick={() => ctx.otworzKontrole('statystyki', idRof)}>Statystyki</button>
        <button class="przycisk maly" onClick={() => ctx.otworzKontrole('notatki', idRof)}>Notatki</button>
        <button class="przycisk maly" onClick={() => ctx.otworzKontrole('sprawy', idRof)}>Sprawy</button>
        <button class="przycisk maly" onClick={() => ctx.otworzPracownika()}>Pracownicy</button>
      </div>
      <TrendObsady idRof={idRof} okresy={okresy} />
      <ChecklistaDokumentow m={m} idRof={idRof} odswiez={odswiez} />
    </>
  );
}
