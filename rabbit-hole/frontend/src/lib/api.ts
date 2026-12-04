/**
 * Backend base URL. Empty in dev/test (Vite proxy, same-origin requests);
 * set VITE_API_BASE_URL at build time for deployment.
 */
const RAW = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
export const API_BASE_URL = RAW.replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}
