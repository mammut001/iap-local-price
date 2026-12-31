# iap-local-price

サイトを訪れた人それぞれに、アプリ内課金の**その国での**価格を表示します。

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![同じタグを 6 か国で表示した例。アメリカ、カナダ、中国、日本、イギリス、インドのそれぞれの価格が出ている](docs/countries.ja.png)

アプリの価格はアメリカで $4.99、日本で 800 円、インドで ₹499。それなのに、サイトでは全員に $4.99 と表示していませんか。このパッケージは、それを 2 つの部品で解決します。

1. **コマンド**：App Store Connect API から、アプリ内課金とサブスクリプションの全ストアの価格を読み取り、1 つの JSON ファイルに書き出します。
2. **HTML 要素** `<iap-price>`：小さなルートハンドラーと組み合わせ、CDN がもともと付けているヘッダーから訪問者の国を判定します。

書き出しは AI アシスタントに任せることもできます。[MCP サーバー](#ai-アシスタントに任せるmcp)を内蔵しています。

外部の IP 検索サービスは使わず、サイトに載るコードはごくわずかです。コマンドが送るのは `GET` リクエストだけで、API キーは手元のコンピューターから出ません。サイトに必要なのは JSON ファイルだけです。

## 1. 価格を書き出す

Node 20 以降と [App Store Connect API キー](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)が必要です（チームキー。Apple の資料では、アプリ内課金を扱える最小の役割は App Manager です）。`.p8` ファイルはリポジトリではなく `~/.appstoreconnect/private_keys/` に置いてください。

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# アプリの商品を一覧表示。--app は App Store のリンクに含まれる数字です。
npx github:mammut001/iap-local-price --app 1234567890

# 必要な商品を書き出し。「=」の前の名前は自由に決められます。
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

価格を変えたら、もう一度実行してください。変わった内容が表示されます。`--dry-run` を付けると、ファイルには書き込みません。

### AI アシスタントに任せる（MCP）

`iap-local-price mcp` は、同じコードを [MCP](https://modelcontextprotocol.io) サーバーとして手元のコンピューターで動かします。Claude Code の場合：

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

Claude Desktop や Cursor など、ほかのアプリでは MCP の設定に次を追加します。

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

あとは「買い切り版の価格を src/prices.json に書き出して」「年額プランは日本とブラジルでいくら？」のように頼むだけです。

| ツール | |
| --- | --- |
| `list_apps` | アプリとその Apple ID の一覧。 |
| `list_products` | アプリのアプリ内課金とサブスクリプションの一覧。 |
| `get_prices` | 1 つの商品の価格。全ての国、または指定した国だけ。 |
| `export_prices` | JSON ファイルを書き出し、変わった内容を報告。書き込まない試し実行もできます。 |

どのツールも App Store Connect の内容は変更できません。`export_prices` が書き込むのは `.json` ファイル 1 つだけで、以前に書き出したもの以外のファイルは上書きしません。アシスタントに見えるのは問い合わせた価格と名前だけで、キーは見えません。

## 2. サイトに表示する

```sh
npm install github:mammut001/iap-local-price
```

`/api/price` にルートを追加します。Next.js なら `app/api/price/route.ts` です。

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

次に、アメリカの価格を中に書いて要素を置きます。

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro は買い切り <iap-price product="lifetime">$4.99</iap-price>（<iap-price>アメリカ合衆国</iap-price>）</p>
```

日本からの訪問者には「Pro は買い切り ￥800（日本）」と表示されます。検索エンジン、JavaScript を使わない人、国が分からない人には、要素の中に書いた内容がそのまま表示されます。ページは静的なままで、キャッシュもできます。

- `product`：書き出すときに付けた名前。省くと国名を表示します。
- `src`：ルートのアドレス。既定値は `/api/price`。

価格と国名は、いちばん近い `lang` 属性に従ってページの言語で表示されます。React と TypeScript での書き方は[英語版](README.md#2-show-them-on-your-website)をご覧ください。

### 国の判定方法

- **Vercel**：そのまま使えます。
- **Cloudflare**：IP Geolocation が有効なら、そのまま使えます。
- **CloudFront**：オリジンに送るヘッダーに `CloudFront-Viewer-Country` を追加してください。
- **その他**：2 文字の国コードを返す関数 `country` を渡します。Netlify の例：

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

GitHub Pages のような静的ホスティングでは訪問者の国が分からないため、別に関数を用意する必要があります。

## 知っておきたいこと

- App Store の請求は IP アドレスではなく、Apple アカウントの国で決まります。旅行中の人や VPN を使う人には違う価格が見えることがあるので、「正確な価格は App Store でご確認ください」と添えておくと安心です。
- お試しオファー、オファーコード、再登録を促すオファーは含みません。有料アプリ自体の価格も対象外です。
- ある国で商品の 1 つに価格がない場合、その国では全商品が既定の価格になります。1 つのページに通貨が混ざることはありません。
- 書き出すのは指定した商品だけなので、公開前の商品がサイトに載ることはありません。

## 試してみる

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

デモページで国と言語を選ぶと、その国の訪問者に見える内容を確認できます。

![デモページ。訪問者の国に日本を選んだ状態](docs/visitor.ja.png)

デモには [LifeMint](https://cv.paytonpei.top/lifemint) の価格を使っています。このツールは、もともとこのアプリのために作りました。

MIT ライセンス。Apple とは関係ありません。
