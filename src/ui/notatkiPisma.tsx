import { useState } from 'preact/hooks';
import type { MiesiacKontroli } from '../store/stan';
import * as stan from '../store/stan';
import { MIN_ZNAKOW } from '../core/generator';
import { WyborObiektu } from './miesiacPlus';
import type { Ctx } from './App';
import { czyStalyAktywny } from '../core/obiekty';

const dzisiaj = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

async function kopiuj(tekst: string, ctx: Ctx) {
  try { await navigator.clipboard.writeText(tekst); ctx.setKomunikat('Skopiowano.'); }
  catch { ctx.setKomunikat('Nie udało się skopiować.'); }
}

export function NotatkiSpotkan({ ctx, m, odswiez }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void }) {
  const [edyt, setEdyt] = useState<number | undefined>();
  const [tekst, setTekst] = useState('');
  if (!m.wynik.notatkiSpotkan.length) return <div class="karta">{m.config.obiekty.length ? 'Układam notatki…' : 'Brak własnych aktywnych obiektów. Zaimportuj konfigurację.'}</div>;
  return (
    <>
      <p class="drobny">Notatka z ERPS zastępuje propozycję. Propozycja ma zwykle ok. 400-480 znaków, minimum 350. Generator działa lokalnie.</p>
      {m.wynik.notatkiSpotkan.map((n) => (
        <div class="karta">
          <div class="norma">
            <h3>{n.nazwa}</h3>
            <span class="etykieta">{n.zrodlo === 'erps' ? `z ERPS${n.data ? ` · ${dm(n.data)}` : ''}` : n.zrodlo === 'edycja' ? 'edycja' : 'propozycja'}</span>
          </div>
          {edyt === n.idRof ? (
            <div class="formularz">
              <textarea rows={8} value={tekst} onInput={(e) => setTekst((e.target as HTMLTextAreaElement).value)} />
              <p class="drobny">{tekst.length} znaków</p>
              {tekst.length < MIN_ZNAKOW && <p class="zolty">Notatka ma mniej niż 350 znaków.</p>}
              <div class="rzad">
                <button class="glowny" onClick={async () => {
                  await stan.zapiszKontrole({ ...m.dane, notatkiGen: { ...m.dane.notatkiGen, [String(n.idRof)]: { ...m.dane.notatkiGen?.[String(n.idRof)], tekst: tekst.trim() } } });
                  setEdyt(undefined); odswiez();
                }}>Zapisz</button>
                <button onClick={() => setEdyt(undefined)}>Anuluj</button>
              </div>
            </div>
          ) : (
            <>
              <p>{n.tekst}</p>
              <p class="drobny">{n.znakow} znaków</p>
              {n.zrodlo !== 'propozycja' && n.znakow < MIN_ZNAKOW && <p class="zolty">Notatka ma mniej niż 350 znaków.</p>}
              {n.podobna && <p class="zolty">Około 80% treści powtarza się względem: {n.podobna}. To tylko ostrzeżenie.</p>}
              <div class="rzad">
                <button onClick={() => kopiuj(n.tekst, ctx)}>Kopiuj</button>
                {n.zrodlo !== 'erps' && <button onClick={async () => {
                  const wersja = (m.dane.notatkiGen?.[String(n.idRof)]?.wersja ?? 0) + 1;
                  const gen = { ...m.dane.notatkiGen, [String(n.idRof)]: { wersja } };
                  await stan.zapiszKontrole({ ...m.dane, notatkiGen: gen });
                  odswiez();
                }}>Inna wersja</button>}
                <button onClick={() => { setEdyt(n.idRof); setTekst(n.tekst); }}>Edytuj</button>
              </div>
            </>
          )}
        </div>
      ))}
    </>
  );
}

export function PismaNorma({ ctx, m, odswiez }: { ctx: Ctx; m: MiesiacKontroli; odswiez: () => void }) {
  const dzis = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const wyslane = m.wynik.pisma.filter((p) => p.wyslane).length;
  const zapisz = (pisma: NonNullable<typeof m.dane.pisma>) => stan.zapiszKontrole({ ...m.dane, pisma }).then(odswiez);
  return (
    <div class="karta">
      <div class="norma">
        <div>
          <h3>Pisma o zabezpieczenia</h3>
          <p class="drobny">3 pisma w miesiącu. Kopia do szefa do 20. dnia.</p>
        </div>
        <b class={wyslane < 3 ? 'zolty' : 'ok'}>{wyslane}/3</b>
      </div>
      <p class={m.wynik.kopiaSzefa.poTerminie ? 'czerwony' : 'drobny'}>
        Kopia do szefa: termin {dm(m.wynik.kopiaSzefa.termin)}
        {m.wynik.kopiaSzefa.data ? ` · wysłana ${dm(m.wynik.kopiaSzefa.data)}` : m.wynik.kopiaSzefa.poTerminie ? ' · po terminie' : ''}
      </p>
      {!m.wynik.kopiaSzefa.data && <button class="przycisk maly" onClick={() => zapisz({ idRof: m.wynik.pisma.map((p) => p.idRof), ...m.dane.pisma, kopiaSzefa: dzis })}>Oznacz kopię do szefa</button>}
      {m.wynik.pisma.map((p) => (
        <div class="wpis">
          <div>
            <b>{p.nazwa}</b>
            <p>{p.tekst}</p>
            {p.doUzupelnienia && <p class="zolty">Do uzupełnienia: brak konkretnej obserwacji z ankiety albo notatki.</p>}
            {p.podobne && <p class="zolty">Około 80% treści powtarza się względem: {p.podobne}. To tylko ostrzeżenie.</p>}
            <div class="drobny">{p.wyslane ? `wysłane ${dm(p.wyslane)}` : 'niewysłane'}</div>
            <label>Obiekt
              <WyborObiektu value={String(p.idRof)} onChange={(v) => {
                const id = Number(v);
                if (!id) return;
                const ids = m.wynik.pisma.map((x) => (x.idRof === p.idRof ? id : x.idRof));
                zapisz({ idRof: ids, wyslane: m.dane.pisma?.wyslane, kopiaSzefa: m.dane.pisma?.kopiaSzefa, wersje: m.dane.pisma?.wersje, teksty: m.dane.pisma?.teksty });
              }} obiekty={m.config.obiekty.filter((o) => czyStalyAktywny(o, { dzis: dzisiaj(), rof: m.rofWiersze, rofPoprzedni: m.rofPoprzedni })).map((o) => ({ id: String(o.idRof), nazwa: o.nazwaNotion ?? o.nazwaKrotka ?? o.nazwaRof ?? String(o.idRof) }))} />
            </label>
          </div>
          <div class="rzad">
            <button class="przycisk maly" onClick={() => kopiuj(p.tekst, ctx)}>Kopiuj</button>
            <button class="przycisk maly" onClick={() => { window.location.href = `mailto:?subject=${encodeURIComponent('Pismo o zabezpieczenia')}&body=${encodeURIComponent(p.tekst)}`; }}>Mail</button>
            {!p.wyslane && <button class="przycisk maly" onClick={() => zapisz({ idRof: m.wynik.pisma.map((x) => x.idRof), ...m.dane.pisma, wyslane: { ...m.dane.pisma?.wyslane, [String(p.idRof)]: dzis } })}>Wysłane</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
