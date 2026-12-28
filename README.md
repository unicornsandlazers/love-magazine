# Love Magazine

Web večera s krátkými přednáškami: program, přihlášky řečníků a rezervace míst ve 3D modelu sálu.

- **Web** (GitHub Pages): `index.html`, `style.css`, `app.js`, `hall3d.js`, `config.js`, `vendor/` (three.js 0.147, licence MIT)
- **Data a maily** (Google Sheet + Apps Script): `apps-script/Code.gs`

Repozitář je veřejný. Adresa bytu, e-maily a jména hostů patří jen do tabulky, nikdy sem.

## Zprovoznění

Vše v Googlu dělej přihlášený jen k účtu, ze kterého mají chodit maily.

1. Založ prázdnou Google tabulku a otevři **Rozšíření → Apps Script**.
2. Smaž ukázkový kód, vlož celý obsah `apps-script/Code.gs` a ulož.
3. V nastavení projektu zkontroluj časové pásmo. Řídí se jím připomínky.
4. Nahoře vyber funkci `setup`, spusť ji a povol přístup. V tabulce vzniknou listy Evening, Guests a Talks.
5. V listu **Evening** vyplň adresu (Address) a zkontroluj datum, čas a svůj e-mail.
6. **Nasadit → Nové nasazení → Webová aplikace**, spouštět jako **já**, přístup má **kdokoli**. Zkopíruj adresu končící na `/exec`.
7. Vlož ji do `config.js` jako `apiUrl`. Prázdná hodnota znamená ukázkový režim.
8. Na GitHubu zapni **Settings → Pages → Deploy from a branch → main**.

Po změně `Code.gs` je potřeba **Nasadit → Spravovat nasazení → upravit → Nová verze**, jinak běží stará.

## Provoz

- **Schválení řečníka:** v listu Talks změň Status na `approved` nebo `declined`. Řečník dostane mail. Odmítnutému zůstává místo jako divákovi.
- **Divák, který chce přednášet:** na webu dá Give a talk a zaškrtne „I already have a seat“. Místo mu zůstane a v listu Guests se z něj stane `speaker`.
- **Zrušení hosta:** v listu Guests změň Status na `cancelled`. Hosté to umí sami odkazem v mailu. Řečník si může vybrat, jestli ruší jen přednášku, nebo i místo.
- **Připomínka:** odchází den předem dopoledne.
- **Přesun večera na jiné datum:** Date v tabulce ručně neměň. V `Code.gs` nastav `MOVE_TO` a spusť funkci `moveEvening`. Převede všechna místa i přednášky a rozešle hostům mail s novým datem. Nové nasazení není potřeba.
- **Další večer:** změň Date v listu Evening. Staré řádky zůstanou, web začne znovu prázdný.
- **Změna sedadel:** upravit je potřeba `SEATS` v `config.js` i `REGULAR` a `OVERFLOW` v `Code.gs`.
