import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPriceHandler, pricesFor } from '../src/server.js';

const data = {
  updated: '2026-12-31',
  products: {
    yearly: { US: ['USD', 9.99], JP: ['JPY', 1500], FR: ['EUR', 10] },
    lifetime: { US: ['USD', 20], JP: ['JPY', 3000] },
  },
};

test('prices are formatted for the page language', () => {
  assert.deepEqual(pricesFor(data, { country: 'JP', locale: 'en' }), {
    country: 'JP',
    countryName: 'Japan',
    prices: { yearly: '¥1,500', lifetime: '¥3,000' },
  });
  assert.equal(pricesFor(data, { country: 'JP', locale: 'ja' }).countryName, '日本');
});

test('unknown countries, and countries without every product, get the fallback', () => {
  for (const country of [undefined, null, '', 'XX', 'T1', 'FR', 'constructor']) {
    assert.deepEqual(pricesFor(data, { country }).prices, { yearly: '$9.99', lifetime: '$20' });
  }
  assert.throws(() => createPriceHandler(data, { fallback: 'FR' }), /fallback country FR/);
});

test('the handler reads the country header of the CDN and is never cached', async () => {
  const handler = createPriceHandler(data);
  for (const name of ['x-vercel-ip-country', 'cf-ipcountry', 'cloudfront-viewer-country']) {
    const response = handler(new Request('https://a.test/api/price?lang=en', { headers: { [name]: 'JP' } }));
    assert.equal((await response.json()).country, 'JP');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  const both = { 'x-vercel-ip-country': 'US', 'cf-ipcountry': 'JP' };
  assert.equal((await handler(new Request('https://a.test/', { headers: both })).json()).country, 'JP');
});

test('a bad language falls back to English, and the country can come from the host', async () => {
  const handler = createPriceHandler(data, { country: (request, context) => context.geo });
  const response = handler(new Request('https://a.test/?lang=%22%3E'), { geo: 'JP' });
  assert.equal((await response.json()).countryName, 'Japan');
});

test('the element can be imported on a server', () => import('../src/element.js'));
