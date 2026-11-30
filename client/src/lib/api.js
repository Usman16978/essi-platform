import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  timeout: 20_000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const payload = error.response?.data?.error;
    const normalized = new Error(
      payload?.message ??
        (error.code === 'ECONNABORTED'
          ? 'The request timed out. Please try again.'
          : 'We could not reach the server. Check that the API is running.'),
    );

    normalized.status = error.response?.status;
    normalized.code = payload?.code;
    normalized.details = payload?.details;

    if (normalized.status === 401 && !normalized.code?.startsWith('INVALID_SESSION')) {
      window.dispatchEvent(new Event('acc-automation:unauthorized'));
    }

    return Promise.reject(normalized);
  },
);

/** Unwraps the standard `{ data: ... }` envelope. */
export const unwrap = (response) => response.data.data;
