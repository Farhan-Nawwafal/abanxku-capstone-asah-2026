"use client";
import { useEffect, useRef, useState } from "react";

/** A new filter never displays data belonging to an earlier response. */
export function useQuery<T>(
  path: string,
  revision = 0,
  typingValue?: string | number,
) {
  const previousInput = useRef(typingValue);
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: string;
  }>({ path: "" });
  useEffect(() => {
    const controller = new AbortController();
    const typing = previousInput.current !== typingValue;
    previousInput.current = typingValue;
    const load = async () => {
      try {
        const response = await fetch(`/api/${path}`, {
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Data belum dapat dimuat.");
        if (!controller.signal.aborted) setState({ path, data });
      } catch (error) {
        if (!controller.signal.aborted)
          setState({ path, error: (error as Error).message });
      }
    };
    // Only text and numeric input need a pause between keystrokes.
    const timer = typing ? setTimeout(load, 200) : undefined;
    if (!typing) void load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, revision, typingValue]);
  return {
    data: state.path === path ? state.data : undefined,
    error: state.path === path ? state.error : undefined,
    loading: state.path !== path,
  };
}
