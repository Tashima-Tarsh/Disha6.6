"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, CheckCircle2, ChevronDown, CircleAlert, FilePlus2, GitBranch, History, Lightbulb, Loader2, RefreshCw, ShieldCheck, Target, Wrench } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { authFetchHeaders } from "@/lib/utils";
import type { ProjectDesignEntry, ProjectDesignInput, ProjectDesignProject, ProjectDesignProjectSummary } from "@/lib/project-design/types";
import styles from "./project-design.module.css";

const EMPTY: ProjectDesignInput = {
  entry: "idea", title: "", summary: "", goal: "", approach: "", significance: "", knownRisks: [], fixedConstraint: "", timeframe: "4 weeks", successMeasure: "",
};
const ENTRY_OPTIONS: Array<{ id: ProjectDesignEntry; title: string; detail: string; icon: typeof Lightbulb }> = [
  { id: "idea", title: "Pitch an idea", detail: "Find the important problem inside a new project.", icon: Lightbulb },
  { id: "problem", title: "Troubleshoot a project", detail: "Locate the stuck assumption and a way forward.", icon: Wrench },
  { id: "strategy", title: "Make a strategic choice", detail: "Compare impact, feasibility and reversible risk.", icon: GitBranch },
];
const EXAMPLE: ProjectDesignInput = {
  entry: "idea",
  title: "Breach intelligence that analysts can trust",
  summary: "Evaluate whether a bounded public-source breach research workflow can save analyst time without obscuring provenance.",
  goal: "Reduce the time needed to assess a public breach claim from manual cross-checking to a reviewed, source-linked brief.",
  approach: "Start with two approved public datasets, normalize their records, preserve source pointers, and compare analyst review against the current manual workflow.",
  significance: "Analysts could spend more time evaluating claims and less time assembling disconnected records, while keeping uncertainty visible.",
  knownRisks: ["Source coverage may be too incomplete for representative evaluation", "Record normalization may create false matches"],
  fixedConstraint: "Use passive public sources only; no credential access or active target probing.",
  timeframe: "4 weeks",
  successMeasure: "Two independent reviewers assess 20 historical claims; at least 90% of records retain a valid source pointer and review time decreases without an increase in unsupported conclusions.",
};

type View = "compose" | "brief";

function inputFromProject(project: ProjectDesignProject, revision?: number): ProjectDesignInput {
  const found = project.revisions.find(item => item.revision === (revision ?? project.currentRevision));
  return found?.input ?? EMPTY;
}

export function ProjectDesignClient() {
  const [view, setView] = useState<View>("compose");
  const [input, setInput] = useState<ProjectDesignInput>(() => ({ ...EMPTY, knownRisks: [] }));
  const [riskText, setRiskText] = useState("");
  const [project, setProject] = useState<ProjectDesignProject | null>(null);
  const [projects, setProjects] = useState<ProjectDesignProjectSummary[]>([]);
  const [displayRevision, setDisplayRevision] = useState(1);
  const [loadingList, setLoadingList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approvalText, setApprovalText] = useState("");

  const loadProjects = useCallback(async () => {
    setLoadingList(true);
    try {
      const response = await fetch("/api/v1/project-design", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not load project designs");
      setProjects(payload.projects ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load project designs");
    } finally { setLoadingList(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProjects(), 0);
    return () => window.clearTimeout(timer);
  }, [loadProjects]);

  function update<K extends keyof ProjectDesignInput>(key: K, value: ProjectDesignInput[K]) {
    setInput(current => ({ ...current, [key]: value }));
    setError(""); setNotice("");
  }

  function startNew() {
    setProject(null); setInput(EMPTY); setRiskText(""); setView("compose"); setError(""); setNotice(""); setShowHistory(false); setApproveOpen(false);
  }

  async function openProject(id: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/v1/project-design/${id}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not open project");
      const next = payload.project as ProjectDesignProject;
      setProject(next); setDisplayRevision(next.currentRevision); setInput(inputFromProject(next));
      setRiskText(inputFromProject(next).knownRisks.join("\n")); setView("brief"); setShowHistory(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open project"); }
    finally { setBusy(false); }
  }

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (input.title.trim().length < 3 || input.summary.trim().length < 12 || !input.goal.trim() || !input.approach.trim() || !input.significance.trim() || input.fixedConstraint.trim().length < 3 || !input.successMeasure.trim()) {
      setError("Complete every planning field so the brief has an explicit goal, method, impact, constraint and success measure."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const editingCurrent = project && displayRevision === project.currentRevision;
      const response = await fetch(editingCurrent ? `/api/v1/project-design/${project.id}` : "/api/v1/project-design", {
        method: editingCurrent ? "PATCH" : "POST",
        headers: authFetchHeaders(),
        body: JSON.stringify(editingCurrent ? { expectedRevision: project.currentRevision, input } : { input }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not save this project");
      const next = payload.project as ProjectDesignProject;
      setProject(next); setDisplayRevision(next.currentRevision); setInput(inputFromProject(next)); setView("brief");
      setNotice(`Revision ${next.currentRevision} saved as an immutable planning brief.`);
      await loadProjects();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this project"); }
    finally { setBusy(false); }
  }

  async function approve() {
    if (!project || approvalText !== "I reviewed the assumptions and evidence gaps") return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/v1/project-design/${project.id}/approve`, { method: "POST", headers: authFetchHeaders(), body: JSON.stringify({ expectedRevision: project.currentRevision, confirmation: approvalText }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not approve this revision");
      const next = payload.project as ProjectDesignProject;
      setProject(next); setDisplayRevision(next.currentRevision); setApproveOpen(false); setApprovalText("");
      setNotice(`Revision ${next.currentRevision} approved by ${next.approvedBy}. This is a planning approval, not evidence of project feasibility.`); await loadProjects();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not approve this revision"); }
    finally { setBusy(false); }
  }

  const shownRevision = project?.revisions.find(item => item.revision === displayRevision) ?? project?.revisions.at(-1);
  const brief = shownRevision?.brief;
  const approved = Boolean(shownRevision?.approvedBy && shownRevision.approvedAt);
  const investigationQuery = project ? `${project.title}: ${shownRevision?.input.goal ?? ""}` : "";

  return <div className={styles.page}>
    <header className={styles.hero}>
      <div><p className={styles.eyebrow}>THE PROJECT DESIGN STUDIO · BEFORE EXECUTION</p><h1>Choose a problem<br /><em>worth solving.</em></h1><p className={styles.intro}>Shape the question. Name what could be wrong. Decide what evidence would change your mind. DISHA keeps the plan separate from the proof.</p></div>
      <div className={styles.heroAside}><span>PROBLEM CHOICE &gt; EXECUTION QUALITY</span><p>One fixed constraint.<br />Explicit uncertainty.<br />A human at the gate.</p><button className={styles.newButton} onClick={startNew}><FilePlus2 size={15} />New project design</button></div>
    </header>

    <div className={styles.workspace}>
      <aside className={styles.library} aria-label="Saved project designs">
        <div className={styles.libraryHead}><span>YOUR DESIGN LIBRARY</span><button onClick={() => void loadProjects()} aria-label="Refresh project library" disabled={loadingList}><RefreshCw size={13} className={loadingList ? styles.spin : ""} /></button></div>
        {loadingList ? <p className={styles.libraryEmpty}>Opening your library…</p> : projects.length === 0 ? <div className={styles.libraryEmpty}><Target size={22} /><p>No project designs yet.</p><span>A saved brief and its revisions will appear here.</span></div> : <div className={styles.projectList}>{projects.map(item => <button key={item.id} onClick={() => void openProject(item.id)} className={project?.id === item.id ? styles.projectActive : styles.projectItem}><span className={styles.projectStatus}>{item.status === "approved" ? <Check size={10} /> : null}{item.status}</span><strong>{item.title}</strong><small>Revision {item.currentRevision} · {new Date(item.updatedAt).toLocaleDateString()}</small></button>)}</div>}
        <div className={styles.libraryFoot}><ShieldCheck size={15} /><p>{projects[0]?.persistence === "postgresql" ? "Stored in PostgreSQL. Revisions are preserved." : "Development memory store. Configure DATABASE_URL for durable storage."}</p></div>
      </aside>

      <main className={styles.main}>
        {error && <div className={styles.error} role="alert"><CircleAlert size={17} /><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
        {notice && <div className={styles.notice} role="status"><CheckCircle2 size={17} /><span>{notice}</span></div>}
        {view === "compose" ? <form className={styles.composer} onSubmit={save}>
          <div className={styles.stepHead}><span>01</span><div><p>WHERE ARE YOU STARTING?</p><h2>Bring the real question, not a polished pitch.</h2></div></div>
          <div className={styles.entryGrid}>{ENTRY_OPTIONS.map(option => <button type="button" key={option.id} className={input.entry === option.id ? styles.entryActive : styles.entryCard} onClick={() => update("entry", option.id)} aria-pressed={input.entry === option.id}><option.icon size={20} /><strong>{option.title}</strong><span>{option.detail}</span></button>)}</div>
          <div className={styles.formBody}>
            <div className={styles.formTitle}><span>02 / THE SHORT VERSION</span><button id="project-design-example" type="button" onClick={() => { setInput(EXAMPLE); setRiskText(EXAMPLE.knownRisks.join("\n")); }}>Use an example <ArrowRight size={12} /></button></div>
            <label className={styles.field}><span>Working title</span><input value={input.title} onChange={event => update("title", event.target.value)} maxLength={160} placeholder="What are you trying to understand or change?" required /></label>
            <label className={styles.field}><span>In one or two sentences</span><textarea value={input.summary} onChange={event => update("summary", event.target.value)} rows={3} placeholder="The unpolished version is welcome. What is the idea, problem or decision?" required /></label>
            <div className={styles.twoFields}>
              <label className={styles.field}><span>{input.entry === "problem" ? "The overall goal" : "What exactly do you want to do?"}</span><textarea value={input.goal} onChange={event => update("goal", event.target.value)} rows={4} placeholder="Name the intended outcome and who it matters to." required /></label>
              <label className={styles.field}><span>{input.entry === "problem" ? "What went wrong, and what have you tried?" : "How do you currently plan to do it?"}</span><textarea value={input.approach} onChange={event => update("approach", event.target.value)} rows={4} placeholder="The current method, assumptions, or attempted fixes." required /></label>
            </div>
            <label className={styles.field}><span>If it works, why will it matter?</span><textarea value={input.significance} onChange={event => update("significance", event.target.value)} rows={3} placeholder="Describe the meaningful change, not just the deliverable." required /></label>
            <label className={styles.field}><span>Known risks <small>one per line; leave blank if unsure</small></span><textarea value={riskText} onChange={event => { setRiskText(event.target.value); update("knownRisks", event.target.value.split("\n").map(item => item.trim()).filter(Boolean).slice(0, 12)); }} rows={3} placeholder="What could make this fail, mislead, or cost more than expected?" /></label>
            <div className={styles.stepHead}><span>03</span><div><p>SET THE TERMS OF THE TEST</p><h2>Fix one constraint. Let the rest teach you.</h2></div></div>
            <label className={styles.field}><span>The constraint you will not silently relax</span><input value={input.fixedConstraint} onChange={event => update("fixedConstraint", event.target.value)} placeholder="e.g. Passive public sources only; no active probing." required /></label>
            <div className={styles.constraintRow}><label className={styles.field}><span>First decision review</span><input value={input.timeframe} onChange={event => update("timeframe", event.target.value)} maxLength={80} required /></label><label className={`${styles.field} ${styles.measureField}`}><span>What result would count as success?</span><textarea value={input.successMeasure} onChange={event => update("successMeasure", event.target.value)} rows={3} placeholder="A measure, comparison, acceptance gate or observable decision—not a vague aspiration." required /></label></div>
            <div className={styles.submitRow}><p><ShieldCheck size={14} />Creates a planning brief. No sources are searched and no project actions are executed.</p><button id="project-design-save" className={styles.primary} type="submit" disabled={busy}>{busy ? <Loader2 size={16} className={styles.spin} /> : <ArrowRight size={16} />}{project && displayRevision === project.currentRevision ? "Save as next revision" : "Design the research brief"}</button></div>
          </div>
        </form> : project && brief && shownRevision ? <section className={styles.brief}>
          <div className={styles.briefToolbar}><button onClick={() => setView("compose")}><ArrowLeft size={14} />{displayRevision === project.currentRevision ? "Edit as next revision" : "Return to editor"}</button><div><span className={styles.revisionBadge}>REVISION {displayRevision}</span>{approved && <span className={styles.approvedBadge}><Check size={12} />HUMAN APPROVED</span>}</div></div>
          <header className={styles.briefHeader}><p>{brief.framing.entry === "idea" ? "RESEARCH IDEA" : brief.framing.entry === "problem" ? "PROJECT TROUBLESHOOTING" : "STRATEGIC DECISION"} · PLANNING HYPOTHESIS</p><h2>{shownRevision.input.title}</h2><blockquote>{brief.framing.researchQuestion}</blockquote><p>{brief.framing.executiveSummary}</p><div className={styles.axisGrid}><div><span>IMPACT IF SUCCESSFUL</span><strong>{brief.framing.impact}</strong><small>Analyst framing, not a measured outcome</small></div><div><span>FEASIBILITY</span><strong>{brief.framing.feasibility}</strong><small>Not established until A1 has evidence</small></div><div><span>FIXED PARAMETER</span><strong>{brief.framing.fixedConstraint}</strong><small>Flexible: method, test sequence, stopping point</small></div></div></header>

          <section className={styles.briefSection}><div className={styles.sectionTitle}><span>01</span><div><h3>Assumptions before conclusions</h3><p>These are unverified statements to test—not findings.</p></div></div><div className={styles.assumptionGrid}>{brief.assumptions.map(item => <article key={item.id}><span>{item.id} · {item.status}</span><h4>{item.statement}</h4><p><strong>Evidence required</strong>{item.evidenceRequired}</p></article>)}</div></section>

          <section className={styles.briefSection}><div className={styles.sectionTitle}><span>02</span><div><h3>Befriend the risk. Do not hide it.</h3><p>Each risk gets a mitigation and an observable warning sign.</p></div></div><div className={styles.riskTable} role="table" aria-label="Project risk assessment"><div className={styles.riskHeader} role="row"><span>Risk</span><span>Severity</span><span>Mitigation and trigger</span></div>{brief.risks.map(item => <div className={styles.riskRow} role="row" key={item.id}><div><small>{item.id}</small><strong>{item.risk}</strong></div><span className={styles[`risk_${item.severity}`]}>{item.severity}</span><div><p>{item.mitigation}</p><small>TRIGGER · {item.trigger}</small></div></div>)}</div></section>

          <section className={styles.briefSection}><div className={styles.sectionTitle}><span>03</span><div><h3>The optimization function</h3><p>Decide what “better” means before running the project.</p></div></div><div className={styles.metricGrid}>{brief.metrics.map(item => <article key={item.id}><span>{item.id}</span><h4>{item.outcome}</h4><p>{item.measure}</p><div><Target size={13} />{item.acceptanceGate}</div></article>)}</div></section>

          <section className={styles.briefSection}><div className={styles.sectionTitle}><span>04</span><div><h3>Decision points, not autopilot</h3><p>A gate is a choice made by a person with the observed result in view.</p></div></div><div className={styles.decisionList}>{brief.decisions.map(item => <article key={item.id}><span className={styles.gate}>{item.gate}</span><div><h4>{item.id} · {item.question}</h4><p>{item.rationale}</p><strong>Next step</strong><p>{item.nextStep}</p></div></article>)}</div><div className={styles.contingencies}><h4>If the preferred path fails</h4><ul>{brief.contingencies.map((item, index) => <li key={index}>{item}</li>)}</ul></div></section>

          <footer className={styles.briefFooter}>
            <div className={styles.integrity}><ShieldCheck size={19} /><div><strong>Deterministic framework · validated structured output</strong><p>No AI provider was called. No feasibility, source access or project success is claimed.</p><code title={shownRevision.briefHash}>BRIEF SHA-256 · {shownRevision.briefHash.slice(0, 24)}…</code><span>Saved by {shownRevision.createdBy} · {new Date(shownRevision.createdAt).toLocaleString()}</span>{shownRevision.approvedBy && shownRevision.approvedAt && <span>Planning approved by {shownRevision.approvedBy} · {new Date(shownRevision.approvedAt).toLocaleString()}</span>}</div></div>
            <div className={styles.briefActions}><button className={styles.secondary} onClick={() => { setView("compose"); setInput(inputFromProject(project, displayRevision)); setRiskText(inputFromProject(project, displayRevision).knownRisks.join("\n")); }}>Create next revision</button><button id="project-design-approve" className={styles.primary} disabled={busy || displayRevision !== project.currentRevision || project.status === "approved"} onClick={() => setApproveOpen(true)}><CheckCircle2 size={15} />{project.status === "approved" ? "Revision approved" : "Review & approve"}</button><Link className={styles.investigateLink} href={`/investigate?q=${encodeURIComponent(investigationQuery)}`}>Open investigation desk<ArrowUpRight size={14} /></Link></div>
          </footer>
          <button className={styles.historyToggle} onClick={() => setShowHistory(value => !value)} aria-expanded={showHistory}><History size={15} />Revision history ({project.revisions.length})<ChevronDown size={14} /></button>
          {showHistory && <div className={styles.history}>{[...project.revisions].reverse().map(item => <button key={item.revision} onClick={() => { setDisplayRevision(item.revision); setInput(inputFromProject(project, item.revision)); setRiskText(item.input.knownRisks.join("\n")); }} className={displayRevision === item.revision ? styles.historyActive : ""}><span>R{item.revision}</span><div><strong>{item.input.title}</strong><small>{item.createdBy} · {new Date(item.createdAt).toLocaleString()}</small></div><code>{item.briefHash.slice(0, 10)}</code>{project.approvedRevision === item.revision && <Check size={14} />}</button>)}</div>}
        </section> : null}
      </main>
    </div>
    <footer className={styles.pageFoot}><p>Framework adapted from Fischbach &amp; Walsh (Cell, 2024), using the supplied skill overview. Detailed reference files were not supplied.</p><span>Planning is not proof. Approval is not execution authorization.</span></footer>

    {approveOpen && project && <div className={styles.modalBackdrop} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setApproveOpen(false); }}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="approval-title"><p className={styles.eyebrow}>HUMAN DECISION GATE</p><h2 id="approval-title">Approve revision {project.currentRevision}?</h2><p>You are approving the <strong>research plan</strong>: its question, constraints, risk gates and success measures. You are not certifying that its assumptions are true or authorizing an investigation.</p><div className={styles.approvalChecklist}><span><Check size={13} />{brief?.assumptions.length ?? 0} assumptions remain explicitly unverified</span><span><Check size={13} />{brief?.risks.length ?? 0} risks have mitigations and triggers</span><span><Check size={13} />{brief?.decisions.length ?? 0} decisions require observed evidence</span></div><label className={styles.field}><span>Type the confirmation exactly</span><input id="project-design-confirmation" autoFocus value={approvalText} onChange={event => setApprovalText(event.target.value)} placeholder="I reviewed the assumptions and evidence gaps" /></label><div className={styles.modalActions}><button className={styles.secondary} onClick={() => setApproveOpen(false)}>Keep reviewing</button><button id="project-design-confirm-approval" className={styles.primary} disabled={busy || approvalText !== "I reviewed the assumptions and evidence gaps"} onClick={() => void approve()}>{busy ? <Loader2 size={15} className={styles.spin} /> : <Check size={15} />}Approve planning brief</button></div></section></div>}
  </div>;
}
