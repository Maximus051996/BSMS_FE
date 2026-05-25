import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type Page, type PageQueryParams } from '../services/apiClient';

interface State<T> {
  data: Page<T> | null;
  loading: boolean;
  /** Normalized error message safe to render. null when ok. */
  error: string | null;
  /** The underlying ApiError, if any — useful for code-based UI branches. */
  errorObj: ApiError | null;
}

interface UsePagedResource<T> extends State<T> {
  /** Re-fetch with the current query. */
  refresh: () => void;
}

/**
 * Generic paginated-list fetcher.
 *
 *  - Fetches whenever `params` change (deep-compared via JSON.stringify).
 *  - Aborts in-flight requests when the params change again or on unmount,
 *    so stale responses can never overwrite a newer page.
 *  - Normalizes thrown errors to a friendly string + the ApiError object.
 *
 * Usage:
 *   const { data, loading, error } = usePagedResource(
 *     fetchBillsPage,
 *     { page, limit, q: search, from, to }
 *   );
 */
export function usePagedResource<T>(
  fetcher: (q: PageQueryParams) => Promise<Page<T>>,
  params: PageQueryParams
): UsePagedResource<T> {
  const [state, setState] = useState<State<T>>({
    data: null,
    loading: true,
    error: null,
    errorObj: null,
  });

  // Track the latest call so older responses can be ignored.
  const latestId = useRef(0);

  // Stable string key to avoid refetch loops when callers pass new object refs.
  const key = JSON.stringify(params);

  const run = useCallback(() => {
    const myId = ++latestId.current;
    setState((s) => ({ ...s, loading: true, error: null, errorObj: null }));

    fetcher(params)
      .then((page) => {
        if (myId !== latestId.current) return;
        setState({ data: page, loading: false, error: null, errorObj: null });
      })
      .catch((err: unknown) => {
        if (myId !== latestId.current) return;
        if (err instanceof ApiError) {
          setState({
            data: null,
            loading: false,
            error: err.message,
            errorObj: err,
          });
        } else {
          setState({
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Something went wrong',
            errorObj: null,
          });
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    run();
    return () => {
      // Bump the latest id so any in-flight response is ignored.
      latestId.current += 1;
    };
  }, [run]);

  return { ...state, refresh: run };
}
