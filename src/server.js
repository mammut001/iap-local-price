// Answers "what does it cost where this visitor is?" from the exported JSON. Runs anywhere with Request and Response.

// Set by the CDN in front of the site. Cloudflare comes first because it can sit in front of the others.
const COUNTRY_HEADERS = ['cf-ipcountry', 'cloudfront-viewer-country', 'x-vercel-ip-country'];

export function countryFromHeaders(headers) {
  for (const name of COUNTRY_HEADERS) {
    const value = headers.get(name);
    if (value) return value.toUpperCase();
  }
  return null;
}

function supportedLocale(locale) {
  try {
    return Intl.NumberFormat.supportedLocalesOf([locale])[0] ?? 'en';
  } catch {
    return 'en'; // Not a language tag at all.
  }
}

function formatPrice([currency, value], locale) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * { country: 'JP', countryName: 'Japan', prices: { lifetime: '¥800' } }
 * All prices are for one country: the fallback is used when any product has no price in the visitor's country.
 */
export function pricesFor(data, { country, locale = 'en', fallback = 'US' } = {}) {
  const products = Object.entries(data.products);
  const sold = (code) => products.every(([, prices]) => Object.hasOwn(prices, code));
  const code = country && sold(country) ? country : fallback;
  if (!sold(code)) throw new Error(`A product has no price in the fallback country ${code}`);
  const language = supportedLocale(locale);
  return {
    country: code,
    countryName: new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code,
    prices: Object.fromEntries(products.map(([name, prices]) => [name, formatPrice(prices[code], language)])),
  };
}

/**
 * A route handler: (request) => Response. Pass `country` if your host reports the country in another way;
 * it gets the same arguments as the handler and returns a two-letter code.
 */
export function createPriceHandler(data, { fallback = 'US', country } = {}) {
  pricesFor(data, { fallback }); // Fail at start, not at the first visitor.
  return function handler(request, ...rest) {
    const locale = new URL(request.url).searchParams.get('lang') || 'en';
    const code = country ? country(request, ...rest) : countryFromHeaders(request.headers);
    return Response.json(pricesFor(data, { country: code, locale, fallback }), {
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
    });
  };
}
