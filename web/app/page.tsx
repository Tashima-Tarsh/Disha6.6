import Link from "next/link";
import { ArrowRight, FileCheck2, Search, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "DISHA 6.6 — Evidence before conclusions",
  description: "A human-reviewed intelligence workspace for public-source research, governed integrations and traceable evidence.",
};

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-5xl flex-col justify-center px-4 py-16">
      <div className="mb-6 flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-cyan-300">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        Evidence before conclusions
      </div>
      <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-slate-100 sm:text-5xl">
        Research with provenance. Decisions with a human in the loop.
      </h1>
      <p className="mt-6 max-w-2xl text-base leading-7 text-slate-300">
        DISHA coordinates public-source analysis, governed integrations and mission evidence. A catalog entry is not a working integration; every operational claim requires configuration and execution evidence.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/workbench" className="inline-flex items-center gap-2 rounded-md bg-cyan-500 px-4 py-2.5 text-sm font-medium text-slate-950 transition hover:bg-cyan-400">
          Open workbench <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href="/login" className="inline-flex items-center gap-2 rounded-md border border-slate-700 px-4 py-2.5 text-sm text-slate-200 transition hover:border-slate-500 hover:bg-slate-900">
          Sign in
        </Link>
      </div>
      <section aria-label="Platform principles" className="mt-16 grid gap-4 border-t border-slate-800 pt-8 sm:grid-cols-3">
        <div className="flex gap-3">
          <Search className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
          <div><h2 className="text-sm font-medium text-slate-200">Bounded research</h2><p className="mt-1 text-sm leading-6 text-slate-400">Authorized inputs and named upstream adapters, not unrelated scans.</p></div>
        </div>
        <div className="flex gap-3">
          <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
          <div><h2 className="text-sm font-medium text-slate-200">Traceable evidence</h2><p className="mt-1 text-sm leading-6 text-slate-400">Observed results, source provenance and integrity checks before verification.</p></div>
        </div>
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
          <div><h2 className="text-sm font-medium text-slate-200">Human review</h2><p className="mt-1 text-sm leading-6 text-slate-400">Sensitive operations and intelligence decisions require appropriate approval.</p></div>
        </div>
      </section>
    </main>
  );
}
