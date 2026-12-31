import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { test } from 'node:test';
import { createClient, createToken, listProducts, readPrices } from '../src/connect.js';

const API = 'https://api.appstoreconnect.apple.com';
const CURRENCY = { USA: 'USD', JPN: 'JPY', CAN: 'CAD', ZZZ: 'USD' };

/** An answer with prices, given as [territory, price, extra attributes]. */
function pricePage(pointType, rows, next) {
  return {
    data: rows.map(([territory, , attributes], i) => ({
      attributes: { startDate: null, endDate: null, ...attributes },
      relationships: {
        territory: { data: { type: 'territories', id: territory } },
        [pointType.slice(0, -1)]: { data: { type: pointType, id: `${territory}${i}` } },
      },
    })),
    included: rows.flatMap(([territory, customerPrice], i) => [
      { type: 'territories', id: territory, attributes: { currency: CURRENCY[territory] } },
      { type: pointType, id: `${territory}${i}`, attributes: { customerPrice } },
    ]),
    links: { next },
  };
}

function client(answers) {
  return createClient({
    token: 't',
    fetch: async (url, init) => {
      assert.equal(init.headers.authorization, 'Bearer t');
      assert.equal(init.method, undefined);
      const { pathname, searchParams } = new URL(url);
      const answer = answers[searchParams.has('cursor') ? `${pathname}#2` : pathname];
      return answer ? Response.json(answer) : Response.json({ errors: [{ code: 'NOT_FOUND', detail: 'no' }] }, { status: 404 });
    },
  });
}

test('the token is signed with the key', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const [head, body, signature] = createToken({ keyId: 'K', issuerId: 'I', privateKey: pem, now: 1000_000 }).split('.');
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'ES256', kid: 'K', typ: 'JWT' });
  assert.deepEqual(JSON.parse(Buffer.from(body, 'base64url')), { iss: 'I', iat: 1000, exp: 1600, aud: 'appstoreconnect-v1' });
  const key = { key: publicKey, dsaEncoding: 'ieee-p1363' };
  assert.ok(verify('sha256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url')));
});

test('a purchase: hand-set prices win, future and free ones are left out, pages are followed', async () => {
  const schedule = '/v1/inAppPurchasePriceSchedules/9';
  const points = 'inAppPurchasePricePoints';
  const { prices, skipped } = await readPrices(
    client({
      '/v2/inAppPurchases/9/iapPriceSchedule': { data: { id: '9' } },
      [`${schedule}/automaticPrices`]: pricePage(points, [['USA', '4.99'], ['JPN', '800']], `${API}${schedule}/automaticPrices?cursor=x`),
      [`${schedule}/automaticPrices#2`]: pricePage(points, [['CAN', '0'], ['ZZZ', '1']]),
      [`${schedule}/manualPrices`]: pricePage(points, [
        ['JPN', '600', { startDate: '2026-01-01' }],
        ['JPN', '700', { endDate: '2026-01-01' }],
        ['JPN', '900', { startDate: '2027-01-01' }],
      ]),
    }),
    { id: '9', kind: 'purchase' },
    '2026-06-01',
  );
  assert.deepEqual(prices, { JP: ['JPY', 600], US: ['USD', 4.99] });
  assert.deepEqual(skipped, ['CA: price is 0', 'ZZZ: unknown territory']);
});

test('a subscription: the latest price that has started counts, monthly billing of a yearly plan does not', async () => {
  const { prices } = await readPrices(
    client({
      '/v1/subscriptions/5/prices': pricePage('subscriptionPricePoints', [
        ['USA', '9.99'],
        ['USA', '12.99', { startDate: '2026-05-01' }],
        ['USA', '1.29', { startDate: '2026-05-02', planType: 'MONTHLY' }],
      ]),
    }),
    { id: '5', kind: 'subscription' },
    '2026-06-01',
  );
  assert.deepEqual(prices, { US: ['USD', 12.99] });
});

test('purchases and subscriptions are listed together', async () => {
  const item = (id, productId) => ({ id, attributes: { productId, name: productId.toUpperCase() } });
  const products = await listProducts(
    client({
      '/v1/apps/1/inAppPurchasesV2': { data: [item('9', 'life')] },
      '/v1/apps/1/subscriptionGroups': { data: [{ id: 'g' }] },
      '/v1/subscriptionGroups/g/subscriptions': { data: [item('5', 'year')] },
    }),
    '1',
  );
  assert.deepEqual(products, [
    { id: '9', kind: 'purchase', productId: 'life', name: 'LIFE' },
    { id: '5', kind: 'subscription', productId: 'year', name: 'YEAR' },
  ]);
});

test('the token is never sent to another host, and errors say why', async () => {
  const away = client({ '/v1/x': { data: [], links: { next: 'https://example.com/v1/x' } } });
  await assert.rejects(away.list('/v1/x'), /Unexpected address/);
  await assert.rejects(away.get('/v1/y'), /404 for \/v1\/y NOT_FOUND: no/);
});
