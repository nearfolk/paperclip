import { createHash } from 'node:crypto';
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const canonical = x => Array.isArray(x) ? `[${x.map(canonical).join(',')}]`
  : x && typeof x === 'object' ? `{${Object.keys(x).sort().map(k => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}` : JSON.stringify(x);
export const BASES = ['master', 'review/validated-run-writes-base', 'review/progress-controls-base'];
export const REPO = 'nearfolk/paperclip';
const sha = /^[a-f0-9]{40}$/;
export async function readTree(api, ref) {
  if (!sha.test(ref ?? '')) throw new Error('Immutable tree ref required');
  const commit = await api(`git/commits/${ref}`);
  if (commit.sha !== ref || !sha.test(commit.tree?.sha ?? '')) throw new Error('Commit/tree binding unavailable');
  const tree = await api(`git/trees/${commit.tree.sha}?recursive=1`);
  if (tree.sha !== commit.tree.sha || tree.truncated !== false || !Array.isArray(tree.tree)) throw new Error('Incomplete immutable tree');
  const paths = new Set();
  for (const e of tree.tree) {
    if (typeof e.path !== 'string' || !e.path || paths.has(e.path) || !sha.test(e.sha ?? '')
      || !['blob', 'tree', 'commit'].includes(e.type) || !/^[0-7]{6}$/.test(e.mode ?? '')) throw new Error('Malformed immutable tree');
    paths.add(e.path);
  }
  return tree.tree.filter(e => e.type !== 'tree').map(({ path, mode, type, sha }) => ({ path, mode, type, sha }))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
export async function readBlob(api, entry) {
  if (entry?.type !== 'blob' || entry.mode !== '100644' || !sha.test(entry.sha ?? '')) throw new Error('Regular immutable CI blob required');
  const r = await api(`git/blobs/${entry.sha}`);
  const text = typeof r.content === 'string' ? r.content.replace(/\n/g, '') : '';
  if (r.sha !== entry.sha || r.encoding !== 'base64' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) throw new Error('Malformed CI blob');
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length !== r.size || bytes.toString('base64') !== text
    || createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex') !== entry.sha) throw new Error('CI blob hash/size mismatch');
  return bytes;
}
export function changedEntries(baseTree, headTree) {
  const b = new Map(baseTree.map(e => [e.path, e]));
  const h = new Map(headTree.map(e => [e.path, e]));
  return [...new Set([...b.keys(), ...h.keys()])].sort().filter(p => canonical(b.get(p)) !== canonical(h.get(p)))
    .map(path => ({ path, before: b.get(path) ?? null, after: h.get(path) ?? null }));
}
