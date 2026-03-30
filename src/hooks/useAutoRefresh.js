import { useEffect, useRef } from "react";

/**
 * Manages auto-refresh interval. Calls callback immediately on enable,
 * then at the specified interval. Cleans up on disable or unmount.
 *
 * @param {boolean} enabled - Whether auto-refresh is active
 * @param {function} callback - Function to call on each interval
 * @param {number} intervalMs - Interval in milliseconds
 */
export function useAutoRefresh(enabled, callback, intervalMs = 5 * 60 * 1000) {
  const intervalRef = useRef(null);
  const callbackRef = useRef(callback);

  // Keep callback ref current without re-triggering effect
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (enabled) {
      callbackRef.current();
      intervalRef.current = setInterval(() => callbackRef.current(), intervalMs);
      return () => clearInterval(intervalRef.current);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
  }, [enabled, intervalMs]);
}
