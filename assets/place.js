/**
 * The place picker: a small panel floating over the map. Search by name (Open-Meteo geocoding), use
 * the browser's location (only if you press the button), or pick an airport. Choosing reloads the map.
 */
(function () {
    'use strict';
    const AT = window.AirTraffic;
    if (!AT) return;
    const PRESETS = [
        ['Los Angeles', 33.9425, -118.4081], ['San Francisco', 37.6188, -122.375], ['Seattle', 47.4502, -122.3088],
        ['Denver', 39.8561, -104.6737], ['Chicago', 41.9742, -87.9073], ['Atlanta', 33.6407, -84.4277],
        ['New York', 40.6413, -73.7781], ['London', 51.47, -0.4543], ['Frankfurt', 50.0379, 8.5622],
        ['Dubai', 25.2532, 55.3657], ['Singapore', 1.3644, 103.9915], ['Sydney', -33.9399, 151.1753],
    ];
    const el = (tag, attrs = {}, ...kids) => {
        const n = Object.assign(document.createElement(tag), attrs);
        for (const k of kids) n.append(k);
        return n;
    };

    const toggle = el('button', { type: 'button', className: 'at-place-toggle', title: 'Choose where to look' }, '◎ ', el('span', { textContent: AT.place.name || 'PLACE' }));
    const panel = el('div', { className: 'at-place-panel', hidden: true, role: 'dialog', ariaLabel: 'Choose a place' });
    const search = el('input', { type: 'search', placeholder: 'Search a city or airport', autocomplete: 'off', ariaLabel: 'Search a place' });
    const results = el('ul', { className: 'at-results' });
    const radius = el('select', { ariaLabel: 'Search radius' });
    for (const r of [25, 50, 100, 150, 250]) radius.append(el('option', { value: r, textContent: `${r} nm radius`, selected: r === AT.place.r }));
    const metric = el('input', { type: 'checkbox', checked: AT.metric() });
    const note = el('p', { className: 'at-note' });
    const here = el('button', { type: 'button', textContent: 'USE MY LOCATION' });
    const presets = el('div', { className: 'at-presets' });

    const choose = (lat, lon, name) => AT.save({ lat, lon, r: +radius.value, name });
    for (const [name, lat, lon] of PRESETS) presets.append(el('button', { type: 'button', textContent: name, onclick: () => choose(lat, lon, name) }));

    let timer = null, seq = 0;
    search.addEventListener('input', () => {
        clearTimeout(timer);
        const text = search.value.trim();
        if (text.length < 2) { results.replaceChildren(); return; }
        timer = setTimeout(async () => {
            const mine = ++seq;
            try {
                const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=6&language=en&format=json`);
                const found = (await res.json()).results || [];
                if (mine !== seq) return;
                results.replaceChildren(...found.map((f) => {
                    const label = [f.name, f.admin1, f.country_code].filter(Boolean).join(', ');
                    return el('li', {}, el('button', { type: 'button', textContent: label, onclick: () => choose(f.latitude, f.longitude, label) }));
                }));
                if (!found.length) results.replaceChildren(el('li', { className: 'at-none', textContent: 'No match' }));
            } catch (_e) { results.replaceChildren(el('li', { className: 'at-none', textContent: 'Search is unavailable' })); }
        }, 300);
    });
    here.addEventListener('click', () => {
        if (!navigator.geolocation) { note.textContent = 'This browser has no location service.'; return; }
        note.textContent = 'Asking your browser…';
        navigator.geolocation.getCurrentPosition(
            (p) => choose(p.coords.latitude, p.coords.longitude, 'Near me'),
            () => { note.textContent = 'Location was not shared. Search for a place instead.'; },
            { maximumAge: 600000, timeout: 15000 });
    });
    radius.addEventListener('change', () => AT.save({ ...AT.place, r: +radius.value }));
    metric.addEventListener('change', () => { AT.setUnits(metric.checked); });

    panel.append(
        el('h3', { textContent: 'WHERE TO LOOK' }), search, results, here, presets,
        el('label', { className: 'at-row' }, 'Radius ', radius),
        el('label', { className: 'at-row' }, metric, ' Metric units'),
        el('p', { className: 'at-note', textContent: 'The place you choose is rounded to about 11 km before it is sent to the aircraft feed. It is saved only in this browser.' }),
        note);
    toggle.addEventListener('click', () => { panel.hidden = !panel.hidden; if (!panel.hidden) search.focus(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; e.stopPropagation(); } }, true);
    document.body.append(toggle, panel);
})();
