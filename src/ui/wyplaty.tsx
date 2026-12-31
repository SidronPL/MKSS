// Zakładka „Wypłaty”: odhaczanie wprowadzenia wypłat w ROF per obiekt. Bez kwot – tylko oznaczenia i daty.
import { useEffect, useState } from 'preact/hooks';
import type { Ctx } from './App';
import * as stan from '../store/stan';
import { dzisiajLokalnie, cofnijWyplate, oznaczWyplate, potwierdzCalaTure, type TuraWyplat } from '../core/kontrole';
import type { MiesiacKontroli } from '../store/stan';
import { AlertyWyplat } from './miesiacPlus';

const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

export function Wyplaty(ctx: Ctx) {
  const [okres, setOkres] = useState(stan.biezacyOkres());
  const [okresy, setOkresy] = useState<string[]>([]);
  const [m, setM] = useState<MiesiacKontroli | undefined>();
  const [wersja, setWersja] = useState(0);
  const odswiez = () => setWersja((v) => v + 1);

  useEffect(() => {
    stan.okresyKontroli().then((o) => {
      const b = stan.biezacyOkres();
      setOkresy([...new Set([...o, b, stan.okresPoprzedni(b)])].sort().reverse());
    });
    stan.przeliczKontroleMiesiaca(okres, { generator: false }).then(setM).catch((e) => ctx.setKomunikat(String(e?.message ?? e)));
  }, [okres, wersja, ctx.wersja]);

  if (!m) return <div class="karta">…</div>;
  const dzis = dzisiajLokalnie();

  const zapisz = async (dane: typeof m.dane) => {
    await stan.zapiszKontrole(dane);
    odswiez();
  };

  const przelacz = async (tura: TuraWyplat, idRof: number, jest?: string) => {
    if (jest) {
      if (!confirm('Cofnąć oznaczenie tego obiektu?')) return;
      await zapisz(cofnijWyplate(m.dane, tura, idRof, m.config));
      return;
    }
    await zapisz(oznaczWyplate(m.dane, tura, idRof, dzis, m.config));
  };

  const wszystkie = async (tura: TuraWyplat) => {
    if (!confirm('Zaznaczyć wszystkie obiekty w tej turze jako wprowadzone?')) return;
    if (!m.wynik.wyplaty.obiekty.length) {
      await zapisz(potwierdzCalaTure(m.dane, tura, dzis));
      return;
    }
    await zapisz(oznaczWyplate(m.dane, tura, 'wszystkie', dzis, m.config));
  };

  const cofnijTure = async (tura: TuraWyplat) => {
    if (!confirm('Cofnąć oznaczenia tej tury?')) return;
    await zapisz(cofnijWyplate(m.dane, tura, 'wszystkie', m.config));
  };

  return (
    <>
      <AlertyWyplat okres={okres} />
      <div class="karta">
        <div class="rzad miedzy">
          <h2>Wypłaty</h2>
          <div class="rzad" style={{ margin: 0, flexWrap: 'nowrap' }}>
            <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Poprzedni miesiąc" onClick={() => setOkres(stan.okresPoprzedni(okres))}>‹</button>
            <select value={okres} onChange={(e) => setOkres((e.target as HTMLSelectElement).value)} aria-label="Miesiąc wypłat">
              {[...new Set([...okresy, okres])].sort().reverse().map((o) => <option value={o}>{stan.nazwaOkresuKrotka(o)}</option>)}
            </select>
            <button class="przycisk maly" style={{ marginTop: 0 }} aria-label="Następny miesiąc" disabled={okres >= stan.okresNastepny(stan.biezacyOkres())} onClick={() => setOkres(stan.okresNastepny(okres))}>›</button>
          </div>
        </div>
        <p class="drobny">Oznaczasz tylko, że wypłaty są wprowadzone w ROF. Kwoty nie są zapisywane. Nowy miesiąc zaczyna się bez oznaczeń, poprzednie zostają.</p>
        {m.wynik.wyplaty.tury.map((t) => (
          <div class={`karta ${t.poTerminie ? 'ostrzezenie' : ''}`} style={{ marginTop: 8 }}>
            <div class="norma">
              <div>
                <h3>{t.id === 'do15' ? 'Pierwsza tura - do 15.' : 'Druga tura - do końca miesiąca'}</h3>
                <p class="drobny">Termin: {dm(t.termin)}{t.poTerminie ? <> · <span class="czerwony">po terminie</span></> : ''}{t.calaTura ? ' · potwierdzona cała tura' : ''}</p>
              </div>
              <b class={t.zrobione ? 'ok' : t.poTerminie ? 'czerwony' : 'zolty'}>{t.razem ? `${t.zrobioneIle}/${t.razem}` : t.zrobione ? '✓' : t.poTerminie ? 'po terminie' : 'brak'}</b>
            </div>
            <div class="rzad">
              {!t.zrobione && <button class="glowny" onClick={() => wszystkie(t.id)}>Zaznacz wszystkie</button>}
              {t.zrobione && <button onClick={() => cofnijTure(t.id)}>Cofnij turę</button>}
            </div>
          </div>
        ))}
      </div>

      {!m.wynik.wyplaty.obiekty.length && (
        <div class="karta">
          <p>Brak własnych aktywnych obiektów. Najpierw zaimportuj konfigurację albo ROF. Całą turę możesz potwierdzić powyżej.</p>
        </div>
      )}

      {m.wynik.wyplaty.obiekty.map((o) => (
        <div class="karta">
          <h3>{o.nazwa}</h3>
          <div class="wyplaty-przyciski">
            <button class={o.do15 ? 'ok' : ''} onClick={() => przelacz('do15', o.idRof, o.do15)}>
              {o.do15 ? `✓ do 15. · ${dm(o.do15)}` : 'do 15.'}
            </button>
            <button class={o.koniec ? 'ok' : ''} onClick={() => przelacz('koniec', o.idRof, o.koniec)}>
              {o.koniec ? `✓ do końca · ${dm(o.koniec)}` : 'do końca miesiąca'}
            </button>
          </div>
        </div>
      ))}
    </>
  );
}
