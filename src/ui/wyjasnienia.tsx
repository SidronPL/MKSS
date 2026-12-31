// Ekran „Do wyjaśnienia” (dzwonek w nagłówku): wątpliwości z ERPS (kontrole) i z eksportu ROF w jednym miejscu.
// Zatwierdzasz albo odrzucasz; komentarz jest opcjonalny. Aplikacja niczego nie poprawia sama.
import { useEffect, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import type { MiesiacKontroli } from '../store/stan';
import { Wyjasnij } from './kontrole';
import { Alerty } from './widoki';
import { NoweZRof } from './obiektyZarz';

/** Liczba otwartych wątpliwości: ERPS (bez „info”) + ROF (bez „info”). */
export function liczWyjasnienia(k: MiesiacKontroli | undefined, rof: stan.Miesiac | undefined): { erps: number; rof: number } {
  return {
    erps: k ? k.wynik.alerty.filter((a) => !a.decyzja && a.poziom !== 'info').length : 0,
    rof: rof ? rof.analiza.alerty.filter((a) => a.poziom !== 'info' && !rof.decyzje[a.id]).length : 0,
  };
}

export function Wyjasnienia(ctx: Ctx) {
  const [okres, setOkres] = useState(stan.biezacyOkres());
  const [m, setM] = useState<MiesiacKontroli | undefined>();
  const [wersja, setWersja] = useState(0);
  useEffect(() => { stan.przeliczKontroleMiesiaca(okres, { generator: false }).then(setM).catch((e) => ctx.setKomunikat(String(e?.message ?? e))); }, [okres, wersja, ctx.wersja]);
  const l = liczWyjasnienia(m, ctx.miesiac);
  return (
    <>
      <div class="karta">
        <h2>🔔 Do wyjaśnienia</h2>
        <p class="drobny">Wątpliwości, których aplikacja nie rozstrzyga sama. Stuknij pozycję → zatwierdź albo odrzuć. Komentarz jest opcjonalny. Decyzję można cofnąć.</p>
        <div class="kafle">
          <div class={l.erps ? 'zolty' : 'ok'}><b>{l.erps}</b><span>kontrole (ERPS)</span></div>
          <div class={l.rof ? 'zolty' : 'ok'}><b>{l.rof}</b><span>kadry (ROF)</span></div>
        </div>
      </div>

      <div class="rzad miedzy">
        <h3 class="sekcja">Kontrole – {stan.nazwaOkresuKrotka(okres)}</h3>
        <div class="rzad" style={{ margin: 0, flexWrap: 'nowrap' }}>
          <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Poprzedni miesiąc" onClick={() => setOkres(stan.okresPoprzedni(okres))}>‹</button>
          <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Następny miesiąc" disabled={okres >= stan.biezacyOkres()} onClick={() => setOkres(stan.okresNastepny(okres))}>›</button>
        </div>
      </div>
      {m ? <Wyjasnij ctx={ctx} m={m} odswiez={() => setWersja((v) => v + 1)} /> : <div class="karta">…</div>}

      <h3 class="sekcja">Kadry – eksport ROF{ctx.miesiac ? ` (${stan.nazwaOkresuKrotka(ctx.miesiac.okres)})` : ''}</h3>
      <NoweZRof ctx={ctx} />
      {ctx.miesiac ? <Alerty {...ctx} /> : <div class="karta drobny">Brak importu ROF – tu pojawią się wątpliwości z eksportu (np. zmiana obiektu głównego, stawki, błędny PESEL).</div>}
    </>
  );
}
