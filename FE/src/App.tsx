import { useEffect, useState } from "react";

type Health = { status: string; time: string };

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<Health>;
      })
      .then(setHealth)
      .catch((err: unknown) => setError(String(err)));
  }, []);

  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <h1 className="text-2xl font-bold text-slate-800">DinoPark</h1>
      <div className="mt-4 inline-block rounded bg-[#51B687] px-4 py-2 text-white">
        {error
          ? `BE unreachable: ${error}`
          : health
            ? `BE ok at ${health.time}`
            : "Checking BE..."}
      </div>
    </main>
  );
}