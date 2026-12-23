# Pebs Liftlog

En liten webbapp för att logga tre pass i veckan enligt Starting Strength-programmet. Byggd för mobilen: öppna dagens pass, bocka av seten, klart. Vikten från förra passet följer med och höjs av sig själv när alla set gick.

## Vad den gör

- Vet vilket pass som står på tur och fyller i vikterna.
- Ett tryck per set. Fick du färre reps trycker du igen tills siffran stämmer.
- Höjer vikten efter ett klarat pass, behåller den efter en miss och sänker den efter flera missar i rad.
- Vilotimer som startar när ett set bockas av.
- Räknar ut uppvärmningsset och vilka skivor som ska på varje sida.
- Historik, en kurva per lyft och backup till fil.
- Fungerar utan nät när den väl har öppnats en gång.

All data ligger i webbläsaren på den egna mobilen. Inget skickas någonstans.

## Köra lokalt

Inget byggsteg och inga beroenden. Starta en enkel webbserver i mappen:

```
python3 -m http.server 8080
```

Öppna sedan http://localhost:8080. Testerna av programlogiken körs med `npm test` (kräver Node 20 eller nyare).

## Lägga ut

Appen är rena filer med relativa sökvägar, så den går att lägga ut var som helst som kan servera statiska filer över https. Med GitHub Pages: Settings, Pages, välj gren och mappen `/ (root)`. På gratiskonto måste repot vara publikt.

Byt inte adress när appen väl används. Loggen är knuten till adressen, så en flytt börjar med tom logg. Spara i så fall en backup först och läs in den på nya stället.

## På mobilen

Öppna adressen och lägg appen på hemskärmen (på iPhone: dela-knappen i Safari, sedan Lägg till på hemskärmen). Börja logga först när appen öppnas därifrån. På iPhone har hemskärmsappen egen lagring, och en vanlig flik kan rensas efter en vecka utan besök.

Spara en backup då och då under Inställningar. Filen går att läsa in igen på samma eller en ny mobil.

## Filer

```
index.html            startsidan
manifest.webmanifest  namn och ikoner för hemskärmen
sw.js                 gör att appen startar utan nät
css/app.css           utseendet
js/app.js             knapptryck, timer, sparning
js/views.js           alla vyer
js/program.js         programmets regler: pass, höjningar, uppvärmning, skivor
js/store.js           lagring, export och import
js/device.js          skärmlås, ljud, dela fil
js/chart.js           kurvan under Utveckling
js/confetti.js        konfettin vid 10, 25, 50 och 100 pass
js/util.js            formatering av vikter och datum
tests/                tester av program.js och store.js
```

Reglerna för programmet står i `js/program.js`. Det mesta går också att ställa in i appen: fas, höjning per lyft, vilotid och när vikten ska sänkas.

Efter en ändring hämtar mobilen den nya versionen i bakgrunden nästa gång appen öppnas, och den syns gången därpå. Knappen Sök efter ny version under Inställningar gör det direkt. Lägger du till en ny fil ska den också in i listan i `sw.js`.
