#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { listProducts } from '../src/connect.js';
import { connect, exportPrices } from '../src/export.js';

const HELP = `Exports App Store in-app purchase prices for every storefront to JSON.

  iap-local-price --app <Apple ID>                                 list the app's products
  iap-local-price --app <Apple ID> --product <name>=<product id>   export prices (repeat --product for more)
  iap-local-price mcp                                              run as an MCP server, for AI assistants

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

async function main() {
  if (process.argv[2] === 'mcp') return (await import('../src/mcp.js')).serve();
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

  const wanted = {};
  for (const entry of values.product) {
    const [, name, productId] = entry.match(/^([^=]+)=(.+)$/) ?? [];
    if (!name) throw new Error(`--product ${entry}: write it as <name>=<product id>`);
    if (Object.hasOwn(wanted, name)) throw new Error(`--product ${name} is there twice`);
    wanted[name] = productId;
  }

  const client = await connect();
  if (Object.keys(wanted).length) {
    const options = { app: values.app, wanted, file: values.out, dryRun: values['dry-run'] };
    return console.log((await exportPrices(client, options)).join('\n'));
  }
  const available = await listProducts(client, values.app);
  for (const { kind, productId, name } of available) console.log(`${kind}\t${productId}\t${name}`);
  console.log(`\n${available.length} products. Export one with --product <name>=<product id>.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
