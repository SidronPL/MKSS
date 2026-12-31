import { useEffect, useState } from 'preact/hooks';
import * as stan from '../store/stan';
import type { MiesiacKontroli } from '../store/stan';
import { dniPracy, przypadkiCzasu } from '../core/czasDnia';
import { stanUrlopu } from '../core/urlopy';
import { alertyPrzedWyplata } from '../core/alertyRof';
import { trendObsady, historiaPomocnikow } from '../core/obsada';
import { tekstZestawienia, typPoDecyzji } from '../core/kontrole';
import type { Config } from '../core/types';

const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const hm = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;

export function WyborObiektu({ obiekty, value, onChange }: { obiekty: { id: string; nazwa: string }[]; value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const [szukane, setSzukane] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSzukane(q), 160);
    return () => clearTimeout(t);
  }, [q]);
  const lista = obiekty.filter((o) => !szukane || o.nazwa.toLowerCase().includes(szukane.toLowerCase()));
  return (
    <div>
      <input value={q} placeholder="Szukaj obiektu" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      <select value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value)}>
        <option value="">— wybierz —</option>
        {lista.map((o) => <option value={o.id}>{o.nazwa}</option>)}
      </select>
    </div>
  );
}

function TerminyKadr({ dzis }: { dzis: string }) {
  const [poz, setPoz] = useState<{ nazwa: string; termin: string }[]>([]);
  const [wszystkie, setWszystkie] = useState(false);
  useEffect(() => {
    stan.wczytajNotion().then((ludzie) => setPoz(ludzie.flatMap((n) => [
      n.badanieDo ? [{ nazwa: `Badanie: ${n.nazwa}`, termin: n.badanieDo }] : [],
      n.szkolenieDo ? [{ nazwa: `Szkolenie: ${n.nazwa}`, termin: n.szkolenieDo }] : [],
    ]).flat().sort((a, b) => a.termin.localeCompare(b.termin))));
  }, []);
  if (!poz.length) return <p class="drobny">Brak terminów badań i szkoleń na kartach pracowników.</p>;
  const widoczne = wszystkie ? poz : poz.slice(0, 8);
  return <>
    {widoczne.map((p) => <p class={p.termin < dzis ? 'czerwony' : 'drobny'}>{p.nazwa}: {dm(p.termin)} - {p.termin < dzis ? 'po terminie' : 'zbliża się'}</p>)}
    {poz.length > 8 && <button class="przycisk maly" onClick={() => setWszystkie(!wszystkie)}>{wszystkie ? 'Zwiń terminy kadry' : `Pokaż wszystkie terminy kadry (${poz.length})`}</button>}
  </>;
}

export function KalendarzTerminow({ m }: { m: MiesiacKontroli }) {
  const dzis = new Date();
  const dzisS = `${dzis.getFullYear()}-${String(dzis.getMonth() + 1).padStart(2, '0')}-${String(dzis.getDate()).padStart(2, '0')}`;
  const pozycje = [
    ...m.wynik.rof.map((r) => ({ nazwa: r.nazwa, termin: r.termin, stan: r.zrobione ? 'zrobione' : r.poTerminie ? 'po terminie' : 'zbliża się' })),
    { nazwa: 'Kopia pism do szefa', termin: m.wynik.kopiaSzefa.termin, stan: m.wynik.kopiaSzefa.data ? 'zrobione' : m.wynik.kopiaSzefa.poTerminie ? 'po terminie' : 'zbliża się' },
    ...m.konwoje.filter((k) => !k.odrobiono).map((k) => ({ nazwa: `Konwój do odrobienia ${dm(k.data)}`, termin: k.data, stan: k.data < dzisS ? 'po terminie' : 'zbliża się' })),
  ];
  return (
    <div class="karta">
      <h3>Kalendarz terminów</h3>
      {pozycje.map((p) => <p class={p.stan === 'po terminie' ? 'czerwony' : 'drobny'}>{p.nazwa}: {dm(p.termin)} - {p.stan}</p>)}
      <TerminyKadr dzis={dzisS} />
    </div>
  );
}

export function RaportMiesiaca({ m }: { m: MiesiacKontroli }) {
  const wizyty = m.wynik.pokrycie.reduce((s, p) => s + p.jest, 0);
  const tekst = [
    `Raport miesiąca ${m.okres}`,
    `Dni robocze: ${m.obecnosc.robocze}, przepracowane względem wolnych: wolne ${m.obecnosc.wolne}.`,
    `Normy: ${m.wynik.podsumowanie.normyWykonane}/${m.wynik.podsumowanie.normyCel}. ${m.wynik.warunekWeekendu.tekst}`,
    ...m.wynik.normy.filter((n) => n.cel > 0).map((n) => `- ${n.norma.nazwa}: ${n.wykonano}/${n.cel}${n.pozycje.filter((p) => p.status === 'zaliczone').map((p) => ` ${dm(p.data)}`).join('')}`),
    `Pokrycie, suma wizyt: ${wizyty}`,
    ...m.wynik.pokrycie.map((p) => `- ${p.nazwa}: ${p.jest}/${p.cel}`),
    ...m.wynik.minGodzin.map((g) => `- ${g.nazwa}: ${g.jest}/${g.min} h`),
    ...m.wynik.rof.map((r) => `- ${r.nazwa}: ${r.zrobione ? 'zrobione' : 'brak'}`),
    `Pisma: ${Object.keys(m.dane.pisma?.wyslane ?? {}).length}/3`,
    `Urlop i L4 zmniejszają oczekiwania norm, szkoleń, badań i 4 wizyt proporcjonalnie do dni wolnych.`,
    '',
    tekstZestawienia(m.wynik),
  ].join('\n');
  return (
    <div class="karta">
      <h3>Raport miesiąca</h3>
      <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit' }}>{tekst}</pre>
      <button class="glowny" onClick={() => window.print()}>Drukuj / PDF</button>
    </div>
  );
}

export function CzasDniaWidok({ m, odswiez }: { m: MiesiacKontroli; odswiez: () => void }) {
  const wiersze = m.dane.wiersze.map((w) => ({ ...w, typ: typPoDecyzji(w, m.dane, m.config) }));
  const dni = dniPracy(wiersze, m.config.aliasyLokalizacji, m.dane.przejazdy);
  const przypadki = przypadkiCzasu(wiersze, m.config.aliasyLokalizacji, m.dane.przejazdy);
  if (!dni.length) return <div class="karta">Brak danych ERPS w tym miesiącu.</div>;
  return (
    <>
      <p class="drobny">Każdy dzień osobno. Konwój i czas prywatny rozliczane jednostkowo, bez salda miesiąca.</p>
      {dni.map((d) => (
        <div class="karta">
          <b>{dm(d.data)}</b> {d.od}-{d.do}
          <p class="drobny">Wizyty: {d.wizyty.join(', ') || 'brak'}</p>
          <p class="drobny">Obiekty {hm(d.obiektyMin)} · przejazdy {hm(d.przejazdyMin)} · biuro {hm(d.biuroMin)} · suma {hm(d.sumaMin)} · {d.osiemGodzin ? '8 h' : 'poniżej 8 h'}</p>
          <p class="drobny">{d.opis}</p>
        </div>
      ))}
      {przypadki.map((p) => {
        const wybor = m.dane.przejazdy?.[p.id] ?? {};
        const zapisz = (pole: 'przed' | 'po', v: 'zadanie' | 'prywatny' | 'nie') => stan.zapiszKontrole({ ...m.dane, przejazdy: { ...m.dane.przejazdy, [p.id]: { ...wybor, [pole]: v } } }).then(odswiez);
        return (
          <div class="karta">
            <b>{p.rodzaj === 'konwoj' ? 'Konwój / zadanie' : 'Czas prywatny'} {dm(p.data)}</b>
            <p class="drobny">{p.opis} · {p.odrobione ? `odrobione ${p.odrobioneData ? dm(p.odrobioneData) : ''}` : 'nieodrobione'}</p>
            <label>Przejazd przed
              <select value={wybor.przed ?? 'nie'} onChange={(e) => zapisz('przed', (e.target as HTMLSelectElement).value as 'zadanie' | 'prywatny' | 'nie')}>
                <option value="zadanie">do zadania</option><option value="prywatny">do czasu prywatnego</option><option value="nie">nie liczyć</option>
              </select>
            </label>
            <label>Przejazd po
              <select value={wybor.po ?? 'nie'} onChange={(e) => zapisz('po', (e.target as HTMLSelectElement).value as 'zadanie' | 'prywatny' | 'nie')}>
                <option value="zadanie">do zadania</option><option value="prywatny">do czasu prywatnego</option><option value="nie">nie liczyć</option>
              </select>
            </label>
          </div>
        );
      })}
    </>
  );
}

export function UrlopyWidok({ m }: { m: MiesiacKontroli }) {
  const rok = Math.max(2027, +m.okres.slice(0, 4));
  const s = stanUrlopu(m.nieobecnosci, rok, m.config.urlopRoczny);
  return (
    <div class="karta">
      <h3>Urlopy {s.rok}</h3>
      <p>Razem {s.limitRazem} dni: rehabilitacyjny {s.rehabilitacyjny.zostalo}/{s.rehabilitacyjny.limit}, wypoczynkowy {s.wypoczynkowy.zostalo}/{s.wypoczynkowy.limit}.</p>
      <p class="drobny">L4 w roku: {s.l4} dni roboczych. Urlop wpisujesz w Nieobecnościach; w uwagach wpisz „rehabilitacyjny”, inaczej liczy się jako wypoczynkowy. Limit od stycznia 2027.</p>
    </div>
  );
}

export function BezTypu({ m, odswiez }: { m: MiesiacKontroli; odswiez: () => void }) {
  const braki = m.dane.wiersze.filter((w) => !w.typ.trim());
  if (!braki.length) return null;
  return (
    <div class="karta ostrzezenie">
      <h3>Do weryfikacji - wpisy ERPS bez typu</h3>
      {braki.map((w) => {
        const id = `${w.data}|${w.od}|${w.obiekt}`;
        const dec = m.dane.bezTypu?.[id];
        return (
          <div class="wpis">
            <div>{dm(w.data)} {w.od} · {w.obiekt}{dec ? ` · ${dec.wybor}` : ''}</div>
            {!dec && <div class="rzad">
              {['zwykła wizyta', 'praca w biurze', 'czas prywatny'].map((wybor) => (
                <button class="przycisk maly" onClick={() => stan.zapiszKontrole({ ...m.dane, bezTypu: { ...m.dane.bezTypu, [id]: { wybor } } }).then(odswiez)}>{wybor}</button>
              ))}
              <select onChange={(e) => { const wybor = (e.target as HTMLSelectElement).value; if (wybor) stan.zapiszKontrole({ ...m.dane, bezTypu: { ...m.dane.bezTypu, [id]: { wybor } } }).then(odswiez); }}>
                <option value="">norma…</option>
                <option value="rotacja">rotacja</option>
                <option value="obserwacja">obserwacja</option>
                <option value="prowokacja">prowokacja</option>
                <option value="popoWlasna">popołudniówka własna</option>
                <option value="nocWlasna">nocka własna</option>
              </select>
            </div>}
          </div>
        );
      })}
    </div>
  );
}

export function AlertyWyplat({ okres }: { okres: string }) {
  const [alerty, setAlerty] = useState<string[]>([]);
  useEffect(() => {
    Promise.all([stan.wczytajRofOkres(okres), stan.wczytajRofOkres(stan.okresPoprzedni(okres))]).then(([a, b]) => setAlerty(alertyPrzedWyplata(a, b).map((x) => x.opis)));
  }, [okres]);
  if (!alerty.length) return null;
  return <div class="karta ostrzezenie"><h3>Przed zamknięciem wypłat</h3>{alerty.map((a) => <p class="zolty">{a}</p>)}</div>;
}

export function TrendObsady({ idRof, okresy }: { idRof: number; okresy: string[] }) {
  const [opis, setOpis] = useState<string[]>([]);
  useEffect(() => {
    const lista = [...okresy].sort().slice(-6);
    Promise.all(lista.map(async (o) => ({ okres: o, rows: await stan.wczytajRofOkres(o) }))).then((wszystkie) => {
      const m = wszystkie.filter((x) => x.rows.length);
      const t = trendObsady(idRof, m);
      const h = historiaPomocnikow(idRof, m);
      setOpis([
        ...t.map((x) => `${x.okres}: główni ${x.glowniOsob} os. / ${x.glowniGodz} h, pomocnicy ${x.pomocOsob} os. / ${x.pomocGodz} h`),
        ...h.map((x) => `Pomocnik ${x.nazwa}: ${x.okresy.join(', ')}`),
      ]);
    });
  }, [idRof, okresy.join(',')]);
  return <div class="karta"><h3>Trend obsady</h3>{opis.length ? opis.map((x) => <p class="drobny">{x}</p>) : <p class="drobny">Brak ROF z ostatnich miesięcy.</p>}</div>;
}

export function ChecklistaDokumentow({ m, idRof, odswiez }: { m: MiesiacKontroli; idRof: number; odswiez: () => void }) {
  const poz = ['teczka', 'instrukcja', 'dziennik szkoleń', 'grafik'];
  const stanD = m.dane.dokumenty?.[String(idRof)] ?? {};
  return (
    <div class="karta">
      <h3>Braki dokumentacji</h3>
      {poz.map((p) => (
        <label class="wybor"><input type="checkbox" checked={!!stanD[p]} onChange={() => stan.zapiszKontrole({ ...m.dane, dokumenty: { ...m.dane.dokumenty, [String(idRof)]: { ...stanD, [p]: !stanD[p] } } }).then(odswiez)} /> {p}</label>
      ))}
    </div>
  );
}

export function AliasLokalizacji({ cfg, zapisz }: { cfg: Config; zapisz: (c: Config) => void }) {
  const [nazwa, setNazwa] = useState('');
  const [rodzaj, setRodzaj] = useState<'biuro' | 'prywatny'>('biuro');
  return (
    <div class="karta">
      <h3>Aliasy lokalizacji</h3>
      <p class="drobny">Np. lokalizacja biura = praca w biurze, Dom = czas prywatny. Zapis tylko w Twoich danych.</p>
      <input value={nazwa} placeholder="Nazwa z ERPS" onInput={(e) => setNazwa((e.target as HTMLInputElement).value)} />
      <select value={rodzaj} onChange={(e) => setRodzaj((e.target as HTMLSelectElement).value as 'biuro' | 'prywatny')}>
        <option value="biuro">praca w biurze</option>
        <option value="prywatny">czas prywatny</option>
      </select>
      <button onClick={() => { if (!nazwa.trim()) return; zapisz({ ...cfg, aliasyLokalizacji: { ...cfg.aliasyLokalizacji, [nazwa.trim().toLowerCase()]: rodzaj } }); setNazwa(''); }}>Zapisz alias</button>
    </div>
  );
}
