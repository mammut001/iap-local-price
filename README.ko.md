# iap-local-price

웹사이트 방문자마다 앱 내 구입 가격을 **자기 나라** 기준으로 보여 줍니다.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md)

![같은 태그를 여섯 나라에서 본 모습. 미국, 캐나다, 중국, 일본, 영국, 인도의 가격이 각각 표시됨](docs/countries.ko.png)

앱 가격은 미국에서 $4.99, 일본에서 ¥800, 인도에서 ₹499인데 웹사이트에는 모두에게 $4.99라고 적혀 있나요? 이 패키지는 두 가지로 이 문제를 해결합니다.

1. **명령어**: App Store Connect API로 앱 내 구입과 구독의 모든 스토어 가격을 읽어 JSON 파일 하나에 저장합니다.
2. **HTML 요소** `<iap-price>`: 작은 라우트 핸들러와 함께, CDN이 이미 보내는 헤더에서 방문자의 나라를 알아냅니다.

내장된 [MCP 서버](#ai-어시스턴트에게-맡기기-mcp)로 AI 어시스턴트에게 내보내기를 맡길 수도 있습니다.

외부 IP 조회 서비스를 쓰지 않으며, 웹사이트에는 코드 몇 줄만 들어갑니다. 명령어는 `GET` 요청만 보내고 API 키는 내 컴퓨터에만 남습니다. 웹사이트에는 JSON 파일만 있으면 됩니다.

## 1. 가격 내보내기

Node 20 이상과 [App Store Connect API 키](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api)가 필요합니다(팀 키. Apple 문서에 따르면 앱 내 구입을 관리할 수 있는 최소 역할은 App Manager입니다). `.p8` 파일은 저장소가 아니라 `~/.appstoreconnect/private_keys/`에 두세요.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# 앱에 어떤 상품이 있는지 확인합니다. --app은 App Store 링크에 있는 숫자입니다.
npx github:mammut001/iap-local-price --app 1234567890

# 원하는 상품을 내보냅니다. "=" 앞의 이름은 자유롭게 정하세요.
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

가격을 바꾼 뒤에는 다시 실행하세요. 바뀐 내용이 표시되며, `--dry-run`을 붙이면 파일에 쓰지 않습니다.

### AI 어시스턴트에게 맡기기 (MCP)

`iap-local-price mcp`는 같은 코드를 내 컴퓨터에서 [MCP](https://modelcontextprotocol.io) 서버로 실행합니다. Claude Code에서는:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

Claude Desktop이나 Cursor 같은 다른 앱에서는 MCP 설정에 다음을 추가하세요.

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

그런 다음 “내 앱의 평생 이용권 가격을 src/prices.json으로 내보내 줘”나 “연간 구독이 일본과 브라질에서 얼마야?”처럼 말하면 됩니다.

| 도구 | |
| --- | --- |
| `list_apps` | 내 앱과 각 Apple ID. |
| `list_products` | 앱의 앱 내 구입과 구독 목록. |
| `get_prices` | 상품 하나의 가격. 모든 나라 또는 지정한 나라만. |
| `export_prices` | JSON 파일을 쓰고 바뀐 내용을 알려 줍니다. 쓰지 않고 미리 볼 수도 있습니다. |

어떤 도구도 App Store Connect의 내용을 바꿀 수 없습니다. `export_prices`는 `.json` 파일 하나만 쓰며, 이전에 내보낸 파일이 아니면 덮어쓰지 않습니다. 어시스턴트는 요청한 가격과 이름만 볼 수 있고 키는 볼 수 없습니다.

## 2. 웹사이트에 표시하기

```sh
npm install github:mammut001/iap-local-price
```

`/api/price` 라우트를 추가합니다. Next.js라면 `app/api/price/route.ts`에 작성합니다.

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

그런 다음 미국 가격을 안에 적어 요소를 넣습니다.

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro 한 번 구매 <iap-price product="lifetime">US$4.99</iap-price> (<iap-price>미국</iap-price>)</p>
```

일본 방문자에게는 “Pro 한 번 구매 JP¥800 (일본)”으로 보입니다. 검색 엔진, JavaScript를 쓰지 않는 방문자, 나라를 알 수 없는 방문자에게는 요소 안에 적은 내용이 그대로 보입니다. 페이지는 정적인 상태를 유지하며 캐시할 수 있습니다.

- `product`: 내보낼 때 정한 이름. 생략하면 나라 이름을 표시합니다.
- `src`: 라우트 주소. 기본값은 `/api/price`.

가격과 나라 이름은 가장 가까운 `lang` 속성에 따라 페이지 언어로 표시됩니다. React와 TypeScript 사용법은 [영어 안내](README.md#2-show-them-on-your-website)를 참고하세요.

### 나라를 알아내는 방법

- **Vercel**: 바로 작동합니다.
- **Cloudflare**: IP Geolocation이 켜져 있으면 바로 작동합니다.
- **CloudFront**: 오리진으로 보내는 헤더에 `CloudFront-Viewer-Country`를 추가하세요.
- **기타**: 두 글자 나라 코드를 돌려주는 `country` 함수를 넘기세요. Netlify 예시:

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

GitHub Pages 같은 순수 정적 호스팅은 방문자의 나라를 알 수 없으므로 별도의 함수가 필요합니다.

## 알아 두기

- App Store는 IP 주소가 아니라 Apple 계정의 나라를 기준으로 결제합니다. 여행 중이거나 VPN을 쓰면 다른 가격이 보일 수 있으니, 정확한 가격은 App Store에서 확인하라고 적어 두세요.
- 신규 가입 할인, 할인 코드, 재가입 할인은 포함되지 않으며, 유료 앱 자체의 가격도 제외됩니다.
- 어떤 나라에 상품 하나라도 가격이 없으면 그 나라에서는 모든 상품이 기본 가격으로 표시됩니다. 한 페이지에 통화가 섞이지 않습니다.
- 지정한 상품만 내보내므로 아직 출시하지 않은 상품은 웹사이트에 나타나지 않습니다.

## 직접 해 보기

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

데모 페이지에서 나라와 언어를 고르면 그 나라 방문자에게 보이는 모습을 확인할 수 있습니다.

![방문자의 나라로 일본을 고른 데모 페이지](docs/visitor.ko.png)

데모에는 [LifeMint](https://cv.paytonpei.top/lifemint)의 가격을 사용합니다. 이 도구는 원래 이 앱을 위해 만들었습니다.

MIT 라이선스. Apple과 관련이 없습니다.
