// npm run demo, then open http://localhost:3000. There is no CDN here, so ?country=JP plays its part.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createPriceHandler } from '../src/server.js';

const data = JSON.parse(await readFile(new URL('prices.json', import.meta.url), 'utf8'));
const price = createPriceHandler(data, { country: (request) => new URL(request.url).searchParams.get('country') });
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/element.js': ['../src/element.js', 'text/javascript; charset=utf-8'],
};

const port = Number(process.env.PORT ?? 3000);
createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/api/price') {
    const answer = price(new Request(url));
    response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
  } else if (Object.hasOwn(files, url.pathname)) {
    const [file, type] = files[url.pathname];
    response.writeHead(200, { 'Content-Type': type }).end(await readFile(new URL(file, import.meta.url)));
  } else response.writeHead(404).end();
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
