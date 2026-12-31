// What the command and the MCP server share: the key, the comparison with the last export, the file.
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient, createToken, listProducts, readPrices } from './connect.js';

/** A client with a fresh ten-minute token, from the ASC_ variables in the environment. */
export async function connect(env = process.env) {
  const { ASC_KEY_ID: keyId, ASC_ISSUER_ID: issuerId, ASC_KEY_PATH: keyPath } = env;
  if (!keyId || !issuerId) throw new Error('Set ASC_KEY_ID and ASC_ISSUER_ID');
  const file = keyPath || join(homedir(), '.appstoreconnect', 'private_keys', `AuthKey_${keyId}.p8`);
  const privateKey = await readFile(file, 'utf8').catch((error) => {
    throw new Error(`Cannot read the private key (${error.code}). Set ASC_KEY_PATH to your .p8 file.`);
  });
  return createClient({ token: createToken({ keyId, issuerId, privateKey }) });
}

/** The products in an earlier export, or {} when there is no file yet. Refuses a file that is something else. */
async function lastExport(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  let products;
  try {
    products = JSON.parse(text).products;
  } catch {}
  if (typeof products !== 'object' || products === null) {
    throw new Error(`${file} exists and is not a price export, so it was left alone`);
  }
  return products;
}

/** One country per line, so that a price change is easy to read in a diff. */
function toJson(updated, products) {
  const blocks = Object.entries(products).map(([name, prices]) => {
    const rows = Object.entries(prices).map(([code, row]) => `      "${code}": ${JSON.stringify(row)}`);
    return `    ${JSON.stringify(name)}: {\n${rows.join(',\n')}\n    }`;
  });
  return `{\n  "updated": "${updated}",\n  "products": {\n${blocks.join(',\n')}\n  }\n}\n`;
}

export async function findProduct(client, app, productId, available) {
  const product = (available ?? (await listProducts(client, app))).find((item) => item.productId === productId);
  if (!product) throw new Error(`This app has no product named ${productId}`);
  return product;
}

/**
 * Reads every product in `wanted` (name → product ID) and writes them to `file`.
 * Returns the lines that tell what changed since the last export.
 */
export async function exportPrices(client, { app, wanted, file, dryRun = false }) {
  const before = await lastExport(file);
  const available = await listProducts(client, app);
  const updated = new Date().toISOString().slice(0, 10);
  const products = {};
  const report = [];
  for (const [name, productId] of Object.entries(wanted)) {
    const { prices, skipped } = await readPrices(client, await findProduct(client, app, productId, available), updated);
    if (!Object.keys(prices).length) throw new Error(`${productId} has no prices, nothing written`);
    products[name] = prices;
    for (const line of skipped) report.push(`${name} ${line}, left out`);
    const old = before[name];
    let changes = 0;
    for (const code of new Set([...Object.keys(old ?? {}), ...Object.keys(prices)])) {
      const [was, now] = [old?.[code], prices[code]].map((row) => row?.join(' ') ?? 'none');
      if (was === now) continue;
      changes += 1;
      if (old) report.push(`${name} ${code}: ${was} → ${now}`);
    }
    report.push(`${name}: ${Object.keys(prices).length} storefronts, ${old ? `${changes} changed` : 'new'}`);
  }
  for (const name of Object.keys(before)) if (!Object.hasOwn(wanted, name)) report.push(`${name}: not asked for, removed`);

  if (dryRun) report.push('Dry run, nothing written.');
  else {
    await writeFile(file, toJson(updated, products));
    report.push(`Wrote ${file}`);
  }
  return report;
}
