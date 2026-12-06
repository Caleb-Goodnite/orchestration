// Small Markdown renderer for Claude's replies: headings, bold, italic,
// strikethrough, inline code, links, fenced code, bullet and numbered lists
// (nested by indentation), block quotes and rules. Builds React elements
// directly, so nothing in a reply is ever injected as raw HTML.
import { Fragment } from 'react';

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(~~[^~\n]+~~)|(\*[^*\s][^*\n]*\*|\b_[^_\s][^_\n]*_\b)|(\[[^\]\n]+\]\([^)\s]+\))/;

function inline(text, key = 'i') {
  const out = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const t = m[0];
    const k = `${key}-${n++}`;
    if (m[1]) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{inline(t.slice(2, -2), k)}</strong>);
    else if (m[3]) out.push(<del key={k}>{inline(t.slice(2, -2), k)}</del>);
    else if (m[4]) out.push(<em key={k}>{inline(t.slice(1, -1), k)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t);
      const safe = /^(https?:|mailto:|\/|#)/i.test(href);
      out.push(safe ? <a key={k} href={href} target="_blank" rel="noreferrer">{inline(label, k)}</a> : <Fragment key={k}>{label}</Fragment>);
    }
    rest = rest.slice(m.index + t.length);
  }
  return out;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

// Turn consecutive list lines into a tree using their indentation.
function listTree(lines) {
  const root = { children: [], indent: -1 };
  const stack = [root];
  for (const line of lines) {
    const m = LIST_ITEM.exec(line);
    if (!m) {
      // Continuation of the previous item's text.
      const last = stack[stack.length - 1].items?.at(-1);
      if (last) last.text += ' ' + line.trim();
      continue;
    }
    const indent = m[1].replace(/\t/g, '  ').length;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1];
    const owner = parent === root ? root : parent.items.at(-1);
    let list = owner.children.at(-1);
    if (!list || list.indent !== indent) {
      list = { ordered: /\d/.test(m[2]), start: parseInt(m[2], 10) || 1, items: [], indent };
      owner.children.push(list);
    }
    stack.push(list);
    list.items.push({ text: m[3], children: [] });
  }
  return root.children;
}

function List({ list, k }) {
  const Tag = list.ordered ? 'ol' : 'ul';
  return (
    <Tag start={list.ordered && list.start !== 1 ? list.start : undefined}>
      {list.items.map((item, i) => (
        <li key={i}>
          {inline(item.text, `${k}-${i}`)}
          {item.children.map((c, j) => <List key={j} list={c} k={`${k}-${i}-${j}`} />)}
        </li>
      ))}
    </Tag>
  );
}

export function Markdown({ text }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = blocks.length;

    if (/^\s*```/.test(line)) {
      const body = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      blocks.push(<pre key={k} className="code">{body.join('\n')}</pre>);
      continue;
    }
    if (!line.trim()) { i++; continue; }

    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const Tag = `h${Math.min(h[1].length + 2, 6)}`;
      blocks.push(<Tag key={k} className="md-h">{inline(h[2], `h${k}`)}</Tag>);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<hr key={k} />);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={k}><Markdown text={body.join('\n')} /></blockquote>);
      continue;
    }
    if (LIST_ITEM.test(line)) {
      const body = [];
      while (i < lines.length && lines[i].trim() && (LIST_ITEM.test(lines[i]) || /^\s+\S/.test(lines[i]))) body.push(lines[i++]);
      listTree(body).forEach((list, j) => blocks.push(<List key={`${k}-${j}`} list={list} k={`${k}-${j}`} />));
      continue;
    }

    const para = [];
    while (
      i < lines.length && lines[i].trim() &&
      !/^\s*```/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i]) && !/^\s*>/.test(lines[i]) && !LIST_ITEM.test(lines[i])
    ) para.push(lines[i++]);
    blocks.push(
      <p key={k}>
        {para.map((l, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(l, `${k}-${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className="md">{blocks}</div>;
}
