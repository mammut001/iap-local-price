// Stands in for App Store Connect.
import assert from 'node:assert/strict';
import { createClient } from '../src/connect.js';

export const API = 'https://api.appstoreconnect.apple.com';
const CURRENCY = { USA: 'USD', JPN: 'JPY', CAN: 'CAD', ZZZ: 'USD' };

/** An answer with prices, given as [territory, price, extra attributes]. */
export function pricePage(pointType, rows, next) {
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

export function client(answers) {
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
