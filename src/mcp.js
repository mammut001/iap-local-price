// The same work as the command, as tools for an AI assistant. Speaks MCP over stdin and stdout.
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod';
import { listApps, listProducts, readPrices } from './connect.js';
import { connect, exportPrices, findProduct } from './export.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const READ = { readOnlyHint: true, openWorldHint: true };
const app = z.string().regex(/^\d+$/).describe("The app's Apple ID: the number in its App Store link, or from list_apps");

const answer = (value) => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
});

/** `open` returns an App Store Connect client. It is called for every tool call, since a token lasts ten minutes. */
export function createServer(open = connect) {
  const server = new McpServer(
    { name: 'iap-local-price', version },
    { instructions: 'Reads App Store in-app purchase prices by country. It cannot change anything in App Store Connect.' },
  );

  server.registerTool(
    'list_apps',
    { description: 'List the apps in App Store Connect with their Apple IDs.', inputSchema: z.object({}), annotations: READ },
    async () => answer(await listApps(await open())),
  );

  server.registerTool(
    'list_products',
    {
      description: 'List the in-app purchases and subscriptions of an app with their product IDs.',
      inputSchema: z.object({ app }),
      annotations: READ,
    },
    async (input) => answer(await listProducts(await open(), input.app)),
  );

  server.registerTool(
    'get_prices',
    {
      description:
        'Read what a new customer pays today for one product, by country: { "US": ["USD", 4.99] }. ' +
        'To put prices on a website, use export_prices instead of copying them from here.',
      inputSchema: z.object({
        app,
        productId: z.string().describe('The product ID, from list_products'),
        countries: z.array(z.string().regex(/^[A-Z]{2}$/)).optional().describe('Two-letter codes. Default: every country'),
      }),
      annotations: READ,
    },
    async ({ app, productId, countries }) => {
      const client = await open();
      const { prices } = await readPrices(client, await findProduct(client, app, productId));
      if (!countries) return answer(prices);
      return answer(Object.fromEntries(countries.map((code) => [code, prices[code] ?? null])));
    },
  );

  server.registerTool(
    'export_prices',
    {
      description:
        'Write the prices of one or more products in every country to a JSON file for the website, and report what ' +
        'changed since the last export. Replaces an earlier export at the same path; refuses any other existing file.',
      inputSchema: z.object({
        app,
        products: z
          .record(z.string().min(1), z.string())
          .refine((products) => Object.keys(products).length > 0, 'Name at least one product')
          .describe('Name used on the website → product ID, such as { "lifetime": "com.example.pro.lifetime" }'),
        file: z
          .string()
          .refine((file) => extname(file) === '.json', 'The file name must end in .json')
          .describe('Absolute path of the JSON file'),
        dryRun: z.boolean().default(false).describe('Report the changes and write nothing'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ app, products, file, dryRun }) =>
      answer((await exportPrices(await open(), { app, wanted: products, file: resolve(file), dryRun })).join('\n')),
  );

  return server;
}

export function serve() {
  serveStdio(() => createServer());
}
