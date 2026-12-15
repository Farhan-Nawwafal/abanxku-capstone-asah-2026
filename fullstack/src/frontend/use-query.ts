"use client";
import { useEffect, useRef, useState } from "react";
import { useReadPool } from "./workspace-queries";

/** A new filter never displays data belonging to an earlier response. */
export function useQuery<T>(
  path: string | null,
  revision = 0,
  typingValue?: string | number,
) {
  const pool = useReadPool();
  const previousInput = useRef(typingValue);
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: string;
  }>({ path: "" });
  useEffect(() => {
    const typing = previousInput.current !== typingValue;
    previousInput.current = typingValue;
    if (!path) return;
    let subscribed = true;
    let release: (() => void) | undefined;
    const load = async () => {
      try {
        const request = pool.acquire<T>(path, revision);
        release = request.release;
        const data = await request.promise;
        if (subscribed) setState({ path, data });
      } catch (error) {
        if (subscribed) setState({ path, error: (error as Error).message });
      }
    };
    const timer = typing ? setTimeout(load, 200) : undefined;
    if (!typing) void load();
    return () => {
      subscribed = false;
      clearTimeout(timer);
      release?.();
    };
  }, [path, revision, typingValue, pool]);
  return {
    data: state.path === path ? state.data : undefined,
    error: state.path === path ? state.error : undefined,
    loading: path !== null && state.path !== path,
  };
}
