import type { NotionPracownik } from '../core/types';
import type { Osoba } from '../core/analiza';
import { kluczOsoby } from '../core/text';

/** Zapis pliku na iPhonie: arkusz udostępniania (Zapisz w Plikach / Mail – wysyłka zawsze ręczna), awaryjnie pobranie. */
export async function zapiszPlik(dane: ArrayBuffer | Blob, nazwa: string, typ: string): Promise<void> {
  const blob = dane instanceof Blob ? dane : new Blob([dane], { type: typ });
  const plik = new File([blob], nazwa, { type: typ });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [plik] })) {
    try {
      await nav.share({ files: [plik], title: nazwa });
      return;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nazwa;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function indeksNotion(lista: NotionPracownik[]): Map<string, NotionPracownik> {
  return new Map(lista.map((p) => [kluczOsoby(p.nazwa), p]));
}

export function notionDla(idx: Map<string, NotionPracownik>, o: Osoba): NotionPracownik | undefined {
  return idx.get(kluczOsoby(o.nazwa));
}

export const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pl-PL');

export const ETYKIETY_STATUSU: Record<string, string> = {
  staly: 'stały',
  sporadyczny: 'sporadyczny',
  niedziele: 'niedziele niehandlowe',
  nie_moj: 'nie mój',
  nieaktywny: 'nieaktywny',
  nieprzypisany: 'bez karty',
};

export const ETYKIETY_POZIOMU: Record<string, string> = {
  krytyczny: 'Krytyczne',
  ostrzezenie: 'Ostrzeżenia',
  info: 'Informacje',
};
