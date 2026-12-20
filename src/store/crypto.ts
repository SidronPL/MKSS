// Szyfrowanie danych na urządzeniu: klucz z PIN-u (PBKDF2-SHA256, 600 000 iteracji) → AES-GCM 256.
// Klucz żyje tylko w pamięci karty przeglądarki; po zablokowaniu jest zapominany.

const ITERACJE = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export interface Zaszyfrowane {
  iv: string; // base64
  dane: string; // base64
}

export const b64 = {
  z(buf: ArrayBuffer | Uint8Array): string {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  },
  na(s: string): Uint8Array {
    const bin = atob(s);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  },
};

export function losowaSol(): string {
  return b64.z(crypto.getRandomValues(new Uint8Array(16)));
}

export async function kluczZPinu(pin: string, sol: string): Promise<CryptoKey> {
  const baza = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64.na(sol) as BufferSource, iterations: ITERACJE },
    baza,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function szyfruj(klucz: CryptoKey, obiekt: unknown): Promise<Zaszyfrowane> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dane = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, klucz, enc.encode(JSON.stringify(obiekt)));
  return { iv: b64.z(iv), dane: b64.z(dane) };
}

export async function odszyfruj<T>(klucz: CryptoKey, z: Zaszyfrowane): Promise<T> {
  const jawne = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.na(z.iv) as BufferSource }, klucz, b64.na(z.dane) as BufferSource);
  return JSON.parse(dec.decode(jawne)) as T;
}
