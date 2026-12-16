// Where the aircraft feed proxy lives (see worker/README.md). No trailing slash needed.
window.AIR_TRAFFIC_CONFIG = {
    proxy: '',          // e.g. 'https://air-traffic-feed.your-name.workers.dev'
    pollMs: 4000,       // how often the map asks for new positions
};
