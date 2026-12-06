'use client';
import { useEffect, useRef, useState } from 'react';
import { Markdown } from './Markdown.jsx';

const api = (path, opts) =>
  fetch('/api/proxy' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts?.headers || {}) },
  }).then((r) => r.json());

function ago(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}

function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return s + 's';
  return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
}

// The same glyph cycle Claude Code's CLI uses while it works.
const SPIN = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];

const MODELS = [
  { value: '', label: 'Default model' },
  { value: 'opus', label: 'Opus' },
  { value: 'sonnet', label: 'Sonnet' },
  { value: 'haiku', label: 'Haiku' },
];
const modelLabel = (m) => MODELS.find((x) => x.value === (m || ''))?.label || m;

function StatusMark({ status, frame }) {
  if (status === 'running') return <span className="mark running" aria-hidden>{SPIN[frame % SPIN.length]}</span>;
  return <span className={`mark ${status}`} aria-hidden>⏺</span>;
}

export function Dashboard() {
  const [health, setHealth] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [tags, setTags] = useState('');
  const [model, setModel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState('');
  const [noting, setNoting] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [frame, setFrame] = useState(0);
  const inputRef = useRef(null);
  const navBtnRef = useRef(null);
  const scrollRef = useRef(null);

  const refresh = async () => {
    try {
      const [h, w, j] = await Promise.all([api('/health'), api('/workers'), api('/jobs')]);
      setHealth(h);
      setWorkers(Array.isArray(w) ? w : []);
      setJobs(Array.isArray(j) ? j : []);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  };

  useEffect(() => {
    setModel(localStorage.getItem('orchestra.model') || '');
    refresh();
    const iv = setInterval(refresh, 2000);
    const es = new EventSource('/api/proxy/events');
    es.addEventListener('update', (e) => {
      try {
        const u = JSON.parse(e.data);
        setUpdates((prev) => [u, ...prev].slice(0, 30));
      } catch {}
    });
    return () => {
      clearInterval(iv);
      es.close();
    };
  }, []);

  const job = jobs.find((j) => j.id === selected) || null;
  const anyRunning = jobs.some((j) => j.status === 'running');

  // Spinner and elapsed time only tick while something is actually running.
  useEffect(() => {
    if (!anyRunning) return;
    const iv = setInterval(() => setFrame((f) => f + 1), 120);
    return () => clearInterval(iv);
  }, [anyRunning]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setNavOpen(false);
        navBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [selected, job?.status]);

  const submit = async () => {
    const p = prompt.trim();
    if (!p || submitting) return;
    setSubmitting(true);
    try {
      const res = await api('/jobs', {
        method: 'POST',
        body: JSON.stringify({
          prompt: p,
          model: model || undefined,
          tags: tags.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setPrompt('');
      if (res?.id) setSelected(res.id);
      refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const sendNote = async () => {
    const s = note.trim();
    if (!s) return;
    await api('/updates', { method: 'POST', body: JSON.stringify({ summary: s }) });
    setNote('');
    setNoting(false);
  };

  const pick = (id) => {
    setSelected(id);
    setNavOpen(false);
    if (!id) setTimeout(() => inputRef.current?.focus(), 0);
  };

  const workerName = (id) => workers.find((w) => w.id === id)?.name || (id ? id.slice(0, 6) : '');
  const onlineCount = workers.filter((w) => w.online).length;
  const jobUpdate = job && updates.find((u) => u.jobId === job.id);

  return (
    <div className={`app ${navOpen ? 'nav-open' : ''}`}>
      <aside className="sidebar" aria-label="Jobs and workers">
        <div className="sb-top">
          <span className="product">Orchestra</span>
          <button className="new-job" onClick={() => pick(null)} aria-current={!selected ? 'page' : undefined}>
            <span aria-hidden>+</span> New job
          </button>
        </div>

        <nav className="sb-scroll">
          <div className="sb-label">Jobs</div>
          {jobs.length === 0 ? (
            <p className="sb-empty">Jobs you dispatch show up here.</p>
          ) : (
            jobs.slice(0, 60).map((j) => (
              <button
                key={j.id}
                className="job-row"
                aria-current={j.id === selected ? 'page' : undefined}
                onClick={() => pick(j.id)}
              >
                <StatusMark status={j.status} frame={frame} />
                <span className="title">{j.prompt.replace(/\s+/g, ' ')}</span>
                <span className="when">{ago(j.createdAt)}</span>
              </button>
            ))
          )}

          <div className="sb-label">
            Workers <span className="count">{onlineCount} of {workers.length} online</span>
          </div>
          {workers.length === 0 ? (
            <p className="sb-empty">
              None yet. Run <code>./client.sh</code> on each machine with a Claude account.
            </p>
          ) : (
            workers.map((w) => (
              <div className="worker-row" key={w.id} title={w.id}>
                <span className={`dot ${w.online ? 'on' : 'off'}`} aria-label={w.online ? 'online' : 'offline'} />
                <span className="name">{w.name}</span>
                <span className="load">
                  {!w.online ? 'offline' : w.current ? 'working' : 'idle'}
                  {w.queue?.length ? ` · ${w.queue.length} queued` : ` · ${w.done} done`}
                </span>
              </div>
            ))
          )}
        </nav>
      </aside>

      <button className="scrim" aria-hidden tabIndex={-1} onClick={() => setNavOpen(false)} />

      <main className="main">
        <header className="topbar">
          <button
            ref={navBtnRef}
            className="nav-toggle"
            aria-label="Show jobs"
            aria-expanded={navOpen}
            onClick={() => setNavOpen((o) => !o)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" fill="none" />
            </svg>
          </button>
          <h1 className="top-title">{job ? job.prompt.replace(/\s+/g, ' ') : 'New job'}</h1>
          <span className="top-meta">
            {offline ? (
              <span className="warn">Coordinator unreachable</span>
            ) : (
              <>
                {onlineCount} worker{onlineCount === 1 ? '' : 's'} online · {health?.queued ?? 0} queued
              </>
            )}
          </span>
        </header>

        <div className="scroll" ref={scrollRef}>
          <div className="column">
            {job ? (
              <Transcript job={job} frame={frame} nameOf={workerName} update={jobUpdate} />
            ) : (
              <Welcome
                workers={workers}
                updates={updates}
                noting={noting}
                setNoting={setNoting}
                note={note}
                setNote={setNote}
                sendNote={sendNote}
              />
            )}
          </div>
        </div>

        <div className="composer-dock">
          <div className="column">
            <div className="composer">
              <textarea
                ref={inputRef}
                rows={2}
                aria-label="Describe a change for the next free Claude worker"
                placeholder={job ? 'Dispatch another job…' : 'Describe a change for the next free Claude worker…'}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="composer-row">
                <select
                  className="model"
                  aria-label="Model"
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    localStorage.setItem('orchestra.model', e.target.value);
                  }}
                >
                  {MODELS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                <label className="tags">
                  <span>Tags</span>
                  <input
                    name="tags"
                    placeholder="any worker"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                  />
                </label>
                <span className="hint">Enter to dispatch · Shift+Enter for a new line</span>
                <button
                  className="send"
                  onClick={submit}
                  disabled={submitting || !prompt.trim()}
                  aria-label="Dispatch job"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function Transcript({ job, frame, nameOf, update }) {
  const end = job.finishedAt || Date.now();
  const worker = nameOf(job.workerId);
  const files = job.files?.length ? job.files : update?.files || [];
  return (
    <div className="transcript">
      <div className="user-msg">{job.prompt}</div>

      {job.tags?.length > 0 && <div className="tool-line">Tagged {job.tags.join(', ')}</div>}

      {job.status === 'queued' && (
        <div className="step">
          <StatusMark status="queued" frame={frame} />
          <div className="step-body muted">
            {job.assignedTo ? (
              <>
                Queued on <strong className="plain">{nameOf(job.assignedTo)}</strong>. Every worker was busy, so the
                orchestrator asked each one how long it had left and picked the one that will be free soonest.
              </>
            ) : (
              <>Waiting for a free worker{job.tags?.length ? ' with a matching tag' : ''}. If all are busy, the orchestrator asks each one how long it has left.</>
            )}
          </div>
        </div>
      )}

      {job.placement && (
        <div className="tool-result">
          <span className="elbow" aria-hidden>⎿</span>
          <div>
            Time until free
            <ul>
              {job.placement.estimates.map((e) => (
                <li key={e.workerId}>
                  {e.name}: about {e.minutes} min{e.asked ? '' : ' (no answer, guessed from past jobs)'}
                  {e.workerId === (job.assignedTo || job.workerId) ? ' ← picked' : ''}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {job.status === 'running' && (
        <div className="step">
          <StatusMark status="running" frame={frame} />
          <div className="step-body">
            <span className="working">Working on {worker}…</span>{' '}
            <span className="muted">({duration(Date.now() - job.startedAt)})</span>
          </div>
        </div>
      )}

      {job.status === 'done' && (
        <>
          <div className="step">
            <StatusMark status="done" frame={frame} />
            <div className="step-body">
              {job.result?.trim() ? <Markdown text={job.result.trim()} /> : <p className="prose muted">Finished with no output.</p>}
            </div>
          </div>
          {files.length > 0 && (
            <div className="tool-result">
              <span className="elbow" aria-hidden>⎿</span>
              <div>
                Changed {files.length} file{files.length === 1 ? '' : 's'}
                <ul>
                  {files.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {job.briefing && (
            <div className="step orchestrator">
              <StatusMark status={job.briefing.status === 'writing' ? 'running' : 'done'} frame={frame} />
              <div className="step-body">
                <div className="step-title">
                  Orchestrator
                  <span className="muted">
                    {job.briefing.status === 'writing' && ' · writing a briefing for the other workers…'}
                    {job.briefing.status === 'sent' &&
                      ` · briefed ${job.briefing.to} other worker${job.briefing.to === 1 ? '' : 's'}`}
                    {job.briefing.status === 'fallback' && " · couldn't run; sent the worker's own summary instead"}
                  </span>
                </div>
                {job.briefing.text && <Markdown text={job.briefing.text} />}
              </div>
            </div>
          )}
        </>
      )}

      {job.status === 'failed' && (
        <div className="step">
          <StatusMark status="failed" frame={frame} />
          <div className="step-body">
            <p className="prose error">{job.error?.trim() || 'The worker reported a failure with no message.'}</p>
            {job.result?.trim() && <Markdown text={job.result.trim()} />}
          </div>
        </div>
      )}

      {job.startedAt && job.status !== 'running' && (
        <div className="footnote">
          {job.status === 'done' ? 'Done' : 'Failed'} in {duration(end - job.startedAt)} on {worker} ·{' '}
          {modelLabel(job.model)} · job {job.id.slice(0, 8)}
        </div>
      )}
    </div>
  );
}

function Welcome({ workers, updates, noting, setNoting, note, setNote, sendNote }) {
  const online = workers.filter((w) => w.online).length;
  return (
    <div className="welcome">
      <h2>What should the crew work on?</h2>
      <p className="muted">
        {online > 0
          ? `Your job goes to whichever of the ${online} online worker${online === 1 ? '' : 's'} has the least on its plate. Each one runs Claude Code in its own copy of the project.`
          : 'No workers are online. Jobs you dispatch now wait in the queue until one connects.'}
      </p>

      <section className="updates">
        <div className="updates-head">
          <h3>Recent updates</h3>
          {!noting && (
            <button className="link" onClick={() => setNoting(true)}>
              Broadcast a note
            </button>
          )}
        </div>
        {noting && (
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendNote();
            }}
          >
            <input
              autoFocus
              aria-label="Note for every worker"
              placeholder="e.g. Merged the auth rewrite on main"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setNoting(false)}
            />
            <button type="submit" className="btn" disabled={!note.trim()}>
              Send to all
            </button>
            <button type="button" className="btn quiet" onClick={() => setNoting(false)}>
              Cancel
            </button>
          </form>
        )}
        {updates.length === 0 ? (
          <p className="muted small">
            When a worker finishes, its summary lands here and in every other worker's context.
          </p>
        ) : (
          <ul className="update-list">
            {updates.map((u, i) => (
              <li key={i}>
                <span className="mark done" aria-hidden>⏺</span>
                <div>
                  <Markdown text={u.summary} />
                  <div className="muted small">
                    {new Date(u.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    {u.workerId ? ` · ${workers.find((w) => w.id === u.workerId)?.name || u.workerId.slice(0, 6)}` : ' · your note'}
                    {u.by === 'orchestrator' ? ' · briefing by the orchestrator' : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
