import { useEffect, useRef, useState } from "react";
import { planNextFlicker } from "../lib/flickerPlan";
import { useReducedMotion } from "./useReducedMotion";

export interface OverheadLightState {
  /** Glow intensity multiplier, 1 = steady full intensity. */
  intensity: number;
  /** Opacity of the black dimming overlay, 0 = none. */
  dim: number;
}

export const STEADY_LIGHT: OverheadLightState = { intensity: 1, dim: 0 };

/**
 * Drives the Overhead_Light from a setTimeout chain over planNextFlicker.
 * Pauses while the tab is hidden (resuming at steady intensity) and stays
 * steady under prefers-reduced-motion (Requirement 1.12).
 */
export function useOverheadLight(
  rng: () => number = Math.random,
): OverheadLightState {
  const reduced = useReducedMotion();
  // Keep the latest rng without restarting the timer chain when its identity changes.
  const rngRef = useRef(rng);
  rngRef.current = rng;
  const [state, setState] = useState<OverheadLightState>(STEADY_LIGHT);

  useEffect(() => {
    if (reduced) {
      setState(STEADY_LIGHT);
      return;
    }
    const start = Date.now();
    const now = () => Date.now() - start;
    let lastEventAt = -Infinity;
    let lastDarkAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const clear = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };

    const schedule = () => {
      if (stopped || document.hidden) return;
      const ev = planNextFlicker(rngRef.current, lastEventAt, lastDarkAt, now());
      timer = setTimeout(() => {
        if (stopped || document.hidden) return;
        lastEventAt = ev.atMs;
        if (ev.kind === "dark") {
          lastDarkAt = ev.atMs;
          setState({ intensity: 1, dim: ev.level });
        } else {
          setState({ intensity: 1 - ev.level, dim: 0 });
        }
        timer = setTimeout(() => {
          setState(STEADY_LIGHT);
          schedule();
        }, ev.durationMs);
      }, Math.max(0, ev.atMs - now()));
    };

    const onVisibility = () => {
      clear();
      setState(STEADY_LIGHT);
      if (!document.hidden) schedule();
    };

    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    return () => {
      stopped = true;
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced]);

  return reduced ? STEADY_LIGHT : state;
}
