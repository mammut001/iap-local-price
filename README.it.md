# iap-local-price

Mostra a ogni visitatore del tuo sito quanto costa il tuo acquisto in-app nel **suo** paese.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · **Italiano** · [Tiếng Việt](README.vi.md)

![Lo stesso tag in sei paesi: Stati Uniti, Canada, Cina, Giappone, Regno Unito e India, ciascuno con il proprio prezzo](docs/countries.it.png)

La tua app costa 4,99 USD negli Stati Uniti, 800 yen in Giappone e 499 rupie in India, ma il tuo sito mostra 4,99 USD a tutti. Questo pacchetto risolve il problema in due parti:

1. **Un comando** che legge i prezzi di acquisti in-app e abbonamenti in tutti gli store tramite l'API di App Store Connect e li scrive in un file JSON.
2. **Un elemento HTML**, `<iap-price>`, con una piccola route che ricava il paese del visitatore dall'header che la tua CDN invia già.

Anche un assistente IA può esportare i prezzi per te, con il [server MCP](#fallo-fare-a-un-assistente-ia-mcp) incluso.

Non serve alcun servizio esterno di ricerca IP e sul tuo sito arrivano solo poche righe di codice. Il comando invia solo richieste `GET` e la chiave API resta sul tuo computer: al sito basta il file JSON.

## 1. Esporta i prezzi

Ti servono Node 20 o successivo e una [chiave API di App Store Connect](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (una chiave del team; secondo Apple, App Manager è il ruolo minimo per gli acquisti in-app). Metti il file `.p8` in `~/.appstoreconnect/private_keys/`, non nel repository.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# Mostra i prodotti dell'app. --app è il numero nel link dell'App Store.
npx github:mammut001/iap-local-price --app 1234567890

# Esporta quelli che vuoi. Il nome prima di "=" lo scegli tu.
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

Eseguilo di nuovo dopo ogni cambio di prezzo. Mostra che cosa è cambiato e, con `--dry-run`, non scrive nulla.

### Fallo fare a un assistente IA (MCP)

`iap-local-price mcp` esegue lo stesso codice come server [MCP](https://modelcontextprotocol.io) sul tuo computer. In Claude Code:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

In altre app, come Claude Desktop o Cursor, aggiungi questo alle impostazioni MCP:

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

Poi chiedi quello che ti serve, per esempio: «Esporta il prezzo della versione a vita della mia app in src/prices.json» oppure «Quanto costa il piano annuale in Giappone e in Brasile?».

| Strumento | |
| --- | --- |
| `list_apps` | Le tue app e i loro Apple ID. |
| `list_products` | Gli acquisti in-app e gli abbonamenti di un'app. |
| `get_prices` | Il prezzo di un prodotto, in tutti i paesi o solo in quelli indicati. |
| `export_prices` | Scrive il file JSON e segnala che cosa è cambiato. Prevede anche una prova senza scrittura. |

Nessuno strumento può modificare qualcosa in App Store Connect. `export_prices` scrive un solo file `.json` e si rifiuta di sostituire un file che non sia un'esportazione precedente. L'assistente vede i prezzi e i nomi che richiede, mai la tua chiave.

## 2. Mostrali sul sito

```sh
npm install github:mammut001/iap-local-price
```

Aggiungi una route in `/api/price`. Con Next.js, in `app/api/price/route.ts`:

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Poi usa l'elemento, con il prezzo statunitense all'interno:

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro costa <iap-price product="lifetime">4,99 USD</iap-price> una volta sola (<iap-price>Stati Uniti</iap-price>).</p>
```

Un visitatore in Giappone vede «Pro costa 800 JPY una volta sola (Giappone)». I motori di ricerca, chi non ha JavaScript e chi arriva da un paese sconosciuto vedono quello che hai scritto nell'elemento. Le pagine restano statiche e memorizzabili in cache.

- `product`: il nome scelto durante l'esportazione. Se manca, viene mostrato il nome del paese.
- `src`: l'indirizzo della route. Predefinito: `/api/price`.

Prezzi e nomi dei paesi seguono la lingua della pagina, presa dall'attributo `lang` più vicino. Per React e TypeScript, vedi la [guida in inglese](README.md#2-show-them-on-your-website).

### Da dove arriva il paese

- **Vercel**: funziona subito.
- **Cloudflare**: funziona subito, se la geolocalizzazione IP è attiva.
- **CloudFront**: aggiungi `CloudFront-Viewer-Country` agli header inviati all'origine.
- **Altri**: passa una funzione `country` che restituisca un codice di due lettere, per esempio su Netlify:

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

Un hosting puramente statico come GitHub Pages non può comunicarti il paese del visitatore: ti servirà una funzione da qualche parte.

## Buono a sapersi

- L'App Store addebita in base al paese dell'account Apple, non all'indirizzo IP. Chi viaggia o usa una VPN può vedere un altro prezzo, quindi specifica che fa fede l'App Store.
- Non sono incluse le offerte di lancio, i codici offerta e le offerte di riconquista, né il prezzo di un'app a pagamento.
- Se in un paese manca il prezzo di uno dei prodotti, lì vengono mostrati i prezzi predefiniti di tutti, così una pagina non mescola mai le valute.
- Vengono esportati solo i prodotti che indichi: quelli non ancora pubblicati non finiscono sul sito.

## Provalo

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Nella pagina demo scegli un paese e una lingua per vedere che cosa vede un visitatore di quel paese:

![La pagina demo con il Giappone come paese del visitatore](docs/visitor.it.png)

La demo usa i prezzi di [LifeMint](https://cv.paytonpei.top/lifemint), l'app per cui è nato questo strumento.

Licenza MIT. Nessuna affiliazione con Apple.
