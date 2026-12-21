/** Talks to the Poker Joker API (Google Apps Script web app in production, local server in development). */
const API_KEY = 'pj.api';

declare const google: any;

/** True when the app is served by the Apps Script web app itself (talks to the server via google.script.run). */
export function isGasHosted(): boolean {
  return typeof __GAS__ !== 'undefined' && __GAS__ && typeof google !== 'undefined' && !!google?.script?.run;
}

export function apiUrl(): string {
  if (isGasHosted()) return 'apps-script';
  const fromQuery = new URLSearchParams(location.search).get('api');
  if (fromQuery) {
    localStorage.setItem(API_KEY, fromQuery);
    return fromQuery;
  }
  return localStorage.getItem(API_KEY) || (import.meta.env.VITE_API_URL as string | undefined) || '';
}

export function setApiUrl(url: string): void {
  if (url) localStorage.setItem(API_KEY, url.trim());
  else localStorage.removeItem(API_KEY);
}

export class ApiError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

export type ApiResult<T = any> = T & { ok: true };

function viaAppsScript(body: Record<string, unknown>, timeoutMs: number): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError("Can't reach the game server. Check your internet connection.", 'network')), timeoutMs);
    google.script.run
      .withSuccessHandler((text: string) => {
        clearTimeout(timer);
        const data = JSON.parse(text);
        if (!data.ok) reject(new ApiError(data.error || 'Request failed.', data.code || 'invalid'));
        else resolve(data);
      })
      .withFailureHandler(() => {
        clearTimeout(timer);
        reject(new ApiError("Can't reach the game server. Check your internet connection.", 'network'));
      })
      .api(JSON.stringify(body));
  });
}

async function send(method: 'GET' | 'POST', body: Record<string, unknown>, timeoutMs: number): Promise<any> {
  if (isGasHosted()) return viaAppsScript(body, timeoutMs);
  const url = apiUrl();
  if (!url) throw new ApiError('The game server is not set up yet.', 'no_server');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res =
      method === 'GET'
        ? await fetch(`${url}${url.includes('?') ? '&' : '?'}q=${encodeURIComponent(JSON.stringify(body))}`, { signal: ctrl.signal, redirect: 'follow' })
        : await fetch(url, {
            method: 'POST',
            // text/plain avoids a CORS pre-flight, which Apps Script web apps do not answer.
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(body),
            signal: ctrl.signal,
            redirect: 'follow',
          });
    if (!res.ok) throw new ApiError(`The server answered with an error (${res.status}).`, 'network');
    const data = await res.json();
    if (!data.ok) throw new ApiError(data.error || 'Request failed.', data.code || 'invalid');
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("Can't reach the game server. Check your internet connection.", 'network');
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: <T = any>(body: Record<string, unknown>) => send('GET', body, 15000) as Promise<ApiResult<T>>,
  post: <T = any>(body: Record<string, unknown>) => send('POST', body, 30000) as Promise<ApiResult<T>>,
};

/** Values injected by the Apps Script page (empty in the GitHub Pages build). */
export function bootValue(key: 'execUrl' | 'join'): string {
  const v = (window as any).__PJ_BOOT?.[key];
  return typeof v === 'string' && !v.startsWith('__PJ_') ? v : '';
}

/** Link that opens the join screen for a table, on whichever host this copy of the app runs. */
export function joinLink(code: string): string {
  if (isGasHosted()) {
    const exec = bootValue('execUrl');
    return exec ? `${exec}?join=${code}` : '';
  }
  const base = (import.meta.env.VITE_PUBLIC_URL as string | undefined) || location.origin + location.pathname;
  return `${base}#/join/${code}`;
}
