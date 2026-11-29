export type Policy = "frequency_recency" | "transition";
export type DatasetSource = "huggingface" | "clothing";
export type Workload = "random" | "looping" | "zipfian" | "clothing";

export interface RunResult {
  workload: string;
  policy: Policy;
  input_accesses: number;
  unique_urls: number;
  hits: number;
  misses: number;
  accuracy: number;
  latency_ms: number;
  top_k: { rank: number; url: string; frequency: number; last_accessed: number }[];
}

export interface CompareRow {
  workload: string;
  accuracy: number;
  latency_ms: number;
  hits: number;
  misses: number;
}

export interface TraceRow {
  step: number;
  url: string;
  bucket: number;
  predicted: string | null;
  result: "hit" | "miss" | "warm-up";
  frequency: number;
  heap_root: string;
  heap_size: number;
  hits: number;
  scored: number;
}

export interface Trace {
  buckets: number;
  rows: TraceRow[];
}

async function get<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const res = await fetch(`/api/${path}?${qs}`);
  if (!res.ok) throw new Error(`${path} failed (${res.status})`);
  return res.json();
}

export const runOne = (p: Record<string, string | number>) => get<RunResult>("run", p);
export const compare = (p: Record<string, string | number>) => get<CompareRow[]>("compare", p);
export const trace = (p: Record<string, string | number>) => get<Trace>("trace", p);