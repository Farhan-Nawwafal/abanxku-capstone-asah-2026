"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ReadPool } from "@/lib/read-pool";
import { api } from "@/lib/client";

const Reads = createContext<ReadPool | null>(null);
const createPool = () =>
  new ReadPool((path, signal) => api(path, "GET", undefined, signal));

export function WorkspaceQueries({ children }: { children: ReactNode }) {
  const [pool] = useState(createPool);
  return <Reads.Provider value={pool}>{children}</Reads.Provider>;
}

export function useReadPool() {
  const shared = useContext(Reads);
  const [pool] = useState(() => shared ?? createPool());
  return shared ?? pool;
}
