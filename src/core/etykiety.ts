// Etykieta drugiego kierownika (obiekty do normy „noc u …”). Ustawiana w konfiguracji, nie w kodzie.
let dk = 'drugi kierownik';
export const DK = (): string => dk;
export function ustawDK(s?: string): void {
  dk = s?.trim() || 'drugi kierownik';
}
