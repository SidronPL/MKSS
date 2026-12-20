import { useEffect, useMemo, useState } from 'preact/hooks';
import * as db from '../store/db';
import * as stan from '../store/stan';
import type { Miesiac } from '../store/stan';
import { Alerty, Obiekty, Ludzie, Start, Wykazy, Wiecej } from './widoki';
import { Kontrole } from './kontrole';

type Zakladka = 'kontrole' | 'start' | 'alerty' | 'obiekty' | 'ludzie' | 'wykazy' | 'wiecej';
const ZAKLADKI: { id: Zakladka; etykieta: string; ikona: string }[] = [
  { id: 'kontrole', etykieta: 'Kontrole', ikona: '✓' },
  { id: 'start', etykieta: 'ROF', ikona: '⌂' },
  { id: 'alerty', etykieta: 'Alerty', ikona: '!' },
  { id: 'obiekty', etykieta: 'Obiekty', ikona: '▦' },
  { id: 'ludzie', etykieta: 'Ludzie', ikona: '☺' },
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

  const odswiez = () => setWersja((v) => v + 1);
  const ctx = useMemo(() => ({ miesiac, okres, wersja, odswiez, setKomunikat, setZakladka, setOkres }), [miesiac, okres, wersja]);

  if (faza === 'ladowanie') return <div class="ekran-srodek">…</div>;
  if (faza === 'nowy' || faza === 'zablokowany') return <Pin nowy={faza === 'nowy'} gotowe={() => setFaza('gotowy')} />;

  const otwarteAlerty = miesiac ? miesiac.analiza.alerty.filter((a) => a.poziom !== 'info' && !miesiac.decyzje[a.id]).length : 0;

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
        <button class="ikona" title="Zablokuj" onClick={() => { db.zablokuj(); setMiesiac(undefined); setFaza('zablokowany'); }}>🔒</button>
      </header>
      {komunikat && (
        <div class="komunikat" onClick={() => setKomunikat('')}>
          {komunikat} <span class="zamknij">✕</span>
        </div>
      )}
      <main class="tresc">
        {zakladka === 'kontrole' && <Kontrole {...ctx} />}
        {zakladka === 'start' && <Start {...ctx} />}
        {zakladka === 'alerty' && <Alerty {...ctx} />}
        {zakladka === 'obiekty' && <Obiekty {...ctx} />}
        {zakladka === 'ludzie' && <Ludzie {...ctx} />}
        {zakladka === 'wykazy' && <Wykazy {...ctx} />}
        {zakladka === 'wiecej' && <Wiecej {...ctx} />}
      </main>
      <nav class="nawigacja">
        {ZAKLADKI.map((z) => (
          <button class={zakladka === z.id ? 'aktywna' : ''} onClick={() => setZakladka(z.id)}>
            <span class="ik">{z.ikona}</span>
            <span>{z.etykieta}</span>
            {z.id === 'alerty' && otwarteAlerty > 0 && <span class="znacznik">{otwarteAlerty}</span>}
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
};

function Pin({ nowy, gotowe }: { nowy: boolean; gotowe: () => void }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [blad, setBlad] = useState('');
  const [praca, setPraca] = useState(false);

  const wyslij = async (e: Event) => {
    e.preventDefault();
    setBlad('');
    if (nowy) {
      if (pin.length < 6) return setBlad('PIN musi mieć co najmniej 6 cyfr.');
      if (pin !== pin2) return setBlad('PIN-y się różnią.');
      setPraca(true);
      await db.utworz(pin);
      gotowe();
    } else {
      setPraca(true);
      const ok = await db.odblokuj(pin);
      setPraca(false);
      if (ok) gotowe();
      else setBlad('Błędny PIN.');
    }
  };

  return (
    <form class="ekran-srodek pin" onSubmit={wyslij}>
      <h1>Rejon WAR8</h1>
      <p class="opis">{nowy ? 'Ustaw PIN (min. 6 cyfr). Szyfruje dane na tym telefonie. Bez PIN-u nie da się odczytać danych ani kopii – nie ma możliwości odzyskania.' : 'Wpisz PIN'}</p>
      <input type="password" inputMode="numeric" autoComplete={nowy ? 'new-password' : 'current-password'} value={pin} onInput={(e) => setPin((e.target as HTMLInputElement).value)} placeholder="PIN" autoFocus />
      {nowy && <input type="password" inputMode="numeric" value={pin2} onInput={(e) => setPin2((e.target as HTMLInputElement).value)} placeholder="Powtórz PIN" />}
      {blad && <p class="blad">{blad}</p>}
      <button class="glowny" disabled={praca}>{praca ? 'Chwila…' : nowy ? 'Utwórz' : 'Odblokuj'}</button>
    </form>
  );
}
