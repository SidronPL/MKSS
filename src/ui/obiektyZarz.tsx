// Zarządzanie listą obiektów: nowe z raportu ROF (pytanie o przypisanie), dodanie ręczne, nieaktywny, usunięcie.
// Zmiany w nakładce edycji – przetrwają ponowny import konfiguracji. Nic nie jest wysyłane.
import { useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { ObiektConfig, StatusObiektu } from '../core/types';
import { ETYKIETY_STATUSU, fmt } from './util';

const nazwaO = (o: ObiektConfig) => o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof);
export const idRofTekst = (id: number) => (id < 0 ? 'bez Id Rof (dodany ręcznie)' : `Id Rof ${id}`);

/** Obiekty z eksportu ROF bez karty w aplikacji – pytanie, czy przypisać do rejonu. */
export function NoweZRof({ ctx }: { ctx: Ctx }) {
  const [arkusz, setArkusz] = useState<Record<number, boolean>>({});
  const m = ctx.miesiac;
  if (!m) return null;
  const nowe = m.analiza.obiekty.filter((o) => o.status === 'nieprzypisany');
  if (!nowe.length) return null;
  const przypisz = async (o: (typeof nowe)[number], status: StatusObiektu) => {
    const zArkuszem = status === 'staly' && (arkusz[o.idRof] ?? true);
    await stan.dodajObiekt({
      idRof: o.idRof, nazwaRof: o.nazwa, nazwaKrotka: o.nazwaKrotka, status,
      idRofPolaczone: o.idRofs.length > 1 ? o.idRofs.filter((x) => x !== o.idRof) : undefined,
      kontroleMiesieczne: zArkuszem || undefined, cykl: zArkuszem ? 'miesieczny' : undefined,
    });
    ctx.setKomunikat(`${o.nazwaKrotka}: ${ETYKIETY_STATUSU[status]}. Trasę i resztę ustawisz w „Edytuj obiekt”.`);
    ctx.odswiez();
  };
  return (
    <div class="karta ostrzezenie">
      <h3>Nowe obiekty z raportu ROF ({nowe.length})</h3>
      <p class="drobny">Tych obiektów nie ma jeszcze na Twojej liście. Czy przypisać je do rejonu?</p>
      {nowe.map((o) => (
        <div class="wpis" style={{ display: 'block' }}>
          <b>{o.nazwaKrotka}</b>
          <div class="drobny">{o.nazwa} · Id Rof {o.idRofs.join(' + ')} · ob. gł. {o.osobyGlowne.length} os. · {fmt(o.godziny)} h</div>
          <label class="wybor"><input type="checkbox" checked={arkusz[o.idRof] ?? true} onChange={() => setArkusz({ ...arkusz, [o.idRof]: !(arkusz[o.idRof] ?? true) })} /> stały z kontrolą miesięczną (alkomat, spotkanie, pilot, szkolenie)</label>
          <div class="rzad">
            <button class="glowny" onClick={() => przypisz(o, 'staly')}>Tak – stały</button>
            <button onClick={() => przypisz(o, 'sporadyczny')}>Sporadyczny</button>
            <button onClick={() => przypisz(o, 'niedziele')}>Niedziele</button>
            <button onClick={() => przypisz(o, 'nie_moj')}>Nie – nie mój</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Formularz ręcznego dodania obiektu. */
export function DodajObiekt({ ctx, trasy, istniejace, gotowe }: { ctx: Ctx; trasy: string[]; istniejace: ObiektConfig[]; gotowe: () => void }) {
  const [nazwa, setNazwa] = useState('');
  const [pelna, setPelna] = useState('');
  const [id, setId] = useState('');
  const [status, setStatus] = useState<StatusObiektu>('staly');
  const [trasa, setTrasa] = useState('');
  const [arkusz, setArkusz] = useState(true);
  const [cykl, setCykl] = useState<'miesieczny' | 'dwumiesieczny'>('miesieczny');
  const [blad, setBlad] = useState('');
  const zapisz = async () => {
    if (!nazwa.trim()) return setBlad('Podaj nazwę obiektu.');
    const idN = id.trim() ? Number(id.trim()) : -(Date.now() % 1e9);
    if (id.trim() && (!Number.isInteger(idN) || idN <= 0)) return setBlad('Id Rof: tylko cyfry (albo zostaw puste).');
    const dubel = istniejace.find((o) => o.idRof === idN || nazwaO(o).toLowerCase() === nazwa.trim().toLowerCase());
    if (dubel) return setBlad(`Taki obiekt już jest: ${nazwaO(dubel)} (${idRofTekst(dubel.idRof)}).`);
    await stan.dodajObiekt({
      idRof: idN, nazwaKrotka: nazwa.trim(), nazwaNotion: nazwa.trim(), nazwaRof: pelna.trim() || undefined, status,
      trasa: trasa.trim() || undefined, kontroleMiesieczne: arkusz || undefined, cykl: arkusz ? cykl : undefined,
    });
    ctx.setKomunikat(`Dodano obiekt ${nazwa.trim()}.`);
    ctx.odswiez();
    gotowe();
  };
  return (
    <div class="karta formularz">
      <h3>Nowy obiekt</h3>
      <label>Nazwa (krótka, jak w wykazach) <input value={nazwa} onInput={(e) => setNazwa((e.target as HTMLInputElement).value)} /></label>
      <label>Pełna nazwa jak w ROF / ERPS (do łączenia wpisów ERPS) <input value={pelna} onInput={(e) => setPelna((e.target as HTMLInputElement).value)} /></label>
      <label>Id Rof (opcjonalnie) <input inputMode="numeric" value={id} onInput={(e) => setId((e.target as HTMLInputElement).value)} /></label>
      <label>Status
        <select value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value as StatusObiektu)}>
          {(['staly', 'sporadyczny', 'niedziele', 'nie_moj'] as StatusObiektu[]).map((s) => <option value={s}>{ETYKIETY_STATUSU[s]}</option>)}
        </select>
      </label>
      <label>Trasa
        <input list="trasy-nowy" value={trasa} onInput={(e) => setTrasa((e.target as HTMLInputElement).value)} />
        <datalist id="trasy-nowy">{trasy.map((t) => <option value={t} />)}</datalist>
      </label>
      <label class="wybor"><input type="checkbox" checked={arkusz} onChange={() => setArkusz(!arkusz)} /> Kontrola obiektu (arkusz miesięczny)</label>
      {arkusz && (
        <label>Cykl
          <select value={cykl} onChange={(e) => setCykl((e.target as HTMLSelectElement).value as 'miesieczny' | 'dwumiesieczny')}>
            <option value="miesieczny">co miesiąc</option>
            <option value="dwumiesieczny">co 2 miesiące</option>
          </select>
        </label>
      )}
      {blad && <p class="czerwony">{blad}</p>}
      <div class="rzad">
        <button class="glowny" onClick={zapisz}>Dodaj obiekt</button>
        <button onClick={gotowe}>Anuluj</button>
      </div>
    </div>
  );
}

/** Przyciski: nieaktywny / przywróć, usuń. */
export function AkcjeObiektu({ ctx, cfg, poUsunieciu }: { ctx: Ctx; cfg: ObiektConfig; poUsunieciu?: () => void }) {
  const nieaktywny = cfg.status === 'nieaktywny';
  const przelacz = async () => {
    await stan.zapiszObiekt(cfg.idRof, undefined, { ...cfg, status: nieaktywny ? 'staly' : 'nieaktywny' });
    ctx.setKomunikat(nieaktywny ? `${nazwaO(cfg)}: przywrócony jako stały (status zmienisz w „Edytuj obiekt”).` : `${nazwaO(cfg)}: nieaktywny – znika z kontroli, rankingu i list wyboru; historia zostaje.`);
    ctx.odswiez();
  };
  const usun = async () => {
    const zRof = cfg.idRof > 0;
    if (!confirm(`Usunąć obiekt ${nazwaO(cfg)} z listy?\n\nSprawy, magazyn i historia kontroli zostają.${zRof ? '\nJeśli obiekt będzie w kolejnym raporcie ROF, aplikacja zapyta o niego jako o nowy. Jeśli tylko przestał być obsługiwany, lepiej oznacz go jako nieaktywny.' : ''}`)) return;
    await stan.usunObiekt(cfg.idRof);
    ctx.setKomunikat(`Usunięto obiekt ${nazwaO(cfg)}.`);
    poUsunieciu?.();
    ctx.odswiez();
  };
  return (
    <div class="rzad">
      <button class="przycisk maly" onClick={przelacz}>{nieaktywny ? '↺ Przywróć jako aktywny' : '⏸ Oznacz jako nieaktywny'}</button>
      <button class="przycisk maly niebezpieczny" onClick={usun}>🗑 Usuń obiekt</button>
    </div>
  );
}
