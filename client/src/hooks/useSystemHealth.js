import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/**
 * Reads /api/health once so the shell can show the truth about the Amazon
 * adapter instead of assuming a mode in the UI.
 */
export function useSystemHealth() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data } = await api.get('/health');
        if (!cancelled) setHealth(data.data);
      } catch (requestError) {
        if (!cancelled) setError(requestError);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { health, error };
}
