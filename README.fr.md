# iap-local-price

Affichez à chaque visiteur de votre site le prix de votre achat intégré dans **son** pays.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · **Français** · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![La même balise dans six pays : États-Unis, Canada, Chine, Japon, Royaume-Uni et Inde, chacun avec son prix](docs/countries.fr.png)

Votre app coûte 4,99 $ aux États-Unis, 800 yens au Japon et 499 roupies en Inde, mais votre site affiche 4,99 $ à tout le monde. Ce paquet règle le problème en deux parties :

1. **Une commande** qui lit les prix de vos achats intégrés et abonnements dans toutes les boutiques avec l'API App Store Connect et les écrit dans un fichier JSON.
2. **Un élément HTML**, `<iap-price>`, accompagné d'une petite route qui trouve le pays du visiteur dans l'en-tête que votre CDN envoie déjà.

Un assistant IA peut aussi faire l'export pour vous, grâce au [serveur MCP](#confier-la-tâche-à-un-assistant-ia-mcp) intégré.

Aucun service tiers de recherche d'IP n'intervient, et seules quelques lignes de code arrivent sur votre site. La commande n'envoie que des requêtes `GET` et votre clé API reste sur votre ordinateur : le site n'a besoin que du fichier JSON.

## 1. Exporter les prix

Il vous faut Node 20 ou plus récent et une [clé API App Store Connect](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (une clé d'équipe ; selon Apple, App Manager est le rôle minimal pour les achats intégrés). Placez le fichier `.p8` dans `~/.appstoreconnect/private_keys/`, pas dans votre dépôt.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# Affiche les produits de l'app. --app est le nombre dans votre lien App Store.
npx github:mammut001/iap-local-price --app 1234567890

# Exporte ceux que vous voulez. Le nom avant "=" est à vous de choisir.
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

Relancez la commande après chaque changement de prix. Elle indique ce qui a changé ; avec `--dry-run`, elle n'écrit rien.

### Confier la tâche à un assistant IA (MCP)

`iap-local-price mcp` lance le même code comme serveur [MCP](https://modelcontextprotocol.io) sur votre ordinateur. Dans Claude Code :

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

Dans d'autres apps, comme Claude Desktop ou Cursor, ajoutez ceci aux réglages MCP :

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

Demandez ensuite ce que vous voulez, par exemple « Exporte le prix de la version à vie de mon app dans src/prices.json » ou « Combien coûte la formule annuelle au Japon et au Brésil ? »

| Outil | |
| --- | --- |
| `list_apps` | Vos apps et leurs identifiants Apple. |
| `list_products` | Les achats intégrés et abonnements d'une app. |
| `get_prices` | Le prix d'un produit, dans tous les pays ou seulement dans ceux que vous nommez. |
| `export_prices` | Écrit le fichier JSON et indique ce qui a changé. Un essai sans écriture est possible. |

Aucun outil ne peut modifier quoi que ce soit dans App Store Connect. `export_prices` écrit un seul fichier `.json` et refuse de remplacer un fichier qui n'est pas un export précédent. L'assistant voit les prix et les noms qu'il demande, jamais votre clé.

## 2. Les afficher sur votre site

```sh
npm install github:mammut001/iap-local-price
```

Ajoutez une route à l'adresse `/api/price`. Avec Next.js, dans `app/api/price/route.ts` :

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Utilisez ensuite l'élément, avec votre prix américain à l'intérieur :

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro coûte <iap-price product="lifetime">4,99 $US</iap-price> en une fois (<iap-price>États-Unis</iap-price>).</p>
```

Un visiteur au Japon voit « Pro coûte 800 JPY en une fois (Japon). » Les moteurs de recherche, les visiteurs sans JavaScript et ceux dont le pays est inconnu voient ce que vous avez écrit dans l'élément. Vos pages restent statiques et peuvent être mises en cache.

- `product` : le nom choisi à l'export. Sans lui, c'est le nom du pays qui s'affiche.
- `src` : l'adresse de la route. Par défaut, `/api/price`.

Les prix et les noms de pays suivent la langue de la page, d'après l'attribut `lang` le plus proche. Pour React et TypeScript, voir le [guide en anglais](README.md#2-show-them-on-your-website).

### D'où vient le pays

- **Vercel** : fonctionne tel quel.
- **Cloudflare** : fonctionne tel quel, si la géolocalisation IP est activée.
- **CloudFront** : ajoutez `CloudFront-Viewer-Country` aux en-têtes envoyés à votre origine.
- **Autres** : passez une fonction `country` qui renvoie un code à deux lettres, par exemple sur Netlify :

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

Un hébergement purement statique comme GitHub Pages ne peut pas indiquer le pays du visiteur : il vous faudra une fonction quelque part.

## Bon à savoir

- L'App Store facture selon le pays du compte Apple, pas selon l'adresse IP. En voyage ou avec un VPN, le prix affiché peut différer : précisez que le prix de l'App Store fait foi.
- Les offres de lancement, les codes promotionnels et les offres de reconquête ne sont pas inclus, ni le prix d'une app payante.
- S'il manque dans un pays le prix d'un de vos produits, les visiteurs y voient les prix par défaut pour tous les produits. Une page ne mélange donc jamais les devises.
- Seuls les produits que vous nommez sont exportés : ceux qui ne sont pas encore sortis n'arrivent pas sur votre site.

## Essayer

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Sur la page de démonstration, choisissez un pays et une langue pour voir ce que voit un visiteur de ce pays :

![La page de démonstration, avec le Japon comme pays du visiteur](docs/visitor.fr.png)

La démonstration utilise les prix de [LifeMint](https://cv.paytonpei.top/lifemint), l'app pour laquelle cet outil a été créé.

Licence MIT. Sans lien avec Apple.
