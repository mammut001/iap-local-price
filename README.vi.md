# iap-local-price

Cho mỗi người ghé trang web của bạn thấy giá gói mua trong ứng dụng tại **chính quốc gia của họ**.

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · **Tiếng Việt**

![Cùng một thẻ ở sáu quốc gia: Hoa Kỳ, Canada, Trung Quốc, Nhật Bản, Vương quốc Anh và Ấn Độ, mỗi nơi hiện giá riêng](docs/countries.vi.png)

Ứng dụng của bạn có giá 4,99 US$ ở Hoa Kỳ, 800 ¥ ở Nhật Bản và 499 ₹ ở Ấn Độ, nhưng trang web lại ghi 4,99 US$ cho tất cả mọi người. Gói này giải quyết việc đó bằng hai phần:

1. **Một câu lệnh** đọc giá các gói mua trong ứng dụng và gói đăng ký ở mọi cửa hàng qua App Store Connect API, rồi ghi vào một tệp JSON.
2. **Một phần tử HTML**, `<iap-price>`, đi kèm một route nhỏ lấy quốc gia của khách từ header mà CDN của bạn vốn đã gửi.

Trợ lý AI cũng có thể xuất giá giúp bạn, nhờ [máy chủ MCP](#để-trợ-lý-ai-làm-giúp-mcp) có sẵn.

Công cụ không dùng dịch vụ tra cứu IP nào của bên thứ ba, và chỉ vài dòng mã được đưa lên trang web. Câu lệnh chỉ gửi yêu cầu `GET`, còn khóa API luôn nằm trên máy của bạn: trang web chỉ cần tệp JSON.

## 1. Xuất giá

Bạn cần Node 20 trở lên và một [khóa App Store Connect API](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api) (khóa của nhóm; theo Apple, App Manager là vai trò thấp nhất quản lý được gói mua trong ứng dụng). Đặt tệp `.p8` trong `~/.appstoreconnect/private_keys/`, đừng đặt trong kho mã.

```sh
export ASC_KEY_ID=ABC123DEFG
export ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000

# Xem ứng dụng có những sản phẩm nào. --app là dãy số trong liên kết App Store.
npx github:mammut001/iap-local-price --app 1234567890

# Xuất những sản phẩm bạn cần. Tên đứng trước "=" do bạn tự đặt.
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

Hãy chạy lại sau mỗi lần đổi giá. Câu lệnh sẽ cho biết những gì đã thay đổi; thêm `--dry-run` thì không ghi tệp.

### Để trợ lý AI làm giúp (MCP)

`iap-local-price mcp` chạy cùng bộ mã đó dưới dạng máy chủ [MCP](https://modelcontextprotocol.io) trên máy của bạn. Trong Claude Code:

```sh
claude mcp add iap-local-price \
  --env ASC_KEY_ID=ABC123DEFG --env ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
  -- npx -y github:mammut001/iap-local-price mcp
```

Trong các ứng dụng khác như Claude Desktop hay Cursor, hãy thêm đoạn này vào phần cài đặt MCP:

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

Sau đó cứ nói điều bạn cần, chẳng hạn “Xuất giá gói trọn đời của ứng dụng ra src/prices.json” hoặc “Gói năm ở Nhật Bản và Brazil giá bao nhiêu?”

| Công cụ | |
| --- | --- |
| `list_apps` | Các ứng dụng của bạn và Apple ID của chúng. |
| `list_products` | Các gói mua trong ứng dụng và gói đăng ký của một ứng dụng. |
| `get_prices` | Giá của một sản phẩm, ở mọi quốc gia hoặc chỉ những nơi bạn chỉ định. |
| `export_prices` | Ghi tệp JSON và báo những gì đã thay đổi. Có thể chạy thử mà không ghi. |

Không công cụ nào thay đổi được gì trong App Store Connect. `export_prices` chỉ ghi một tệp `.json` và từ chối ghi đè lên tệp không phải do nó xuất ra trước đó. Trợ lý thấy giá và tên mà nó hỏi, nhưng không bao giờ thấy khóa của bạn.

## 2. Hiển thị trên trang web

```sh
npm install github:mammut001/iap-local-price
```

Thêm một route tại `/api/price`. Với Next.js, viết trong `app/api/price/route.ts`:

```ts
import { createPriceHandler } from 'iap-local-price';
import data from '@/prices.json';

export const GET = createPriceHandler(data);
```

Sau đó dùng phần tử này, với giá ở Hoa Kỳ đặt bên trong:

```html
<script type="module">
  import 'iap-local-price/element';
</script>

<p>Pro có giá <iap-price product="lifetime">4,99 US$</iap-price>, trả một lần (<iap-price>Hoa Kỳ</iap-price>).</p>
```

Khách ở Nhật Bản sẽ thấy “Pro có giá 800 ¥, trả một lần (Nhật Bản).” Công cụ tìm kiếm, người tắt JavaScript và người ở quốc gia không xác định được sẽ thấy nội dung bạn đã viết trong phần tử. Trang của bạn vẫn là trang tĩnh và vẫn lưu cache được.

- `product`: tên bạn đã đặt khi xuất. Nếu bỏ qua, phần tử sẽ hiện tên quốc gia.
- `src`: địa chỉ của route. Mặc định là `/api/price`.

Giá và tên quốc gia hiển thị theo ngôn ngữ của trang, lấy từ thuộc tính `lang` gần nhất. Với React và TypeScript, xem [hướng dẫn tiếng Anh](README.md#2-show-them-on-your-website).

### Quốc gia được lấy từ đâu

- **Vercel**: dùng được ngay.
- **Cloudflare**: dùng được ngay, nếu IP Geolocation đang bật.
- **CloudFront**: thêm `CloudFront-Viewer-Country` vào các header gửi tới máy chủ gốc.
- **Nền tảng khác**: truyền một hàm `country` trả về mã quốc gia hai chữ cái, ví dụ với Netlify:

```js
export default createPriceHandler(data, { country: (request, context) => context.geo?.country?.code });
```

Dịch vụ lưu trữ thuần tĩnh như GitHub Pages không cho biết quốc gia của khách, nên bạn cần thêm một hàm ở đâu đó.

## Nên biết

- App Store tính tiền theo quốc gia của tài khoản Apple, không theo địa chỉ IP. Người đi du lịch hoặc dùng VPN có thể thấy giá khác, vì vậy hãy ghi rõ giá trên App Store mới là giá cuối cùng.
- Không bao gồm ưu đãi giới thiệu, mã ưu đãi và ưu đãi mời quay lại, cũng như giá của ứng dụng trả phí.
- Nếu một quốc gia thiếu giá của một sản phẩm, khách ở đó sẽ thấy giá mặc định cho tất cả sản phẩm, nên một trang không bao giờ lẫn nhiều loại tiền tệ.
- Chỉ những sản phẩm bạn nêu tên mới được xuất, nên sản phẩm chưa phát hành sẽ không lọt lên trang web.

## Dùng thử

```sh
git clone https://github.com/mammut001/iap-local-price && cd iap-local-price
npm run demo   # http://localhost:3000
npm test
```

Chọn quốc gia và ngôn ngữ trên trang demo để xem khách ở đó thấy gì:

![Trang demo với quốc gia của khách là Nhật Bản](docs/visitor.vi.png)

Trang demo dùng giá của [LifeMint](https://cv.paytonpei.top/lifemint), ứng dụng mà công cụ này được viết cho lúc đầu.

Giấy phép MIT. Không liên kết với Apple.
