# Feed proxy (Cloudflare Worker)

Needs a free Cloudflare account. From this folder:

```
npx wrangler login
npx wrangler deploy
```

Wrangler prints the address, like `https://air-traffic-feed.<your-name>.workers.dev`. Put it in
`../config.js` as `proxy`. Set `ALLOWED_ORIGINS` in `wrangler.toml` to your site's origin (the
site address without a path, like `https://nopeburger.github.io`); other pages get a 403.

The free plan allows 100,000 requests a day. At one request every 4 seconds, one open tab uses
about 900 an hour, so that is roughly 110 viewer-hours a day. Raise `pollMs` in `config.js` or move to
a paid plan for more.

Please be kind to the networks behind it: adsb.fi asks for about one request a second, for
personal, non-commercial use. The cache keeps nearby viewers on one request.
