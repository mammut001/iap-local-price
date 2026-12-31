# iap-local-price

Show each visitor of your website what your in-app purchase costs in **their** country.

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![The same tag showing $4.99 in the United States, CA$6.99 in Canada, CN¥18 in China, ¥800 in Japan, £4.99 in the United Kingdom and ₹499 in India](docs/countries.png)

Your app costs $4.99 in the US, ¥800 in Japan and ₹499 in India, but your website says $4.99 to everyone. This package fixes that in two parts:

1. **A command** that reads the prices of your in-app purchases and subscriptions in every storefront from the App Store Connect API and writes them to one JSON file.
2. **An HTML element**, `<iap-price>`, with a small route handler that picks the visitor's country from the header your CDN already sends.

An AI assistant can do the export for you too, through the built-in [MCP server](#let-an-ai-assistant-do-it-mcp).

No IP lookup service is involved, and nothing but a few lines of code reaches your website. The command only sends `GET` requests, and your API key stays on your computer: the website needs nothing but the JSON file.

## 1. Export the prices

You need Node 20 or later and an [App Store Connect API key](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (a team key; Apple lists App Manager as the lowest role for in-app purchases). Put the `.p8` file in `~/.appstoreconnect/private_keys/`, not in your repository.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# See which products the app has. --app is the number in your App Store link.
npx github:mammut001/iap-local-price --app 1234567890

# Export the ones you want. The name before "=" is up to you.
npx github:mammut001/iap-local-price --app 1234567890 \
  --product yearly=com.example.pro.yearly \
  --product lifetime=com.example.pro.lifetime \
  --out src/prices.json
```

```json
{
  "updated": "2026-12-31",
  "products": {
    "lifetime": {
      "JP": ["JPY", 800],
      "US": ["USD", 4.99]
    }
  }
}
```

Run it again after you change a price. It prints what changed, and `--dry-run` prints it without writing.

### Let an AI assistant do it (MCP)

`iap-local-price mcp` runs the same code as an [MCP](https://modelcontextprotocol.io) server on your computer. In Claude Code:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

In other apps, such as Claude Desktop or Cursor, add this to the MCP settings:

```json
{
  "mcpServers": {
    "iap-local-price": {
      "command": "npx",
      "args": ["-y", "github:mammut001/iap-local-price", "mcp"],
      "env": {
        "ASC_KEY_ID": "ABC123DEFG",
        "ASC_ISSUER_ID": "00000000-0000-0000-0000-000000000000"
      }
    }
  }
}
```

Then ask for what you want, such as “Export the lifetime price of my app to src/prices.json” or “What does the yearly plan cost in Japan and Brazil?”

| Tool | |
| --- | --- |
| `list_apps` | Your apps and their Apple IDs. |
| `list_products` | The in-app purchases and subscriptions of an app. |
| `get_prices` | The price of one product, in every country or the ones you name. |
| `export_prices` | Writes the JSON file and reports what changed. Has a dry run. |

No tool can change anything in App Store Connect. `export_prices` writes one `.json` file and refuses to replace a file that is not an earlier export. The assistant sees the prices and names it asks for, never your key.

## 2. Show them on your website

```sh
npm install github:mammut001/iap-local-price
```

Add a route at `/api/price`. This is Next.js, in `app/api/price/route.ts`:

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Then use the element, with your US price inside:

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro is <iap-price product="lifetime">$4.99</iap-price> once (<iap-price>United States</iap-price>).</p>
```

A visitor in Japan sees “Pro is ¥800 once (Japan).” Search engines, visitors without JavaScript and visitors in unknown countries see what you wrote inside the element. Your pages stay static and cacheable.

| Attribute | |
| --- | --- |
| `product` | The name you chose in the export. Leave it out to show the country's name. |
| `src` | The address of the route. Default: `/api/price`. |

Prices and country names are written in the language of the page, taken from the nearest `lang` attribute.

<details>
<summary>React and TypeScript</summary>

Import the element in a client component, and tell TypeScript about the tag:

```tsx
'use client';
import 'iap-local-price/element';
import type { HTMLAttributes } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'iap-price': HTMLAttributes<HTMLElement> & { product?: string; src?: string };
    }
  }
}

export default function Price() {
  return <iap-price product="lifetime">$4.99</iap-price>;
}
```

The price is drawn in a shadow root, so it does not cause hydration errors.

</details>

### Where the country comes from

| Host | |
| --- | --- |
| Vercel | Works as is (`x-vercel-ip-country`). |
| Cloudflare | Works as is (`cf-ipcountry`; IP geolocation must be on). |
| CloudFront | Add `CloudFront-Viewer-Country` to the headers sent to your origin. |
| Others | Pass `country`, a function that gets the handler's arguments and returns a two-letter code. |

```js
// Netlify Functions
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

A purely static host such as GitHub Pages cannot tell you the visitor's country, so it needs a function somewhere.

`createPriceHandler` also takes `fallback`, the country to use when the visitor's is unknown (default `US`). If you want the values without a route, call `pricesFor(data, { country, locale })`.

## Good to know

- The App Store charges by the country of the Apple account, not by IP address. Travellers and VPN users can see another price, so say that the App Store has the final price.
- Introductory offers, offer codes and win-back offers are not included, and neither is the price of a paid app.
- If a country lacks a price for one of your products, visitors there get the fallback prices for all of them, so a page never mixes currencies.
- Only the products you name are exported, so unreleased ones stay out of your website.

## Try it

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Pick a country and a language to see what a visitor from there gets:

![The demo page, with Japan chosen as the visitor’s country](docs/visitor.png)

The demo uses the prices of [LifeMint](https://cv.paytonpei.top/lifemint), the app this was first written for.

MIT license. Not affiliated with Apple.
