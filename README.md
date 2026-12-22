# Mesh Analyzer (Meshanalys)

A Homey Pro app that shows how your Zigbee, Z-Wave and Matter network is doing, and where its weak spots are.

![Illustration of a home with its devices linked in a mesh](assets/images/large.png)

## What it does

- **Map.** A graph of the nodes and their routes, with search, filters and a 24 hour time slider.
- **Problems.** Silent nodes, overloaded routers, routes that keep changing, failed sends and low batteries, each with a suggestion.
- **History.** Health over 7 days, changes between two scans, route stability and problems by time of day.
- **Batteries.** A list of battery levels, with a forecast of how long each battery lasts.
- **Homey integration.** A Mesh monitor device, a dashboard widget, Flow cards and timeline notifications.
- **Sharing a fault report.** Diagnostics where names and zones are replaced by letters.

The app scans every 15 minutes. It is available in English, Swedish, Dutch, German, Norwegian, Danish, French, Spanish and Italian.

## Requirements

- Homey Pro with Homey 12.1 or later.
- Optional: an API key, to read the real Z-Wave routes. See below.

## Install

Install the [test version from the Homey App Store](https://homey.app/a/io.github.marlark.mesh.analyzer/test/).

To install from source instead, you need Node.js and the [Homey CLI](https://apps.developer.homey.app/the-basics/getting-started).

```sh
npm install --global homey
git clone https://github.com/Marlark/homey-mesh-analyzer.git
cd homey-mesh-analyzer
npm install
homey login
homey app install
```

## Permissions and the API key

The app asks for `homey:manager:api`, which gives it access to the whole Homey Web API. It needs this to read the radio state, device and zone names and battery levels.

To show the real Z-Wave routes, you can create an API key with full system access in the Homey web app (Settings, API keys) and save it in the app. Such a key can change a lot on your Homey. The app uses it for three fixed commands: reading the routes, pinging a node (when you press the button, and once an hour for up to three nodes you choose, which is off by default), and asking Homey to rebuild the routes of one node, only after you press the button and confirm. Delete the key in the web app to revoke it.

## Development

```sh
npm test                     # tests
npm --prefix web-ui install  # once
npm run dev:ui               # settings page with example data
npm run build:ui             # build the page into settings/
npm run validate             # Homey validation at publish level
```

| Folder | Contents |
|---|---|
| `lib/` | Collectors for the radios, analysis and storage |
| `web-ui/` | Source of the settings page (React, Vite, Cytoscape.js) |
| `widgets/`, `drivers/` | Dashboard widget and Mesh monitor device |

See [CHANGELOG.md](CHANGELOG.md) (in Swedish) for changes.

## License

[MIT](LICENSE)
