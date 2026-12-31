import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type Config } from '../src/core/types';
import type { ErpsWiersz } from '../src/core/erps';
import { celNormy, czasPracy, czyDzienWolny, dataRozliczenia, datyRundyNocnej, planTygodnia, poczatekTygodnia, przelicz, przypiszObiekt, pusteDane, tekstLicznika, tekstZestawienia, wOknieNocnym, wOkniePopoludniowym, wOknieWieczornym, type DaneKontroli } from '../src/core/kontrole';

// Dane syntetyczne: fikcyjne obiekty i nazwy.
const cfg: Config = {
  ...DEFAULT_CONFIG,
  obiekty: [
    { idRof: 1, status: 'staly', nazwaRof: 'ALFA LOGISTYKA WARSZAWA ul.TESTOWA 5', nazwaNotion: 'ALFA', kontroleMiesieczne: true, trasa: 'Północ' },
    { idRof: 2, status: 'staly', nazwaRof: 'BETA SERWIS WARSZAWA ul.PRÓBNA 1', nazwaNotion: 'BETA', kontroleMiesieczne: true, trasa: 'Północ', cykl: 'dwumiesieczny' },
    { idRof: 3, status: 'staly', nazwaRof: 'GAMMA WARSZAWA ul.ZIELONA 2', nazwaNotion: 'GAMMA', kontroleMiesieczne: true },
    { idRof: 4, status: 'staly', nazwaRof: 'GAMMA WARSZAWA ul.ZIELONA 2' }, // harmonogram łączony
  ],
  obiektyDrugi: [{ idRof: 90, nazwa: 'OMEGA NOWY DWÓR MAZOWIECKI', adres: 'ul. FABRYCZNA 3' }],
};

let n = 0;
function w(obiekt: string, typ: string, data: string, od: string, doG: string, minuty?: number): ErpsWiersz {
  const [a, b] = [od, doG].map((g) => +g.slice(0, 2) * 60 + +g.slice(3));
  return { idx: ++n, obiekt, typ, inspektor: 'Inspektor Testowy', data, od, do: doG, minuty: minuty ?? (b >= a ? b - a : b + 1440 - a), lokalizacjaZgodna: 'TAK' };
}
const dane = (wiersze: ErpsWiersz[], extra: Partial<DaneKontroli> = {}): DaneKontroli => ({ ...pusteDane('2026-11'), wiersze, ...extra });

describe('przypisanie obiektów ERPS', () => {
  it('ERPS = ROF w innej kolejności słów → pewne', () => {
    const p = przypiszObiekt('ALFA LOGISTYKA TESTOWA 5  WARSZAWA', cfg);
    expect(p).toMatchObject({ kat: 'moj', idRof: 1, pewnosc: 'auto' });
  });
  it('nazwa dzielona przez dwa Id Rof → obiekt z arkuszem miesięcznym', () => {
    expect(przypiszObiekt('GAMMA ZIELONA 2 WARSZAWA', cfg).idRof).toBe(3);
  });
  it('obiekt drugiego kierownika po adresie → tylko propozycja', () => {
    expect(przypiszObiekt('XYZ ul. Fabryczna 3, Warszawa', cfg)).toMatchObject({ kat: 'drugi', pewnosc: 'propozycja', idRof: 90 });
  });
  it('alias ręczny ma pierwszeństwo', () => {
    const c = { ...cfg, aliasyErps: { 'atlas': { kat: 'obcy' as const } } };
    expect(przypiszObiekt('Atlas', c)).toMatchObject({ kat: 'obcy', pewnosc: 'reczne' });
  });
  it('nieznany obiekt → brak', () => {
    expect(przypiszObiekt('Serwis opon', cfg).pewnosc).toBe('brak');
  });
});

describe('okna czasowe', () => {
  it('popołudniówka 17:00–21:59', () => {
    expect(wOknieWieczornym('16:30', '17:10')).toBe(true);
    expect(wOknieWieczornym('09:17', '09:31')).toBe(false);
    expect(wOknieWieczornym('22:00', '22:30')).toBe(false);
  });
  it('noc 22:00–05:59 i data nocy', () => {
    expect(wOknieNocnym('00:45', '01:34')).toBe(true);
    expect(wOknieNocnym('23:30', '00:20')).toBe(true);
    expect(wOknieNocnym('06:00', '07:00')).toBe(true);
    expect(wOknieNocnym('07:00', '07:30')).toBe(false);
    expect(dataRozliczenia('2026-11-27', '02:45')).toBe('2026-11-26');
    expect(dataRozliczenia('2026-11-26', '23:10')).toBe('2026-11-26');
    expect(dataRozliczenia('2026-11-28', '05:28')).toBe('2026-11-27'); // doba 7:00–7:00
    expect(dataRozliczenia('2026-11-28', '07:00')).toBe('2026-11-28');
    expect(dataRozliczenia('2026-12-01', '01:00')).toBe('2026-11-30');
  });
});

describe('licznik norm', () => {
  it('popołudniówka poza oknem w dzień roboczy nie jest liczona i trafia do decyzji', () => {
    const r = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-20', '09:17', '09:31')]), cfg);
    const popo = r.normy.find((x) => x.norma.id === 'popoWlasna')!;
    expect(popo.wykonano).toBe(0);
    expect(popo.pozycje[0].status).toBe('do_decyzji');
    expect(r.alerty.some((a) => a.id === popo.pozycje[0].id)).toBe(true);
  });
  it('decyzja „zalicz” liczy wpis, „odrzuć” go usuwa', () => {
    const wp = w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-20', '09:17', '09:31');
    const r0 = przelicz(dane([wp]), cfg);
    const id = r0.normy.find((x) => x.norma.id === 'popoWlasna')!.pozycje[0].id;
    const zal = przelicz(dane([wp], { decyzje: { [id]: { status: 'zalicz', komentarz: 'godzina wpisu ≠ godzina kontroli', data: '' } } }), cfg);
    expect(zal.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(1);
    const odr = przelicz(dane([wp], { decyzje: { [id]: { status: 'odrzuc', komentarz: 'błąd', data: '' } } }), cfg);
    expect(odr.normy.find((x) => x.norma.id === 'popoWlasna')!.pozycje).toHaveLength(0);
  });
  it('kilka obiektów jednego wieczoru = 1 popołudniówka', () => {
    const r = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-03', '18:00', '18:30'),
      w('BETA SERWIS PRÓBNA 1 WARSZAWA', 'Kontrola popołudniowa', '2026-11-03', '19:00', '19:20'),
    ]), cfg);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(1);
  });
  it('noc u drugiego kierownika liczy się po zatwierdzeniu przypisania, jedna noc mimo wielu obiektów', () => {
    const wiersze = [w('XYZ ul. Fabryczna 3', 'Kontrola nocna', '2026-11-27', '00:45', '01:30'), w('XYZ ul. Fabryczna 3', 'Kontrola nocna', '2026-11-27', '03:00', '03:10')];
    const przed = przelicz(dane(wiersze), cfg);
    expect(przed.normy.find((x) => x.norma.id === 'nocDrugi')!.wykonano).toBe(0);
    expect(przed.alerty.some((a) => a.kod === 'OBIEKT_ERPS_NIEPRZYPISANY')).toBe(true);
    const c2 = { ...cfg, aliasyErps: { 'xyz ul. fabryczna 3': { kat: 'drugi' as const, idRof: 90 } } };
    const po = przelicz(dane(wiersze), c2);
    const noc = po.normy.find((x) => x.norma.id === 'nocDrugi')!;
    expect(noc.wykonano).toBe(1);
    expect(noc.pozycje[0].data).toBe('2026-11-26');
  });
  it('obserwacja < 30 min do decyzji; prowokacja na moim obiekcie do decyzji', () => {
    const r = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Obserwacja', '2026-11-10', '17:01', '17:20'),
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Prowokacja', '2026-11-11', '10:00', '10:20'),
    ]), cfg);
    expect(r.normy.find((x) => x.norma.id === 'obserwacja')!.wykonano).toBe(0);
    expect(r.normy.find((x) => x.norma.id === 'prowokacja')!.wykonano).toBe(0);
  });
  it('wpis ręczny (druga zmiana) liczy się wprost', () => {
    const r = przelicz(dane([], { reczne: [{ id: 'a', norma: 'drugaZmiana', data: '2026-11-26', idRof: 1, uwagi: '', utworzono: '' }] }), cfg);
    expect(r.normy.find((x) => x.norma.id === 'drugaZmiana')!.wykonano).toBe(1);
  });
  it('cel normy z konfiguracji', () => {
    const r = przelicz(dane([]), { ...cfg, normy: { rotacja: 3 } });
    expect(r.normy.find((x) => x.norma.id === 'rotacja')!.cel).toBe(3);
    expect(r.podsumowanie.normyCel).toBe(12);
  });
  it('wpisy poza normą (obecność) rejestrowane, nie wchodzą do licznika; popołudniówka u drugiego kierownika to norma', () => {
    const c2 = { ...cfg, aliasyErps: { 'xyz ul. fabryczna 3': { kat: 'drugi' as const, idRof: 90 } } };
    const r = przelicz(dane([w('XYZ ul. Fabryczna 3', 'Kontrola popołudniowa', '2026-11-30', '20:37', '21:10')], { reczne: [{ id: 'o', norma: 'obecnosc', data: '2026-11-04', uwagi: '', utworzono: '' }] }), c2);
    expect(r.podsumowanie.normyCel).toBe(11);
    expect(r.normy.find((x) => x.norma.id === 'obecnosc')!.pozycje).toHaveLength(1);
    expect(r.normy.find((x) => x.norma.id === 'popoDrugi')!.cel).toBe(1);
    expect(r.normy.find((x) => x.norma.id === 'popoDrugi')!.wykonano).toBe(1);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(0);
  });
  it('stara konfiguracja z celem 0 dostaje nową normę; własny cel zostaje', () => {
    expect(celNormy({ ...cfg, normy: { popoDrugi: 0 } }, 'popoDrugi')).toBe(1);
    expect(celNormy({ ...cfg, normy: { popoDrugi: 0 }, normyWersja: 2 }, 'popoDrugi')).toBe(0);
    expect(celNormy({ ...cfg, normy: { popoDrugi: 2 } }, 'popoDrugi')).toBe(2);
    expect(przelicz(dane([]), cfg).podsumowanie.normyCel).toBe(11);
  });
  it('doba 7:00–7:00 na przełomie miesiąca: 1. dzień przed 7:00 należy do poprzedniego miesiąca', () => {
    const nast = { ...pusteDane('2026-12'), wiersze: [w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2026-12-01', '02:00', '02:30')] };
    const lis = przelicz(dane([]), cfg, undefined, nast);
    expect(lis.normy.find((x) => x.norma.id === 'nocWlasna')!.wykonano).toBe(1);
    const gru = przelicz(nast, cfg);
    expect(gru.normy.find((x) => x.norma.id === 'nocWlasna')!.pozycje).toHaveLength(0);
  });
});

describe('checklista obiektów', () => {
  it('ERPS uzupełnia pilot/szkolenie/spotkanie; alkomat tylko ręcznie (pytanie o trzeźwość ignorowane)', () => {
    const d = dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Test systemu napadowego', '2026-11-05', '10:00', '10:30'),
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Szkolenie', '2026-11-05', '10:00', '10:30'),
    ], { trzezwosc: [{ obiekt: 'ALFA LOGISTYKA TESTOWA 5 WARSZAWA', typ: 'Kontrola wizerunku', data: '2026-11-05', od: '10:05', pytanie: 'Czy pracownicy ochrony są trzeźwi?', odpowiedz: 'TAK' }] });
    const o = przelicz(d, cfg).obiekty.find((x) => x.idRof === 1)!;
    const st = Object.fromEntries(o.pozycje.map((p) => [p.pozycja, p.stan]));
    expect(st).toEqual({ alkomat: 'brak', spotkanie: 'brak', pilot: 'zrobione', szkolenie: 'zrobione' });
    expect(o.status).toBe('W trakcie');
  });
  it('korekta wpisu ERPS („nie wykonano”) cofa wykonanie', () => {
    const d = dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Szkolenie', '2026-11-05', '10:00', '10:30')], { znaczniki: { '1:szkolenie': { stan: 'nie_wykonano', uwagi: 'pomyłka typu', utworzono: '' } } });
    const p = przelicz(d, cfg).obiekty.find((x) => x.idRof === 1)!.pozycje.find((x) => x.pozycja === 'szkolenie')!;
    expect(p).toMatchObject({ stan: 'brak', korekta: 'pomyłka typu' });
  });
  it('notatki arkusza i status Zrobione', () => {
    const z = (poz: string) => ({ [`1:${poz}`]: { stan: 'zrobione' as const, data: '2026-11-03', utworzono: '' } });
    const d = dane([], { znaczniki: { ...z('alkomat'), ...z('spotkanie'), ...z('pilot'), ...z('szkolenie') }, notatki: { '1': { notatkaSpotkania: 'Omówiono obsadę.' } } });
    const o = przelicz(d, cfg).obiekty.find((x) => x.idRof === 1)!;
    expect(o.status).toBe('Zrobione');
    expect(o.notatki.notatkaSpotkania).toBe('Omówiono obsadę.');
  });
  it('znacznik ręczny i „nie dotyczy”', () => {
    const d = dane([], { znaczniki: { '1:alkomat': { stan: 'zrobione', data: '2026-11-07', utworzono: '' }, '1:spotkanie': { stan: 'nie_dotyczy', utworzono: '' } } });
    const o = przelicz(d, cfg).obiekty.find((x) => x.idRof === 1)!;
    expect(o.pozycje.map((p) => p.stan)).toEqual(['zrobione', 'nie_dotyczy', 'brak', 'brak']);
    expect(o.brakuje).toBe(2);
  });
  it('cykl dwumiesięczny: wykonanie w poprzednim miesiącu wystarcza', () => {
    const pop = { ...pusteDane('2026-10'), wiersze: [w('BETA SERWIS PRÓBNA 1 WARSZAWA', 'Szkolenie', '2026-10-20', '10:00', '10:30')] };
    const o = przelicz(dane([]), cfg, pop).obiekty.find((x) => x.idRof === 2)!;
    expect(o.pozycje.find((p) => p.pozycja === 'szkolenie')!.stan).toBe('poprzedni');
    const a = przelicz(dane([]), cfg, pop).obiekty.find((x) => x.idRof === 1)!;
    expect(a.pozycje.find((p) => p.pozycja === 'szkolenie')!.stan).toBe('brak');
  });
});

describe('czas i plan', () => {
  it('wizyty o tych samych godzinach liczone raz', () => {
    const c = czasPracy([w('A', 'Szkolenie', '2026-11-05', '10:00', '10:30'), w('A', 'Test systemu napadowego', '2026-11-05', '10:00', '10:30'), w('B', 'Spotkanie z klientem', '2026-11-05', '12:00', '12:45')]);
    expect(c[0]).toMatchObject({ pierwsze: '10:00', ostatnie: '12:45', minutyNaObiektach: 75, rozpietosc: 165, wizyt: 2 });
  });
  it('plan: poniedziałek po dacie, trasy z brakami w dni robocze, normy rozłożone', () => {
    expect(poczatekTygodnia('2026-12-20')).toBe('2026-12-21');
    expect(poczatekTygodnia('2026-12-21')).toBe('2026-12-21');
    const r = przelicz({ ...pusteDane('2026-12'), wiersze: [] }, cfg);
    const p = planTygodnia(r, '2026-12-21');
    expect(p.dni).toHaveLength(7);
    const trasy = p.dni.flatMap((d) => d.trasy.map((t) => t.trasa));
    expect(trasy).toContain('Północ');
    expect(p.dni.filter((d) => ['sobota', 'niedziela'].includes(d.dzien)).every((d) => d.trasy.length === 0)).toBe(true);
    expect(p.dni.flatMap((d) => d.normy).length).toBe(10);
    expect(p.dni.filter((d) => ['sobota', 'niedziela'].includes(d.dzien)).some((d) => d.normy.some((n) => /weekend|święto/i.test(n)))).toBe(true);
    expect(p.dniDoKonca).toBe(11);
  });
});

describe('święta w planie', () => {
  it('daty świąt ruchomych i Wigilia', async () => {
    const { swieta } = await import('../src/core/kontrole');
    const s26 = swieta(2026);
    expect(s26.get('2026-04-05')).toBe('Wielkanoc');
    expect(s26.get('2026-04-06')).toBe('Poniedziałek Wielkanocny');
    expect(s26.get('2026-06-04')).toBe('Boże Ciało');
    expect(s26.get('2026-12-24')).toBe('Wigilia');
    expect(swieta(2024).has('2024-12-24')).toBe(false);
    expect(swieta(2027).get('2027-03-28')).toBe('Wielkanoc');
  });
});

describe('popołudniówka tylko z typem Kontrola popołudniowa', () => {
  it('wizyta 18:00 bez tego typu nie jest kandydatem i nie da się jej zaliczyć decyzją', () => {
    const wp = { obiekt: 'ALFA LOGISTYKA TESTOWA 5 WARSZAWA', typ: 'Inspektor_stan obiektu_CCTV', inspektor: 'I', data: '2026-12-01', od: '18:00', do: '18:30', minuty: 30 } as ErpsWiersz;
    const r = przelicz({ ...pusteDane('2026-12'), wiersze: [wp, { ...wp, typ: 'Kontrola wizerunku' }, { ...wp, od: '10:00', do: '10:30' }] }, cfg);
    const n = r.normy.find((x) => x.norma.id === 'popoWlasna')!;
    expect(n.wykonano).toBe(0);
    expect(n.pozycje.filter((z) => z.status === 'do_decyzji')).toHaveLength(0);
    const id = `ERPS:kand-popoWlasna:alfa logistyka testowa 5 warszawa:2026-12-01:18:00`;
    const r2 = przelicz({ ...pusteDane('2026-12'), wiersze: [wp], decyzje: { [id]: { status: 'zalicz', komentarz: 'stara decyzja', data: '' } } }, cfg);
    expect(r2.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(0);
  });
});

describe('popołudniówka w dni wolne i granice doby', () => {
  it('sobota 09:17 z właściwym typem liczy się automatycznie', () => {
    const r = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-21', '09:17', '09:31')]), cfg);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(1);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.pozycje[0].status).toBe('zaliczone');
  });
  it('święto w dzień roboczy – każda godzina', () => {
    expect(czyDzienWolny('2026-12-25')).toBe(true);
    const r = przelicz({ ...pusteDane('2026-12'), wiersze: [w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-12-25', '10:00', '10:20')] }, cfg);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(1);
  });
  it('granice weekendu: sobota 06:59 to piątek roboczy, poniedziałek 06:59 to jeszcze weekend, 07:00 już nie', () => {
    expect(dataRozliczenia('2026-11-21', '06:59')).toBe('2026-11-20');
    expect(wOkniePopoludniowym('06:59', '07:10', '2026-11-20')).toBe(false);
    expect(dataRozliczenia('2026-11-23', '06:59')).toBe('2026-11-22');
    expect(wOkniePopoludniowym('06:59', '07:10', '2026-11-22')).toBe(true);
    expect(dataRozliczenia('2026-11-23', '07:00')).toBe('2026-11-23');
    expect(wOkniePopoludniowym('07:00', '07:20', '2026-11-23')).toBe(false);
    const pt = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-21', '06:59', '07:10')]), cfg);
    expect(pt.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(0);
    const nd = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-23', '06:59', '07:10')]), cfg);
    expect(nd.normy.find((x) => x.norma.id === 'popoWlasna')!.pozycje[0]).toMatchObject({ data: '2026-11-22', status: 'zaliczone' });
    const pn = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-11-23', '07:00', '07:20')]), cfg);
    expect(pn.normy.find((x) => x.norma.id === 'popoWlasna')!.wykonano).toBe(0);
  });
  it('święto od 7:00 do 7:00 następnego dnia', () => {
    expect(dataRozliczenia('2026-12-26', '06:59')).toBe('2026-12-25');
    expect(czyDzienWolny('2026-12-25')).toBe(true);
    const r = przelicz({ ...pusteDane('2026-12'), wiersze: [w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola popołudniowa', '2026-12-26', '06:40', '06:55')] }, cfg);
    expect(r.normy.find((x) => x.norma.id === 'popoWlasna')!.pozycje[0]).toMatchObject({ data: '2026-12-25', status: 'zaliczone' });
  });
});

describe('nocka – doba 7:00 i ciągłość rundy', () => {
  it('wpis nocny 06:00–06:59 zalicza się automatycznie do poprzedniego dnia', () => {
    const r = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2026-11-27', '06:10', '06:40')]), cfg);
    const n = r.normy.find((x) => x.norma.id === 'nocWlasna')!;
    expect(n.wykonano).toBe(1);
    expect(n.pozycje[0]).toMatchObject({ data: '2026-11-26', status: 'zaliczone' });
  });
  it('runda po 7:00 przy przerwie do 60 min należy do tej samej nocy', () => {
    const r = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2026-11-27', '06:20', '06:40'),
      w('BETA SERWIS PRÓBNA 1 WARSZAWA', 'Kontrola nocna', '2026-11-27', '07:15', '07:35'),
    ]), cfg);
    const n = r.normy.find((x) => x.norma.id === 'nocWlasna')!;
    expect(n.wykonano).toBe(1);
    expect(n.pozycje.every((p) => p.data === '2026-11-26' && p.status === 'zaliczone')).toBe(true);
  });
  it('samodzielny wpis nocny po 7:00 idzie do wyjaśnienia; przerwa ponad 60 min przerywa rundę', () => {
    const sam = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2026-11-27', '07:20', '07:40')]), cfg);
    expect(sam.normy.find((x) => x.norma.id === 'nocWlasna')!.pozycje[0].status).toBe('do_decyzji');
    const przerwa = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2026-11-27', '06:00', '06:10'),
      w('BETA SERWIS PRÓBNA 1 WARSZAWA', 'Kontrola nocna', '2026-11-27', '07:20', '07:40'),
    ]), cfg);
    expect(przerwa.normy.find((x) => x.norma.id === 'nocWlasna')!.pozycje.some((p) => p.status === 'do_decyzji')).toBe(true);
  });
  it('przełom grudnia i stycznia: kontynuacja po 7:00 1 stycznia należy do grudnia', () => {
    const gru = pusteDane('2026-12');
    const sty = { ...pusteDane('2027-01'), wiersze: [
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola nocna', '2027-01-01', '06:30', '06:50'),
      w('BETA SERWIS PRÓBNA 1 WARSZAWA', 'Kontrola nocna', '2027-01-01', '07:20', '07:40'),
    ] };
    const r = przelicz(gru, cfg, undefined, sty);
    const n = r.normy.find((x) => x.norma.id === 'nocWlasna')!;
    expect(n.wykonano).toBe(1);
    expect(n.pozycje.every((p) => p.data === '2026-12-31')).toBe(true);
    const styW = przelicz(sty, cfg);
    expect(styW.normy.find((x) => x.norma.id === 'nocWlasna')!.pozycje).toHaveLength(0);
    const daty = datyRundyNocnej(sty.wiersze);
    expect([...daty.values()].every((d) => d === '2026-12-31')).toBe(true);
  });
});

describe('ROF, konwoje, pokrycie i min. godzin', () => {
  it('ROF ma termin i oznaczenie po terminie; nie wchodzi do licznika norm', () => {
    const r = przelicz(dane([]), cfg, undefined, undefined, { dzis: '2026-11-16' });
    expect(r.podsumowanie.normyCel).toBe(11);
    expect(r.rof.find((x) => x.id === 'do15')).toMatchObject({ termin: '2026-11-15', zrobione: false, poTerminie: true });
    expect(r.rof.find((x) => x.id === 'koniec')).toMatchObject({ termin: '2026-11-30', poTerminie: false });
    const z = przelicz(dane([], { rof: { do15: { data: '2026-11-14', utworzono: '' } } }), cfg, undefined, undefined, { dzis: '2026-11-16' });
    expect(z.rof.find((x) => x.id === 'do15')).toMatchObject({ zrobione: true, poTerminie: false });
  });
  it('saldo konwojów przechodzi na kolejny miesiąc', () => {
    const konwoje = [
      { id: 'a', data: '2026-10-12', czasMin: 90, uwagi: 'fikcyjny', utworzono: '' },
      { id: 'b', data: '2026-11-03', czasMin: 40, uwagi: '', odrobiono: '2026-11-08', utworzono: '' },
    ];
    const r = przelicz(dane([]), cfg, undefined, undefined, { konwoje });
    expect(r.konwoje.saldo).toBe(1);
    expect(tekstLicznika(r)).toContain('Konwoje nieodrobione: 1');
    expect(tekstZestawienia(r)).toContain('saldo 1');
  });
  it('pokrycie: 4 wizyty, ta sama doba i przerwa do 4 h = jedna wizyta, ponad 4 h = dwie', () => {
    const r = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola wizerunku', '2026-11-04', '08:00', '08:20'),
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Szkolenie', '2026-11-04', '11:00', '11:15'),
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Spotkanie z klientem', '2026-11-05', '09:00', '09:10'),
    ]), cfg);
    const a = r.pokrycie.find((x) => x.idRof === 1)!;
    expect(a).toMatchObject({ jest: 2, cel: 4, brakuje: 2 });
    const dwie = przelicz(dane([
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola wizerunku', '2026-11-04', '08:00', '08:20'),
      w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Szkolenie', '2026-11-04', '13:00', '13:20'),
    ]), cfg);
    expect(dwie.pokrycie.find((x) => x.idRof === 1)!.jest).toBe(2);
    expect(r.pokrycie[0].brakuje).toBeGreaterThanOrEqual(r.pokrycie[r.pokrycie.length - 1].brakuje);
  });
  it('min. godzin z pola obiektu – bez wpisywania konkretnej nazwy w logice', () => {
    const c = { ...cfg, obiekty: cfg.obiekty.map((o) => (o.idRof === 1 ? { ...o, minGodzin: 2 } : o)) };
    const r = przelicz(dane([w('ALFA LOGISTYKA TESTOWA 5 WARSZAWA', 'Kontrola wizerunku', '2026-11-04', '08:00', '09:00')]), c);
    expect(r.minGodzin).toHaveLength(1);
    expect(r.minGodzin[0]).toMatchObject({ idRof: 1, min: 2, jest: 1, brakuje: 1 });
    expect(tekstLicznika(r)).toContain('1/2 h');
  });
  it('stary zapis bez nowych pól nadal się przelicza', () => {
    const stare = { okres: '2026-11', importy: [], wiersze: [], trzezwosc: [], reczne: [], znaczniki: {}, decyzje: {}, notatki: {} };
    const r = przelicz(stare as DaneKontroli, cfg);
    expect(r.rof).toHaveLength(2);
    expect(r.pokrycie.length).toBeGreaterThan(0);
  });
});

describe('warunek weekendu dla czterech norm', () => {
  const c2 = { ...cfg, aliasyErps: { 'xyz ul. fabryczna 3': { kat: 'drugi' as const, idRof: 90 } } };
  const alfa = 'ALFA LOGISTYKA TESTOWA 5 WARSZAWA';
  const omega = 'XYZ ul. Fabryczna 3';

  it('suma celów zostaje 11 – warunek nie jest osobną normą', () => {
    const r = przelicz(dane([]), cfg);
    expect(r.podsumowanie.normyCel).toBe(11);
    expect(r.warunekWeekendu.spelniony).toBe(false);
    expect(r.warunekWeekendu.tekst).toBe('Weekend: brakuje - jedna z czterech musi być w weekend lub święto');
  });

  it('warunek spełnia każda z czterech norm wykonana w sobotę', () => {
    const przypadki: [string, string, string, string, Config][] = [
      [alfa, 'Kontrola popołudniowa', '18:00', '18:20', cfg],
      [omega, 'Kontrola popołudniowa', '18:00', '18:20', c2],
      [alfa, 'Kontrola nocna', '23:00', '23:20', cfg],
      [omega, 'Kontrola nocna', '23:00', '23:20', c2],
    ];
    for (const [obiekt, typ, od, doG, c] of przypadki) {
      const r = przelicz(dane([w(obiekt, typ, '2026-11-21', od, doG)]), c);
      expect(r.warunekWeekendu.spelniony).toBe(true);
      expect(r.warunekWeekendu.data).toBe('2026-11-21');
      expect(r.podsumowanie.normyCel).toBe(11);
      expect(tekstLicznika(r)).toContain('Weekend: spełniony');
    }
  });

  it('niespełniony, gdy cztery normy są w dzień roboczy', () => {
    const r = przelicz(dane([
      w(alfa, 'Kontrola popołudniowa', '2026-11-20', '18:00', '18:20'),
      w(omega, 'Kontrola popołudniowa', '2026-11-20', '20:00', '20:20'),
      w(alfa, 'Kontrola nocna', '2026-11-20', '22:10', '22:30'),
      w(omega, 'Kontrola nocna', '2026-11-20', '23:50', '23:55'),
    ]), c2);
    expect(r.normy.filter((n) => ['popoWlasna', 'popoDrugi', 'nocWlasna', 'nocDrugi'].includes(n.norma.id)).every((n) => n.wykonano >= 1)).toBe(true);
    expect(r.warunekWeekendu).toMatchObject({ spelniony: false, czteryWykonane: true, kompletny: false });
    expect(tekstLicznika(r)).toContain('Miesiąc nie jest jeszcze kompletny');
  });

  it('nocka z piątku na sobotę przed 7:00 nie spełnia warunku, z niedzieli na poniedziałek przed 7:00 spełnia', () => {
    const pt = przelicz(dane([w(alfa, 'Kontrola nocna', '2026-11-21', '06:30', '06:50')]), cfg);
    expect(pt.normy.find((n) => n.norma.id === 'nocWlasna')!.pozycje[0].data).toBe('2026-11-20');
    expect(pt.warunekWeekendu.spelniony).toBe(false);
    const nd = przelicz(dane([w(alfa, 'Kontrola nocna', '2026-11-23', '06:30', '06:50')]), cfg);
    expect(nd.normy.find((n) => n.norma.id === 'nocWlasna')!.pozycje[0].data).toBe('2026-11-22');
    expect(nd.warunekWeekendu.spelniony).toBe(true);
  });

  it('święto w dzień roboczy spełnia warunek', () => {
    const r = przelicz({ ...pusteDane('2026-12'), wiersze: [w(alfa, 'Kontrola popołudniowa', '2026-12-25', '10:00', '10:20')] }, cfg);
    expect(r.warunekWeekendu).toMatchObject({ spelniony: true, data: '2026-12-25' });
    expect(r.podsumowanie.normyCel).toBe(11);
  });

  it('wybór planu weekendu nie zmienia spełnienia warunku', () => {
    const r = przelicz(dane([w(alfa, 'Kontrola popołudniowa', '2026-11-20', '18:00', '18:20')], { planWeekend: 'nocWlasna' }), cfg);
    expect(r.warunekWeekendu.spelniony).toBe(false);
    expect(r.warunekWeekendu.plan).toBe('nocWlasna');
    const p = planTygodnia(przelicz({ ...pusteDane('2026-12'), wiersze: [], planWeekend: 'nocWlasna' }, cfg), '2026-12-21');
    expect(p.dni.filter((d) => d.dzien === 'sobota' || d.dzien === 'niedziela').some((d) => d.normy.some((n) => n.includes('nocna własna') || n.includes('Nocna') || /noc/i.test(n)))).toBe(true);
  });
});
