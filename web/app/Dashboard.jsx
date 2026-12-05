'use client';
import { useEffect, useRef, useState } from 'react';
import { GlassWindow } from './LiquidGlass.jsx';

const api = (path, opts) =>
  fetch('/api/proxy' + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts?.headers || {}) },
  }).then((r) => r.json());

function relTime(ts) {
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
    const s = window.prompt('Broadcast a context update to all workers:');
    if (!s) return;
    await api('/updates', { method: 'POST', body: JSON.stringify({ summary: s }) });
  };

  const onlineCount = workers.filter((w) => w.online).length;

  return (
    <main className="page">
      <GlassWindow>
        <div className="titlebar">
          <div className="title">
            Orchestra <span className="dim">· claude code · LAN</span>
          </div>
          <div className="stats">
            <span><span className="k">workers</span><span className="v">{onlineCount}/{workers.length || 0}</span></span>
            <span><span className="k">queued</span><span className="v">{health?.queued ?? '—'}</span></span>
            <span><span className="k">jobs</span><span className="v">{health?.jobs ?? '—'}</span></span>
          </div>
        </div>

        <div className="body">
          <div className="col">
            <div className="block submit">
              <div className="section-head">
                <h2>Dispatch</h2>
                <span className="meta">least-loaded worker wins</span>
              </div>
              <textarea
                placeholder="Describe the change. e.g. Refactor src/api/users.ts to use the new DB client."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
                }}
              />
              <div className="actions">
                <input
                  placeholder="tags (optional)"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  style={{ width: 180 }}
                />
                <span className="spacer" />
                <button onClick={broadcast} title="Broadcast a context update to all workers">
                  Broadcast
                </button>
                <button
                  className="primary"
                  onClick={submit}
                  disabled={submitting || !prompt.trim()}
                >
                  {submitting ? 'Dispatching' : 'Dispatch'}
                  <span style={{ opacity: 0.5, marginLeft: 6 }}>⌘↵</span>
                </button>
              </div>
            </div>

            <div className="block">
              <div className="section-head">
                <h2>Workers</h2>
                <span className="meta">{onlineCount} online</span>
              </div>
              {workers.length === 0 ? (
                <div className="empty">
                  No workers yet. Run <code>node src/worker.js</code> on each Claude machine.
                </div>
              ) : (
                <div className="list">
                  {workers.map((w) => (
                    <div className="row" key={w.id}>
                      <span className={`status ${w.online ? 'on' : 'off'}`}>
                        {w.online ? 'online' : 'offline'}
                      </span>
                      <div className="name">
                        {w.name}
                        <span className="sub">{w.id.slice(0, 8)}</span>
                      </div>
                      <div className="num">
                        <span className="k">in </span>{w.inflight}
                        <span className="k" style={{ marginLeft: 10 }}>done </span>{w.done}
                        {w.failed ? (
                          <>
                            <span className="k" style={{ marginLeft: 10 }}>fail </span>
                            {w.failed}
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="col">
            <div className="block">
              <div className="section-head">
                <h2>Jobs</h2>
                <span className="meta">last {Math.min(jobs.length, 8)}</span>
              </div>
              {jobs.length === 0 ? (
                <div className="empty">Nothing dispatched yet.</div>
              ) : (
                <div className="list">
                  {jobs.slice(0, 8).map((j) => (
                    <div className="job" key={j.id}>
                      <div className="head">
                        <span className={`status ${j.status}`}>{j.status}</span>
                        <span className="id">{j.id.slice(0, 8)}</span>
                        <span className="worker">
                          {j.workerId ? j.workerId.slice(0, 8) : '—'} · {relTime(j.createdAt)} ago
                        </span>
                      </div>
                      <div className={`prompt ${j.status === 'done' ? 'dim' : ''}`}>
                        {j.prompt.replace(/\s+/g, ' ').slice(0, 140)}
                        {j.prompt.length > 140 ? '…' : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="block">
              <div className="section-head">
                <h2>Code updates</h2>
                <span className="meta">streamed to every worker</span>
              </div>
              <div className="updates">
                {updates.length === 0 ? (
                  <div className="empty">Summaries from completed jobs will stream in here.</div>
                ) : (
                  updates.map((u, i) => (
                    <div className="update" key={i}>
                      <div className="time">
                        {new Date(u.at).toLocaleTimeString()} · {(u.workerId || 'external').slice(0, 8)}
                      </div>
                      <div>{u.summary}</div>
                      {u.files && u.files.length > 0 && (
                        <div className="files">
                          {u.files.slice(0, 4).join(' · ')}
                          {u.files.length > 4 ? ' · …' : ''}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </GlassWindow>
    </main>
  );
}
