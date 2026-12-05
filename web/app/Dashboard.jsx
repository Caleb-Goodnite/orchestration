'use client';
import { useEffect, useRef, useState } from 'react';
import { LiquidGlass } from './LiquidGlass.jsx';

const api = (path, opts) =>
  fetch('/api/proxy' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts?.headers || {}) },
  }).then((r) => r.json());

export function Dashboard() {
  const [health, setHealth] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [tags, setTags] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const esRef = useRef(null);

  const refresh = async () => {
    try {
      const [h, w, j] = await Promise.all([
        api('/health'),
        api('/workers'),
        api('/jobs'),
      ]);
      setHealth(h);
      setWorkers(Array.isArray(w) ? w : []);
      setJobs(Array.isArray(j) ? j : []);
    } catch {}
  };

  useEffect(() => {
    refresh();
    const iv = setInterval(refresh, 2000);
    const es = new EventSource('/api/proxy/events');
    es.addEventListener('update', (e) => {
      try {
        const u = JSON.parse(e.data);
        setUpdates((prev) => [u, ...prev].slice(0, 50));
      } catch {}
    });
    esRef.current = es;
    return () => {
      clearInterval(iv);
      es.close();
    };
  }, []);

  const submit = async () => {
    const p = prompt.trim();
    if (!p) return;
    setSubmitting(true);
    try {
      await api('/jobs', {
        method: 'POST',
        body: JSON.stringify({
          prompt: p,
          tags: tags.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setPrompt('');
      refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const broadcast = async () => {
    const summary = window.prompt('Broadcast a context update to all workers:');
    if (!summary) return;
    await api('/updates', {
      method: 'POST',
      body: JSON.stringify({ summary }),
    });
  };

  return (
    <main className="page">
      <header className="hero">
        <div>
          <h1>Claude Orchestra</h1>
          <p className="sub">
            Dispatch work across every Claude Code account on the LAN. The
            least-loaded worker picks each job; summaries stream back to
            everyone so no account falls out of sync.
          </p>
        </div>
        <div className="health">
          {health ? (
            <>
              <span><b>{health.workers}</b> workers</span>
              <span><b>{health.jobs}</b> jobs</span>
              <span><b>{health.queued}</b> queued</span>
            </>
          ) : (
            <span>connecting…</span>
          )}
        </div>
      </header>

      <div className="grid">
        <LiquidGlass>
          <div className="panel-title">Submit a job</div>
          <div className="stack">
            <textarea
              placeholder="e.g. Refactor src/api/users.ts to use the new DB client"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
            />
            <div className="row">
              <input
                placeholder="tags (comma-separated, optional)"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                className="primary"
                onClick={submit}
                disabled={submitting || !prompt.trim()}
              >
                {submitting ? 'Dispatching…' : 'Dispatch (⌘↵)'}
              </button>
              <button onClick={broadcast}>Broadcast update</button>
            </div>
          </div>
        </LiquidGlass>

        <LiquidGlass>
          <div className="panel-title">Workers</div>
          {workers.length === 0 ? (
            <div className="empty">No workers registered yet.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>In flight</th>
                  <th>Done</th>
                  <th>Tags</th>
                </tr>
              </thead>
              <tbody>
                {workers.map((w) => (
                  <tr key={w.id}>
                    <td>
                      <div>{w.name}</div>
                      <div className="mono" style={{ opacity: 0.6 }}>{w.id.slice(0, 8)}</div>
                    </td>
                    <td>
                      <span className={`pill ${w.online ? 'on' : 'off'}`}>
                        <span className="dot" />
                        {w.online ? 'online' : 'offline'}
                      </span>
                    </td>
                    <td>{w.inflight}</td>
                    <td>
                      {w.done}
                      {w.failed ? ` · ${w.failed} failed` : ''}
                    </td>
                    <td className="mono">{(w.tags || []).join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LiquidGlass>
      </div>

      <div style={{ height: 24 }} />

      <div className="grid">
        <LiquidGlass>
          <div className="panel-title">Recent jobs</div>
          {jobs.length === 0 ? (
            <div className="empty">Nothing dispatched yet.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Status</th>
                  <th>Worker</th>
                  <th>Prompt</th>
                </tr>
              </thead>
              <tbody>
                {jobs.slice(0, 12).map((j) => (
                  <tr key={j.id}>
                    <td className="mono">{j.id.slice(0, 8)}</td>
                    <td>
                      <span className={`pill ${j.status}`}>
                        <span className="dot" />
                        {j.status}
                      </span>
                    </td>
                    <td className="mono">{j.workerId ? j.workerId.slice(0, 8) : '—'}</td>
                    <td style={{ color: 'var(--ink-muted)' }}>
                      {j.prompt.replace(/\s+/g, ' ').slice(0, 90)}
                      {j.prompt.length > 90 ? '…' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </LiquidGlass>

        <LiquidGlass>
          <div className="panel-title">Live code updates</div>
          <div className="updates">
            {updates.length === 0 ? (
              <div className="empty">Summaries from completed jobs will stream in here.</div>
            ) : (
              updates.map((u, i) => (
                <div className="update" key={i}>
                  <div className="meta">
                    {new Date(u.at).toLocaleTimeString()} · {(u.workerId || 'external').slice(0, 8)}
                  </div>
                  <div>{u.summary}</div>
                  {u.files && u.files.length > 0 && (
                    <div
                      className="mono"
                      style={{ opacity: 0.6, marginTop: 4, fontSize: 12 }}
                    >
                      {u.files.slice(0, 4).join(' · ')}
                      {u.files.length > 4 ? ' · …' : ''}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </LiquidGlass>
      </div>
    </main>
  );
}
