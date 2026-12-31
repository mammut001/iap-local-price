#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createClient, createToken, listProducts, readPrices } from '../src/connect.js';

const HELP = `Exports App Store in-app purchase prices for every storefront to JSON.

  iap-local-price --app <Apple ID>                                 list the app's products
  iap-local-price --app <Apple ID> --product <name>=<product id>   export prices (repeat --product for more)

Options
  --app       the app's Apple ID, the number in its App Store link
  --product   <name>=<product id>; the name is what your website uses, such as "lifetime"
  --out       the file to write (default: prices.json)
  --dry-run   show what would change, write nothing

Environment
  ASC_KEY_ID      the App Store Connect API key's ID
  ASC_ISSUER_ID   the issuer ID shown above the list of keys
  ASC_KEY_PATH    the .p8 file (default: ~/.appstoreconnect/private_keys/AuthKey_<key id>.p8)
`;

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Cannot read ${file}: ${error.message}`);
  }
}

/** One country per line, so that a price change is easy to read in a diff. */
function toJson(updated, products) {
  const blocks = Object.entries(products).map(([name, prices]) => {
    const rows = Object.entries(prices).map(([code, row]) => `      "${code}": ${JSON.stringify(row)}`);
    return `    ${JSON.stringify(name)}: {\n${rows.join(',\n')}\n    }`;
  });
  return `{\n  "updated": "${updated}",\n  "products": {\n${blocks.join(',\n')}\n  }\n}\n`;
}

async function main() {
  const { values } = parseArgs({
    options: {
      app: { type: 'string' },
      product: { type: 'string', multiple: true, default: [] },
      out: { type: 'string', default: 'prices.json' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return console.log(HELP);
  if (!/^\d+$/.test(values.app ?? '')) throw new Error('Pass --app with the Apple ID of the app. See --help.');

  const wanted = new Map();
  for (const entry of values.product) {
    const [, name, productId] = entry.match(/^([^=]+)=(.+)$/) ?? [];
    if (!name) throw new Error(`--product ${entry}: write it as <name>=<product id>`);
    if (wanted.has(name)) throw new Error(`--product ${name} is there twice`);
    wanted.set(name, productId);
  }

  const { ASC_KEY_ID: keyId, ASC_ISSUER_ID: issuerId, ASC_KEY_PATH: keyPath } = process.env;
  if (!keyId || !issuerId) throw new Error('Set ASC_KEY_ID and ASC_ISSUER_ID. See --help.');
  const file = keyPath ?? join(homedir(), '.appstoreconnect', 'private_keys', `AuthKey_${keyId}.p8`);
  const privateKey = await readFile(file, 'utf8');
  const client = createClient({ token: createToken({ keyId, issuerId, privateKey }) });

  const available = await listProducts(client, values.app);
  if (!wanted.size) {
    for (const { kind, productId, name } of available) console.log(`${kind}\t${productId}\t${name}`);
    return console.log(`\n${available.length} products. Export one with --product <name>=<product id>.`);
  }

  const before = (await readJson(values.out))?.products ?? {};
  const updated = new Date().toISOString().slice(0, 10);
  const products = {};
  for (const [name, productId] of wanted) {
    const product = available.find((item) => item.productId === productId);
    if (!product) throw new Error(`This app has no product named ${productId}`);
    const { prices, skipped } = await readPrices(client, product, updated);
    if (!Object.keys(prices).length) throw new Error(`${productId} has no prices, nothing written`);
    products[name] = prices;
    for (const line of skipped) console.log(`${name} ${line}, left out`);
    const old = before[name] ?? {};
    let changes = 0;
    for (const code of new Set([...Object.keys(old), ...Object.keys(prices)])) {
      const [was, now] = [old[code], prices[code]].map((row) => row?.join(' ') ?? 'none');
      if (was === now) continue;
      changes += 1;
      if (before[name]) console.log(`${name} ${code}: ${was} → ${now}`);
    }
    console.log(`${name}: ${Object.keys(prices).length} storefronts, ${before[name] ? changes : 'all'} changed`);
  }
  for (const name of Object.keys(before)) if (!wanted.has(name)) console.log(`${name}: not asked for, removed`);

  if (values['dry-run']) return console.log('Dry run, nothing written.');
  await writeFile(values.out, toJson(updated, products));
  console.log(`Wrote ${values.out}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
