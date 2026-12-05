// Catch-all proxy to the orchestra coordinator. Keeps the shared token
// server-side so the browser never sees it. Streams SSE bodies through
// untouched so /events works.

const SERVER = process.env.ORCH_SERVER || 'http://127.0.0.1:7777';
const TOKEN = process.env.ORCH_TOKEN || 'dev-token';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function forward(req, { params }) {
  const { path } = await params;
  const url = new URL(req.url);
  const target = SERVER + '/' + path.join('/') + url.search;

  const init = {
    method: req.method,
    headers: { authorization: `Bearer ${TOKEN}` },
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const body = await req.text();
    if (body) {
      init.body = body;
      init.headers['content-type'] = 'application/json';
    }
  }

  const upstream = await fetch(target, init);
  const headers = new Headers();
  const ct = upstream.headers.get('content-type');
  if (ct) headers.set('content-type', ct);
  const cc = upstream.headers.get('cache-control');
  if (cc) headers.set('cache-control', cc);

  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const DELETE = forward;
