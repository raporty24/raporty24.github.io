# Pracownia Raporty24

Aplikacje pokazowe Raporty24. Każda pokazuje jedno zadanie z codziennej pracy firm: porządkowanie danych, raporty, należności, sprzedaż i logistykę. Działają w przeglądarce, bez instalacji i logowania.

Strona: https://raporty24.github.io
Raporty24: https://raporty24.pl

## Aplikacje

| Aplikacja | Stan | Co pokazuje |
|---|---|---|
| [Mapa kontrahentów i należności](https://raporty24.github.io/mapa-kontrahentow/) | dostępna | Kontrahenci na mapie Polski, należności po terminie, prognoza następnego zamówienia, lista „Do kontaktu dziś” i potencjał rynku w powiatach według GUS. |
| [Dane syntetyczne: bezpieczny plik dla wykonawcy](https://raporty24.github.io/dane-syntetyczne/) | dostępna | Maskowanie albo pełna synteza danych z Excela lub pliku CSV, z oceną zgodności z oryginałem i ryzyka rozpoznania wierszy. Dane nie opuszczają przeglądarki. |
| [Uzgadniacz płatności: wyciąg bankowy i faktury](https://raporty24.github.io/uzgadnianie-platnosci/) | dostępna | Łączenie przelewów z fakturami przy literówkach w tytułach, wpłatach częściowych i zbiorczych; faktury nieopłacone i salda kontrahentów. Python (Pyodide, pandas) w przeglądarce. |
| Wyzwanie: Excel czy jeden przycisk | wkrótce | Porządkowanie danych z duplikatami, błędnymi NIP-ami i różnymi formatami dat, a potem gotowy raport. |
| Laboratorium wydajności | wkrótce | Czasy tych samych zadań w Excelu i w Pythonie przy rosnącej liczbie wierszy, z plikami do samodzielnego sprawdzenia. |
| Optymalizacja trasy | wkrótce | Skracanie trasy dostaw krok po kroku i liczba zaoszczędzonych kilometrów. |

## Dane

- Kontrahenci, faktury i wpłaty w danych przykładowych są fikcyjne. Zbiór testowy w aplikacji „Dane syntetyczne” jest fikcyjny.
- Aplikacje z obliczeniami w Pythonie korzystają z Pyodide (licencja MPL 2.0) i pandas (licencja BSD), wczytywanych z https://cdn.jsdelivr.net/pyodide/.
- Liczba firm według branż w powiatach (2020 i 2025): GUS, Bank Danych Lokalnych (https://bdl.stat.gov.pl).
- Granice województw i powiatów: Państwowy Rejestr Granic, GUGiK, w opracowaniu projektu polska-geojson (https://github.com/ppatrzyk/polska-geojson), licencja MIT.

## Kontakt

Chcesz podobne rozwiązanie na danych swojej firmy? Napisz: https://raporty24.pl/kontakt/#formularz

Wszystkie aplikacje pokazowe: https://raporty24.github.io/

Blog: https://raporty24.pl/blog/

Darmowe szablony Excel: https://raporty24.pl/darmowe-szablony/
