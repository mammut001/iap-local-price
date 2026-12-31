# iap-local-price

Zeige jedem Besucher deiner Website, was dein In-App-Kauf in **seinem** Land kostet.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Deutsch** · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![Dasselbe Tag in sechs Ländern: USA, Kanada, China, Japan, Vereinigtes Königreich und Indien, jeweils mit dem Preis des Landes](docs/countries.de.png)

Deine App kostet in den USA 4,99 $, in Japan 800 ¥ und in Indien 499 ₹, aber deine Website zeigt allen 4,99 $. Dieses Paket löst das in zwei Teilen:

1. **Ein Befehl**, der die Preise deiner In-App-Käufe und Abos in allen Storefronts über die App Store Connect API liest und in eine JSON-Datei schreibt.
2. **Ein HTML-Element**, `<iap-price>`, mit einem kleinen Route-Handler, der das Land des Besuchers aus dem Header liest, den dein CDN ohnehin mitschickt.

Den Export kann auch ein KI-Assistent für dich übernehmen, über den eingebauten [MCP-Server](#einen-ki-assistenten-machen-lassen-mcp).

Es ist kein IP-Dienst eines Drittanbieters beteiligt, und auf deine Website kommen nur wenige Zeilen Code. Der Befehl sendet ausschließlich `GET`-Anfragen, und dein API-Schlüssel bleibt auf deinem Computer: Die Website braucht nur die JSON-Datei.

## 1. Preise exportieren

Du brauchst Node 20 oder neuer und einen [App Store Connect API-Schlüssel](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (einen Team-Schlüssel; laut Apple ist App Manager die niedrigste Rolle für In-App-Käufe). Lege die `.p8`-Datei in `~/.appstoreconnect/private_keys/` ab, nicht in dein Repository.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# Zeigt, welche Produkte die App hat. --app ist die Zahl in deinem App-Store-Link.
npx github:mammut001/iap-local-price --app 1234567890

# Exportiert die gewünschten Produkte. Den Namen vor "=" wählst du selbst.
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

Führe den Befehl nach jeder Preisänderung erneut aus. Er zeigt, was sich geändert hat; mit `--dry-run` schreibt er nichts.

### Einen KI-Assistenten machen lassen (MCP)

`iap-local-price mcp` startet denselben Code als [MCP](https://modelcontextprotocol.io)-Server auf deinem Computer. In Claude Code:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

In anderen Apps wie Claude Desktop oder Cursor fügst du das zu den MCP-Einstellungen hinzu:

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

Dann sagst du einfach, was du willst, zum Beispiel „Exportiere den Preis der Lifetime-Version meiner App nach src/prices.json“ oder „Was kostet das Jahresabo in Japan und Brasilien?“

| Tool | |
| --- | --- |
| `list_apps` | Deine Apps und ihre Apple-IDs. |
| `list_products` | Die In-App-Käufe und Abos einer App. |
| `get_prices` | Der Preis eines Produkts, in allen Ländern oder nur in den genannten. |
| `export_prices` | Schreibt die JSON-Datei und meldet, was sich geändert hat. Auch als Probelauf. |

Kein Tool kann etwas in App Store Connect ändern. `export_prices` schreibt genau eine `.json`-Datei und weigert sich, eine Datei zu ersetzen, die kein früherer Export ist. Der Assistent sieht die abgefragten Preise und Namen, aber nie deinen Schlüssel.

## 2. Auf der Website anzeigen

```sh
npm install github:mammut001/iap-local-price
```

Lege eine Route unter `/api/price` an. Für Next.js in `app/api/price/route.ts`:

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Dann verwendest du das Element und schreibst deinen US-Preis hinein:

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro kostet einmalig <iap-price product="lifetime">4,99 $</iap-price> (<iap-price>Vereinigte Staaten</iap-price>).</p>
```

Ein Besucher in Japan sieht „Pro kostet einmalig 800 ¥ (Japan).“ Suchmaschinen, Besucher ohne JavaScript und Besucher aus unbekannten Ländern sehen, was du in das Element geschrieben hast. Deine Seiten bleiben statisch und cachebar.

- `product`: der Name, den du beim Export gewählt hast. Ohne ihn erscheint der Name des Landes.
- `src`: die Adresse der Route. Standard: `/api/price`.

Preise und Ländernamen erscheinen in der Sprache der Seite, die aus dem nächsten `lang`-Attribut stammt. Für React und TypeScript siehe die [englische Anleitung](README.md#2-show-them-on-your-website).

### Woher das Land kommt

- **Vercel**: funktioniert sofort.
- **Cloudflare**: funktioniert sofort, wenn IP Geolocation eingeschaltet ist.
- **CloudFront**: Füge `CloudFront-Viewer-Country` zu den Headern hinzu, die an deinen Origin gehen.
- **Andere**: Übergib eine Funktion `country`, die einen zweistelligen Ländercode zurückgibt, zum Beispiel bei Netlify:

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

Ein rein statischer Hoster wie GitHub Pages kann das Land des Besuchers nicht mitteilen, dort brauchst du zusätzlich irgendwo eine Funktion.

## Gut zu wissen

- Der App Store rechnet nach dem Land des Apple-Accounts ab, nicht nach der IP-Adresse. Auf Reisen oder mit VPN kann ein anderer Preis erscheinen. Weise deshalb darauf hin, dass der Preis im App Store gilt.
- Einführungsangebote, Angebotscodes und Rückgewinnungsangebote sind nicht enthalten, ebenso wenig der Preis einer kostenpflichtigen App.
- Fehlt in einem Land der Preis für eines deiner Produkte, sehen Besucher dort für alle Produkte die Standardpreise. So mischt eine Seite nie zwei Währungen.
- Exportiert werden nur die Produkte, die du nennst. Unveröffentlichte landen nicht auf deiner Website.

## Ausprobieren

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Wähle auf der Demoseite Land und Sprache, um zu sehen, was ein Besucher von dort sieht:

![Die Demoseite mit Japan als Land des Besuchers](docs/visitor.de.png)

Die Demo verwendet die Preise von [LifeMint](https://cv.paytonpei.top/lifemint), der App, für die das Werkzeug ursprünglich entstanden ist.

MIT-Lizenz. Keine Verbindung zu Apple.
