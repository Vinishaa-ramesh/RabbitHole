/**
 * useSSE — opens an EventSource stream for a session and feeds events
 * into the Zustand store. Reconnects up to 3 times with exponential backoff.
 */

import { useEffect, useRef, useState } from "react";
import { useSessionStore } from "../store/sessionStore";
import type { SSEEvent } from "../types";
import { apiUrl } from "../lib/api";

export type SSEStatus = "connecting" | "open" | "closed" | "error";

const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 1000;

export function useSSE(sessionId: string): { status: SSEStatus } {
  const [status, setStatus] = useState<SSEStatus>("connecting");
  const applySSEEvent = useSessionStore((s) => s.applySSEEvent);
  const retryCount = useRef(0);
  const esRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!sessionId) return;

    function connect() {
      const es = new EventSource(apiUrl(`/story/stream/${sessionId}`));
      esRef.current = es;
      setStatus("connecting");

      es.onopen = () => {
        setStatus("open");
        retryCount.current = 0;
      };

      es.onmessage = (event) => {
        try {
          const parsed: SSEEvent = JSON.parse(event.data);
          applySSEEvent(parsed);
          if (parsed.type === "pipeline.complete" || parsed.type === "pipeline.error") {
            es.close();
            setStatus("closed");
          }
        } catch {
          // ignore malformed frames
        }
      };

      es.onerror = () => {
        es.close();
        if (retryCount.current < MAX_RETRIES) {
          const delay = BASE_BACKOFF_MS * Math.pow(2, retryCount.current);
          retryCount.current += 1;
          setStatus("connecting");
          retryTimerRef.current = setTimeout(connect, delay);
        } else {
          setStatus("error");
        }
      };
    }

    connect();

    return () => {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      esRef.current?.close();
    };
  }, [sessionId, applySSEEvent]);

  return { status };
}
