import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createServer } from '../src/mcp.js';
import { client as fake, pricePage } from './fake.js';

let dir;
let mcp;
let yen = '800';

const appStore = () =>
  fake({
    '/v1/apps': { data: [{ id: '1', attributes: { name: 'App', bundleId: 'com.example' } }] },
    '/v1/apps/1/inAppPurchasesV2': { data: [{ id: '9', attributes: { productId: 'life', name: 'Life' } }] },
    '/v1/apps/1/subscriptionGroups': { data: [] },
    '/v2/inAppPurchases/9/iapPriceSchedule': { data: { id: '9' } },
    '/v1/inAppPurchasePriceSchedules/9/automaticPrices': pricePage('inAppPurchasePricePoints', [['USA', '4.99'], ['JPN', yen]]),
    '/v1/inAppPurchasePriceSchedules/9/manualPrices': { data: [] },
  });

async function call(name, args) {
  const { content, isError } = await mcp.callTool({ name, arguments: args });
  return { text: content[0].text, isError: Boolean(isError) };
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'iap-'));
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await createServer(async () => appStore()).connect(theirs);
  mcp = new Client({ name: 'test', version: '1' });
  await mcp.connect(ours);
});
after(async () => {
  await mcp.close();
  await rm(dir, { recursive: true });
});

test('apps, products and prices can be read', async () => {
  assert.equal((await call('list_apps', {})).text, '[{"app":"1","name":"App","bundleId":"com.example"}]');
  assert.equal(JSON.parse((await call('list_products', { app: '1' })).text)[0].productId, 'life');
  assert.equal((await call('get_prices', { app: '1', productId: 'life' })).text, '{"JP":["JPY",800],"US":["USD",4.99]}');
  const some = await call('get_prices', { app: '1', productId: 'life', countries: ['JP', 'FR'] });
  assert.equal(some.text, '{"JP":["JPY",800],"FR":null}');
  assert.deepEqual(await call('get_prices', { app: '1', productId: 'x' }), { text: 'This app has no product named x', isError: true });
});

test('an export is written, compared with the last one, and never replaces another file', async () => {
  const file = join(dir, 'prices.json');
  const args = { app: '1', products: { lifetime: 'life' }, file };
  assert.match((await call('export_prices', args)).text, /lifetime: 2 storefronts, new\nWrote /);
  const first = await readFile(file, 'utf8');
  assert.deepEqual(JSON.parse(first).products, { lifetime: { JP: ['JPY', 800], US: ['USD', 4.99] } });

  yen = '900';
  assert.match((await call('export_prices', { ...args, dryRun: true })).text, /JP: JPY 800 → JPY 900\n.*1 changed\nDry run/);
  assert.equal(await readFile(file, 'utf8'), first);

  const other = join(dir, 'package.json');
  await writeFile(other, '{"name":"x"}');
  assert.match((await call('export_prices', { ...args, file: other })).text, /not a price export/);
  assert.equal(await readFile(other, 'utf8'), '{"name":"x"}');
  for (const bad of [{ file: join(dir, '.zshrc') }, { products: {} }]) {
    assert.ok((await call('export_prices', { ...args, ...bad })).isError);
  }
});

// Clients from before and after the 2026-07-28 version of the protocol, which dropped the initialize request.
for (const [era, versionNegotiation] of [['older', { mode: 'legacy' }], ['newer', { mode: { pin: '2026-07-28' } }]]) {
  test(`the command serves ${era} clients, and asks for a key only when a tool needs it`, async () => {
    const command = fileURLToPath(new URL('../bin/iap-local-price.js', import.meta.url));
    const client = new Client({ name: 'test', version: '1' }, { versionNegotiation });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [command, 'mcp'] }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ['list_apps', 'list_products', 'get_prices', 'export_prices']);
    const { content, isError } = await client.callTool({ name: 'list_apps', arguments: {} });
    assert.equal(isError, true);
    assert.equal(content[0].text, 'Set ASC_KEY_ID and ASC_ISSUER_ID');
    await client.close();
  });
}
