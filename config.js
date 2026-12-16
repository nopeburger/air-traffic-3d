// Where the aircraft feed proxy lives (see worker/README.md). No trailing slash needed.
window.AIR_TRAFFIC_CONFIG = {
    proxy: 'https://air-traffic-feed.nopeburger.workers.dev',
    pollMs: 4000,       // how often the map asks for new positions
};
