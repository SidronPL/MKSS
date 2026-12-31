# Rejon WAR8 – aplikacja kierownika ochrony (PWA, działa na iPhonie)

Etap 1 + wykazy z etapu 2: import ROF, walidacja z alertami, stan kadrowy obiektów, ludzie i pomocnicy,
kandydaci do zmiany obiektu głównego, wykazy STU/IZP i Orzeczeni (.xlsx w układzie 1:1 z wzorami).

## Zasady
- Wszystkie dane (ROF, PESEL, stawki, listy) są **tylko na telefonie**, w IndexedDB, zaszyfrowane AES-256-GCM kluczem z PIN-u (PBKDF2, 600 000 iteracji).
- Aplikacja **nie łączy się z żadnym serwerem z danymi** (CSP: `connect-src 'self'`). Serwer hostujący zawiera wyłącznie kod.
- **Zero wysyłki**: pliki zapisuje arkusz udostępniania iOS. Wysyłka zawsze ręczna.
- **Zero poprawiania danych**: alerty krytyczne blokują wykazy do czasu decyzji z komentarzem.
- **Wydajność na telefonie:** odszyfrowane dane zostają w pamięci sesji, przeliczenie miesiąca jest zapamiętywane do następnego zapisu, a notatki liczą się dopiero po otwarciu zakładki Notatki. Wyszukiwanie czeka chwilę po ostatnim znaku. Kalendarz pokazuje najbliższe terminy kadry, a długie listy kart są dzielone.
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
- **Normy (11/mies., cele zmienialne w konfiguracji `normy`):** rotacja 2, obserwacja 1 (min. 30 min), prowokacja 2 (obiekty obce / drugiego kierownika), popołudniówka własna 1, popołudniówka u drugiego kierownika 1, nocna własna 1, noc u drugiego kierownika 1 (etykieta w ustawieniach), druga zmiana 1 (tylko ręcznie – brak typu w ERPS), pisma o zabezpieczenia (licznik 0/3, w sumie miesiąca jako 1). Stara konfiguracja z celem 0 dla popołudniówki u drugiego kierownika dostaje nową normę 1, o ile użytkownik nie zapisał własnego celu po tej zmianie.
- **Popołudniówka:** liczy się wyłącznie typ ERPS „Kontrola popołudniowa”. W dzień roboczy okno 17:00–21:59. W dzień wolny każda godzina: weekend od soboty 7:00 do poniedziałku 7:00, święto od 7:00 w święto do 7:00 następnego dnia. Sobota 06:59 to jeszcze piątek roboczy, poniedziałek 06:59 to jeszcze weekend, poniedziałek 07:00 już nie. Takie wpisy zaliczają się automatycznie. Wizyta bez tego typu nie jest popołudniówką i nie da się jej zaliczyć z listy kandydatów; stara decyzja tego rodzaju nie podnosi licznika, a zapis zostaje.
- **Nocka:** okno 22:00–06:59, doba 7:00–7:00. Wpis zaczęty przed 7:00 (także 06:00–06:59) należy do poprzedniego dnia. Nieprzerwana runda, która ciągnie się po 7:00, zostaje przy tej samej nocy, gdy przerwa między końcem poprzedniego wpisu nocnego a początkiem następnego nie przekracza 60 minut – także na przełomie miesiąca i roku. Samodzielny wpis nocny zaczęty po 7:00, który nie kontynuuje rundy, idzie do „Do wyjaśnienia”.
- **Warunek weekendu:** co najmniej jedna z czterech norm (popołudniówka własna, popołudniówka u drugiego kierownika, nocka własna, nocka u drugiego kierownika) musi w miesiącu wypaść w weekend lub święto. To zależność, nie osobna norma: suma celów zostaje 11, a ta sama kontrola zalicza swoją normę i spełnia warunek. Weekend i święto liczone jak wyżej, według doby 7:00–7:00. Nocka z niedzieli na poniedziałek zaczęta przed 7:00 spełnia warunek; nocka z piątku na sobotę zaczęta przed sobotą 7:00 – nie. Na ekranie Normy jest jeden status, np. „Weekend: spełniony - nocka własna, 12.12”. Opcjonalny wybór, którą z czterech planujesz na weekend, wpływa tylko na plan. Gdy cztery normy są wykonane, ale żadna w weekend, miesiąc nie jest jeszcze kompletny. Plan tygodnia proponuje jedną z tych kontroli na weekend.
- **Liczenie:** popołudniówka, noce i druga zmiana = liczba dni (wizyty po północy należą do nocy z poprzedniego dnia); pozostałe = obiekt + dzień.
- **Zero zgadywania:** wpis ERPS poza oknem godzin, na nieprzypisanym obiekcie albo prowokacja na własnym obiekcie trafia do „Do wyjaśnienia” (zalicz / nie zaliczaj z wymaganym komentarzem). Nazwy z ERPS = nazwy z ROF (inna kolejność słów) → przypisanie automatyczne; obiekty drugiego kierownika tylko jako propozycja do zatwierdzenia; przypisania ręczne zapisywane w konfiguracji (`aliasyErps`).
- **Wypłaty:** osobna zakładka. Co miesiąc odhaczasz, że wprowadziłeś wypłaty w ROF: pierwsza tura do 15. dnia i druga do końca miesiąca. Karty własnych aktywnych obiektów, przyciski „do 15.” i „do końca miesiąca”, data oznaczenia, cofnięcie, „Zaznacz wszystkie”. Kwoty nie są zapisywane. Karty ROF w Kontrole → Normy pokazują ten sam stan i prowadzą do zakładki Wypłaty. Wcześniejsze potwierdzenie całej tury zostaje ważne. Nowy miesiąc zaczyna się bez oznaczeń.
- **Poza licznikiem kontroli, obok norm:** ROF do 15. dnia i ROF do końca miesiąca (ten sam stan co zakładka Wypłaty, widoczny termin i „po terminie”); konwoje do odrobienia (data, czas, uwagi, oznaczenie odrobienia; saldo nieodrobionych przechodzi na kolejne miesiące); pokrycie obiektów (domyślnie 4 wizyty w miesiącu na każdy własny aktywny obiekt; wizyty tego samego dnia to jedna wizyta, chyba że przerwa przekracza ok. 4 h); minimalna liczba godzin, jeśli pole `minGodzin` jest ustawione na obiekcie.
- **Notatki ze spotkań:** co miesiąc propozycja tylko dla stałych obiektów, lokalnie, bez sieci. Stały obiekt ma stałego pracownika i regularny miesięczny grafik; na karcie obiektu jest przełącznik stały / sporadyczny, a bez ręcznego statusu aplikacja wykrywa to z ROF. Zlecenia sporadyczne i niedzielne są pomijane. Konkretny problem (monitoring, ogrodzenie, oświetlenie, PPOŻ, dostęp, obsada) pojawia się tylko wtedy, gdy wynika z odpowiedzi NIE, uwagi w ankiecie albo ręcznej notatki. Bez takich danych notatka jest ogólna. Notatka z arkusza ankiet ERPS (typ „Spotkanie z klientem”, pytanie o krótkie podsumowanie, treść w kolumnie Uwagi) zastępuje propozycję i ma znacznik „z ERPS” oraz datę. Propozycja ma 350-560 znaków, zwykle ok. 400-480. Przyciski: Kopiuj, Inna wersja, Edytuj. Po edycji poniżej 350 znaków widać ostrzeżenie. Ostrzeżenie o podobieństwie pojawia się dopiero wtedy, gdy ok. 80% treści powtarza ciągi z innej notatki tego miesiąca albo z poprzednich miesięcy tego obiektu, także przy tekście wpisanym ręcznie. To ostrzeżenie, nie blokada.
- **Pisma o zabezpieczenia:** 3 pisma w miesiącu, tylko stałe obiekty. Na górze są obiekty, gdzie problemy najczęściej wracają w ankietach i notatkach, z pominięciem obiektów z ostatnich 3 miesięcy, o ile są inne. Bez danych o problemie pismo jest oznaczone do uzupełnienia i nie wymyśla usterki. Można zmienić obiekt. Kopiuj albo mailto bez adresata. Oznaczenie „wysłane” z datą. Kopia do szefa do 20. dnia, potem „po terminie”.
- **Checklista obiektów:** alkomat / spotkanie / test pilota / szkolenie. ERPS: „Spotkanie z klientem”, „Test systemu napadowego”, „Szkolenie”. Alkomat wyłącznie ręcznie (w ERPS nie ma osobnej czynności). Błędny wpis ERPS → „Nie wykonano” z wyjaśnieniem. Status obiektu (Do zrobienia / W trakcie / Zrobione) liczony automatycznie. Notatki: notatka ze spotkania (do skopiowania) i uwagi. Cykl obiektu: miesięczny / dwumiesięczny.
- **Doba rozliczeniowa 7:00–7:00:** wizyta przed 7:00 liczy się na poprzedni dzień (także 1. dnia miesiąca → poprzedni miesiąc).
- **Rejestr poza normą:** obecność na obiekcie i inna czynność – zapisywane, nie wchodzą do licznika (cel 0; można zmienić w `normy`).
- **Przeniesienie z Notion:** plik `migracja_notion_kontrole.json` (format `rejon-war8-migracja`) – import scala bez nadpisywania, ponowny import niczego nie dubluje.
- **Eksport:** `Kontrole_<Miesiąc>_<rok>.xlsx` – licznik z formułami, status warunku weekendu, ROF, konwoje, pokrycie, min. godzin, wszystkie kontrole, arkusze obiektów z notatkami, czas z ERPS.
- **Plan tygodnia:** propozycja tras z brakami + rozłożenie brakujących norm, w tym jedna z czterech kontroli na weekend, gdy warunek weekendu nie jest spełniony; kopiuj / udostępnij (wysyłka zawsze ręczna).
- **Plan tras w „Gdzie jechać”:** od dziś do końca miesiąca, na podstawie pokrycia (domyślnie 4 wizyty). Zaległość = cel × upływ miesiąca − wykonane wizyty. Priorytet: zaległość, potem dni od ostatniej wizyty, potem łączny brak. Minimalny odstęp ok. dni w miesiącu ÷ cel, luzowany pod koniec miesiąca. Jeśli z trasy coś jest potrzebne, plan proponuje całą grupę tej trasy, w stałej kolejności `kolejnoscTrasy`, gdy jest w konfiguracji. Dni wolne, święta i nieobecności są pomijane. `minGodzin` dokłada brakujące godziny w blokach ok. 2 h. Można pominąć dzień albo obiekt; pominięcia są lokalne i opcjonalne. Plan liczy się od nowa po imporcie ERPS i ręcznych wpisach. Bez map i bez połączeń z siecią.
- **Zestawienie tekstowe:** do wklejenia (mail, Grok Bot). Aplikacja nie zapisuje nic w Notion i niczego nie wysyła.
- **Czas:** dzień po dniu godziny od-do, wizyty, przejazdy, biuro, suma i czy było 8 h. Po nocce z przerwą norma 10:30-17:00. Praca z marszu od nocy do rana liczy pełne 8 h bez odejmowania 1:30. Konwój i czas prywatny są rozliczane osobno, z wyborem czy przejazd przed i po liczy się do zadania, do czasu prywatnego, czy wcale. Nie ma salda miesiąca.
- **Raport miesiąca:** wizyty, normy z datami, weekend, pokrycie, min. godzin, ROF, pisma oraz wpływ urlopu i L4 na normy, szkolenia, badania i 4 wizyty. Druk / PDF z przeglądarki.
- **Urlopy od stycznia 2027:** 36 dni rocznie, domyślnie 10 rehabilitacyjnych i 26 wypoczynkowych, limit w konfiguracji. L4 w ujęciu całorocznym.
- **Runda:** własna popołudniówka i nocka tylko na własnych obiektach; runda drugiego kierownika tylko na jego obiektach. Obcy punkt nie psuje rundy tylko przy „Inne czynności służbowe” albo „dowóz pracownika”. Runda mieszana bez takiego wyjaśnienia idzie do weryfikacji.
- **Kalendarz terminów** na ekranie Kontrole: ROF, kopia pism, konwoje. Obiekty sporadyczne, niedzielne i tymczasowe nie wchodzą do planu tras, planu tygodnia, pokrycia, rekomendacji ani checklisty. Wizyty na nich zostają w historii i czasie pracy.
- **Obiekt tymczasowy:** status sporadyczny z opcjonalną datą „do kiedy”. Do tej daty jak sporadyczny; po dacie jak nieaktywny. Przycisk „Tymczasowy” jest przy wierszu planu dnia i planu tras, obok pominięcia w miesiącu. Bez ręcznego statusu obiekt jest stały dopiero przy grafiku w dwóch kolejnych miesiącach albo gdy jeden pracownik główny ma co najmniej 15 dni i grafik obejmuje co najmniej 3 tygodnie. Ręczny status zawsze wygrywa.
- **Wpis ERPS bez typu** trafia do weryfikacji: zwykła wizyta, biuro, czas prywatny albo norma. Aliasy lokalizacji są w danych użytkownika. Import ERPS przyjmuje też `.xls`.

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
