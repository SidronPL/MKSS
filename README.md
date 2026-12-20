# Rejon WAR8 – aplikacja kierownika ochrony (PWA, działa na iPhonie)

Etap 1 + wykazy z etapu 2: import ROF, walidacja z alertami, stan kadrowy obiektów, ludzie i pomocnicy,
kandydaci do zmiany obiektu głównego, wykazy STU/IZP i Orzeczeni (.xlsx w układzie 1:1 z wzorami).

## Zasady
- Wszystkie dane (ROF, PESEL, stawki, listy) są **tylko na telefonie**, w IndexedDB, zaszyfrowane AES-256-GCM kluczem z PIN-u (PBKDF2, 600 000 iteracji).
- Aplikacja **nie łączy się z żadnym serwerem z danymi** (CSP: `connect-src 'self'`). Serwer hostujący zawiera wyłącznie kod.
- **Zero wysyłki**: pliki zapisuje arkusz udostępniania iOS. Wysyłka zawsze ręczna.
- **Zero poprawiania danych**: alerty krytyczne blokują wykazy do czasu decyzji z komentarzem.
- Repozytorium nie zawiera danych osobowych. Słowniki (stali studenci, wykluczenia, obiekty) to dane w aplikacji, importowane z `konfiguracja_start.json`.

## Uruchomienie (programista)
```
npm install
npm run dev        # podgląd w sieci lokalnej
npm run build      # wersja produkcyjna w dist/
npm test           # testy jednostkowe
PROBKI=/sciezka/probki KONFIG=/sciezka/konfiguracja_start.json npm test   # + test zgodności z listopadem 2026
```

## Instalacja na iPhonie
1. Otwórz adres aplikacji w Safari (HTTPS).
2. Udostępnij → „Do ekranu początkowego”.
3. Uruchom z ikony, ustaw PIN (min. 6 cyfr; nie da się go odzyskać).
4. Importuj: `konfiguracja_start.json`, wykazy STU-IZP i Orzeczeni z poprzedniego miesiąca (miesiąc w nazwie pliku), eksport ROF.
5. Raz w tygodniu: Więcej → Zapisz kopię → iCloud Drive.

## Miesięczny cykl
1. Spark: załącznik ROF → Zapisz w Plikach → aplikacja: Importuj plik.
2. Alerty: wyjaśnij krytyczne (komentarz), przejrzyj ostrzeżenia.
3. Wykazy: Generuj → sprawdź usuniętych i kandydatów → Pobierz .xlsx → Zatwierdź jako listę (baza na kolejny miesiąc).

## Struktura
- `src/core` – czysta logika (PESEL, ROF, analiza, wykazy, Excel), testowana bez przeglądarki
- `src/store` – szyfrowany magazyn, import, przeliczenia
- `src/ui` – ekrany (Preact)

## Kontrole (zakładka domyślna)

- **Źródła:** raport ERPS (.xlsx, import jak każdy plik – rozpoznawany po nagłówkach) + oznaczenia ręczne w aplikacji. Kolejne raporty z tego samego miesiąca są scalane bez duplikatów.
- **Normy (9/mies., cele zmienialne w konfiguracji `normy`):** rotacja 2, obserwacja 1 (min. 30 min), prowokacja 2 (obiekty obce / drugiego kierownika), popołudniówka własna 1 (17:00–21:59), nocna własna 1 (22:00–05:59), noc u drugiego kierownika 1 (etykieta w ustawieniach), druga zmiana 1 (tylko ręcznie – brak typu w ERPS).
- **Liczenie:** popołudniówka, noce i druga zmiana = liczba dni (wizyty po północy należą do nocy z poprzedniego dnia); pozostałe = obiekt + dzień.
- **Zero zgadywania:** wpis ERPS poza oknem godzin, na nieprzypisanym obiekcie albo prowokacja na własnym obiekcie trafia do „Do wyjaśnienia” (zalicz / nie zaliczaj z wymaganym komentarzem). Nazwy z ERPS = nazwy z ROF (inna kolejność słów) → przypisanie automatyczne; obiekty drugiego kierownika tylko jako propozycja do zatwierdzenia; przypisania ręczne zapisywane w konfiguracji (`aliasyErps`).
- **Checklista obiektów:** alkomat / spotkanie / test pilota / szkolenie. ERPS: „Spotkanie z klientem”, „Test systemu napadowego”, „Szkolenie”. Alkomat wyłącznie ręcznie (w ERPS nie ma osobnej czynności). Błędny wpis ERPS → „Nie wykonano” z wyjaśnieniem. Status obiektu (Do zrobienia / W trakcie / Zrobione) liczony automatycznie. Notatki: notatka ze spotkania (do skopiowania) i uwagi. Cykl obiektu: miesięczny / dwumiesięczny.
- **Doba rozliczeniowa 7:00–7:00:** wizyta przed 7:00 liczy się na poprzedni dzień (także 1. dnia miesiąca → poprzedni miesiąc).
- **Rejestr poza normą:** obecność na obiekcie, popołudniówka u drugiego kierownika (z ERPS), inna czynność – zapisywane, nie wchodzą do licznika (cel 0; można zmienić w `normy`).
- **Przeniesienie z Notion:** plik `migracja_notion_kontrole.json` (format `rejon-war8-migracja`) – import scala bez nadpisywania, ponowny import niczego nie dubluje.
- **Eksport:** `Kontrole_<Miesiąc>_<rok>.xlsx` – licznik z formułami, wszystkie kontrole, arkusze obiektów z notatkami, czas z ERPS.
- **Plan tygodnia:** propozycja tras z brakami + rozłożenie brakujących norm; kopiuj / udostępnij (wysyłka zawsze ręczna).
- **Zestawienie tekstowe:** do wklejenia (mail, Grok Bot). Aplikacja nie zapisuje nic w Notion i niczego nie wysyła.
- **Czas:** wejście–wyjście z ERPS per dzień (bez dojazdów – to nie jest rozliczenie czasu pracy).

## Sprawy przypięte do obiektów

Zamówienia, usterki, sprawy do przekazania klientowi, dokumenty i przypomnienia z terminem i historią zmian. Sprawy nie zerują się co miesiąc: są otwarte do „Załatwione”. Widać je przy obiekcie, w planie tygodnia („przy okazji”) i w kalendarzu. Sprawy po terminie pojawiają się w kafelkach na ekranie Kontrole.

## Kalendarz iCloud

Plan tygodnia, normy i terminy spraw trafiają do kalendarza jako wydarzenia całodniowe:
- przez skrót iOS „WAR8 Kalendarz” (`shortcuts://run-shortcut`, JSON jako tekst wejściowy): skrót podmienia wydarzenia kalendarza „WAR8” w zakresie tygodnia;
- przez plik `.ics`.

Instrukcja budowy skrótu jest w aplikacji (Plan tygodnia → „Jak ustawić Skrót?”). Plan pomija polskie święta ustawowe, w tym Wigilię (wolna od 2025 r.).

## Publikacja (GitHub Pages)

Workflow `.github/workflows/pages.yml` buduje aplikację po każdym pushu do `main`: typy, testy, build, publikacja `dist`.
Jednorazowo trzeba włączyć: Settings → Pages → Build and deployment → Source: **GitHub Actions**.
Testy na prawdziwych plikach (`zlote_*`) w CI są pomijane, bo pliki z danymi nie trafiają do repozytorium.
Instrukcja dla użytkownika: [INSTRUKCJA.md](INSTRUKCJA.md).
