# Air Traffic 3D

Live aircraft over a 3D terrain map, in the browser, from public ADS-B data. No receiver needed.
It is the 3D map from the [Meshpoint ADS-B plugin](https://github.com/KMX415/meshpoint-plugins)
running as a static site, with a place picker and a public feed in place of a local receiver.

- Pick a place (search, your location, or a preset) and a radius up to 250 nm.
- Aircraft models by type, airline marks, altitude-colored trails, list and detail panels.
- Map data (terrain, roads, place names) and aircraft lookups are **off until you turn them on**.

## How it works

Public ADS-B networks (adsb.fi, adsb.lol, OpenSky) do not send CORS headers, so a web page cannot
call them directly. `worker/` is a small Cloudflare Worker that asks them on the page's behalf,
adds the header, and caches answers for 3 seconds so many viewers of one area cost one upstream
request. It stores nothing. `assets/feed.js` turns its answer into the shape the map reads.

What leaves the browser: the place (rounded to about 11 km) to the Worker, which forwards it to
adsb.fi, or adsb.lol if that is down; and, if you turn them on, tile requests (AWS terrain,
OpenFreeMap) and aircraft lookups (adsbdb.com, planespotters.net).

## Run it locally

```
node dev.mjs          # http://localhost:8000, with the Worker mounted at /feed
node --test tests/*.test.mjs
```

## Publish

1. Deploy the Worker: see `worker/README.md`. Put its address in `config.js` (`proxy`).
2. Push this folder to a GitHub repository and turn on Pages (branch `main`, folder `/`).

## Updating the map

`py -3.13 build.py` copies the map files from the Meshpoint plugin sources (`../pi-deploy`) into
`assets/` and applies three small, exact-match edits (the build stops if one no longer matches).
The bundled libraries (three.js, vector-tile, pbf) and their licenses are described in
`assets/adsb_map3d_vendor.js`.

## Data and terms

Aircraft data: [adsb.fi](https://adsb.fi) open data (personal, non-commercial use; about one request a
second) and [adsb.lol](https://adsb.lol) (ODbL). Map tiles: OpenStreetMap contributors via
OpenFreeMap and OpenMapTiles; terrain from Mapzen Terrarium on AWS. Airline marks: Simple Icons (CC0).
Positions are not for navigation or safety use.

## License

AGPL-3.0-or-later, like the Meshpoint plugins this is taken from; see `LICENSE`. This repository is
the corresponding source for the site.
