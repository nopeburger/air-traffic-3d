/**
 * Live aircraft for the public site, from a public ADS-B network instead of a receiver.
 *
 * The 3D map reads two "endpoints" (status and device). Here they are feed:// addresses that this
 * file answers itself: it asks the feed proxy (see worker/) for the aircraft around the chosen
 * place and returns them in the shape the map already understands. Everything else passes through.
 *
 * Place: #lat,lon[,radius] in the address, else the saved choice, else Los Angeles.
 * The coordinates sent to the proxy are rounded to 0.1 degree (about 11 km), so it never
 * learns an exact position.
 */
(function () {
    'use strict';
    const CONFIG = Object.assign({ proxy: '', pollMs: 4000 }, window.AIR_TRAFFIC_CONFIG);
    const KEY = 'airtraffic.place', UNITS = 'airtraffic.units';
    const DEFAULT_PLACE = { lat: 33.9425, lon: -118.4081, r: 100, name: 'Los Angeles (KLAX)' };
    const storage = {
        get(k) { try { return localStorage.getItem(k); } catch (_e) { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (_e) { /* blocked: lasts until the page closes */ } },
    };
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

    function readPlace() {
        const h = /^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+))?/.exec(window.location.hash);
        if (h) return clean({ lat: +h[1], lon: +h[2], r: h[3] ? +h[3] : 100, name: 'Shared place' });
        try { return clean(JSON.parse(storage.get(KEY))) || DEFAULT_PLACE; } catch (_e) { return DEFAULT_PLACE; }
    }
    function clean(p) {
        if (!p || num(p.lat) === null || num(p.lon) === null || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return null;
        return { lat: p.lat, lon: p.lon, r: Math.min(250, Math.max(10, Math.round(+p.r || 100))), name: String(p.name || '').slice(0, 60) };
    }
    const place = readPlace();
    const metric = () => (storage.get(UNITS) || (/^en-US$/i.test(navigator.language) ? 'imperial' : 'metric')) === 'metric';

    let cache = null, cacheAt = 0, inflight = null, failedAt = 0;
    const round = (x) => Math.round(x * 10) / 10;

    function shape(a) {
        return {
            hex: a.hex, flight: a.flight || '', squawk: a.squawk || '',
            altitude: a.alt_baro === 'ground' ? 0 : num(a.alt_baro), speed: num(a.gs), track: num(a.track),
            vert_rate: num(a.baro_rate !== undefined ? a.baro_rate : a.geom_rate),
            lat: num(a.lat), lon: num(a.lon), messages: num(a.messages) || 0, seen: num(a.seen) || 0,
            // Identity the feed already carries, so no lookup service is needed for it.
            reg: String(a.r || '').toUpperCase(), type: String(a.t || '').toUpperCase(),
            desc: String(a.desc || '').toUpperCase(), ownOp: String(a.ownOp || ''), category: a.category || '',
        };
    }

    async function load() {
        const url = `${CONFIG.proxy.replace(/\/$/, '')}/v2/point/${round(place.lat)}/${round(place.lon)}/${place.r}`;
        try {
            const res = await window.fetch.__real(url);
            if (!res.ok) throw new Error(`feed ${res.status}`);
            const data = await res.json();
            cache = (data.ac || []).filter((a) => a && /^[0-9a-f]{6}$/i.test(a.hex || '')).map(shape);
            cacheAt = Date.now(); failedAt = 0;
        } catch (_e) { failedAt = Date.now(); }
        inflight = null;
        return reply();
    }
    function reply() {
        const ok = !failedAt && cache;
        return { running: !!ok, metric: metric(), aircraft_count: (cache || []).length, aircraft: cache || [],
            last_error: ok ? null : (CONFIG.proxy ? 'FEED UNAVAILABLE - RETRYING' : 'NO FEED CONFIGURED') };
    }
    function status() {
        const now = Date.now();
        if (inflight) return inflight;
        if (cache && (document.hidden || now - cacheAt < CONFIG.pollMs)) return Promise.resolve(reply());
        if (failedAt && now - failedAt < 8000) return Promise.resolve(reply());
        return (inflight = load());
    }

    const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url === 'feed://status') return status().then(json);
        // No receiver here: the map centers on the aircraft and draws no receiver marker or rings.
        if (url === 'feed://device') return Promise.resolve(json({ latitude: 0, longitude: 0 }));
        return realFetch(input, init);
    };
    window.fetch.__real = realFetch;

    window.AdsbMap3d = Object.assign(window.AdsbMap3d || {}, { guest: true, endpoints: { status: 'feed://status', device: 'feed://device' } });
    window.AirTraffic = { place, metric, save(p, reload) { const c = clean(p); if (!c) return false; storage.set(KEY, JSON.stringify(c)); window.history.replaceState(null, "", window.location.pathname + window.location.search); if (reload !== false) window.location.reload(); return true; },
        setUnits(m) { storage.set(UNITS, m ? 'metric' : 'imperial'); }, DEFAULT_PLACE };
})();
