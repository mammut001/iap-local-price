// Reads prices from the App Store Connect API. It only sends GET requests.
import { sign } from 'node:crypto';
import { TERRITORIES } from './territories.js';

const API = 'https://api.appstoreconnect.apple.com';

/** A token that App Store Connect accepts for ten minutes. */
export function createToken({ keyId, issuerId, privateKey, now = Date.now() }) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const iat = Math.floor(now / 1000);
  const body = `${part({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${part({
    iss: issuerId,
    iat,
    exp: iat + 600,
    aud: 'appstoreconnect-v1',
  })}`;
  const signature = sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${body}.${signature.toString('base64url')}`;
}

export function createClient({ token, fetch = globalThis.fetch }) {
  async function get(path) {
    const response = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body;
    const why = body.errors?.map((error) => `${error.code}: ${error.detail}`).join('; ');
    throw new Error(`App Store Connect answered ${response.status} for ${path} ${why ?? ''}`.trim());
  }

  /** Every page of a list, with the included records of all pages. */
  async function list(path) {
    const data = [];
    const included = new Map();
    for (let next = path; next; ) {
      const page = await get(next);
      data.push(...page.data);
      for (const item of page.included ?? []) included.set(`${item.type}/${item.id}`, item);
      const link = page.links?.next;
      // The token goes along with every request, so never follow a link to another host.
      if (link && !link.startsWith(`${API}/`)) throw new Error(`Unexpected address in a page link: ${link}`);
      next = link?.slice(API.length);
    }
    return { data, included };
  }

  return { get, list };
}

/** Every app that the key can see: [{ app, name, bundleId }]. */
export async function listApps(client) {
  const { data } = await client.list('/v1/apps?fields[apps]=name,bundleId&limit=200');
  return data.map(({ id, attributes }) => ({ app: id, name: attributes.name, bundleId: attributes.bundleId }));
}

/** Every in-app purchase and subscription of an app: [{ id, productId, name, kind }]. */
export async function listProducts(client, app) {
  const row = (kind) => ({ id, attributes }) => ({ id, kind, productId: attributes.productId, name: attributes.name });
  const purchases = await client.list(`/v1/apps/${app}/inAppPurchasesV2?limit=200`);
  const products = purchases.data.map(row('purchase'));
  const groups = await client.list(`/v1/apps/${app}/subscriptionGroups?limit=200`);
  for (const group of groups.data) {
    const subscriptions = await client.list(`/v1/subscriptionGroups/${group.id}/subscriptions?limit=200`);
    products.push(...subscriptions.data.map(row('subscription')));
  }
  return products;
}

/** Territory → [currency, price] that a new customer pays on the given day. Future prices are ignored. */
function current({ data, included }, pointName, today) {
  const best = new Map();
  for (const { attributes, relationships } of data) {
    const { startDate, endDate, planType } = attributes;
    if (planType === 'MONTHLY') continue; // A yearly plan paid by the month.
    if ((startDate && startDate > today) || (endDate && endDate <= today)) continue;
    const territory = relationships.territory.data.id;
    const known = best.get(territory);
    if (known && known.start >= (startDate ?? '')) continue;
    const { currency } = included.get(`territories/${territory}`).attributes;
    const point = relationships[pointName].data;
    const price = Number(included.get(`${point.type}/${point.id}`).attributes.customerPrice);
    best.set(territory, { start: startDate ?? '', row: [currency, price] });
  }
  return best;
}

async function territoryPrices(client, product, today) {
  if (product.kind === 'subscription') {
    const query = 'include=territory,subscriptionPricePoint&limit=200';
    return current(
      await client.list(`/v1/subscriptions/${product.id}/prices?${query}`),
      'subscriptionPricePoint',
      today,
    );
  }
  const { data } = await client.get(`/v2/inAppPurchases/${product.id}/iapPriceSchedule`);
  const schedule = `/v1/inAppPurchasePriceSchedules/${data.id}`;
  const query = 'include=territory,inAppPurchasePricePoint&limit=200';
  // A price set by hand for a country wins over the one Apple derives from the base country.
  return new Map([
    ...current(await client.list(`${schedule}/automaticPrices?${query}`), 'inAppPurchasePricePoint', today),
    ...current(await client.list(`${schedule}/manualPrices?${query}`), 'inAppPurchasePricePoint', today),
  ]);
}

/**
 * Prices of one product by two-letter country code, sorted: { US: ['USD', 4.99], ... }.
 * `skipped` lists the territories that were left out, with the reason.
 */
export async function readPrices(client, product, today = new Date().toISOString().slice(0, 10)) {
  const rows = [];
  const skipped = [];
  for (const [territory, { row }] of await territoryPrices(client, product, today)) {
    const code = TERRITORIES[territory];
    if (!code) skipped.push(`${territory}: unknown territory`);
    else if (!(row[1] > 0)) skipped.push(`${code}: price is ${row[1]}`);
    else rows.push([code, row]);
  }
  rows.sort(([a], [b]) => (a < b ? -1 : 1));
  return { prices: Object.fromEntries(rows), skipped };
}
