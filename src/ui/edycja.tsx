// Formularze edycji kart pracownika i obiektu. Zapis lokalny (nakładka), Notion bez zmian.
import { useState } from 'preact/hooks';
import * as stan from '../store/stan';
import type { Config, NotionObiekt, NotionPracownik, ObiektConfig, RozmiaryOsoby, StatusObiektu } from '../core/types';
import { idRofNotion } from '../core/notion';
import { sprawdzPesel } from '../core/pesel';
import { ROZMIARY_BLUZY, type Magazyn } from '../core/magazyn';
import { ETYKIETY_STATUSU } from './util';
import { WyborObiektu } from './miesiacPlus';

const nazwaO = (o?: ObiektConfig) => (o ? o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof) : '');
const tekst = (e: Event) => (e.target as HTMLInputElement).value;
const liczba = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')));
const POMOCNIK = ['', 'Różne obiekty', 'Stały drugi obiekt'];
const STANOWISKA = ['GŁÓWNY', 'GŁÓWNY II', 'DOWÓDCA', 'D-CA', 'MONITORING'];

export function FormularzPracownika({ n: nP, nowa, cfg, ludzie, magazyn, gotowe, anuluj }: {
  n?: NotionPracownik; nowa?: boolean; cfg: Config; ludzie: NotionPracownik[]; magazyn: Magazyn; gotowe: (komunikat: string) => void; anuluj: () => void;
}) {
  const n = nowa ? undefined : nP;
  const [f, setF] = useState<NotionPracownik>(nP ? { ...nP, rozmiary: { ...(nP.rozmiary ?? {}) } } : { nazwa: '', auto: false, pomocnik: '', pomocnikObiekty: '', zwolniony: false, telefon: '', obiektGlownyNotion: '', rozmiary: {} });
  const [ob, setOb] = useState<string>(n ? String(idRofNotion(n, cfg) ?? '') : '');
  const [pesel, setPesel] = useState(nP?.pesel ?? '');
  const [blad, setBlad] = useState('');
  const u = (p: Partial<NotionPracownik>) => setF({ ...f, ...p });
  const r = f.rozmiary ?? {};
  const ur = (p: Partial<RozmiaryOsoby>) => u({ rozmiary: { ...r, ...p } });
  const obiekty = cfg.obiekty.filter((o) => o.status !== 'nieaktywny').sort((a, b) => nazwaO(a).localeCompare(nazwaO(b), 'pl'));

  const zapisz = async () => {
    const nazwa = f.nazwa.trim().replace(/\s+/g, ' ');
    if (!nazwa) return setBlad('Podaj imię i nazwisko.');
    const p = pesel.replace(/\s/g, '');
    if (p) {
      const b = sprawdzPesel(p);
      if (b) return setBlad(`${b}. Nie zapisano.`);
      const dubel = ludzie.find((x) => x.pesel === p && x !== n);
      if (dubel && !confirm(`Ten PESEL ma już karta: ${dubel.nazwa}. Zapisać mimo to?`)) return;
    }
    if (!p && nP?.pesel && !confirm('Pole PESEL jest puste – usunąć PESEL z tej karty?')) return;
    const dubelNazwy = ludzie.find((x) => x !== n && x.nazwa.toLowerCase() === nazwa.toLowerCase());
    if (dubelNazwy && !confirm(`Karta „${dubelNazwy.nazwa}” już istnieje. Zapisać drugą o tej samej nazwie?`)) return;
    const o = cfg.obiekty.find((x) => String(x.idRof) === ob);
    const zmianaObiektu = String(n ? idRofNotion(n, cfg) ?? '' : '') !== ob;
    const nowy: NotionPracownik = {
      ...f, nazwa, telefon: f.telefon.trim(),
      pesel: p || undefined,
      peselUwaga: p !== (n?.pesel ?? '') ? (p ? 'PESEL wpisany ręcznie w aplikacji' : undefined) : n?.peselUwaga,
      obiektGlownyIdRof: zmianaObiektu ? (o ? o.idRof : undefined) : f.obiektGlownyIdRof,
      obiektGlownyNotion: zmianaObiektu ? (o ? nazwaO(o) : '') : f.obiektGlownyNotion,
      stanowisko: f.stanowisko?.trim() || undefined, uwagi: f.uwagi?.trim() || undefined,
      rozmiary: Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== '' && !Number.isNaN(v))) as RozmiaryOsoby,
    };
    await stan.zapiszPracownika(nowy);
    // zmiana nazwiska: przepnij zamówienia i pozycje magazynu na nową nazwę
    let przepiete = 0;
    if (n && n.nazwa !== nazwa) {
      const m: Magazyn = {
        logistyka: magazyn.logistyka.map((x) => (x.pracownik === n.nazwa ? (przepiete++, { ...x, pracownik: nazwa, zmienionoLokalnie: true }) : x)),
        mundury: magazyn.mundury.map((x) => (x.pracownik === n.nazwa ? (przepiete++, { ...x, pracownik: nazwa, tytul: x.tytul.replace(n.nazwa, nazwa), zmienionoLokalnie: true }) : x)),
      };
      if (przepiete) await stan.zapiszMagazyn(m);
    }
    gotowe(`${n ? 'Zapisano zmiany' : 'Dodano kartę'}: ${nazwa}${przepiete ? ` · przepięto pozycje magazynu: ${przepiete}` : ''}. Notion bez zmian – przepisz tam ręcznie, jeśli ma zostać na stałe.`);
  };

  return (
    <div class="karta formularz" onClick={(e) => e.stopPropagation()}>
      <h3>{n ? 'Edycja karty pracownika' : 'Nowy pracownik'}</h3>
      <label>Imię i nazwisko <input value={f.nazwa} onInput={(e) => u({ nazwa: tekst(e) })} /></label>
      <label>Telefon <input type="tel" value={f.telefon} onInput={(e) => u({ telefon: tekst(e) })} /></label>
      <label>Obiekt główny
        <WyborObiektu value={ob} onChange={setOb} obiekty={obiekty.map((o) => ({ id: String(o.idRof), nazwa: nazwaO(o) }))} />
      </label>
      <label>Stanowisko
        <input list="stanowiska" value={f.stanowisko ?? ''} onInput={(e) => u({ stanowisko: tekst(e) })} />
        <datalist id="stanowiska">{STANOWISKA.map((s) => <option value={s} />)}</datalist>
      </label>
      <label>Pomocnik
        <select value={f.pomocnik} onChange={(e) => u({ pomocnik: tekst(e) })}>
          {POMOCNIK.map((p) => <option value={p}>{p || '– nie –'}</option>)}
        </select>
      </label>
      {f.pomocnik && <label>Obiekty pomocnika <input value={f.pomocnikObiekty} onInput={(e) => u({ pomocnikObiekty: tekst(e) })} /></label>}
      <label class="wybor"><input type="checkbox" checked={f.auto} onChange={() => u({ auto: !f.auto })} /> 🚗 Ma auto</label>
      <label class="wybor"><input type="checkbox" checked={f.zwolniony} onChange={() => u({ zwolniony: !f.zwolniony })} /> Zwolniony</label>
      <label>PESEL <input inputMode="numeric" autocomplete="off" value={pesel} onInput={(e) => setPesel(tekst(e))} /></label>
      <p class="drobny">Rozmiary:</p>
      <div class="rzad">
        <label>Bluza <select value={r.bluza ?? ''} onChange={(e) => ur({ bluza: tekst(e) || undefined })}><option value="">–</option>{[...ROZMIARY_BLUZY, ...(r.bluza && !ROZMIARY_BLUZY.includes(r.bluza) ? [r.bluza] : [])].map((x) => <option>{x}</option>)}</select></label>
        <label>But <input inputMode="decimal" value={r.but ?? ''} onInput={(e) => ur({ but: liczba(tekst(e)) })} /></label>
      </div>
      <div class="rzad">
        <label>Pas cm <input inputMode="decimal" value={r.pas ?? ''} onInput={(e) => ur({ pas: liczba(tekst(e)) })} /></label>
        <label>Wzrost cm <input inputMode="decimal" value={r.wzrost ?? ''} onInput={(e) => ur({ wzrost: liczba(tekst(e)) })} /></label>
        <label>Kołnierzyk <input inputMode="decimal" value={r.kolnierzyk ?? ''} onInput={(e) => ur({ kolnierzyk: liczba(tekst(e)) })} /></label>
      </div>
      <label>Uwagi <textarea rows={3} value={f.uwagi ?? ''} onInput={(e) => u({ uwagi: tekst(e) })} /></label>
      {blad && <p class="czerwony">{blad}</p>}
      <div class="rzad">
        <button class="glowny" onClick={zapisz}>{n ? 'Zapisz zmiany' : 'Dodaj pracownika'}</button>
        <button onClick={anuluj}>Anuluj</button>
      </div>
      <p class="drobny">Zmiana zostaje w aplikacji (zaszyfrowana na telefonie). Notion się nie zmienia, a ponowny import z Notion nie nadpisze zmienionych pól.</p>
    </div>
  );
}

const INSTRUKCJA = ['Wpisana do ewidencji z kompletem podpisów', 'W przygotowaniu'];

export function FormularzObiektu({ idRof, cfg, karta, trasy, gotowe, anuluj }: {
  idRof: number; cfg: ObiektConfig; karta?: NotionObiekt; trasy: string[]; gotowe: (komunikat: string) => void; anuluj: () => void;
}) {
  const [c, setC] = useState<ObiektConfig>({ ...cfg });
  const [k, setK] = useState<NotionObiekt>(karta ? { ...karta, instrukcja: [...karta.instrukcja], stanKadrowy: { ...karta.stanKadrowy } } : { id: `rof:${idRof}`, nazwa: nazwaO(cfg), idRof, aktywny: true, instrukcja: [], teczka: false, dziennikSzkolen: false, stanKadrowy: {} });
  const [blad, setBlad] = useState('');
  const uc = (p: Partial<ObiektConfig>) => setC({ ...c, ...p });
  const uk = (p: Partial<NotionObiekt>) => setK({ ...k, ...p });
  const sk = k.stanKadrowy;
  const us = (p: Partial<NotionObiekt['stanKadrowy']>) => uk({ stanKadrowy: { ...sk, ...p } });
  const zapisz = async () => {
    if (c.minGodzin !== undefined && (Number.isNaN(c.minGodzin) || c.minGodzin < 0)) return setBlad('Min. godzin: podaj liczbę ≥ 0 albo zostaw puste.');
    if (Object.values(sk).some((v) => typeof v === 'number' && (Number.isNaN(v) || v < 0))) return setBlad('Stan kadrowy: tylko liczby ≥ 0.');
    const nowyCfg: ObiektConfig = { ...c, trasa: c.trasa?.trim() || undefined, cykl: c.kontroleMiesieczne ? c.cykl ?? 'miesieczny' : c.cykl };
    const nowaKarta: NotionObiekt = { ...k, adres: k.adres?.trim() || undefined, uwagi: k.uwagi?.trim() || undefined, dataInstrukcji: k.dataInstrukcji || undefined };
    await stan.zapiszObiekt(idRof, nowaKarta, nowyCfg);
    gotowe(`Zapisano zmiany obiektu ${nazwaO(cfg)}. Notion bez zmian – przepisz tam ręcznie, jeśli ma zostać na stałe.`);
  };
  const num = (v?: number) => (v === undefined ? '' : String(v));
  return (
    <div class="karta formularz" onClick={(e) => e.stopPropagation()}>
      <h3>Edycja obiektu: {nazwaO(cfg)}</h3>
      <p class="drobny">Ustawienia w aplikacji (wpływają na kontrole i „Gdzie jechać”):</p>
      <label>Trasa
        <input list="trasy" value={c.trasa ?? ''} onInput={(e) => uc({ trasa: tekst(e) })} />
        <datalist id="trasy">{trasy.map((t) => <option value={t} />)}</datalist>
      </label>
      <label>Status
        <select value={c.status ?? ''} onChange={(e) => uc({ status: (tekst(e) || undefined) as StatusObiektu | undefined, doKiedy: tekst(e) === 'sporadyczny' ? c.doKiedy : undefined })}>
          <option value="">– nieprzypisany –</option>
          {(['staly', 'sporadyczny', 'niedziele', 'nie_moj', 'nieaktywny'] as StatusObiektu[]).map((s) => <option value={s}>{ETYKIETY_STATUSU[s]}</option>)}
        </select>
      </label>
      {c.status === 'sporadyczny' && (
        <label>Tymczasowy do kiedy (opcjonalnie)
          <input type="date" value={c.doKiedy ?? ''} onInput={(e) => uc({ doKiedy: tekst(e) || undefined })} />
        </label>
      )}
      {c.status === 'sporadyczny' && <p class="drobny">Do tej daty obiekt jest sporadyczny: wizyty zostają w historii i czasie pracy, bez planu, pokrycia, notatek i pism. Po dacie zachowuje się jak nieaktywny. Pusta data = sporadyczny bez końca.</p>}
      <label class="wybor"><input type="checkbox" checked={!!c.kontroleMiesieczne} onChange={() => uc({ kontroleMiesieczne: !c.kontroleMiesieczne })} /> Kontrola obiektu (arkusz miesięczny)</label>
      {c.kontroleMiesieczne && (
        <label>Cykl kontroli
          <select value={c.cykl ?? 'miesieczny'} onChange={(e) => uc({ cykl: tekst(e) as ObiektConfig['cykl'] })}>
            <option value="miesieczny">co miesiąc</option>
            <option value="dwumiesieczny">co 2 miesiące</option>
          </select>
        </label>
      )}
      <label>Min. godzin kierownika w miesiącu <input inputMode="decimal" value={num(c.minGodzin)} onInput={(e) => uc({ minGodzin: liczba(tekst(e)) })} /></label>
      <p class="drobny">Karta obiektu (dane jak w Notion):</p>
      <label>Adres <input value={k.adres ?? ''} onInput={(e) => uk({ adres: tekst(e) })} /></label>
      <p class="drobny">Instrukcja ochrony:</p>
      <div class="filtry" style={{ flexWrap: 'wrap' }}>
        {INSTRUKCJA.map((x) => <button class={`chip ${k.instrukcja.includes(x) ? 'aktywny' : ''}`} onClick={() => uk({ instrukcja: k.instrukcja.includes(x) ? k.instrukcja.filter((y) => y !== x) : [...k.instrukcja, x] })}>{x}</button>)}
      </div>
      <label>Data zatwierdzenia instrukcji <input type="date" value={k.dataInstrukcji ?? ''} onInput={(e) => uk({ dataInstrukcji: tekst(e) })} /></label>
      <label class="wybor"><input type="checkbox" checked={k.teczka} onChange={() => uk({ teczka: !k.teczka })} /> Teczka obiektowa aktualna</label>
      <label class="wybor"><input type="checkbox" checked={k.dziennikSzkolen} onChange={() => uk({ dziennikSzkolen: !k.dziennikSzkolen })} /> Dziennik szkoleń jest</label>
      <label class="wybor"><input type="checkbox" checked={k.aktywny} onChange={() => uk({ aktywny: !k.aktywny })} /> Obiekt aktywny</label>
      <p class="drobny">Stan kadrowy wg Notion:</p>
      <div class="rzad">
        <label>Pracownicy <input inputMode="numeric" value={num(sk.pracownicy)} onInput={(e) => us({ pracownicy: liczba(tekst(e)) })} /></label>
        <label>Zlecenie <input inputMode="numeric" value={num(sk.zlecenie)} onInput={(e) => us({ zlecenie: liczba(tekst(e)) })} /></label>
        <label>Orzecz. etat <input inputMode="numeric" value={num(sk.orzeczeniEtat)} onInput={(e) => us({ orzeczeniEtat: liczba(tekst(e)) })} /></label>
      </div>
      <div class="rzad">
        <label>Studenci <input inputMode="numeric" value={num(sk.studenci)} onInput={(e) => us({ studenci: liczba(tekst(e)) })} /></label>
        <label>Kwalifik. <input inputMode="numeric" value={num(sk.kwalifikowani)} onInput={(e) => us({ kwalifikowani: liczba(tekst(e)) })} /></label>
        <label>Stan na <input value={sk.stanNa ?? ''} onInput={(e) => us({ stanNa: tekst(e) || undefined })} /></label>
      </div>
      <label>Uwagi <textarea rows={3} value={k.uwagi ?? ''} onInput={(e) => uk({ uwagi: tekst(e) })} /></label>
      {blad && <p class="czerwony">{blad}</p>}
      <div class="rzad">
        <button class="glowny" onClick={zapisz}>Zapisz zmiany</button>
        <button onClick={anuluj}>Anuluj</button>
      </div>
    </div>
  );
}
