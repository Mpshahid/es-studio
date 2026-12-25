// The same work, done by OpenAI. Used only when you switch OpenAI on in Settings. Every run costs money on the user's OpenAI account.
import { price } from './models.js';
import { clean, pageKey } from './scout.js';
const site = u => new URL(u).host.replace(/^www\./, '');

async function* events(body) { // server-sent events, one JSON object at a time
  let rest = ''; const text = new TextDecoder(); for await (const part of body) { rest += text.decode(part, { stream: true }).replace(/\r/g, ''); let i; while ((i = rest.indexOf('\n\n')) >= 0) { const data = rest.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('\n').trim(); rest = rest.slice(i + 2); if (data && data !== '[DONE]') yield JSON.parse(data); } }
}
export async function askOpenAI(key, model, task, q, send, signal, base = 'https://api.openai.com') {
  const used = { in: 0, out: 0, read: 0, write: 0, searches: 0 }, seen = new Set(), shown = new Set();
  const bill = () => ({ used, cost: price(model, used) }), fail = (error, code) => send({ type: 'error', error, code, ...bill() });
  const search = item => { if (item?.type !== 'web_search_call' || shown.has(item.id)) return; shown.add(item.id); const a = item.action || {}; if (a.type && a.type !== 'search') return; used.searches++; const urls = [...new Set((a.sources || []).map(s => s.url).filter(pageKey))]; urls.forEach(u => seen.add(pageKey(u))); send({ type: 'search', query: clean(a.queries?.join(', ') || a.query || 'Web search', 160) }); send({ type: 'pages', pages: urls.slice(0, 6).map(u => ({ title: site(u), site: site(u) })), n: urls.length, problem: item.status === 'failed' }); };
  const refused = (status, e = {}) => {
    const code = `${e.code || ''} ${e.type || ''}`; console.error(task.who + ', OpenAI:', status, code, clean(e.message, 300).replace(/sk-\S+/g, '(key)'));
    if (/credit_balance_exhausted|insufficient_quota|spend_limit|usage_limit/.test(code)) return fail('Your OpenAI account has no credit left, or reached its limit. Check Billing at OpenAI.', 'credit');
    if (status === 401) return fail('OpenAI did not accept the key. Check it in Settings.', 'key');
    if (status === 403 || /model_not_found/.test(code)) return fail('This OpenAI key may not use the model ' + task.in + ' needs.', 'key');
    if (status === 429) return fail('OpenAI is limiting requests on this key. Wait a minute and try again.', 'limit');
    if (status === 400) return fail('OpenAI did not accept the request. The reason is in studio.log.', 'setup');
    return fail('OpenAI had a problem. Try again later.', 'down');
  };
  try {
    const r = await fetch(base + '/v1/responses', { method: 'POST', signal, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, instructions: task.system, input: q.images ? [{ role: 'user', content: [{ type: 'input_text', text: task.prompt(q) }, ...q.images.flatMap(i => [{ type: 'input_text', text: i.label }, { type: 'input_image', detail: 'high', image_url: 'data:image/jpeg;base64,' + i.data }])] }] : task.prompt(q), ...(task.searches ? { tools: [{ type: 'web_search' }], max_tool_calls: task.searches, include: ['web_search_call.action.sources'] } : {}), reasoning: { effort: 'medium' }, max_output_tokens: task.max, store: false, stream: true, text: { format: { type: 'json_schema', name: task.name, strict: true, schema: task.schema } } }) });
    if (!r.ok) return refused(r.status, (await r.json().catch(() => ({}))).error || {});
    let last = null, writing = false;
    for await (const e of events(r.body)) {
      if (e.type === 'response.output_item.done') search(e.item);
      else if (e.type === 'response.output_text.delta' && !writing) { writing = true; send({ type: 'writing' }); }
      else if (e.type === 'error') return refused(0, e.error || e);
      else if (['response.completed', 'response.incomplete', 'response.failed'].includes(e.type)) { last = e.response; break; }
    }
    if (!last) return fail('The connection to OpenAI broke off. What it had already done is still charged.');
    (last.output || []).forEach(search); const u = last.usage || {}, cached = u.input_tokens_details?.cached_tokens || 0; used.in = (u.input_tokens || 0) - cached; used.read = cached; used.out = u.output_tokens || 0; send({ type: 'used', ...bill() });
    if (last.status === 'failed') return refused(0, last.error || {});
    const parts = (last.output || []).filter(o => o.type === 'message').flatMap(o => o.content || []);
    if (parts.some(p => p.type === 'refusal') || last.incomplete_details?.reason === 'content_filter') return fail('OpenAI declined this request. ' + task.check, 'refusal');
    if (last.status !== 'completed') return fail('The answer was cut short. ' + task.shorter);
    let result; try { result = task.read(parts.filter(p => p.type === 'output_text').at(-1).text, q, seen); } catch { return fail('OpenAI’s answer could not be read. Trying again usually works.'); }
    if (result.length === 0) return fail(task.none);
    send({ type: 'done', result, model: last.model, other: false, ...bill() });
  } catch (e) {
    if (signal?.aborted) return fail('Stopped. What OpenAI had already done is still charged.', 'stopped');
    console.error(task.who + ', OpenAI:', e); fail(used.searches ? 'The connection to OpenAI broke off. What it had already done is still charged.' : 'OpenAI could not be reached. Check the internet connection.', 'down');
  }
}
