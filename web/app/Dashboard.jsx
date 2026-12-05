'use client';
import { useEffect, useRef, useState } from 'react';

const api = (path, opts) =>
  fetch('/api/proxy' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts?.headers || {}) },
  }).then((r) => r.json());

function rel(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}

export function Dashboard() {
  const [health, setHealth] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [tags, setTags] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [theme, setTheme] = useState('light');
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
    setTheme(document.documentElement.dataset.theme || 'light');
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch {}
  };

  useEffect(() => {
    refresh();
    const iv = setInterval(refresh, 2000);
    const es = new EventSource('/api/proxy/events');
    es.addEventListener('update', (e) => {
      try {
        const u = JSON.parse(e.data);
        setUpdates((prev) => [u, ...prev].slice(0, 30));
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
    const s = window.prompt('Broadcast a context update to all workers:');
    if (!s) return;
    await api('/updates', { method: 'POST', body: JSON.stringify({ summary: s }) });
  };

  const onlineCount = workers.filter((w) => w.online).length;

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">
          <span className="mark">ORCH</span>
          Orchestra
          <span className="sub">Claude Code, LAN</span>
        </div>
        <div className="spacer" />
        <div className="stats">
          <span><span className="k">workers</span><span className="v">{onlineCount}/{workers.length || 0}</span></span>
          <span><span className="k">queued</span><span className="v">{health?.queued ?? '—'}</span></span>
          <span><span className="k">jobs</span><span className="v">{health?.jobs ?? '—'}</span></span>
        </div>
        <button className="btn quiet" onClick={toggleTheme} aria-label="Toggle dark mode">
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
        <button className="btn quiet" onClick={broadcast} title="Broadcast a context update to every worker">
          Broadcast
        </button>
      </header>

      <aside className="sidebar">
        <div className="sb-section">
          <div className="sb-head">
            <span>Workers</span>
            <span className="count">{onlineCount}/{workers.length || 0}</span>
          </div>
          {workers.length === 0 ? (
            <div className="sb-empty">
              None yet. Start a worker with <code>node src/worker.js</code> on each machine.
            </div>
          ) : (
            workers.map((w) => (
              <div className="sb-item" key={w.id} title={w.id}>
                <span className={`state ${w.online ? 'on' : 'off'}`}>{w.online ? 'online' : 'offline'}</span>
                <span className="name">{w.name}</span>
                <span className="load">{w.inflight}·{w.done}</span>
              </div>
            ))
          )}
        </div>

        <div className="sb-divider" />

        <div className="sb-section">
          <div className="sb-head">
            <span>Updates</span>
            <span className="count">{updates.length || 0}</span>
          </div>
        </div>
        <div className="sb-updates">
          {updates.length === 0 ? (
            <div className="sb-empty">Summaries from completed jobs stream in here.</div>
          ) : (
            updates.map((u, i) => (
              <div className="sb-update" key={i}>
                <div className="time">
                  {new Date(u.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {' · '}
                  {(u.workerId || 'external').slice(0, 6)}
                </div>
                <div className="text">{u.summary}</div>
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="main">
        <div className="jobs">
          {health?.error && (
            <div className="alert" role="alert">
              Coordinator rejected the request: {health.error}. Set ORCH_TOKEN for the web server to match the coordinator's token, then restart it.
            </div>
          )}
          <div className="jobs-head">
            <h1>Jobs</h1>
            <span className="meta">
              {jobs.length === 0 ? 'nothing dispatched yet' : `${jobs.length} total · showing last ${Math.min(jobs.length, 50)}`}
            </span>
          </div>

          {jobs.length === 0 ? (
            <div className="empty">
              <div><strong>No jobs yet.</strong></div>
              <div style={{ marginTop: 6 }}>Write the change below and press Cmd+Enter to dispatch.</div>
            </div>
          ) : (
            jobs.slice(0, 50).map((j) => (
              <div className="job" key={j.id}>
                <span className={`status ${j.status}`}>{j.status}</span>
                <div className={`prompt ${j.status === 'done' ? 'dim' : ''}`}>
                  {j.prompt.replace(/\s+/g, ' ').slice(0, 180)}
                  {j.prompt.length > 180 ? '…' : ''}
                </div>
                <div className="meta">
                  <div className="id">{j.id.slice(0, 8)}</div>
                  <div>{j.workerId ? j.workerId.slice(0, 6) : '—'} · {rel(j.createdAt)}</div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="composer">
          <div className="composer-wrap">
            <textarea
              placeholder="Describe a change for the next available Claude worker. Cmd+Enter to dispatch."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
            />
            <div className="composer-row">
              <input
                name="tags"
                placeholder="tags, optional"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
              />
              <span className="flex" />
              <span className="hint">Dispatches to the least-loaded worker</span>
              <button className="btn prominent" onClick={submit} disabled={submitting || !prompt.trim()}>
                {submitting ? 'Dispatching' : 'Dispatch'}
                <span className="kbd">Cmd+Enter</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
