/**
 * ThreadTexture — SVG pattern built from the bundled thread-twist image.
 *
 * The image is imported with Vite `?inline`, so it is embedded as a data URI
 * and the board never makes a network request for it. `useThreadTextureStatus`
 * reports whether the data URI decoded so edges can fall back to a solid line.
 */
import { useEffect, useState } from "react";
import threadTwist from "../../../assets/thread-twist.webp?inline";

export type ThreadTextureStatus = "loading" | "ready" | "failed";

export const THREAD_TEXTURE_SRC: string = threadTwist;
export const THREAD_TEXTURE_ID = "rh-thread-texture";
export const USER_THREAD_TEXTURE_ID = "rh-thread-texture-loose";

let status: ThreadTextureStatus = "loading";
let started = false;
const listeners = new Set<(s: ThreadTextureStatus) => void>();

function setStatus(next: ThreadTextureStatus) {
  status = next;
  listeners.forEach((l) => l(next));
}

function preload() {
  if (started) return;
  started = true;
  if (!THREAD_TEXTURE_SRC || typeof Image === "undefined") {
    setStatus("failed");
    return;
  }
  const img = new Image();
  img.onload = () => setStatus("ready");
  img.onerror = () => setStatus("failed");
  img.src = THREAD_TEXTURE_SRC;
}

/** Test helper: reset module state. */
export function __resetThreadTextureStatus(next: ThreadTextureStatus = "loading") {
  started = next !== "loading";
  status = next;
  listeners.forEach((l) => l(next));
}

export function useThreadTextureStatus(): ThreadTextureStatus {
  const [s, setS] = useState<ThreadTextureStatus>(status);
  useEffect(() => {
    listeners.add(setS);
    setS(status);
    preload();
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

/** Pattern definitions; render once inside an <svg>. Tight for sourced, loose for guess threads. */
export function ThreadTexture() {
  return (
    <svg
      width={0}
      height={0}
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute" }}
    >
      <defs>
        <pattern id={THREAD_TEXTURE_ID} patternUnits="userSpaceOnUse" width={16} height={16}>
          <image href={THREAD_TEXTURE_SRC} width={16} height={16} preserveAspectRatio="xMidYMid slice" />
        </pattern>
        <pattern id={USER_THREAD_TEXTURE_ID} patternUnits="userSpaceOnUse" width={32} height={32}>
          <image href={THREAD_TEXTURE_SRC} width={32} height={32} preserveAspectRatio="xMidYMid slice" />
        </pattern>
      </defs>
    </svg>
  );
}
