// Buffer posts to your YouTube and Instagram through their official connections. Only your own key is used, and nothing is posted here without your yes in live.js.
import { createReadStream, statSync } from 'node:fs';
import { request as https } from 'node:https';
import { request as http } from 'node:http';
import { basename } from 'node:path';
import { clean } from './scout.js';

export const API = process.env.ES_BUFFER_BASE || 'https://api.buffer.com'; const UPLOADS = process.env.ES_BUFFER_UPLOADS || 'https://uploads.buffer.com';
const WHOLE = 100 * 2 ** 20, PART = Number(process.env.ES_BUFFER_PART) || 64 * 2 ** 20; // up to 100 MB goes in one piece, larger videos in parts
// sure: Buffer answered, so nothing was posted. Without it nobody knows, and the same post must not be sent again by itself.
const problem = (text, code = '', sure = true) => Object.assign(new Error(text), { plain: text, code, sure });
const TEXT = { key: 'Buffer did not accept the key. Make a new one in Buffer and save it in Settings.', scope: 'This Buffer key may not upload videos. Make a new key in Buffer that is allowed to post and to upload media, and save it in Settings.', read: 'This Buffer key may not read the numbers of your posts. Make a new key in Buffer that may also read insights, and save it in Settings.', limit: 'Buffer is limiting requests on your account for now. Try again later.', down: 'Buffer could not be reached. Check the internet connection.' };
const status = n => n === 401 ? problem(TEXT.key, 'bufferkey') : n === 403 ? problem(TEXT.scope, 'bufferkey') : n === 429 ? problem(TEXT.limit, 'limit') : null;

async function ask(key, query, variables, signal) {
  let r, d; const stop = AbortSignal.any([AbortSignal.timeout(60000), ...(signal ? [signal] : [])]);
  try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ query, variables }), signal: stop }); } catch (e) { if (signal?.aborted) throw signal.reason; throw problem(TEXT.down, 'down', e.cause?.code === 'ECONNREFUSED' || e.cause?.code === 'ENOTFOUND'); }
  const known = status(r.status); if (known) throw known; try { d = await r.json(); } catch { throw problem(`Buffer answered with error ${r.status}.`, 'down', false); }
  const e = d.errors?.[0]; if (e) { const c = e.extensions?.code; console.error('Buffer:', c, e.message); throw c === 'UNAUTHORIZED' ? problem(TEXT.key, 'bufferkey') : c === 'FORBIDDEN' ? problem(TEXT.scope, 'bufferkey') : c === 'RATE_LIMIT_EXCEEDED' ? problem(TEXT.limit, 'limit') : problem(`Buffer refused: ${clean(e.message, 200)}`, c === 'NOT_FOUND' ? 'gone' : '', c !== 'UNEXPECTED' && r.status < 500); }
  if (!d.data) throw problem(`Buffer answered with error ${r.status}.`, 'down', false); return d.data;
}
export async function channels(key) { // your connected YouTube and Instagram accounts
  const { account } = await ask(key, 'query { account { organizations { id name } } }'), out = [];
  for (const o of account.organizations) { const d = await ask(key, 'query($id: OrganizationId!) { channels(input: { organizationId: $id }) { id name displayName service type isDisconnected isLocked } }', { id: o.id }); for (const c of d.channels) if (['youtube', 'instagram'].includes(c.service)) out.push({ id: c.id, org: o.id, site: c.service, name: clean(c.displayName || c.name, 80), problem: c.isDisconnected ? 'Signed out in Buffer. Connect it again there.' : c.isLocked ? 'Locked in Buffer. Look at your plan there.' : c.service === 'instagram' && c.type === 'profile' ? 'A personal Instagram account cannot be posted to by a program. Change it to a professional account.' : '' }); }
  return out;
}

const send = (url, method, headers, file, a, b, moved, signal) => new Promise((ok, no) => { // one request, with the bytes a to b of the file. Read from disk piece by piece
  const u = new URL(url), q = (u.protocol === 'http:' ? http : https)(u, { method, headers: { ...headers, 'Content-Length': file ? b - a : 0 }, signal });
  q.on('response', r => { let t = ''; r.setEncoding('utf8'); r.on('data', c => { if (t.length < 1e6) t += c; }); r.on('end', () => ok({ code: r.statusCode, headers: r.headers, text: t })); r.on('error', no); });
  q.on('error', no); q.setTimeout(180000, () => q.destroy(new Error('timeout'))); if (!file || a === b) return q.end();
  const s = createReadStream(file, { start: a, end: b - 1 }); let n = 0; s.on('data', c => { n += c.length; moved(a + n); }); s.on('error', e => q.destroy(e)); s.pipe(q);
});
export async function upload(key, org, file, moved, signal) { // gives the video to Buffer, which keeps it to itself until it is posted. Returns its id there
  const size = statSync(file).size, b64 = s => Buffer.from(s).toString('base64'), base = { Authorization: `Bearer ${key}`, 'Tus-Resumable': '1.0.0' }, first = { ...base, 'Upload-Length': String(size), 'Upload-Metadata': `filename ${b64(basename(file))},organizationId ${b64(org)}` }, stream = { 'Content-Type': 'application/offset+octet-stream' };
  if (size > 2 ** 30) throw problem('The video is larger than 1 GB, which is the most Buffer takes.'); let r;
  const bad = r => { const k = status(r.code); if (k) return k; console.error('Buffer upload:', r.code, r.text.slice(0, 400)); return problem(r.code === 413 ? 'The video is too large for Buffer.' : r.code === 415 || r.code === 422 ? 'Buffer could not read the video file.' : `Buffer answered the upload with error ${r.code}. Try again later.`); };
  const tries = async f => { for (let i = 1; ; i++) try { return await f(i); } catch (e) { if (signal.aborted) throw signal.reason; if (e.plain) throw e; console.error('Buffer upload:', e.message); if (i >= 3) throw problem('The upload to Buffer broke off. Check the internet connection and try again.', 'down'); await new Promise(ok => setTimeout(ok, i * 2000)); } };
  if (size <= WHOLE && size <= (Number(process.env.ES_BUFFER_PART) || WHOLE)) r = await tries(() => send(UPLOADS + '/uploads', 'POST', { ...first, ...stream }, file, 0, size, moved, signal));
  else {
    const start = await tries(() => send(UPLOADS + '/uploads', 'POST', first, null, 0, 0, moved, signal)); if (start.code !== 201 || !start.headers.location) throw bad(start);
    const at = new URL(start.headers.location, UPLOADS); if (at.origin !== new URL(UPLOADS).origin) throw problem('Buffer sent an address for the upload that does not belong to Buffer.'); let off = 0; // the key only goes to Buffer
    while (off < size) { r = await tries(async i => { if (i > 1) { const h = await send(at, 'HEAD', base, null, 0, 0, moved, signal); if (h.code < 300) off = Number(h.headers['upload-offset']) || 0; } return send(at, 'PATCH', { ...base, ...stream, 'Upload-Offset': String(off) }, file, off, Math.min(size, off + PART), moved, signal); }); if (r.code >= 300) throw bad(r); const next = Number(r.headers['upload-offset']) || Math.min(size, off + PART); if (next <= off) throw problem('The upload to Buffer did not move on. Try again later.'); off = next; }
  }
  if (r.code >= 300) throw bad(r); let d; try { d = JSON.parse(r.text); } catch { throw problem('Buffer’s answer to the upload could not be read. Try again.'); } if (!d.id) throw problem('Buffer’s answer to the upload could not be read. Try again.');
  for (let i = 0, wait = Number(process.env.ES_BUFFER_WAIT) || 5000; d.status !== 'ready'; i++, wait = Math.min(60000, wait * 2)) { // still being read by Buffer
    if (d.status === 'failed') throw problem('Buffer could not read the video file.'); if (i > 12) throw problem('Buffer is taking too long to read the video. Try again later.'); await new Promise((ok, no) => { const t = setTimeout(ok, wait); signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
    d = { ...d, ...(await ask(key, 'query($org: OrganizationId!, $ids: [AssetId!]!) { assets(input: { organizationId: $org, ids: $ids }) { edges { node { id status } } } }', { org, ids: [d.id] }, signal)).assets.edges[0]?.node }; }
  return d.id;
}

const POST = 'id status dueAt sentAt externalLink error { message }';
export async function create(key, { channel, site, format, title, text, asset, privacy, cover, when }) { // hands one post over. From here on it cannot be called back, unless it has a time
  const input = { channelId: channel, schedulingType: 'automatic', mode: when ? 'customScheduled' : 'shareNow', ...(when ? { dueAt: new Date(when).toISOString() } : {}), text, assets: [{ video: { id: asset, ...(site === 'instagram' ? { metadata: { thumbnailOffset: Math.round(cover) } } : {}) } }],
    metadata: site === 'youtube' ? { youtube: { title, categoryId: '27', privacy, madeForKids: false, isAiGenerated: true, type: format === 'long' ? 'regularVideo' : 'short', license: 'youtube', notifySubscribers: privacy === 'public', embeddable: true } } : { instagram: { type: 'reel', shouldShareToFeed: true, isAiGenerated: true } } };
  const r = (await ask(key, `mutation($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { ${POST} } } ... on MutationError { message } } }`, { input })).createPost;
  if (r?.post?.id) return r.post; throw problem(r?.message ? `Buffer refused: ${clean(r.message, 240)}` : 'Buffer’s answer could not be read.', '', !!r?.message && !['UnexpectedError', 'RestProxyError'].includes(r.__typename)); // with these two the post may have been made
}
export const look = async (key, id) => (await ask(key, `query($id: PostId!) { post(input: { id: $id }) { ${POST} } }`, { id })).post;
export async function numbers(key, id) { // views, likes and so on of one post. Only reads
  try { return (await ask(key, 'query($id: PostId!) { post(input: { id: $id }) { id status metricsUpdatedAt metrics { type name value unit } } }', { id })).post; } catch (e) { throw e.plain === TEXT.scope ? problem(TEXT.read, 'bufferkey') : e; }
}
const FIGURES = 'metricsUpdatedAt metrics { type name value unit }';
export async function earlier(key, org, channel) { // the last posts on one of your accounts with their numbers, also those made without ES Studio. Only reads
  const q = `query($org: OrganizationId!, $ids: [ChannelId!]) { posts(first: 50, input: { organizationId: $org, filter: { status: [sent], channelIds: $ids }, sort: [{ field: dueAt, direction: desc }] }) { edges { node { id sentAt text ${FIGURES} metadata { ... on YoutubePostMetadata { title } } assets { ... on VideoAsset { video { durationMs } } } } } } }`;
  try { return ((await ask(key, q, { org, ids: [channel] })).posts.edges || []).map(e => e.node); } catch (e) { throw e.plain === TEXT.scope ? problem(TEXT.read, 'bufferkey') : e; }
}
export async function takeBack(key, id) { const r = (await ask(key, 'mutation($id: PostId!) { deletePost(input: { id: $id }) { ... on DeletePostSuccess { id } ... on MutationError { message } } }', { id })).deletePost; if (!r?.id) throw problem(`Buffer could not take it back: ${clean(r?.message, 200) || 'no reason given'}`); }
