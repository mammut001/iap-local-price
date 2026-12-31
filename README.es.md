# iap-local-price

Muestra a cada visitante de tu web lo que cuesta tu compra integrada en **su** país.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Español** · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![La misma etiqueta en seis países: Estados Unidos, Canadá, China, Japón, Reino Unido e India, cada uno con su precio](docs/countries.es.png)

Tu app cuesta 4,99 US$ en Estados Unidos, 800 yenes en Japón y 499 rupias en India, pero tu web dice 4,99 US$ a todo el mundo. Este paquete lo resuelve en dos partes:

1. **Un comando** que lee los precios de tus compras integradas y suscripciones en todas las tiendas con la API de App Store Connect y los guarda en un archivo JSON.
2. **Un elemento HTML**, `<iap-price>`, con una pequeña ruta que obtiene el país del visitante de la cabecera que tu CDN ya envía.

Un asistente de IA también puede exportar los precios por ti, con el [servidor MCP](#deja-que-lo-haga-un-asistente-de-ia-mcp) incluido.

No interviene ningún servicio externo de consulta de IP y a tu web solo llegan unas pocas líneas de código. El comando solo envía peticiones `GET` y tu clave de API se queda en tu ordenador: la web solo necesita el archivo JSON.

## 1. Exporta los precios

Necesitas Node 20 o posterior y una [clave de la API de App Store Connect](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (una clave de equipo; según Apple, App Manager es el rol mínimo para las compras integradas). Guarda el archivo `.p8` en `~/.appstoreconnect/private_keys/`, no en tu repositorio.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# Mira qué productos tiene la app. --app es el número del enlace del App Store.
npx github:mammut001/iap-local-price --app 1234567890

# Exporta los que quieras. El nombre antes de "=" lo eliges tú.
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

Vuelve a ejecutarlo cuando cambies un precio. Muestra qué ha cambiado y, con `--dry-run`, no escribe nada.

### Deja que lo haga un asistente de IA (MCP)

`iap-local-price mcp` ejecuta el mismo código como servidor [MCP](https://modelcontextprotocol.io) en tu ordenador. En Claude Code:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

En otras apps, como Claude Desktop o Cursor, añade esto a la configuración de MCP:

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

Después pide lo que necesites, por ejemplo: «Exporta el precio de la versión de por vida de mi app a src/prices.json» o «¿Cuánto cuesta el plan anual en Japón y Brasil?».

| Herramienta | |
| --- | --- |
| `list_apps` | Tus apps y sus Apple ID. |
| `list_products` | Las compras integradas y suscripciones de una app. |
| `get_prices` | El precio de un producto, en todos los países o solo en los que indiques. |
| `export_prices` | Escribe el archivo JSON e informa de lo que ha cambiado. Permite un simulacro. |

Ninguna herramienta puede cambiar nada en App Store Connect. `export_prices` escribe un solo archivo `.json` y se niega a reemplazar un archivo que no sea una exportación anterior. El asistente ve los precios y nombres que consulta, pero nunca tu clave.

## 2. Muéstralos en tu web

```sh
npm install github:mammut001/iap-local-price
```

Añade una ruta en `/api/price`. En Next.js, en `app/api/price/route.ts`:

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Después usa el elemento con tu precio de Estados Unidos dentro:

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro cuesta <iap-price product="lifetime">4,99 US$</iap-price> en un solo pago (<iap-price>Estados Unidos</iap-price>).</p>
```

Un visitante de Japón ve «Pro cuesta 800 JPY en un solo pago (Japón)». Los buscadores, los visitantes sin JavaScript y los de países desconocidos ven lo que escribiste dentro del elemento. Tus páginas siguen siendo estáticas y se pueden almacenar en caché.

- `product`: el nombre que elegiste al exportar. Si no lo pones, muestra el nombre del país.
- `src`: la dirección de la ruta. Por defecto, `/api/price`.

Los precios y los nombres de los países aparecen en el idioma de la página, según el atributo `lang` más cercano. Para React y TypeScript, consulta la [guía en inglés](README.md#2-show-them-on-your-website).

### De dónde sale el país

- **Vercel**: funciona sin configurar nada.
- **Cloudflare**: funciona sin más si la geolocalización por IP está activada.
- **CloudFront**: añade `CloudFront-Viewer-Country` a las cabeceras que se envían a tu origen.
- **Otros**: pasa una función `country` que devuelva un código de dos letras, por ejemplo en Netlify:

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

Un alojamiento puramente estático, como GitHub Pages, no puede decirte el país del visitante, así que necesitarás una función en algún sitio.

## Conviene saber

- El App Store cobra según el país de la cuenta de Apple, no según la IP. Quien viaja o usa una VPN puede ver otro precio, así que indica que el precio final es el del App Store.
- No se incluyen las ofertas de lanzamiento, los códigos de oferta ni las ofertas de recuperación, ni tampoco el precio de una app de pago.
- Si en un país falta el precio de alguno de tus productos, allí se muestran los precios por defecto de todos, para que una página nunca mezcle monedas.
- Solo se exportan los productos que indicas, así que los que aún no has publicado no llegan a tu web.

## Pruébalo

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Elige un país y un idioma en la página de demostración para ver lo que ve un visitante de allí:

![La página de demostración con Japón como país del visitante](docs/visitor.es.png)

La demostración usa los precios de [LifeMint](https://cv.paytonpei.top/lifemint), la app para la que se creó esta herramienta.

Licencia MIT. Sin relación con Apple.
