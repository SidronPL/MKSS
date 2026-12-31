# Rejon WAR8 – instrukcja użytkownika

Aplikacja działa w Safari na iPhonie jako aplikacja z ekranu głównego (PWA). Kod leży publicznie na GitHub Pages, ale **dane są tylko w telefonie**, zaszyfrowane PIN-em (AES-256-GCM, klucz z PIN-u). Na serwer nie trafia nic.

## 1. Instalacja (jednorazowo)

1. Otwórz adres aplikacji w **Safari** (nie w Chrome, nie w podglądzie z poczty).
2. Udostępnij → **Do ekranu początkowego** → Dodaj.
3. Uruchom z ikony i ustaw PIN (min. 6 cyfr).
   - **PIN-u nie da się odzyskać.** Bez niego dane i kopie zapasowe są nie do odczytania.
4. Zaimportuj pliki w kolejności (przycisk importu, pliki z aplikacji Pliki / iCloud Drive):
   1. `konfiguracja_start.json` – obiekty, obiekty drugiego kierownika, karty pracowników z Notion,
   2. `migracja_notion_kontrole.json` – dotychczasowe kontrole i oznaczenia z Notion,
   3. raport ERPS `.xlsx` – opcjonalnie od razu.
5. Ustawienia → zrób pierwszą **kopię zapasową** i zapisz ją w iCloud Drive.

## 2. Dane z Notion (pracownicy, obiekty, kontrole)

- Aplikacja **nie łączy się z Notion sama** (Notion nie pozwala na to z przeglądarki bez serwera pośredniczącego).
- Odświeżenie: poproś Claude o „odśwież dane z Notion” → Claude czyta Twoje bazy Notion przez konektor (tylko odczyt, Notion nie jest zmieniany) i przygotowuje plik `.json` → importujesz go w aplikacji.
- Import scala dane: nie nadpisuje Twoich oznaczeń ani notatek zrobionych w aplikacji. Pominięte pozycje są wypisane w komunikacie.

## 3. Praca w miesiącu

| Kiedy | Co zrobić | Gdzie |
|---|---|---|
| Po każdym raporcie ERPS | Mail → załącznik → Udostępnij → Zachowaj w Plikach → import w aplikacji | Kontrole (przycisk importu) |
| Po imporcie | Rozstrzygnij wpisy w „Do wyjaśnienia” (zalicz / nie zaliczaj, komentarz wymagany) | Kontrole → Do wyjaśnienia |
| Na bieżąco | Oznacz ręcznie: alkomat, druga zmiana, konwoje i to, czego nie ma w ERPS | Kontrole → Normy / Obiekty |
| Do 15. dnia i do końca miesiąca | Odhacz obiekty, na których wypłaty są już w ROF | Wypłaty |
| Na obiekcie | Notatka ze spotkania (Kopiuj → wklej do ERPS), sprawy do załatwienia | Obiekty → Notatki / 📌 Sprawy |
| W miesiącu | Notatki ze spotkań tylko dla stałych obiektów. Konkretny problem tylko z ankiety albo ręcznej notatki. Kopiuj / Inna wersja / Edytuj | Kontrole → Notatki |
| Na obiekcie | Przełącznik stały / sporadyczny. Sporadyczny i tymczasowy (z datą „do kiedy”) nie wchodzą do planu, pokrycia, notatek ani pism. Po dacie obiekt jest jak nieaktywny. Wizyty zostają w historii | Karta obiektu, plan dnia |
| Do 20. dnia | 3 pisma o zabezpieczenia i kopia do szefa | Kontrole → Normy |
| Codziennie | Plan tras: gdzie jechać dziś i w kolejne dni do końca miesiąca | Kontrole → Gdzie jechać |
| W niedzielę / poniedziałek | Plan tygodnia → „Do kalendarza (Skrót)” | Kontrole → Plan tygodnia |
| Koniec miesiąca | Pobierz rejestr .xlsx, sprawdź licznik 11/11 i status weekendu | Plan tygodnia → Rejestr miesiąca |
| Porównania | Miesiąc do miesiąca, trend, obiekty | Kontrole → Statystyki / Historia |
| Koniec miesiąca | Raport miesiąca, czas dnia, urlopy | Kontrole → Raport / Czas / Nieobecności |
| Przed wypłatą | Sprawdź skoki godzin, nadgodziny i stawkę 0 | Wypłaty |

- Każdy miesiąc liczy się osobno i startuje od zera. Strzałki ‹ › przełączają miesiące, a poprzednie można dalej poprawiać.
- Doba jest liczona od 7:00 do 7:00: wpis przed 7:00 liczy się na poprzedni dzień.
- Popołudniówka liczy się tylko przy typie „Kontrola popołudniowa”. W dzień roboczy 17:00–21:59, w weekend i święto o każdej godzinie (weekend: sobota 7:00 – poniedziałek 7:00).
- Nocka zaczęta przed 7:00 należy do poprzedniego dnia. Runda ciągła po 7:00 zostaje przy tej nocy, gdy przerwa między wpisami nie przekracza 60 minut.
- Co najmniej jedna z czterech norm (obie popołudniówki i obie nocki) musi wypaść w weekend lub święto. To warunek, nie osobna norma – licznik nadal ma 11. Status jest na ekranie Normy. Możesz wskazać, którą planujesz na weekend; wybór zmienia tylko plan.
- Wypłaty: pierwsza tura do 15. dnia, druga do końca miesiąca. Jedno stuknięcie zapisuje datę, ponowne pozwala cofnąć. Aplikacja nie zapisuje kwot. Karty ROF w Normach pokazują ten sam stan.
- Obok norm, poza licznikiem: konwoje do odrobienia (saldo przechodzi na kolejny miesiąc), pokrycie obiektów (domyślnie 4 wizyty) oraz min. godzin, jeśli obiekt ma to pole.
- Plan tras w „Gdzie jechać” rozkłada brakujące wizyty równo w miesiącu i grupuje obiekty według trasy. Możesz pominąć dzień albo obiekt i skopiować plan dnia. Po imporcie ERPS plan liczy się od nowa.
- Sprawy (zamówienia, usterki itp.) **nie zerują się** – wiszą do „Załatwione”. Konwoje nieodrobione też przechodzą dalej.

## 4. Kalendarz iCloud (Skrót „WAR8 Kalendarz”)

Jednorazowa konfiguracja na iPhonie – szczegółowe kroki są w aplikacji: Plan tygodnia → „Jak ustawić Skrót?”.

1. Kalendarz → dodaj kalendarz iCloud o nazwie **WAR8**.
2. Skróty → nowy skrót o nazwie dokładnie **WAR8 Kalendarz** – kroki z aplikacji.
3. Od tej pory przycisk „Do kalendarza (Skrót)” podmienia wydarzenia kalendarza WAR8 w danym tygodniu. Inne kalendarze nie są ruszane.

Co trafia do kalendarza:
- każdy obiekt na trasie jako osobne wydarzenie całodniowe, z dopiskiem „przy okazji” ze spraw,
- normy z oknem godzinowym (popołudniówka 17:00–22:00, noce 22:00–6:00), pozostałe normy całodniowo,
- terminy spraw, zaległe sprawy na pierwszym dniu tygodnia.

Zapasowo: „Plik .ics” → Kalendarz → Dodaj wszystkie. Ponowny import może zdublować wydarzenia.

## 5. Bezpieczeństwo i kopie

- Aplikacja sama nic nie wysyła. Maile, zestawienia i listy zamówień tylko kopiujesz albo udostępniasz ręcznie.
- **Kopia zapasowa** (Ustawienia): rób co tydzień i zawsze po zamknięciu miesiąca. Zapisuj ją w iCloud Drive. Jest zaszyfrowana tym samym PIN-em.
- Utrata telefonu bez kopii = utrata danych. Wyczyszczenie danych Safari może usunąć dane aplikacji.
- Aktualizacje aplikacji przychodzą same: przy uruchomieniu z zasięgiem pobierana jest nowa wersja, dane zostają.

## 6. Ustawienia warte sprawdzenia

- **Drugi kierownik** – etykieta do normy „noc u …” (np. inicjał i nazwisko). Jest tylko w Twoich danych, nie w publicznym kodzie.
- **Cykl kontroli obiektu** (miesięczny / dwumiesięczny): Obiekty → Notatki → Cykl.
- Cele norm: konfiguracja `normy` (domyślnie 11 na miesiąc). Pisma o zabezpieczenia mają licznik 0/3 i w sumie liczą się jako 1.
- Notatka ze spotkania: minimum 350 znaków. Po edycji poniżej tej długości aplikacja pokazuje ostrzeżenie. Typowa propozycja ma ok. 400-480 znaków.
