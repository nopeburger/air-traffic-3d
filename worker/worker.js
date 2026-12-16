/**
 * Air Traffic feed proxy (Cloudflare Worker).
 *
 * Public ADS-B networks do not send CORS headers, so a web page cannot call them directly. This
 * Worker asks them on the page's behalf and adds the header. It keeps nothing: no logs of
 * positions, no cookies, no account. Answers are cached for a couple of seconds so many viewers
 * of the same area cost the upstream networks one request.
 *
 *   GET /v2/point/{lat}/{lon}/{radius_nm}  ->  { ac: [...], now, source }   (adsb.lol shape)
 *
 * Upstreams, in order: adsb.fi opendata (documented 1 request a second, no daily cap), then adsb.lol.
 */
const UPSTREAMS = [
    { name: 'adsb.fi', url: (la, lo, r) => `https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/${r}`, list: (d) => d.aircraft },
    { name: 'adsb.lol', url: (la, lo, r) => `https://api.adsb.lol/v2/point/${la}/${lo}/${r}`, list: (d) => d.ac },
];
const CACHE_SECONDS = 3;
const MAX_RADIUS_NM = 250;

function allowedOrigins(env) {
    return String(env.ALLOWED_ORIGINS || 'https://nopeburger.github.io,http://localhost:8000,http://127.0.0.1:8000')
        .split(',').map((s) => s.trim()).filter(Boolean);
}

function cors(origin, env, extra = {}) {
    const ok = allowedOrigins(env).includes(origin);
    return { ...(ok ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' }), ...extra };
}

function reply(status, body, origin, env, headers = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin, env), ...headers } });
}

// Round to 0.1 degree so nearby viewers share one cached answer and the exact spot is never needed.
const snap = (v) => (Math.round(v * 10) / 10).toFixed(1);

export async function handle(request, env = {}, cache = null, fetcher = fetch) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin, env, { 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400' }) });
    if (request.method !== 'GET') return reply(405, { error: 'GET only' }, origin, env);
    if (origin && !allowedOrigins(env).includes(origin)) return reply(403, { error: 'origin not allowed' }, origin, env);

    const m = /^\/v2\/point\/(-?\d{1,3}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)\/(\d{1,3})$/.exec(new URL(request.url).pathname);
    if (!m) return reply(404, { error: 'use /v2/point/{lat}/{lon}/{radius_nm}' }, origin, env);
    const lat = +m[1], lon = +m[2], radius = Math.min(MAX_RADIUS_NM, Math.max(1, +m[3]));
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply(400, { error: 'bad coordinates' }, origin, env);
    const la = snap(lat), lo = snap(lon);

    const key = new Request(`https://cache.invalid/v2/point/${la}/${lo}/${radius}`);
    if (cache) {
        const hit = await cache.match(key);
        if (hit) return new Response(hit.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin, env), 'X-Cache': 'HIT' } });
    }
    for (const upstream of UPSTREAMS) {
        try {
            const res = await fetcher(upstream.url(la, lo, radius), { headers: { Accept: 'application/json' } });
            if (!res.ok) continue;
            const ac = upstream.list(await res.json());
            if (!Array.isArray(ac)) continue;
            const body = JSON.stringify({ ac, now: Date.now(), source: upstream.name });
            if (cache) await cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${CACHE_SECONDS}` } }));
            return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin, env), 'X-Source': upstream.name } });
        } catch (_e) { /* try the next network */ }
    }
    return reply(502, { error: 'no aircraft feed answered' }, origin, env);
}

export default {
    fetch(request, env, ctx) {
        const cache = typeof caches !== 'undefined' ? caches.default : null;
        return handle(request, env, cache);
    },
};
