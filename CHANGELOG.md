# Changelog

Alla viktiga ändringar i Meshanalys står här. Numren (nr) är idéernas nummer i projektets idélista.

## Nästa version

### Nytt

- Notis när noderna efter ett större avbrott svarar igen (nr 176).
- En Z-Wave-nod larmar inte direkt efter planerad nattystnad (nr 177).
- Logg över lösta problem under Analys (nr 164).
- Att göra-lista under Nu (nr 162).
- Ny widget med en knapp som pausar larmen i en timme (nr 165).
- Kvittera ett problem (nr 161): knappen vid problemet under Nu. Problemet syns och räknas, men ger inga fler notiser förrän det är löst och kommer tillbaka.
- Pausa larmen för en hel zon (nr 156): knapparna finns i listan över zoner under Nät.
- Notisen om en tyst nod säger vilka noder som går via den (nr 168).
- Testet på GitHub använder nya versioner av sina två steg (nr 171).
- Månadens nät (nr 166): en sammanfattning av varje månad med bästa och sämsta nod och hur nätet mådde. Den är avstängd från början och slås på under Inställningar.

## 0.3.14

### Ändrat

- Inställningssidan har fem flikar: Nu, Nät, Batterier, Analys och Inställningar. Listorna om rutter ligger under Nät, batterierna har en egen flik och underhållet är hopfällt under Nu. Pausknapparna tar mindre plats.

## 0.3.13

### Nytt

- Semesterkoll för batterier under Hälsa: välj när du är hemma igen och se vilka batterier som kan ta slut före dess (nr 157).
- Vid varje problem står varför det larmar, med gränsen som gäller för noden, och vad som släcker det (nr 159).
- Texten om en nod att klistra in på ett forum har nu även versioner, app, firmware, länkbetyg och vägen till Homey, fortfarande utan namn (nr 170).
- Notis när en zon som har varit tyst svarar igen, med ungefär hur länge den var borta (nr 155). Alla noder måste ha hörts av på nytt. Gäller zonnotisen, inte notisen om troligt strömavbrott.
- Rutan "Nytt i den här versionen" på inställningssidan efter en uppdatering, tills du stänger den (nr 160).

## 0.3.12

### Nytt

- Välj en nod för att se hela vägen till Homey med betyg per länk, i grafen och i noddetaljerna (nr 175).
- Länkbetyg per nod (nr 174): bra, godkänd, svag eller dålig efter hur ofta sändningarna till noden lyckas. En lista under Hälsa visar de svagaste först, och betyget syns i noddetaljerna.

### Rättat

- En nod med planerad tystnad på natten larmar inte längre direkt när natten är slut (nr 154). De planerade timmarna räknas inte in i tystnadstiden. En nod som verkligen är död larmas därför lite senare än förut.

## 0.3.11

### Nytt

- Värdena på Nätövervakaren har en ny ordning, samlad per radio. En enhet som redan finns ordnas om en gång, och Insights-historiken nollställs för alla värden utom "Nätets hälsa".
- Enheten Nätövervakare har ett nytt värde: "Matter-noder" (nr 140). En enhet som redan finns får det vid nästa start.
- Pausa larm för en enda nod i 1 timme, 1 dygn eller 7 dygn (nr 142), i noddetaljerna.
- Ignorera en problemtyp för en enda nod (nr 143), till exempel lågt batteri utan att dölja att noden blir tyst.
- Dina val för en nod som är borta går att flytta till en ny nod, i den nya nodens detaljer (nr 145).
- Felsökning steg för steg för en tyst nod (nr 152).
- Historiken (hälsa, batterier, svarstider, reparationer och markeringar) går att spara som text och läsa in igen (nr 146).
- Historiken går att rensa, helt eller för en nod, efter en bekräftelse (nr 153).
- Planerad tystnad kan gälla valda veckodagar, hela dygn och en period med datum, till exempel en semester (nr 151). Efter en period räknas bara tiden utanför den, så noden larmas inte direkt.
- Ny notis när minst 3 nätdrivna noder i samma zon blir tysta ungefär samtidigt (nr 150), till exempel när en säkring har löst ut. Antalet ställs in under Inställningar.
- Under Inställningar, "Val per nod", listas nu även viktiga noder, planerad tystnad och dina anteckningar, med en knapp för att ta bort (nr 144).
- Enheten Nätövervakare har hälsan per radio: Zigbee, Z-Wave och Matter (nr 149). Värdena går att använda i flöden och Insights.
- Nya flödeskort (nr 148): villkoret "Det finns ett problem av en typ" och åtgärderna ignorera en nod, markera en nod som viktig, pausa larm för en nod och skicka veckorapporten nu.
- Nytt flödeskort "Ett problem är löst" (nr 141) med taggarna typ, nod, zon, radio och text. En tyst nod som svarar startar både det och "En tyst nod svarar igen".
- Fler taggar på flödeskorten (nr 147): zon på "En avvikelse upptäcktes", typ på avvikelse av en viss typ och radio på "En tyst nod svarar igen".

### Rättat

- "Markera som viktig" gav ett fel med demodata.
- Val som gjordes strax efter varandra, eller under en skanning, kunde dröja till nästa skanning.
- "Ett problem är löst" startar inte när ett problem försvinner för att du ändrade en gräns.
- Testlarmet skickade inte alla taggar som flödeskorten har.
- Enheten Nätövervakare blev otillgänglig ("No radio could be read") i ett hem med bara Matter.

## 0.3.10

### Snabbare

- Analysresultaten (tidslinje, modeller, tystnad, återkomster, problemtider, tillgänglighet, pratigaste noder, ruttstabilitet och förslag på tystnadstid) räknas en gång tills en ny skanning kommer. Att öppna fliken Analys igen går snabbt.
- Jämförelsen med den äldre skanningen (för antal sändningar på senaste tiden) läser inte längre en hel skanning från disk, när den redan finns i minnet.

## 0.3.9

### Rättat

- Flera anrop samtidigt (fliken Analys) läser nu lagrade skanningar en gång, inte en gång per anrop.
- Ruttbyten i skanningar från startskyddet räknas inte som flappning. Det minskar fel poäng efter en omstart.
- Larmet på Mesh monitor räknar inte längre låga batterier.
- Ett misslyckat läsförsök av enhetslistan gör inte att låga batterier meddelas igen.
- Problemtider räknar inte problem som började före skanningarna eller i en lucka.
- Förslag på tystnadstid räknar inte glapp över luckor i skanningarna.
- En skadad historikfil (hälsa, batteri, svarstider) döps om till .bad och skrivs inte över.
- Hälsohistoriken över 90 dagar startar från lagrade skanningar även om sidan öppnades före första skanningen.
- Veckorapporten markeras som skickad först efter att den har skickats, så en misslyckad rapport försöks igen.
- Ett fel när gamla skanningar tas bort stoppar inte resten av skanningen.
- Matter-problem blir inte kvar för alltid när Matter-noderna är borta.
- Z-Wave-läsningen och enhetslistan har en tidsgräns på 60 sekunder, så en hängande läsning stoppar inte alla skanningar.
- En nyckel som Homey avvisade används för att läsa rutter igen efter 6 timmar.
- CSV-export: BOM så att å, ä och ö blir rätt i Excel, val för semikolon, och en förhandsvisning av de första 50 raderna.
- Tabellvyn: tog bort ogiltig ARIA (aria-selected) på tabellrader.
- Ignorera, viktig, planerad tystnad, tystnadstid och följ svarstid gör inte längre en ny skanning. Problemen räknas om på den senaste skanningen, så inga extra filer sparas.
- Inställningssidan är 350 kB mindre (883 kB i stället för 1 234 kB): språkfilerna ligger inte längre i sidan, eftersom Homey ger texterna.
- Grafen behåller zoom och panorering när en ny skanning kommer in och noderna är desamma.
- Fel i Homeys logg rensas på samma sätt som i diagnostiken, så en nyckel hamnar aldrig där.
- Tidslinjens markeringar läser skanningarna en gång per markering, inte vid varje anrop.

## 0.3.8

### Nytt

- Tangentbord och skärmläsare för grafen (nr 126). Fliken Nät har en ny vy "Tabell" med alla noder: namn, zon, radio, roll, rutt via och status. Grafen går att fokusera med Tab. Piltangenterna går till närmaste nod åt det hållet, Escape tar bort valet och en skärmläsare får höra namn, radio, roll och problem för den valda noden.
- Under Analys: "Exportera historiken som CSV" (nr 125), för ett kalkylblad. Tre tabeller: hälsa per timme, problem och sändningar per timme och batterinivåer per dag. Tiderna är i UTC. Du kan ladda ner filen eller kopiera texten.

## 0.3.7

### Nytt

- Nytt flödesvillkor "Batteriet i en nod är under en nivå" (nr 135) och ny utlösare "Ett batteri byttes" med taggarna nod, zon, radio och dagar (nr 134).
- Planerad tystnad per nod (nr 139): du anger de timmar då en nod ska vara tyst, till exempel en trädgårdslampa som stängs av på natten. Den räknas då inte som tyst.
- Under Analys: "Förslag på tystnadstid" (nr 132) för Zigbee-noder som rapporterar mer sällan än sin tystnadstid, med en knapp som sparar förslaget.
- Under Analys: "Noder som kommer tillbaka gång på gång" (nr 123) och "Hur länge problem varar" (nr 124).
- Hälsa per radio (nr 133): varje radiokort visar radions egen hälsa i procent.
- Hälsa över 90 dagar (nr 137): appen sparar en hälsopunkt per timme och visar ett värde per dygn under Analys. Listan fylls på från de sparade skanningarna och växer sedan.
- Firmware per nod (nr 128): versionen visas i noddetaljerna och nodhistoriken, en ändring ger en markering i "Före och efter", och "Olika firmware på samma modell" listar modeller med blandade versioner.

## 0.3.6

### Nytt

- Enheten Nätövervakare har tre nya värden (nr 136): "Tysta noder" (antal), "Lägsta batterinivå" (procent) och larmet "Problem i nätet", som är på när minst ett problem räknas. De syns i dashboards, i Insights och som flödeskort. En enhet som redan finns får dem vid nästa start.

## 0.3.5

### Nytt

- Under Analys: "Tillgänglighet per nod" (nr 130). Andelen sparade skanningar där varje nod svarade, lägst först. Bara noder som varit tysta minst en gång visas.
- Under Analys: "Pratigaste Zigbee-noderna" (nr 131). Meddelanden per timme som varje nod skickar till Homey, så att en sensor som rapporterar för ofta syns. Appen sparar nu även räknaren rx, så listan fylls på först efter några timmar.
- Diagnostiken har en rad "Lagring" (nr 129): antal sparade skanningar, andra filer, anteckningar och totalen.

## 0.3.4

### Nytt

- Du kan ange flera Wi-Fi-kanaler, till exempel "1, 4, 7", om du har flera accesspunkter. Kanalkortet kontrollerar varje kanal mot Zigbee-kanalen. Ett gammalt enkelt värde och gamla exportfiler fungerar som förut.
- Nytt flödeskort "Veckorapporten är klar" med taggarna Rapport (hela texten), början, slut, lägsta hälsa, nya problem och lösta problem.
- Nytt flödeskort "En avisering skickades" med taggarna Sort och Text. Det gäller nya problem, strömavbrott, daglig sammanfattning, påminnelser, förlorad radio och ändrad Zigbee-kanal.
- Ny inställning "Visa aviseringar och veckorapporten i tidslinjen" (på som standard). När den är av går de bara till flödeskorten, till exempel för en loggserver eller e-post. "Aviseringar i tidslinjen för nya problem" måste vara på.
- Korten "En avvikelse i nätet upptäcktes" och "En viss typ av avvikelse upptäcktes" har nya taggar: Allvarlighet (warning eller critical), Radio (Zigbee, Z-Wave eller Matter) och en färdig Text.

## 0.3.3

### Rättat

- Inställningssidan är nu byggd som ett vanligt skript i en enda fil, i stället för ett modulskript. Homey öppnar sidan i en skyddad ram där modulskript kan blockeras om servern saknar CORS-huvuden, vilket kan ha gett en tom sida med snurra på vissa telefoner. Sidan blir något större, eftersom grafen inte längre laddas separat.
- Inställningssidan visar nu en text direkt, och efter 10 sekunder utan start också sidans adress samt om Homeys skript och sidans skript går att hämta (med HTTP-status). Det hjälper att hitta varför sidan inte startar i vissa Homey-appar.

## 0.3.2

### Rättat

- Om inställningssidan inte startar inom 10 sekunder visas nu en text om vad som hände: om Homey svarade, om sidans skript kördes, vilka fel som kom och vilken webbläsare det är. Tidigare syntes bara en tom sida med snurra.

## 0.3.1

### Rättat

- Inställningssidan kunde stanna på en tom sida med snurra när Homey öppnar den i en skyddad ram där webbläsarens lagring är blockerad. Sidan startar nu i stället, och demo-läget är då avstängt.
- Om inställningssidan går sönder visas nu felet som text i stället för en tom sida med snurra.
- Läsningen av Zigbee-nätet har en tidsgräns på 60 sekunder, så att en långsam radio inte stoppar hela skanningen. Loggen visar hur lång tid den tog.

## 0.3.0

### Tillagt

- Appen finns nu även på nederländska, tyska, norska och danska: inställningssidan, notiser, flödeskort, widgeten och namnet på enheten (nr 1). Översättningarna är inte genomlästa av någon med språket som modersmål ännu, så säg gärna till om något låter fel.
- Tre nya flödeskort för larmpausen: "Pausa larmen" (1–24 timmar, en längre paus som redan pågår behålls), "Återuppta larmen" och villkoret "Larmen är pausade" (nr 121, 127). Flödeskortet "Markera en ändring" lägger en markering under "Före och efter" (nr 122).
- Rättat: i noddetaljerna kunde knappen "Mät svarstid" och andra delar visas flera gånger efter att man bytt nod.
- Appen finns nu även på franska, spanska och italienska (nr 113). Finska ingår inte, eftersom Homey inte stöder finska som appspråk. Översättningarna är inte genomlästa av någon med språket som modersmål.
- Nytt flödeskort "En nod bytte väg": startar när en nod har fått en annan förälder än vid förra skanningen. Du väljer en nod eller "Alla viktiga noder". Högst ett kort i timmen per nod, inget under paus eller skyddstid, och noder som just har fått routerna ombyggda (heal) eller som du ignorerar ger inget kort. Ingen notis skickas (nr 105).
- Demo-läge under Inställningar: sidan visar påhittad data i stället för ditt hem, så att du kan ta skärmdumpar eller visa appen utan dina namn. Inget läses från eller ändras i din Homey. Widgeten på dashboarden påverkas inte (nr 2).
- Skyddstid efter en start: efter att Homey eller appen har startat skickar appen inga egna notiser eller flödeskort på 30 minuter. Tiden går att ändra eller stänga av under Inställningar. Skanningarna går som vanligt, sidan visar problemen direkt och värdena på enheten Nätövervakare uppdateras som vanligt. Ett problem som finns kvar efteråt larmas en gång, och ett som har försvunnit larmas aldrig (nr 5).
- Förklaring av hälsopoängen: under fliken Hälsa visar en ruta varje avdrag, till exempel "Tysta noder: 2 × 5 = −10", och säger till när taket på 15 poäng för misslyckade sändningar har slagit till (nr 10).
- Batteribyte upptäcks av sig själv: stiger nivån mer än 30 procentenheter sparar appen datumet. Det visas under Batterier och i noddetaljerna, tillsammans med hur länge det förra batteriet höll (nr 17).
- Pausa larm tillfälligt: två knappar på inställningssidan tystar notiser och flödeskort i 1 timme eller 1 dygn, till exempel när du flyttar enheter eller byter batterier. Ett problem som finns kvar efteråt larmas en gång. Kortet "En nod svarar igen" skickas ändå (nr 6).
- Namn och zoner att rätta: en lista under fliken Hälsa över enheter utan zon eller med ett namn som inte säger något (nr 14).
- Routrar som inte svarar: en lista under fliken Hälsa över tysta routrar och noderna som gick via dem. Appen kan inte se varför de är tysta (nr 20).
- Samlat larm vid strömavbrott: blir många noder tysta ungefär samtidigt blir notisen ett meddelande om ett möjligt strömavbrott. Antalet ställs in under Inställningar, 0 = av. Flödeskorten skickas som förut (nr 7).
- Batterier att köpa: en lista under fliken Hälsa med antal per batterityp för noder som snart behöver nytt batteri. Typen kommer från Homey och är inte testad på en riktig enhet (nr 18).
- Flödestoken "Nätsammanfattning": en färdig mening om nätet som alla flöden kan använda (nr 26).
- Spara och återställ inställningar: under Inställningar. Nyckeln för ruttkontrollen följer aldrig med (nr 28).
- Wi-Fi-kanal: ange din Wi-Fi-kanal under Inställningar, så säger Hälsa om den överlappar Zigbee-kanalen (nr 19).
- Påminnelse: ett problem som blir kvar i 3 dygn (kan ändras, 0 = av) ger en notis till, en gång (nr 8).
- Viktiga noder: knapp i noddetaljerna. En viktig nod larmas direkt, räknas som tyst efter halva tiden och visas överst (nr 9).
- Noder som svarar men inte rapporterar: en lista under Hälsa (nr 13).
- Nya enheter: en lista under Hälsa med en kort bedömning av placeringen, och en rad Placering i nätet i noddetaljerna (nr 21).
- Tystnad vid samma tid på dygnet: ett avsnitt under Analys (nr 12).
- Ordlista: frågetecken i noddetaljerna och en ordlista längst ned under Hälsa (nr 16).
- Nytt flödeskort: "Hälsan i en zon är under ..." (nr 27).
- Kort text för ett forum: under Diagnostik, med valet "Utan namn", finns nu en kort text utan namn att klistra in när du ber om hjälp (nr 29).
- Statistik per modell: en tabell under Analys över vilka modeller som var tysta oftast eller förlorade flest sändningar hos dig (nr 15).
- Jämfört med ett normalt dygn: en ruta under Hälsa som säger om hälsan är lägre än vanligt vid den här tiden. Bara text på sidan, ingen notis (nr 11).
- Uppspelning av tidslinjen: en play-knapp och val av hastighet (1×, 4×, 16×) vid tidsreglaget. Noderna ligger still medan grafen byter bild. Uppspelningen stannar vid sista bilden eller när du flyttar reglaget (nr 24).
- Bygg om rutterna för en nod: knapp i noddetaljerna för Z-Wave-noder som inte sover. Appen ber Homey bygga om rutterna för just den noden, efter att du har bekräftat i en ruta. Det kan ta flera minuter. Under tiden väntar appens andra radiokommandon, och efteråt läser appen rutterna igen. Ruttändringar som beror på ombyggnaden räknas inte som flaxande rutter. Kommandot är det som Homeys eget utvecklarverktyg skickar och står inte i API-dokumentationen. Ej testat på Homey (nr 22).
- Svarstid över tid: i noddetaljerna kan du välja högst 3 Z-Wave-noder. Appen mäter då svarstiden en gång i timmen och visar den i ett diagram under Analys. Funktionen är av som standard. Varje mätning skickar ett riktigt radiokommando till noden och kräver en fungerande nyckel för ruttkontrollen. Mätningen hoppar över sovande noder, skyddstiden efter start och tiden medan en annan pingning pågår. Serien sparas i 7 dygn. Ej testat på Homey (nr 23).
- Noder med en förälder som inte fungerar: en lista under Hälsa, och en rad i noddetaljerna. Noden går via en förälder som är borta eller har varit tyst länge. Är noden också tyst är föräldern troligen orsaken (nr 91).
- Rutan "Jämfört med för en dag sedan" visar också nya noder, noder som försvunnit och batterier som bytts (nr 93).
- Före och efter en ombyggnad av rutterna: appen visar nodens förälder och antal hopp före och efter, och svarstiden om du följer noden. Ej testat på Homey (nr 96).
- Zigbee-kanalen ändras: ett nytt flödeskort "Zigbee-kanalen har ändrats" och en notis. Kanalen måste läsas lika i två skanningar. Inget sägs under skyddstiden eller en paus (nr 100).
- Egna markeringar i tidslinjen när Homey uppdateras och när appen startar (nr 101 och 109). De visas under "Före och efter", kan inte tas bort och försvinner efter 7 dygn.
- Ny vy i widgeten: "Nästa batteri som tar slut" (nr 102).
- Testlarm under Inställningar: skickar ett påhittat problem till dina flöden och en notis, efter en bekräftelse. Dina flöden körs på riktigt, även under tysta timmar och en paus (nr 107).
- Anteckning per nod i noddetaljerna. Den följer med i inställningsbackupen men inte i någon rapport (nr 108).
- Spara grafen som bild, med eller utan namn (nr 114).
- Färgblindsläge: former och kantlinjer i grafen i stället för bara färg, med teckenförklaring (nr 115).
- Inställningarna är delade i avsnitt som går att fälla ihop (nr 116).
- Flöden som använder en nod visas i noddetaljerna. Appen läser flödeslistan från Homeys Web API och visar bara namn och om flödet är av. Inget går in i rapporter (nr 117).
- Batteritid per modell, mätt hos dig, från batteribyten som appen har sett (nr 103).
- Välj vilka problemtyper som ger notis och påminnelse. Flödeskort, veckorapport, testlarm och notisen om många tysta noder samtidigt (möjligt strömavbrott) ändras inte (nr 110).
- Lista över batterier som sjunker minst 3 gånger snabbare än andra av samma modell. Det är bara en lista, utan notis och utan flödeskort (nr 118).
- Flyttguide i noddetaljerna: appen noterar vägen, och cirka 30 minuter efter flytten jämför den vägen och svarstiden. Inget skickas till radion (nr 106).
- Kom igång-lista på startsidan som försvinner när allt är klart eller när du stänger den (nr 120).
- Ring i grafen som visar hur länge en nod har varit tyst, i fyra steg (nr 92). Gäller bara Zigbee, eftersom bara Zigbee håller tiden för senaste rapport aktuell.
- Knapp i noddetaljerna som kopierar en text om noden för forumet. Texten har inga namn (nr 94).
- "Titta på dessa först": en lista över Z-Wave-noder med tecken på dåliga rutter, med knapp till noden. Den gör ingenting själv (nr 97).
- Nytt flödeskort "En nod svarar långsamt". Det startar när en Z-Wave-nod som du följer har svarat långsammare än din gräns tre gånger i rad. Gränsen ställs in under Inställningar och är avstängd från början. Kortet väntar under en paus och skyddstiden (nr 95).
- Utskrivbar rapport under Analys, med hälsa, problem och batteriplan (nr 98). Den innehåller namn och skickas inte någonstans.
- Valfri ruta runt varje zon i grafen (nr 119).
- Betyg A–E per nod. Poängen som drogs syns, och poängvikterna står i hjälptexten (nr 112).
- Valfri daglig sammanfattning av mindre problem (lågt batteri, ruttbyten, misslyckade sändningar), högst en notis per dag och inte före 08:00. Tysta noder, överbelastade routrar, strömavbrott och noder som du har markerat som viktiga kommer direkt (nr 111).
- Diagnosen visar Node-versionen. Äldre Homey (Pro 2016–2019) kör Node 12, och appen kan inte starta där (nr 4).
- Planritning med flera våningar (nr 25): en vy bredvid grafen. Varje våning har en egen bild (görs om till en liten JPEG), du drar noderna till sina platser, och appen kan föreslå platser från rummen. Länkar mellan våningar ritas inte. Bilderna och platserna stannar i appen på din Homey och ingår inte i backupen, rapporter eller diagnosen.

### Ändrat

- Sorteringen och sökningen på inställningssidan följer nu webbläsarens språk i stället för svenska.
- Tre flödeskort har fått en kort förklaring i flödesredigeraren: "En viss typ av avvikelse upptäcktes", "Nätets hälsa är under ..." och "En nod är tyst".
- Snabbare lagring: svarstiderna sparas en gång per mätrunda, listan över sparade skanningar och de senaste skanningarna hålls i minnet, och sparade skanningar läses i grupper. Nya skanningar packas med gzip och tar mindre plats. Äldre filer läses som förut.
- Kartans graf laddas först när den visas, så inställningssidan öppnas snabbare.

## 0.2.0

### Rättat

- "Svarar igen" kom även när du hade höjt tystnadstiden och noden inte hade svarat. Nu kommer det bara när noden har hörts av.
- En ny installation utan historik kraschade vid första skanningen och visade aldrig något resultat.
- Homeys stilmall skrev över knapparnas färger på inställningssidan.
- Fältet för API-nyckeln var för smalt på mobil.

### Ändrat

- Inställningssidan är delad i fyra flikar: Nät, Hälsa, Analys och Inställningar, så att man slipper bläddra långt. Fliken Hälsa visar antal avvikelser. Tidsreglaget ligger kvar ovanför flikarna. Ett klick på en nod i en lista går till fliken Nät. Den valda fliken kommer ihåg.
- Flow och notiser för nya problem väntar tills problemet finns kvar i en senare skanning, minst 10 minuter senare (nr 56). Sidan visar problemet direkt.
- Widgeten har ny layout: en statusetikett, tre jämna värden, en kurva med fylld yta som följer datats skala, och problemrader med färgprick och typ. Raderna bryts snyggt i smala widgetar. Förhandsbilderna är nya. Höjden anpassas nu efter innehållet.
- Appens id är nu `io.github.marlark.mesh.analyzer`. Homey ser den som en ny app.
- Kräver Homey 12.1 eller senare, på grund av widgeten.

### Tillagt

- Batteriprognos i batterilistan och noddetaljerna: "Räcker ungefär 6 veckor till". Appen sparar en batterinivå per nod och dag i upp till 180 dagar, och visar en prognos när nivån har sjunkit minst 5 procentenheter under minst 14 dagar (nr 72).
- Felrapport utan namn under Diagnostik: diagnostiken och den senaste skanningen, med bokstäver i stället för namn och zoner (nr 81).
- Diagrammet "Misslyckade sändningar över tid" i nodens historik, en stapel per timme (nr 70).
- Listan "Noder med bara en väg" på fliken Hälsa: Z-Wave-noder med högst en granne (nr 78).
- Rutan "Vad händer om?" på fliken Analys: välj en nod och se vilka som saknar annan väg om den tas bort (nr 79).
- Rutan "Problem per tid på dygnet" på fliken Analys: nya problem och andel misslyckade sändningar per timme (nr 80).
- Flödeskortet "Skanna nätet nu" (nr 66).
- Flödesvillkoret "En nod är tyst" (nr 67).
- Flödeskorten "En ny nod har kommit in i nätet" och "En nod har försvunnit ur nätet" (nr 73 och 74).
- Veckorapporten säger om snitthälsan är bättre eller sämre än förra veckan (nr 76).
- Listan "Ruttstabilitet" och antalet ruttbyten i nodens historik (nr 69).
- Rutan "Gör detta först" visar de tre noder som påverkar nätet mest (nr 64).
- Tillverkare, modell och Homey-app i noddetaljerna (nr 75).
- Listan "Hälsa per zon" (nr 65).
- Utan enheten "Nätövervakare" sparar appen hälsan i en egen Insights-logg (nr 68).
- Tysta timmar: inga notiser mellan två klockslag du väljer (nr 71).
- Listan "Batterier" visar alla batterinoder, lägst nivå först (nr 58).
- Varning för lågt batteri, med egen gräns under Inställningar (nr 59). Befintliga flöden för nya avvikelser startar även för lågt batteri.
- Flödeskortet "Nätets hälsa sjönk under ..." (nr 61).
- Rutan "Jämfört med för ett dygn sedan" överst på fliken Hälsa (nr 63).
- Flödeskortet "En radio kan inte längre läsas" och en notis för Zigbee och Z-Wave (nr 77).
- Zigbee-kanalen visas under korten på inställningssidan, med de Wi-Fi-kanaler (2,4 GHz) den kan överlappa. Bara kanalnumret läses ur radions data (nr 82).
- Knappen "Mät svarstid" i noddetaljerna för Z-Wave-noder som inte sover. Den skickar en tom ram till en nod och visar svarstiden, bara när du trycker. Kräver din sparade API-nyckel. Nyckeln används bara för detta och för rutterna. Zigbee och Matter har ingen knapp (nr 51).
- Matter: varje Matter-enhet visas som en nod med nät (Thread, Wi-Fi) och status. En enhet som Homey markerar som otillgänglig räknas som tyst och ger larm. Rutter visas inte, eftersom Homey inte ger ut dem för Thread-enheter som sover (nr 52).
- Widgeten har fått: färg efter hälsa, de tre värsta problemen, trendpil, ett litet diagram över 24 timmar, val av vy och nod att bevaka, direktuppdatering efter varje skanning och en varning när skanningarna har slutat (nr 83–90).
- Egen tystnadstid för en Zigbee-nod, till exempel för en dörrsensor som rapporterar sällan (nr 60).
- Före och efter: markera en ändring och se hälsan 24 timmar före och efter (nr 62).
- Batterinivå med datum för noder som har batteri (nr 54).
- Förslag på åtgärd vid varje problem (nr 55).
- Historik per nod: tysta perioder och ruttbyten (nr 57).
- Diagnostik på inställningssidan: senaste skanningen, om radionäten kunde läsas, fel och logg, med knappen Kopiera (nr 53).
- Ignorera en nod, så att dess problem inte räknas (nr 36).
- Notis i Homeys tidslinje vid nya problem, som kan stängas av (nr 42).
- Filter i grafen på radio, zon och "bara problem" (nr 44).
- Sök efter nod (nr 45).
- Triggerkort "En tyst nod svarar igen" (nr 40).
- Egna gränsvärden på inställningssidan (nr 34).
- Sårbara punkter: hur många noder som går via varje nod (nr 38).
- Jämför två skanningar (nr 47).
- Längre tystnadstid för batterinoder, 72 timmar (nr 35).
- Flow-kort för en viss typ av avvikelse (nr 41).
- Veckorapport i tidslinjen på måndagar, och en knapp för att skicka den direkt (nr 43).
- Diagram över hälsan de senaste 7 dagarna (nr 46).
- Widget för Homeys dashboard (nr 48).
- Export av en skanning (nr 49).
- Förslag på i vilken zon en ny router kan hjälpa (nr 39).
- Mörkt läge på inställningssidan, med valen Auto, Ljust och Mörkt.

## 0.1.0 (inte publicerad)

Första versionen.

### Grunden

- Skanning av Zigbee och Z-Wave var 15:e minut, med historik i 7 dagar.
- Varningar för överbelastade routrar (fler än 12 barnnoder), rutter som byter ofta och tysta noder.
- Virtuell enhet "Nätövervakare" med hälsa, antal noder och antal avvikelser.
- Flow: triggerkort för ny avvikelse och villkorskort för hälsan.
- Inställningssida med graf, historik och avvikelser.
- REST-anrop: `/latest`, `/history`, `/anomalies` och `/scan-now`.
- Svenska och engelska.

### Tillagt

- Varning för misslyckade sändningar (nr 31).
- Lista över noder utan enhet (nr 32).
- Noddetaljer när man väljer en nod (nr 33).
- Z-Wave-rutter och noder inom räckhåll, om du ger appen en API-nyckel med full systemåtkomst (nr 50). Kommandot som används är inte dokumenterat av Athom.

### Ändrat

- Varningen för misslyckade sändningar räknar det senaste dygnet, inte totalen sedan radion startade (nr 37).

### Kända begränsningar

- Utan API-nyckel visas inga Z-Wave-rutter. Appens egen behörighet räcker inte.
- Latensmätning är inte byggd.
- Bara testad på Homey Pro 2023. Kräver Homey 12 eller senare.
