import type { SetAllCookies } from "@supabase/ssr";

type CookieWrite = Parameters<SetAllCookies>[0][number];
type CookieValue = Pick<CookieWrite, "name" | "value">;

// Supabase can write auth cookies before validating the callback's identity
// and purpose. Keep those mutations request-local until application admission
// succeeds. Failed callbacks never publish the new session or its refresh key.
export function createDeferredAuthCookies(incoming: CookieValue[]) {
  const current = new Map(incoming.map((cookie) => [cookie.name, cookie]));
  const pending = new Map<string, CookieWrite>();
  const cacheHeaders = new Map<string, string>();

  return {
    getAll: () => Array.from(current.values()),
    setAll: ((cookies, headers) => {
      for (const cookie of cookies) {
        pending.set(cookie.name, cookie);
        if (cookie.options.maxAge === 0) current.delete(cookie.name);
        else
          current.set(cookie.name, { name: cookie.name, value: cookie.value });
      }
      for (const [name, value] of Object.entries(headers)) {
        cacheHeaders.set(name, value);
      }
    }) satisfies SetAllCookies,
    // Always call only on a successful, verified callback response.
    publish: (
      setCookie: (cookie: CookieWrite) => void,
      setHeader: (name: string, value: string) => void,
    ) => {
      pending.forEach(setCookie);
      cacheHeaders.forEach((value, name) => setHeader(name, value));
    },
  };
}
