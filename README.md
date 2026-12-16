# Badem

![Badem in İstanbul and Ankara](docs/badem.jpg)

Badem is a cat who loves wandering, playing and being loved. Explore İstanbul and Ankara with her, in
low-poly cities built from real map data, right in the browser.

Play at [badem.city](https://badem.city).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
```

The city data in `public/data/` is already built. To rebuild a city from OpenStreetMap and elevation data:

```bash
npm run build:map -- istanbul
```

## Layout

- `src/`: the game (three.js, Rapier physics, no framework)
- `cities/`: one config per city
- `pipeline/`: offline scripts that build the city data and models
- `public/`: built data, models, sounds and fonts
- `docs/DESIGN.md`: the design system

Contributing with an AI agent? Read [AGENTS.md](AGENTS.md) first.

## Licence

The code is under the [GNU AGPL v3](LICENSE). Map data, models, sounds and fonts keep their own
licences, listed below.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation produced
using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided
under COPERNICUS by the European Union and ESA; all rights reserved. Cat model by Vuena (CC0). Sounds from
Freesound (CC0), listed in `public/sounds/CREDITS.md`. Fraunces font (OFL).
