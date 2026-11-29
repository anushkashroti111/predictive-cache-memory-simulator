import { useCallback, useEffect, useState } from "react";
import { Activity, Gauge, Hash, Layers, Play, RotateCcw, Target, Timer, Trophy, XCircle } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { compare, runOne, trace } from "./api";
import type { CompareRow, DatasetSource, Policy, RunResult, Trace, Workload } from "./api";

const SIZES = [1000, 10000, 50000, 500000];
const NAMES: Record<string, string> = {
  random: "Random",
  looping: "Looping",
  zipfian: "Zipfian",
  clothing: "E-Shop Clothing",
};
const COLORS: Record<string, string> = {
  random: "#8b7cf6",
  looping: "#f59e6b",
  zipfian: "#4fd18b",
  clothing: "#38bdf8",
};
const fmt = (n: number) => n.toLocaleString("en-US");

function Card({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{icon}<span>{label}</span></div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

export default function App() {
  const [dataset, setDataset] = useState<DatasetSource>("huggingface");
  const [syntheticPattern, setSyntheticPattern] = useState<"random" | "looping" | "zipfian">("zipfian");
  const [size, setSize] = useState(50000);
  const [topK, setTopK] = useState(20);
  const [seed, setSeed] = useState(42);
  const [policy, setPolicy] = useState<Policy>("frequency_recency");
  const [result, setResult] = useState<RunResult | null>(null);
  const [rows, setRows] = useState<CompareRow[]>([]);
  const [tr, setTr] = useState<Trace | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<"Ready" | "Running" | "Complete" | "Error">("Ready");

  const activeWorkload: Workload = dataset === "clothing" ? "clothing" : syntheticPattern;

  const run = useCallback(async () => {
    setStatus("Running"); setPlaying(false);
    try {
      const params = { workload: activeWorkload, size, seed, policy, top_k: topK };
      const [r, c, t] = await Promise.all([
        runOne(params),
        compare({ size, seed, policy }),
        trace({ workload: activeWorkload, size, seed, policy, steps: 200 }),
      ]);
      setResult(r); setRows(c); setTr(t); setStep(0); setStatus("Complete");
    } catch { setStatus("Error"); }
  }, [activeWorkload, size, seed, policy, topK]);

  useEffect(() => { run(); /* first load */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing || !tr) return;
    const id = setInterval(() => setStep((s) => (s + 1 < tr.rows.length ? s + 1 : (setPlaying(false), s))), 350);
    return () => clearInterval(id);
  }, [playing, tr]);

  const reset = () => {
    setDataset("huggingface");
    setSyntheticPattern("zipfian");
    setSize(50000);
    setTopK(20);
    setSeed(42);
    setPolicy("frequency_recency");
  };

  const cur = tr?.rows[step];
  const chart = rows.map((r) => ({ name: NAMES[r.workload] ?? r.workload, accuracy: r.accuracy, ms: r.latency_ms, key: r.workload }));
  const policyLabel = policy === "transition" ? "Transition policy" : "Frequency + recency";

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <div className="logo"><Layers size={20} /></div>
          <div>
            <h1>Predictive Cache &amp; Memory Access Simulator</h1>
            <p>Frequency/recency analysis with Hash Tables and Heaps</p>
          </div>
        </div>
        <div className="actions">
          <span className="status"><i className={status} />{status}</span>
          <button className="ghost" onClick={reset}><RotateCcw size={16} />Reset</button>
          <button className="primary" onClick={run}><Activity size={16} />Run Simulation</button>
        </div>
      </header>

      <main className="grid">
        <aside className="card controls">
          <div className="eyebrow">Configuration</div>
          <h2>Simulation controls</h2>

          <label>Dataset source
            <select value={dataset} onChange={(e) => setDataset(e.target.value as DatasetSource)}>
              <option value="huggingface">Hugging Face / Synthetic Suite</option>
              <option value="clothing">UCI E-Shop Clothing 2008 (Raw)</option>
            </select>
          </label>

          {dataset === "huggingface" ? (
            <label>Traffic pattern
              <select
                value={syntheticPattern}
                onChange={(e) => setSyntheticPattern(e.target.value as "random" | "looping" | "zipfian")}
              >
                <option value="random">Random</option>
                <option value="looping">Looping</option>
                <option value="zipfian">Zipfian</option>
              </select>
            </label>
          ) : (
            <div style={{ fontSize: "12px", color: "var(--mut)", marginBottom: "12px", padding: "10px 12px", background: "#0f1219", border: "1px solid var(--line)", borderRadius: "8px" }}>
              Raw sequential clickstream (165,474 clicks). Synthetic patterns and seeding are disabled.
            </div>
          )}

          <label>Prediction policy
            <select value={policy} onChange={(e) => setPolicy(e.target.value as Policy)}>
              <option value="frequency_recency">Frequency + recency</option>
              <option value="transition">Transition (previous page)</option>
            </select>
          </label>

          {dataset === "huggingface" && (
            <label>Input size
              <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {SIZES.map((s) => <option key={s} value={s}>{fmt(s)} accesses</option>)}
              </select>
            </label>
          )}

          <label>Top-K items
            <input type="number" min={1} max={100} value={topK} onChange={(e) => setTopK(Number(e.target.value) || 1)} />
          </label>

          {dataset === "huggingface" && (
            <label>Seed
              <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} />
            </label>
          )}

          <button className="primary wide" onClick={run}><Play size={15} />Run selected dataset</button>
        </aside>

        <section className="stats">
          <Card icon={<Hash size={15} />} label="Total Accesses" value={result ? fmt(result.input_accesses) : "-"} />
          <Card icon={<Trophy size={15} />} label="Prediction Hits" value={result ? fmt(result.hits) : "-"} />
          <Card icon={<XCircle size={15} />} label="Prediction Misses" value={result ? fmt(result.misses) : "-"} />
          <Card icon={<Gauge size={15} />} label="Prediction Accuracy" value={result ? `${result.accuracy.toFixed(2)}%` : "-"} />
          <Card icon={<Timer size={15} />} label="Execution Time" value={result ? `${result.latency_ms.toFixed(2)} ms` : "-"} />
        </section>

        <section className="card trace">
          <div className="eyebrow">Step by step · {policyLabel}</div>
          <h2>Request trace</h2>
          {cur && tr ? (
            <>
              <div className="trace-controls">
                <button className="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))}>Prev</button>
                <button className="ghost" onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</button>
                <button className="ghost" onClick={() => setStep((s) => Math.min(tr.rows.length - 1, s + 1))}>Next</button>
                <input type="range" min={0} max={tr.rows.length - 1} value={step} onChange={(e) => setStep(Number(e.target.value))} />
                <span className="muted">Step {cur.step} of {tr.rows.length}</span>
              </div>
              <div className="trace-grid">
                <div><span className="k">Incoming URL</span><b className="mono">{cur.url}</b></div>
                <div><span className="k">Hash bucket</span><b>{cur.bucket} <span className="muted">of {fmt(tr.buckets)}</span></b></div>
                <div><span className="k">Predicted</span><b className="mono">{cur.predicted ?? "none (warm-up)"}</b></div>
                <div><span className="k">Result</span><b className={`badge ${cur.result}`}>{cur.result === "warm-up" ? "Warm-up" : cur.result === "hit" ? "Correct" : "Incorrect"}</b></div>
                <div><span className="k">Frequency now</span><b>{cur.frequency}</b></div>
                <div><span className="k">Heap root</span><b className="mono">{cur.heap_root}</b></div>
                <div><span className="k">Heap size</span><b>{cur.heap_size}</b></div>
                <div><span className="k">Score so far</span><b>{cur.hits} / {cur.scored}</b></div>
              </div>
            </>
          ) : <p className="muted">Run a simulation to see the trace.</p>}
        </section>

        <section className="card topk">
          <div className="eyebrow">Heap</div>
          <h2>Top-{result?.top_k.length ?? topK} most frequent pages</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>#</th><th>Page</th><th>Frequency</th><th>Last access</th></tr></thead>
              <tbody>{result?.top_k.map((t) => (
                <tr key={t.rank}><td>{t.rank}</td><td className="mono">{t.url}</td><td>{fmt(t.frequency)}</td><td>{fmt(t.last_accessed)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>

        <div className="charts">
        <section className="card chart">
          <div className="eyebrow">Comparison · {policyLabel}</div>
          <h2>Prediction accuracy</h2>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={chart} margin={{ top: 14, right: 12, left: -8, bottom: 0 }}>
              <CartesianGrid stroke="#262a36" vertical={false} />
              <XAxis dataKey="name" stroke="#8a90a2" tickLine={false} />
              <YAxis stroke="#8a90a2" tickLine={false} unit="%" domain={[0, 100]} />
              <Tooltip contentStyle={{ background: "#14161d", border: "1px solid #2a2e3a" }} formatter={(v: number) => [`${v}%`, "Accuracy"]} />
              <Bar dataKey="accuracy" radius={[6, 6, 0, 0]} label={{ position: "top", fill: "#c9cddb", fontSize: 12, formatter: (v: number) => `${v}%` }}>
                {chart.map((c) => <Cell key={c.key} fill={COLORS[c.key]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart">
          <div className="eyebrow">Performance</div>
          <h2>Runtime comparison</h2>
          <ResponsiveContainer width="100%" height={210}>
            <LineChart data={chart} margin={{ top: 14, right: 18, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#262a36" vertical={false} />
              <XAxis dataKey="name" stroke="#8a90a2" tickLine={false} />
              <YAxis stroke="#8a90a2" tickLine={false} unit=" ms" width={70} />
              <Tooltip contentStyle={{ background: "#14161d", border: "1px solid #2a2e3a" }} formatter={(v: number) => [`${v} ms`, "Runtime"]} />
              <Line type="monotone" dataKey="ms" stroke="#8b7cf6" strokeWidth={2.5} dot={{ r: 4, fill: "#8b7cf6" }} />
            </LineChart>
          </ResponsiveContainer>
        </section>
        </div>
      </main>
      <footer className="foot"><Target size={14} /> Runs the same simulator code as the command line: hash table, max-heap and predictors from <code>src/</code>.</footer>
    </div>
  );
}