import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { handle } from '../worker/worker.js';

const ORIGIN = 'https://nopeburger.github.io';
const env = { ALLOWED_ORIGINS: ORIGIN };
const get = (path, origin = ORIGIN) => new Request(`https://feed.example${path}`, { headers: origin ? { Origin: origin } : {} });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const memoryCache = () => { const m = new Map(); return { match: async (k) => (m.has(k.url) ? new Response(m.get(k.url)) : undefined), put: async (k, r) => { m.set(k.url, await r.text()); } }; };

test('answers an allowed page with CORS and the aircraft list', async () => {
    const urls = [];
    const res = await handle(get('/v2/point/33.94/-118.41/100'), env, null, async (u) => { urls.push(u); return json({ aircraft: [{ hex: 'abc123' }] }); });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.deepEqual((await res.json()).ac, [{ hex: 'abc123' }]);
    assert.deepEqual(urls, ['https://opendata.adsb.fi/api/v2/lat/33.9/lon/-118.4/dist/100'], 'position is rounded to 0.1 degree');
});

test('refuses other origins, other methods and malformed paths', async () => {
    const never = async () => { throw new Error('upstream must not be called'); };
    assert.equal((await handle(get('/v2/point/1/2/3', 'https://evil.example'), env, null, never)).status, 403);
    assert.equal((await handle(new Request('https://feed.example/v2/point/1/2/3', { method: 'POST', headers: { Origin: ORIGIN } }), env, null, never)).status, 405);
    assert.equal((await handle(get('/v2/point/abc/2/3'), env, null, never)).status, 404);
    assert.equal((await handle(get('/v2/point/95/2/10'), env, null, never)).status, 400);
    assert.equal((await handle(get('/v2/point/1/200/10'), env, null, never)).status, 400);
});

test('caps the radius and answers the CORS preflight', async () => {
    const urls = [];
    await handle(get('/v2/point/10/10/999'), env, null, async (u) => { urls.push(u); return json({ aircraft: [] }); });
    assert.match(urls[0], /dist\/250$/);
    const pre = await handle(new Request('https://feed.example/v2/point/1/2/3', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
});

test('falls back to the second network, then reports when none answers', async () => {
    const urls = [];
    const res = await handle(get('/v2/point/10/10/50'), env, null, async (u) => { urls.push(u); return u.includes('adsb.fi') ? json({}, 503) : json({ ac: [{ hex: 'a1b2c3' }] }); });
    assert.equal((await res.json()).source, 'adsb.lol');
    assert.equal(urls.length, 2);
    const down = await handle(get('/v2/point/10/10/50'), env, null, async () => { throw new Error('offline'); });
    assert.equal(down.status, 502);
});

test('viewers of the same area share one upstream request', async () => {
    let calls = 0;
    const cache = memoryCache();
    const fetcher = async () => { calls++; return json({ aircraft: [{ hex: 'abc123' }] }); };
    await handle(get('/v2/point/33.91/-118.38/100'), env, cache, fetcher);
    const second = await handle(get('/v2/point/33.94/-118.41/100'), env, cache, fetcher);
    assert.equal(calls, 1);
    assert.equal(second.headers.get('X-Cache'), 'HIT');
});

test('the page turns feed records into the map\'s aircraft shape and sends only a rounded place', async () => {
    const requests = [];
    const real = async (u) => { requests.push(u); return json({ ac: [
        { hex: 'a55568', flight: 'N4427R ', alt_baro: 5425, gs: 96.2, track: 243.4, baro_rate: -64, lat: 38.84, lon: -123.09, r: 'n4427r', t: 'c172', category: 'A1', messages: 5, seen: 0.2 },
        { hex: 'nothex' }, { hex: 'abcdef', alt_baro: 'ground', lat: 1, lon: 2 }] }); };
    const window = { AIR_TRAFFIC_CONFIG: { proxy: 'https://feed.example/', pollMs: 4000 }, fetch: real, location: { hash: '#33.9425,-118.4081,50', pathname: '/', search: '' }, history: { replaceState() {} } };
    const context = vm.createContext({ window, document: { hidden: false }, navigator: { language: 'en-US' }, localStorage: { getItem: () => null, setItem() {} }, Response, URL, Date, JSON, Math, Number, String, Promise, console });
    vm.runInContext(fs.readFileSync(new URL('../assets/feed.js', import.meta.url), 'utf8'), context);
    const status = await (await window.fetch('feed://status')).json();
    assert.deepEqual(requests, ['https://feed.example/v2/point/33.9/-118.4/50']);
    assert.equal(status.running, true);
    assert.equal(status.metric, false);
    assert.equal(status.aircraft.length, 2, 'records without a valid hex are dropped');
    assert.deepEqual([status.aircraft[0].altitude, status.aircraft[0].speed, status.aircraft[0].vert_rate, status.aircraft[0].reg, status.aircraft[0].type], [5425, 96.2, -64, 'N4427R', 'C172']);
    assert.equal(status.aircraft[1].altitude, 0);
    const device = await (await window.fetch('feed://device')).json();
    assert.deepEqual(device, { latitude: 0, longitude: 0 }, 'no receiver position, so no receiver marker');
});

test('an unreachable feed is reported, not thrown', async () => {
    const window = { AIR_TRAFFIC_CONFIG: { proxy: 'https://feed.example', pollMs: 4000 }, fetch: async () => { throw new Error('offline'); }, location: { hash: '', pathname: '/', search: '' }, history: { replaceState() {} } };
    const context = vm.createContext({ window, document: { hidden: false }, navigator: { language: 'de' }, localStorage: { getItem: () => null, setItem() {} }, Response, URL, Date, JSON, Math, Number, String, Promise, console });
    vm.runInContext(fs.readFileSync(new URL('../assets/feed.js', import.meta.url), 'utf8'), context);
    const status = await (await window.fetch('feed://status')).json();
    assert.equal(status.running, false);
    assert.match(status.last_error, /FEED UNAVAILABLE/);
    assert.equal(status.metric, true);
});
