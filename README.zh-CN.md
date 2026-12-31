# iap-local-price

让官网的每位访客看到内购在**自己国家**的价格。

[English](README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![同一个标签：美国 US$4.99，加拿大 CA$6.99，中国 ¥18，日本 JP¥800，英国 £4.99，印度 ₹499](docs/countries.zh-CN.png)

你的 app 在美国卖 $4.99，在日本卖 ¥800，在印度卖 ₹499，官网却对所有人都写 $4.99。这个小工具分两部分解决它：

1. **一条命令**：通过 App Store Connect API 读出内购和订阅在所有地区的价格，写进一个 JSON 文件。
2. **一个网页元素** `<iap-price>`：配一个很小的接口，从 CDN 本来就会带上的请求头里读出访客的国家。

也可以让 AI 助手替你导出，工具自带 [MCP server](#让-ai-助手来做mcp)。

不用第三方 IP 查询服务，放到网站上的只有很少的代码。命令只发 `GET` 请求，API key 只留在你的电脑上，网站只需要那个 JSON 文件。

## 1. 导出价格

需要 Node 20 以上，以及一个 [App Store Connect API key](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)（团队 key；按苹果文档，管理内购的角色最低是 App Manager）。把 `.p8` 文件放在 `~/.appstoreconnect/private_keys/`，不要放进仓库。

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# 先看看 app 有哪些商品。--app 是 App Store 链接里的那串数字。
npx github:mammut001/iap-local-price --app 1234567890

# 导出需要的商品，“=” 前面的名字自己起。
npx github:mammut001/iap-local-price --app 1234567890 \
  --product yearly=com.example.pro.yearly \
  --product lifetime=com.example.pro.lifetime \
  --out src/prices.json
```

改价之后再跑一次就行，它会列出哪些地区变了。加 `--dry-run` 只看变化，不写文件。

### 让 AI 助手来做（MCP）

`iap-local-price mcp` 会在你的电脑上启动一个 [MCP](https://modelcontextprotocol.io) server，用的是同一套代码。在 Claude Code 里：

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

在 Claude Desktop、Cursor 等其他 app 里，把这段加进 MCP 设置：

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

然后直接说你要什么，比如“把我的 app 终身版价格导出到 src/prices.json”，或者“年付在日本和巴西卖多少钱？”

| 工具 | |
| --- | --- |
| `list_apps` | 列出你的 app 和它们的 Apple ID。 |
| `list_products` | 列出一个 app 的内购和订阅。 |
| `get_prices` | 读一个商品的价格，可以是所有国家，也可以只读指定的几个。 |
| `export_prices` | 写出 JSON 文件，并报告哪些价格变了。可以先试跑，不写文件。 |

所有工具都改不了 App Store Connect 里的任何东西。`export_prices` 只写一个 `.json` 文件，如果那个位置已有别的文件，它会拒绝覆盖。AI 助手只能看到它查询的价格和名称，看不到你的 key。

## 2. 显示在官网上

```sh
npm install github:mammut001/iap-local-price
```

加一个 `/api/price` 接口。以 Next.js 为例，写在 `app/api/price/route.ts`：

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

然后在页面里使用，标签里先写上美国价格：

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro 一次买断 <iap-price product="lifetime">US$4.99</iap-price>（<iap-price>美国</iap-price>）</p>
```

日本访客会看到“Pro 一次买断 JP¥800（日本）”。搜索引擎、没开 JavaScript 的访客，以及识别不出国家的访客，看到的是默认的美国价格。页面本身仍然是静态的，可以照常缓存。

- `product`：导出时起的名字。不写就显示国家名。
- `src`：接口地址，默认 `/api/price`。

价格和国家名会跟随页面语言，取自最近的 `lang` 属性。React 和 TypeScript 的写法见[英文说明](README.md#2-show-them-on-your-website)。

### 国家从哪里来

- **Vercel**：直接可用。
- **Cloudflare**：直接可用，需要开着 IP geolocation。
- **CloudFront**：把 `CloudFront-Viewer-Country` 加到转发给源站的请求头里。
- **其他平台**：传一个 `country` 函数，返回两位国家代码，例如 Netlify：

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

GitHub Pages 这类纯静态托管拿不到访客的国家，需要另外配一个函数。

## 需要知道的

- App Store 按 Apple 账户所在的国家收费，不看 IP。出国旅行或用 VPN 的人看到的价格可能不同，建议在页面上注明“以 App Store 为准”。
- 不包含推介促销优惠、优惠代码和赢回优惠，也不包含付费 app 本身的价格。
- 如果某个国家缺少其中一个商品的价格，那里的访客会看到全部商品的默认价格，不会出现两种货币混在一起。
- 只导出你点名的商品，还没上线的不会泄露到官网。

## 试一下

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

在示例页选国家和语言，就能看到那里的访客看到的价格：

![示例页，访客所在国家选了日本](docs/visitor.zh-CN.png)

示例用的是 [LifeMint](https://cv.paytonpei.top/lifemint) 的价格，这个工具最初就是为它写的。

MIT 许可证。与 Apple 无关联。
