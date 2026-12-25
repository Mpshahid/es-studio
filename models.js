// The AI models an agent may use. Prices are US dollars per million tokens; a web search costs one cent at both companies.
export const MODELS = {
  'claude-opus-5-6': { ai: 'anthropic', name: 'Claude Opus 5.6', fit: 'strong, the normal choice', in: 4, out: 20, read: .2, write: 5, std: true },
  'claude-sonnet-5-6': { ai: 'anthropic', name: 'Claude Sonnet 5.6', fit: 'half the price', in: 2, out: 10, read: .1, write: 2.5 },
  // Haiku costs five times as much for long inputs, and web research can get that long. It also has no other model to fall back on.
  'claude-haiku-5-5': { ai: 'anthropic', name: 'Claude Haiku 5.5', fit: 'cheapest, for simple jobs', in: .1, out: .5, read: .01, write: .125, long: 5, alone: true },
  'gpt-6.3-astra': { ai: 'openai', name: 'GPT-6.3 Astra', fit: 'strongest OpenAI', in: 8, out: 40, read: .4, write: 0 },
  'gpt-6.2-sol': { ai: 'openai', name: 'GPT-6.2 Sol', fit: 'balanced', in: 2, out: 10, read: .1, write: 0, std: true },
};
export const AGENTS = ['scout', 'research', 'assets', 'edit', 'review', 'publish', 'analyse', 'manage', 'tech'];
export const standard = ai => Object.keys(MODELS).find(id => MODELS[id].ai === ai && MODELS[id].std);
export function price(model, u) {
  const m = MODELS[model], read = u.in + u.read + u.write, more = m.long && read > 1e5 ? m.long : 1;
  return Math.round(((u.in * m.in + u.out * m.out + u.read * m.read + u.write * m.write) * more / 1e6 + u.searches * .01) * 1000) / 1000;
}
