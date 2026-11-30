import { useEffect, useState } from 'react';
import { useCallback } from 'react';
import { api, unwrap } from '../lib/api';

/**
 * Small fetch helper for read-only GET endpoints.
 * `path` may be null while the UI waits for a selection.
 */
export function useApiQuery(path, { enabled = true, initial = null } = {}) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(Boolean(path) && enabled);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const response = await api.get(path);
      setData(unwrap(response));
      setError(null);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (path && enabled) load();
  }, [path, enabled, load]);

  return { data, loading, error, refresh: load, setData };
}
