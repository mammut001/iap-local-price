export type PriceRow = [currency: string, price: number];

/** The file that the command writes. */
export interface PriceData {
  updated: string;
  products: Record<string, Record<string, PriceRow>>;
}

export interface LocalPrices {
  country: string;
  countryName: string;
  prices: Record<string, string>;
}

export function countryFromHeaders(headers: Headers): string | null;

export function pricesFor(
  // The second form accepts an imported .json file without a cast.
  data: PriceData | { updated: string; products: Record<string, Record<string, (string | number)[]>> },
  options?: { country?: string | null; locale?: string; fallback?: string },
): LocalPrices;

export function createPriceHandler<Rest extends unknown[]>(
  data: Parameters<typeof pricesFor>[0],
  options?: { fallback?: string; country?: (request: Request, ...rest: Rest) => string | null | undefined },
): (request: Request, ...rest: Rest) => Response;
