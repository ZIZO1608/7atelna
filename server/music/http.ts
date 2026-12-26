/** Outgoing requests: short timeouts, a size cap, and never to an address a guest chose freely. */
const AGENT = 'Mozilla/5.0 (compatible; Hattelna/1.0; song request page)';
const MAX_BYTES = 1_500_000;

type Options = {
  timeoutMs?: number;
  /** Redirects are followed only while the next host passes this check. */
  allowHost?: (host: string) => boolean;
};

export type Fetched = { url: string; body: string };

export const fetchText = async (url: string, { timeoutMs = 4000, allowHost }: Options = {}): Promise<Fetched> => {
  const signal = AbortSignal.timeout(timeoutMs);
  let current = new URL(url);
  for (let hop = 0; hop < 6; hop++) {
    const response = await fetch(current, {
      signal,
      redirect: 'manual',
      headers: { 'user-agent': AGENT, 'accept-language': 'ar,en;q=0.8' },
    });
    const next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      const target = new URL(next, current);
      if (target.protocol !== 'https:' || !(allowHost?.(target.hostname) ?? target.hostname === current.hostname)) {
        throw new Error(`redirect to ${target.hostname} refused`);
      }
      current = target;
      continue;
    }
    if (!response.ok) throw new Error(`${current.hostname} answered ${response.status}`);
    return { url: current.href, body: await readCapped(response) };
  }
  throw new Error(`${current.hostname} redirected too many times`);
};

const readCapped = async (response: Response): Promise<string> => {
  if (!response.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    chunks.push(chunk);
    if (size > MAX_BYTES) break;
  }
  return Buffer.concat(chunks).toString('utf8');
};

export const fetchJson = async <T>(url: string, options?: Options): Promise<T> =>
  JSON.parse((await fetchText(url, options)).body) as T;
