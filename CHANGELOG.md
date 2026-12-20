# Changelog

Alla viktiga ändringar i Meshanalys står här. Numren (nr) syftar på [IDEBANK.md](IDEBANK.md).

## Kommande version

### Tillagt

- Ignorera en nod, så att dess problem inte räknas (nr 7).
- Notis i Homeys tidslinje vid nya problem, som kan stängas av (nr 13).
- Filter i grafen på radio, zon och "bara problem" (nr 15).
- Sök efter nod (nr 16).
- Triggerkort "En tyst nod svarar igen" (nr 11).
- Egna gränsvärden på inställningssidan (nr 5).
- Sårbara punkter: hur många noder som går via varje nod (nr 9).
- Jämför två skanningar (nr 18).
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

- Varning för misslyckade sändningar (nr 2).
- Lista över noder utan enhet (nr 3).
- Noddetaljer när man väljer en nod (nr 4).
- Z-Wave-rutter och noder inom räckhåll, om du ger appen en API-nyckel med full systemåtkomst (nr 21). Kommandot som används är inte dokumenterat av Athom.

### Ändrat

- Varningen för misslyckade sändningar räknar det senaste dygnet, inte totalen sedan radion startade (nr 8).

### Kända begränsningar

- Utan API-nyckel visas inga Z-Wave-rutter. Appens egen behörighet räcker inte.
- Latensmätning är inte byggd.
- Bara testad på Homey Pro 2023. Kräver Homey 12 eller senare.
