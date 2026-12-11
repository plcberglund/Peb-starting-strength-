# Plan: Starting Strength-logg för brorsan

Datum: 2026-12-11

## Vad som ska byggas

En webbapp för mobilen där brorsan loggar sina tre pass i veckan enligt Starting Strength. Appen är på svenska och räknar i kg. Den läggs ut via GitHub Pages från det här repot och sparas på hemskärmen som en vanlig app.

Loggen sparas bara i hans mobil. Ingen inloggning, inget konto, och appen ska fungera utan nät i gymmet. Backup görs genom att exportera loggen som fil.

## Bekräftat av dig

- Lagring: bara i hans mobil
- Publicering: GitHub Pages
- Användare: bara brorsan
- Utgångsläge: han körde Starting Strength ett par månader för några år sedan och kan teknikerna helt ok. Appen behöver alltså inte lära ut övningarna, och han skriver in sina startvikter själv (med förslag från appen).

## Funktioner i version 1

1. Kom igång: välj startvikt per övning.
2. Dagens pass: appen vet om det är A eller B och fyller i vikten från förra passet plus höjningen.
3. Loggning: bocka av varje set med ett tryck, justera reps om ett set inte går hela vägen.
4. Automatik efter passet: klarade han alla set höjs vikten nästa gång, annars samma vikt igen, och efter upprepade missar sänks den enligt programmets regler.
5. Vilotimer som startar när ett set bockas av.
6. Uppvärmningsset uträknade från arbetsvikten.
7. Skivräknare: vilka skivor som ska på varje sida av stången.
8. Historik: lista över tidigare pass och en kurva per lyft.
9. Backup: exportera och importera loggen som fil.

Exakta siffror (set, reps, höjningar, sänkning vid stopp, vilotider) tas från researchen.

## Utanför scope

- Inloggning, molnsynk och flera användare
- Övningsvideor och teknikgenomgångar
- Andra träningsprogram än Starting Strength
- App i App Store eller Google Play

## Research (tre agenter, pågår)

1. Programmet: faser, övningar, set och reps, höjningar, uppvärmning, vila, vad man gör vid missade lyft och uppehåll.
2. Upplägg och utseende: hur de bästa loggapparna löser loggning, förifyllda vikter, timer och historik, och vad folk klagar på.
3. Teknik: lagring i mobilen, risk för förlorad data, hemskärmsapp på iPhone och Android, skärm som håller sig tänd, GitHub Pages.

Resultatet sammanställs i `research.md` i den här mappen.

## Filer

- `temp/2026-12-11_starting-strength-app/plan.md` (den här filen)
- `temp/2026-12-11_starting-strength-app/research.md`
- Appens filer i repots rot. Exakt upplägg bestäms när teknikresearchen är klar.
- `README.md` med kort beskrivning och hur man lägger ut appen.

## Steg

1. Research klar och sammanställd.
2. Strategisk granskning: håller planen efter researchen, eller ska något ändras?
3. Bygga appen.
4. Testa i en riktig webbläsare i mobilstorlek: ett helt pass från start till mål, höjning till nästa pass, miss och sänkning, export och import.
5. Lägga ut på GitHub Pages och leverera länken.
