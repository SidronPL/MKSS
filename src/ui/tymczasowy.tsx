import { useState } from 'preact/hooks';
import * as stan from '../store/stan';
import type { ObiektConfig } from '../core/types';

/** Szybkie oznaczenie obiektu jako tymczasowego, z opcjonalną datą końca. */
export function PrzyciskTymczasowy({ cfg, odswiez, komunikat }: { cfg: ObiektConfig; odswiez: () => void; komunikat: (t: string) => void }) {
  const [otwarty, setOtwarty] = useState(false);
  const [data, setData] = useState(cfg.doKiedy ?? '');
  const nazwa = cfg.nazwaNotion ?? cfg.nazwaKrotka ?? cfg.nazwaRof ?? String(cfg.idRof);
  const zapisz = async () => {
    await stan.zapiszObiekt(cfg.idRof, undefined, { ...cfg, status: 'sporadyczny', doKiedy: data || undefined });
    komunikat(data ? `${nazwa}: tymczasowy do ${data.slice(8, 10)}.${data.slice(5, 7)}. Wizyty zostają w historii.` : `${nazwa}: tymczasowy. Bez planu, pokrycia, notatek i pism.`);
    setOtwarty(false);
    odswiez();
  };
  if (!otwarty) return <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => setOtwarty(true)}>Tymczasowy</button>;
  return (
    <span class="rzad" style={{ margin: 0 }}>
      <label class="drobny">Do kiedy <input type="date" value={data} onInput={(e) => setData((e.target as HTMLInputElement).value)} /></label>
      <button class="przycisk maly" style={{ marginTop: 0 }} onClick={zapisz}>Zapisz</button>
      <button class="przycisk maly" style={{ marginTop: 0 }} onClick={() => setOtwarty(false)}>Anuluj</button>
    </span>
  );
}
