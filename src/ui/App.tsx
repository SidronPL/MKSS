import { useEffect, useMemo, useState } from 'preact/hooks';
import * as db from '../store/db';
import * as stan from '../store/stan';
import type { Miesiac } from '../store/stan';
import { Alerty, Obiekty, Ludzie, Start, Wykazy, Wiecej } from './widoki';
import { Kontrole } from './kontrole';
import { Magazyn } from './magazyn';
import { Wyjasnienia, liczWyjasnienia } from './wyjasnienia';
import { Wyplaty } from './wyplaty';

declare const __WERSJA__: string;
export const WERSJA = typeof __WERSJA__ === 'string' ? __WERSJA__ : 'dev';

export type Zakladka = 'kontrole' | 'wyjasnij' | 'start' | 'wyplaty' | 'alerty' | 'obiekty' | 'ludzie' | 'magazyn' | 'wykazy' | 'wiecej';
const ZAKLADKI: { id: Zakladka; etykieta: string; ikona: string }[] = [
  { id: 'kontrole', etykieta: 'Kontrole', ikona: '✓' },
  { id: 'start', etykieta: 'ROF', ikona: '⌂' },
  { id: 'wyplaty', etykieta: 'Wypłaty', ikona: '¤' },
  { id: 'obiekty', etykieta: 'Obiekty', ikona: '▦' },
  { id: 'ludzie', etykieta: 'Kadra', ikona: '☺' },
  { id: 'magazyn', etykieta: 'Magazyn', ikona: '📦' },
  { id: 'wykazy', etykieta: 'Wykazy', ikona: '≡' },
  { id: 'wiecej', etykieta: 'Więcej', ikona: '⋯' },
];
const BLOKADA_MS = 5 * 60 * 1000;

export function App() {
  const [faza, setFaza] = useState<'ladowanie' | 'nowy' | 'zablokowany' | 'gotowy'>('ladowanie');
  const [zakladka, setZakladka] = useState<Zakladka>('kontrole');
  const [okresy, setOkresy] = useState<string[]>([]);
  const [okres, setOkres] = useState<string>('');
  const [miesiac, setMiesiac] = useState<Miesiac | undefined>();
  const [wersja, setWersja] = useState(0); // wymusza przeliczenie
  const [komunikat, setKomunikat] = useState<string>('');
  const [panel, setPanel] = useState<number | undefined>(); // otwarty panel obiektu (idRof) – zostaje przy zmianie zakładki
  const [fokusPracownik, setFokusPracownik] = useState<string | undefined>();
  const [dzwonek, setDzwonek] = useState(0); // otwarte wątpliwości (ERPS bieżącego miesiąca + ROF)

  useEffect(() => {
    db.czyZainicjowano().then((z) => setFaza(z ? 'zablokowany' : 'nowy'));
  }, []);

  // automatyczna blokada po 5 min w tle
  useEffect(() => {
    let ukryto = 0;
    const h = () => {
      if (document.hidden) ukryto = Date.now();
      else if (ukryto && Date.now() - ukryto > BLOKADA_MS && db.odblokowane()) {
        db.zablokuj();
        setMiesiac(undefined);
        setFaza('zablokowany');
      }
    };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);

  useEffect(() => {
    if (faza !== 'gotowy') return;
    db.meta().then((m) => {
      setOkresy(m.okresy);
      if (!okres || !m.okresy.includes(okres)) setOkres(m.okresy[m.okresy.length - 1] ?? '');
    });
  }, [faza, wersja]);

  useEffect(() => {
    if (faza !== 'gotowy' || !okres) {
      setMiesiac(undefined);
      return;
    }
    stan.przelicz(okres).then(setMiesiac).catch((e) => setKomunikat(String(e?.message ?? e)));
  }, [faza, okres, wersja]);

  useEffect(() => {
    if (faza !== 'gotowy') return;
    stan.przeliczKontroleMiesiaca(stan.biezacyOkres(), { generator: false }).then((k) => { const l = liczWyjasnienia(k, miesiac); setDzwonek(l.erps + l.rof); }).catch(() => setDzwonek(0));
  }, [faza, wersja, miesiac]);

  const odswiez = () => setWersja((v) => v + 1);
  const [widokKontroli, setWidokKontroli] = useState<string | undefined>();
  const [obiektWidoku, setObiektWidoku] = useState<number | undefined>();
  const ustawPanel = (id?: number) => { setPanel(id); if (id !== undefined) setZakladka('kontrole'); window.scrollTo(0, 0); };
  const otworzPracownika = (nazwa?: string) => { setFokusPracownik(nazwa); if (nazwa) setZakladka('ludzie'); window.scrollTo(0, 0); };
  const otworzKontrole = (widok: string, idRof?: number) => { setPanel(undefined); setWidokKontroli(widok); setObiektWidoku(idRof); setZakladka(widok === 'ludzie' ? 'ludzie' : 'kontrole'); window.scrollTo(0, 0); };
  const ctx = useMemo(() => ({ miesiac, okres, wersja, odswiez, setKomunikat, setZakladka, setOkres, panel, ustawPanel, fokusPracownik, otworzPracownika, otworzKontrole, widokKontroli, obiektWidoku }), [miesiac, okres, wersja, panel, fokusPracownik, widokKontroli, obiektWidoku]);

  if (faza === 'ladowanie') return <div class="ekran-srodek">…</div>;
  if (faza === 'nowy' || faza === 'zablokowany') return <Pin nowy={faza === 'nowy'} gotowe={() => setFaza('gotowy')} />;


  return (
    <div class="app">
      <header class="naglowek">
        <span class="tytul">Rejon WAR8</span>
        {okresy.length > 0 && (
          <select value={okres} onChange={(e) => setOkres((e.target as HTMLSelectElement).value)} aria-label="Miesiąc">
            {okresy.map((o) => (
              <option value={o}>{stan.nazwaOkresuKrotka(o)}</option>
            ))}
          </select>
        )}
        <button class={`ikona dzwonek ${zakladka === 'wyjasnij' ? 'aktywny' : ''}`} title="Do wyjaśnienia" aria-label={`Do wyjaśnienia: ${dzwonek}`} onClick={() => { setZakladka('wyjasnij'); window.scrollTo(0, 0); }}>
          🔔{dzwonek > 0 && <span class="licznik-dzwonka">{dzwonek}</span>}
        </button>
        <button class="ikona" title="Zablokuj" onClick={() => { db.zablokuj(); setMiesiac(undefined); setFaza('zablokowany'); }}>🔒</button>
      </header>
      {komunikat && (
        <div class="komunikat" onClick={() => setKomunikat('')}>
          {komunikat} <span class="zamknij">✕</span>
        </div>
      )}
      <main class="tresc">
        {zakladka === 'kontrole' && <Kontrole {...ctx} />}
        {zakladka === 'wyjasnij' && <Wyjasnienia {...ctx} />}
        {zakladka === 'start' && <Start {...ctx} />}
        {zakladka === 'wyplaty' && <Wyplaty {...ctx} />}
        {zakladka === 'alerty' && <Alerty {...ctx} />}
        {zakladka === 'obiekty' && <Obiekty {...ctx} />}
        {zakladka === 'ludzie' && <Ludzie {...ctx} />}
        {zakladka === 'magazyn' && <Magazyn {...ctx} />}
        {zakladka === 'wykazy' && <Wykazy {...ctx} />}
        {zakladka === 'wiecej' && <Wiecej {...ctx} />}
      </main>
      <nav class="nawigacja">
        {ZAKLADKI.map((z) => (
          <button class={zakladka === z.id ? 'aktywna' : ''} onClick={() => { setZakladka(z.id); setFokusPracownik(undefined); }}>
            <span class="ik">{z.ikona}</span>
            <span>{z.etykieta}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export type Ctx = {
  miesiac: Miesiac | undefined;
  okres: string;
  wersja: number;
  odswiez: () => void;
  setKomunikat: (s: string) => void;
  setZakladka: (z: Zakladka) => void;
  setOkres: (o: string) => void;
  panel: number | undefined; // idRof otwartego panelu obiektu
  ustawPanel: (idRof?: number) => void; // otwiera panel (przechodzi do Kontroli) albo zamyka (undefined)
  fokusPracownik: string | undefined; // karta pracownika do otwarcia w Kadrze
  otworzPracownika: (nazwa?: string) => void;
  otworzKontrole: (widok: string, idRof?: number) => void;
  widokKontroli?: string;
  obiektWidoku?: number;
};

/** Rodzaj sekretu (tylko układ klawiatury) – zapamiętany w localStorage; sam PIN/hasło nigdzie nie jest zapisywany. */
export type RodzajSekretu = 'pin' | 'haslo';
export const rodzajSekretu = (): RodzajSekretu => (localStorage.getItem('war8-rodzaj-sekretu') === 'haslo' ? 'haslo' : 'pin');
export const ustawRodzajSekretu = (r: RodzajSekretu) => localStorage.setItem('war8-rodzaj-sekretu', r);

/** Zasady: PIN – same cyfry, min. 6; hasło – min. 10 znaków, w tym litera. */
export function bladSekretu(s: string, r: RodzajSekretu): string {
  if (r === 'pin') return /^\d{6,}$/.test(s) ? '' : 'PIN: same cyfry, co najmniej 6.';
  if (s.length < 10) return 'Hasło: co najmniej 10 znaków.';
  if (!/\p{L}/u.test(s)) return 'Hasło musi zawierać literę.';
  return '';
}

function Pin({ nowy, gotowe }: { nowy: boolean; gotowe: () => void }) {
  const [rodzaj, setRodzaj] = useState<RodzajSekretu>(rodzajSekretu());
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [blad, setBlad] = useState('');
  const [praca, setPraca] = useState(false);
  const nazwa = rodzaj === 'pin' ? 'PIN' : 'Hasło';

  const wyslij = async (e: Event) => {
    e.preventDefault();
    setBlad('');
    if (nowy) {
      const b = bladSekretu(pin, rodzaj);
      if (b) return setBlad(b);
      if (pin !== pin2) return setBlad(`${nazwa}: wpisy się różnią.`);
      setPraca(true);
      await db.utworz(pin);
      ustawRodzajSekretu(rodzaj);
      gotowe();
    } else {
      setPraca(true);
      const ok = await db.odblokuj(pin);
      setPraca(false);
      if (ok) { ustawRodzajSekretu(rodzaj); gotowe(); }
      else setBlad(`Błędny ${nazwa === 'PIN' ? 'PIN' : 'hasło'}.`);
    }
  };
  const typ = rodzaj === 'pin' ? 'numeric' : 'text';

  return (
    <form class="ekran-srodek pin" onSubmit={wyslij}>
      <h1>Rejon WAR8</h1>
      <div class="filtry" style={{ justifyContent: 'center' }}>
        <button type="button" class={`chip ${rodzaj === 'pin' ? 'aktywny' : ''}`} onClick={() => setRodzaj('pin')}>PIN (cyfry)</button>
        <button type="button" class={`chip ${rodzaj === 'haslo' ? 'aktywny' : ''}`} onClick={() => setRodzaj('haslo')}>Hasło (litery i cyfry)</button>
      </div>
      <p class="opis">
        {nowy
          ? `Ustaw ${rodzaj === 'pin' ? 'PIN (min. 6 cyfr)' : 'hasło (min. 10 znaków, w tym litera – bezpieczniejsze)'}. Szyfruje dane na tym telefonie. Bez niego nie da się odczytać danych ani kopii – nie ma możliwości odzyskania.`
          : `Wpisz ${rodzaj === 'pin' ? 'PIN' : 'hasło'}`}
      </p>
      <input type="password" inputMode={typ} autoCapitalize="off" autoCorrect="off" spellcheck={false} autoComplete={nowy ? 'new-password' : 'current-password'} value={pin} onInput={(e) => setPin((e.target as HTMLInputElement).value)} placeholder={nazwa} autoFocus />
      {nowy && <input type="password" inputMode={typ} autoCapitalize="off" autoCorrect="off" spellcheck={false} value={pin2} onInput={(e) => setPin2((e.target as HTMLInputElement).value)} placeholder={`Powtórz ${nazwa}`} />}
      {blad && <p class="blad">{blad}</p>}
      <button class="glowny" disabled={praca}>{praca ? 'Chwila…' : nowy ? 'Utwórz' : 'Odblokuj'}</button>
      <p class="drobny">Wersja {WERSJA}</p>
    </form>
  );
}
