import { useState, useEffect } from "react";

/**
 * useState backed by localStorage. Loads initial value from storage,
 * persists on every update.
 *
 * @param {string} key - localStorage key
 * @param {*} fallback - Default value if key not found
 * @returns {[*, function]} - [value, setValue]
 */
export function usePersistedState(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue];
}
