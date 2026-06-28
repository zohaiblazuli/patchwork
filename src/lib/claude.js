import Anthropic from '@anthropic-ai/sdk';
import { getApiKey } from './config.js';

let client = null;

function getClient() {
  if (!client) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new Error(
        'No API key found. Set ANTHROPIC_API_KEY or run: patchwork init'
      );
    }
    client = new Anthropic({ apiKey });
  }
  return client;
}

export async function ask(prompt, { system, maxTokens = 8192 } = {}) {
  const messages = [{ role: 'user', content: prompt }];
  const params = {
    model: 'claude-sonnet-4-20250514',
    max_tokens: maxTokens,
    messages,
  };
  if (system) params.system = system;

  const response = await getClient().messages.create(params);
  return response.content[0].text;
}

export async function askJSON(prompt, { system, maxTokens = 8192 } = {}) {
  const fullSystem = [
    system || '',
    'Respond with valid JSON only. No markdown, no code fences, no explanation.',
  ].filter(Boolean).join('\n\n');

  const raw = await ask(prompt, { system: fullSystem, maxTokens });
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  return JSON.parse(cleaned);
}

export async function askCode(prompt, { system, maxTokens = 8192 } = {}) {
  const fullSystem = [
    system || '',
    'Respond with the complete file content only. No markdown code fences, no explanation before or after. Just the raw file content.',
  ].filter(Boolean).join('\n\n');

  const raw = await ask(prompt, { system: fullSystem, maxTokens });
  return raw.replace(/^```(?:\w+)?\s*\n?/i, '').replace(/\n?\s*```\s*$/, '');
}
