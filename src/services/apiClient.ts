/* ===========================================
   Centralized API base URL.
   - Uses VITE_API_BASE_URL when defined
   - Falls back to '' (relative) so the Vite dev proxy at /api can take over
   =========================================== */

const RAW = (import.meta.env.VITE_API_BASE_URL ?? '').trim();

/** Trailing-slash-stripped base URL (may be empty for proxy/relative mode). */
export const API_BASE_URL = RAW.replace(/\/+$/, '');

/**
 * Build a full URL to a backend path.
 *   apiUrl('/api/categories/export')  → 'http://localhost:3001/api/categories/export'
 *   apiUrl('/data/bills.xlsx')        → 'http://localhost:3001/data/bills.xlsx'
 *
 * When VITE_API_BASE_URL is empty the path is returned as-is, which lets
 * the Vite dev proxy or a same-origin reverse proxy handle routing.
 */
export function apiUrl(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${p}` : p;
}

/* ===========================================
   Generic JSON request helper + error envelope
   =========================================== */

/** Stable error envelope thrown by every backend call. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(
    message: string,
    status: number,
    code: string = 'unknown',
    requestId?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }

  /** True when the user is logged out / token expired. */
  get isAuth(): boolean {
    return this.status === 401;
  }
  /** True when the action is forbidden for the current role. */
  get isForbidden(): boolean {
    return this.status === 403;
  }
  /** True when the server / network failed (5xx or transport). */
  get isServer(): boolean {
    return this.status >= 500 || this.status === 0;
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  /** Will be JSON-serialized and Content-Type set unless overridden. */
  json?: unknown;
  /** Auth bearer token. Falls back to the value cached in localStorage. */
  token?: string | null;
  /** Soft timeout in ms. Defaults to 30s. */
  timeoutMs?: number;
  /** Skip JSON parsing (e.g. binary download) and return Response. */
  raw?: boolean;
}

const DEFAULT_TIMEOUT_MS = 30_000;

function readToken(): string | null {
  try {
    const raw = localStorage.getItem('bsms_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string };
    return parsed.token ?? null;
  } catch {
    return null;
  }
}

/**
 * Single point of entry for backend HTTP requests.
 *   - Adds Authorization header from session.
 *   - JSON-serializes body when `json` is provided.
 *   - Aborts on timeout.
 *   - Normalizes every failure mode into ApiError.
 */
export async function apiRequest<T = unknown>(
  path: string,
  opts: RequestOptions = {}
): Promise<T> {
  const { json, token, timeoutMs = DEFAULT_TIMEOUT_MS, raw, headers, ...rest } = opts;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const finalHeaders = new Headers(headers);
  finalHeaders.set('Accept', 'application/json');
  if (json !== undefined && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  const auth = token ?? readToken();
  if (auth && !finalHeaders.has('Authorization')) {
    finalHeaders.set('Authorization', `Bearer ${auth}`);
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...rest,
      headers: finalHeaders,
      body: json !== undefined ? JSON.stringify(json) : (rest as RequestInit).body,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new ApiError('Request timed out', 0, 'timeout');
    }
    throw new ApiError(
      'Network error — please check your connection',
      0,
      'network_error'
    );
  }
  clearTimeout(timer);

  if (raw) {
    if (!res.ok) throw await toApiError(res);
    return res as unknown as T;
  }

  // 204 No Content
  if (res.status === 204) return undefined as T;

  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    const apiErr = await toApiError(res);
    // On 401 with a token attached, the session is stale. Clear it so the
    // protected routes redirect to /login on next render. We skip this when
    // no token was sent (e.g. the login call itself) to avoid clobbering an
    // ongoing auth attempt.
    if (apiErr.status === 401 && finalHeaders.has('Authorization')) {
      try {
        localStorage.removeItem('bsms_user');
      } catch {
        /* ignore */
      }
      if (typeof window !== 'undefined' && !/\/login\b/.test(window.location.pathname)) {
        window.location.assign('/login');
      }
    }
    throw apiErr;
  }

  if (!contentType.includes('application/json')) {
    // Server sent non-JSON success (e.g. file download). Hand back the Response.
    return res as unknown as T;
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError('Malformed response from server', 502, 'bad_gateway');
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  let message = res.statusText || 'Request failed';
  let code = 'unknown';
  let requestId: string | undefined;
  try {
    const data = (await res.json()) as { error?: string; code?: string; requestId?: string };
    if (data?.error) message = data.error;
    if (data?.code) code = data.code;
    if (data?.requestId) requestId = data.requestId;
  } catch {
    /* non-JSON body — keep statusText */
  }
  return new ApiError(message, res.status, code, requestId);
}

/* ===========================================
   Paginated list helper
   =========================================== */

export interface PageQueryParams {
  page?: number;
  limit?: number;
  q?: string;
  from?: string | null;
  to?: string | null;
  sort?: string | null;
  order?: 'asc' | 'desc';
  /** Extra filters (status, type, productId, etc.) */
  [key: string]: string | number | boolean | null | undefined;
}

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Build a query string from a flat object, dropping nullish/empty values. */
export function toQueryString(params: PageQueryParams): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined) continue;
    const s = String(v).trim();
    if (!s) continue;
    sp.set(k, s);
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

/** GET a paginated list. Throws ApiError on failure. */
export async function fetchPage<T>(
  path: string,
  params: PageQueryParams = {}
): Promise<Page<T>> {
  return apiRequest<Page<T>>(`${path}${toQueryString(params)}`);
}
