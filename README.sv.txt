Är en enhet seg eller svarar den inte? Meshanalys ritar upp ditt Zigbee-, Z-Wave- och Matter-nät på Homey Pro, följer hur det förändras och visar var de svaga punkterna finns, till exempel tysta enheter, överbelastade routrar, rutter som byter ofta och svaga batterier. Varje problem får ett förslag på vad du kan göra.

Öppna appens inställningar för att se kartan och historiken, lägg till enheten Nätövervakare eller widgeten för en snabb överblick och använd Flows för att bli varnad. Z-Waves rutter kan också läsas med en API-nyckel som du själv skapar. Kräver Homey Pro (Early 2023) eller senare.

Appen använder behörigheten att läsa Homeys eget API. Den läser dina enheter, zoner, flöden och Zigbee-, Z-Wave- och Matter-näten, och ändrar ingenting. Allt stannar på din Homey: appen skickar inget till internet och har inget konto. Historiken sparas på din Homey: skanningar i 7 dagar, hälsa per timme i 90 dagar och batterinivåer i 180 dagar.
