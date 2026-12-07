# Nutrify AI — instrukcja

Prywatny licznik kalorii działający jako aplikacja webowa (PWA). Nie ma serwera ani kont. Wszystkie dane zostają w pamięci telefonu.

## Co jest w folderze

| Plik | Do czego służy |
|---|---|
| `index.html` | Główny plik aplikacji |
| `css/app.css` | Wygląd (ciemny motyw, kolory, animacje) |
| `js/app.js` | Cała logika: dziennik, wyszukiwarka, skaner, AI, statystyki, eksport |
| `js/foods.js` | Wbudowana baza ok. 110 podstawowych produktów (działa offline) |
| `js/ean.js` | Własny dekoder kodów EAN-13 i EAN-8 (działa offline) |
| `sw.js` | Service worker, dzięki któremu aplikacja działa bez internetu |
| `manifest.webmanifest`, `icons/` | Ikona i ustawienia instalacji na ekranie głównym |

Nie trzeba niczego kompilować ani instalować. To gotowe pliki.

---

## Krok 1. Darmowe umieszczenie aplikacji w internecie (GitHub Pages)

iPhone pozwala zainstalować aplikację i używać aparatu tylko wtedy, gdy strona jest otwarta przez **HTTPS**. Najprostszy darmowy sposób, bez wpisywania żadnych komend:

1. Załóż darmowe konto na **github.com**.
2. Kliknij **+** (prawy górny róg) → **New repository**.
   - Nazwa: np. `nutrify`
   - Zaznacz **Public**. Darmowe GitHub Pages działa tylko dla publicznych repozytoriów. Publiczny jest jedynie kod aplikacji. Twoje dane i klucz API nigdy tam nie trafiają.
   - Kliknij **Create repository**.
3. Na stronie repozytorium kliknij **uploading an existing file**.
4. Rozpakuj ZIP na komputerze. Przeciągnij **zawartość** folderu `nutrify-ai` (pliki `index.html`, `sw.js`, `manifest.webmanifest` oraz foldery `css`, `js`, `icons`) do okna przeglądarki. Nie przeciągaj samego folderu nadrzędnego. Kliknij **Commit changes**.
5. Wejdź w **Settings → Pages**. W sekcji *Build and deployment* ustaw:
   - Source: **Deploy from a branch**
   - Branch: **main**, folder **/ (root)**, a potem **Save**.
6. Po 1–2 minutach na górze tej strony pojawi się adres w rodzaju:
   `https://TWOJA-NAZWA.github.io/nutrify/`

To jest adres Twojej aplikacji. Hosting jest bezpłatny i nie wymaga karty.

> **Alternatywa:** Netlify (app.netlify.com/drop). Po założeniu darmowego konta wystarczy przeciągnąć folder i strona od razu działa. Bez konta strona jest usuwana po krótkim czasie.

---

## Krok 2. Instalacja na iPhonie przez Safari

1. Otwórz **Safari** (koniecznie Safari, nie Chrome) i wejdź na swój adres `https://…github.io/nutrify/`.
2. Stuknij przycisk **Udostępnij** (kwadrat ze strzałką w górę). W nowszych wersjach iOS znajdziesz go pod przyciskiem **⋯** obok paska adresu.
3. Przewiń listę w dół i wybierz **Do ekranu początkowego** (lub „Dodaj do ekranu początkowego”).
4. Upewnij się, że opcja **Otwórz jako aplikację webową** jest włączona (jeśli jest widoczna). Stuknij **Dodaj**.
5. Na ekranie głównym pojawi się ikona **Nutrify**. Od teraz uruchamiaj aplikację **tylko z tej ikony**.

**Ważne:** aplikacja z ikony i karta w Safari mają **osobne** pamięci danych. Dane wpisane w zwykłej karcie Safari nie pojawią się w zainstalowanej aplikacji. Dlatego najpierw ją zainstaluj, a dopiero potem zacznij wpisywać posiłki.

Przy pierwszym skanowaniu iPhone zapyta o dostęp do aparatu. Wybierz **Zezwól**. Jeśli wcześniej odmówiłeś, zmienisz to w Ustawienia → Safari → Aparat.

**Na komputerze** (Chrome lub Edge) otwórz ten sam adres. Ikona „Zainstaluj” w pasku adresu doda aplikację do systemu. Pamiętaj, że dane na komputerze i na telefonie są oddzielne.

**Android:** otwórz adres w Chrome, wybierz menu **⋮**, a potem **Zainstaluj aplikację** lub **Dodaj do ekranu głównego**.

---

## Krok 3. Rozpoznawanie posiłków ze zdjęć (AI) i koszty

Aplikacja **nie udaje**, że AI działa. Bez konfiguracji pokaże komunikat „AI nie jest skonfigurowane”, a pozostałe funkcje działają normalnie. Ustawisz to w **Profil → AI — rozpoznawanie zdjęć**.

| Dostawca | Koszt | Uwagi |
|---|---|---|
| **Google Gemini** (polecany) | **0 zł** w darmowym limicie | Klucz zdobędziesz na aistudio.google.com/apikey (zaloguj się kontem Google i kliknij „Create API key”), bez karty płatniczej. Darmowy limit wystarcza na prywatne użycie. **W darmowym planie Google może wykorzystywać przesłane zdjęcia do ulepszania swoich usług.** Po włączeniu płatności zdjęcie kosztuje ok. 1 grosz. |
| **OpenAI** | ok. 1–2 grosze za zdjęcie | Wymaga doładowania konta na platform.openai.com (minimum kilka dolarów). Nie ma darmowego planu. |
| **Lokalny model (Ollama)** | **0 zł**, pełna prywatność | Model działa na Twoim komputerze, więc potrzebny jest mocny PC (zalecana karta graficzna z 8 GB pamięci lub więcej). Opis poniżej. |

Jak to działa: zdjęcie jest zmniejszane do 1024 px i wysyłane **tylko** do wybranego dostawcy. Dzieje się to dopiero po naciśnięciu „Analizuj” i za Twoją zgodą (aplikacja zapyta przy pierwszym razie). Klucz API jest zapisany wyłącznie w pamięci telefonu. Nie ma go w kodzie aplikacji i nie trafia do kopii zapasowej. Przycisk **Sprawdź połączenie** testuje, czy klucz działa.

Wynik AI to **szacunek**. Przed zapisaniem możesz poprawić nazwy i gramy (zmiana gramów automatycznie przelicza kalorie i makroskładniki), a także usuwać lub dodawać składniki.

Nazwy modeli się zmieniają. Jeśli test połączenia zgłasza błąd modelu, wpisz aktualną nazwę z dokumentacji dostawcy w pole **Model**.

### Ollama (dla zaawansowanych)
1. Zainstaluj Ollama (ollama.com) i pobierz model obsługujący obrazy, np. w terminalu: `ollama pull qwen2.5vl:7b`.
2. Zezwól aplikacji na połączenie. W Windows dodaj zmienną środowiskową `OLLAMA_ORIGINS` z wartością `https://TWOJA-NAZWA.github.io`, a potem uruchom Ollama ponownie.
3. W aplikacji wybierz dostawcę „Lokalny model”. Adres: `http://localhost:11434/v1`.

Ta konfiguracja działa, gdy aplikacja jest otwarta **na tym samym komputerze**. Żeby korzystać z niej na iPhonie, komputer musi udostępniać Ollama przez HTTPS, np. przez darmowy Cloudflare Tunnel. Bez tego Safari zablokuje połączenie.

---

## Funkcje

- **Home:** kalorie, białko, węglowodany i tłuszcze z okrągłymi wskaźnikami, 6 posiłków, strzałki do przechodzenia między dniami (stuknięcie w datę otwiera kalendarz).
- **Przycisk +:** wyszukiwanie produktu, skanowanie kodu kreskowego, zdjęcie AI. Do tego wpis ręczny i własny produkt.
- **Skaner:** kody EAN-13 i EAN-8, dane z bazy Open Food Facts (nazwa, producent, zdjęcie, wartości na 100 g). Jeśli produktu nie ma w bazie, otwiera się formularz, który zapamięta ten kod. Kod możesz też wpisać ręcznie.
- **Wpis:** stuknij, żeby zmienić gramy, godzinę, posiłek lub wartości, usunąć wpis albo skopiować go do innego dnia.
- **⋯ przy posiłku:** kopiowanie z poprzedniego dnia, kopiowanie do innego dnia, zapis jako ulubiony posiłek, czyszczenie.
- **⋯ przy dacie:** kopiowanie całego poprzedniego dnia lub wyzerowanie bieżącego. Każdy dzień zaczyna się automatycznie od zera.
- **Historia:** wszystkie zapisane dni. Każdy możesz otworzyć i edytować.
- **Statystyki:** okres 7, 30 lub 90 dni, wykres kalorii z linią celu, wykres makroskładników, masa ciała, średnie.
- **Ulubione:** produkty z gwiazdką, zapisane posiłki, własne produkty, ostatnio używane.
- **Profil:** dane, cele (propozycja według wzoru Mifflin-St Jeor, nigdy poniżej podstawowej przemiany materii), AI, przypomnienia, motyw (ciemny, OLED, jasny, 4 kolory akcentu), eksport CSV, kopia zapasowa.

### Przypomnienia
iPhone pozwala stronom wysyłać powiadomienia tylko wtedy, gdy aplikacja jest otwarta albo gdy stoi za nimi płatny serwer push. Dlatego najpewniejszą metodą jest **Profil → Przypomnienia → Do kalendarza**. Aplikacja tworzy plik `.ics` z codziennymi alarmami o wybranych godzinach. Na iPhonie zapisz go w Plikach i otwórz, a potem wybierz „Dodaj wszystko”. Jeśli Kalendarz nie otworzy się z aplikacji, zrób to samo w zwykłej karcie Safari.

---

## Kopia zapasowa (ważne)

Dane są tylko na telefonie. Usunięcie aplikacji z ekranu głównego lub wyczyszczenie danych Safari **kasuje je bezpowrotnie**.

- **Profil → Kopia (JSON)** zapisuje plik, np. w iCloud Drive lub w aplikacji Pliki. Rób to regularnie (aplikacja pokazuje datę ostatniej kopii).
- **Przywróć kopię** wczytuje plik z powrotem, np. na nowym telefonie.
- **CSV** otwiera się w Excelu lub Numbers.

## Aktualizacja aplikacji
Jeśli zmienisz pliki, wgraj je ponownie na GitHub (Add file → Upload files) i w `sw.js` podnieś numer wersji `VERSION` (np. `nutrify-v1.0.1`). Zmiany pojawią się po drugim uruchomieniu aplikacji. Twoje dane zostają.

## Prywatność
- Brak konta, reklam, analityki i subskrypcji.
- Do Open Food Facts trafia tylko wpisany tekst lub kod kreskowy. Wyłączysz to w Profilu.
- Do AI trafia tylko zdjęcie posiłku i ewentualna podpowiedź, zawsze po Twojej zgodzie.
