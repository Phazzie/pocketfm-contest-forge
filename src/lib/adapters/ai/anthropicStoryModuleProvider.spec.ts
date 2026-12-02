// Created: 2026-12-01

import { describe, expect, it } from 'vitest';
import type { StoryModuleProviderRequest } from '#lib/core/ports/storyModuleProviderPort.js';
import {
	ANTHROPIC_DEFAULT_MAX_TOKENS,
	ANTHROPIC_MESSAGES_ENDPOINT,
	ANTHROPIC_UNCONFIGURED_MODEL,
	ANTHROPIC_VERSION,
	AnthropicStoryModuleProvider,
	createAnthropicStoryModuleProviderFromEnv,
	type AnthropicFetch
} from './anthropicStoryModuleProvider';

const requestedAt = '2026-12-01T22:00:00.000Z';
const generatedAt = '2026-12-01T22:00:01.000Z';

describe('Anthropic story module provider', () => {
	it('fails closed without an API key and does not call fetch', async () => {
		let calls = 0;
		const provider = new AnthropicStoryModuleProvider({
			model: 'claude-sonnet-5',
			fetch: async () => {
				calls += 1;
				return jsonResponse(messageResponse('{"variants":[]}'));
			},
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(calls).toBe(0);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('ANTHROPIC_API_KEY');
			expect(result.provider).toBe('anthropic');
			expect(result.model).toBe('claude-sonnet-5');
			expect(result.generatedAt).toBe(generatedAt);
		}
	});

	it('fails closed when STORY_AI_MODEL is a provider name and does not call fetch', async () => {
		let calls = 0;
		const provider = createAnthropicStoryModuleProviderFromEnv(
			{
				ANTHROPIC_API_KEY: 'test-key',
				STORY_AI_PROVIDER: 'Anthropic',
				STORY_AI_MODEL: 'anthropic'
			},
			{
				fetch: async () => {
					calls += 1;
					return jsonResponse(messageResponse('{"variants":[]}'));
				},
				now: fixedNow
			}
		);

		const result = await provider.generateModuleJson(providerRequest);

		expect(calls).toBe(0);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('claude-sonnet-5-5');
			expect(result.model).toBe('anthropic');
		}
	});

	it('sends the current Sonnet or Opus API id when the model is a short name', async () => {
		for (const [submittedModel, apiModel] of [
			['sonnet', 'claude-sonnet-5-5'],
			['OPUS', 'claude-opus-5-5']
		] as const) {
			const fetchSpy = createFetchSpy(jsonResponse(messageResponse('{"variants":[]}')));
			const provider = createAnthropicStoryModuleProviderFromEnv(
				{
					ANTHROPIC_API_KEY: 'test-key',
					STORY_AI_PROVIDER: 'anthropic',
					STORY_AI_MODEL: submittedModel
				},
				{
					fetch: fetchSpy.fetch,
					now: fixedNow
				}
			);

			const result = await provider.generateModuleJson(providerRequest);

			expect(result).toMatchObject({ success: true, model: apiModel });
			expect(parseRequestBody(fetchSpy.calls[0]?.init.body)).toMatchObject({ model: apiModel });
		}
	});

	it('fails closed when STORY_AI_MODEL is missing and does not call fetch', async () => {
		let calls = 0;
		const provider = createAnthropicStoryModuleProviderFromEnv(
			{
				ANTHROPIC_API_KEY: 'test-key',
				STORY_AI_PROVIDER: 'anthropic'
			},
			{
				fetch: async () => {
					calls += 1;
					return jsonResponse(messageResponse('{"variants":[]}'));
				},
				now: fixedNow
			}
		);

		const result = await provider.generateModuleJson(providerRequest);

		expect(calls).toBe(0);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('STORY_AI_MODEL');
			expect(result.model).toBe(ANTHROPIC_UNCONFIGURED_MODEL);
		}
	});

	it('posts system text at the top level and keeps chat roles out of the messages array', async () => {
		const fetchSpy = createFetchSpy(jsonResponse(messageResponse('{"variants":[]}')));
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: fetchSpy.fetch,
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result).toMatchObject({
			success: true,
			rawText: '{"variants":[]}',
			provider: 'anthropic',
			model: 'claude-sonnet-5',
			generatedAt
		});
		expect(fetchSpy.calls).toHaveLength(1);
		const call = fetchSpy.calls[0];
		expect(call?.input).toBe(ANTHROPIC_MESSAGES_ENDPOINT);
		expect(call?.init.method).toBe('POST');
		expect(call?.init.headers).toEqual({
			'Content-Type': 'application/json',
			'x-api-key': 'test-key',
			'anthropic-version': ANTHROPIC_VERSION
		});
		expect(call?.init.headers).not.toHaveProperty('Authorization');
		const body = parseRequestBody(call?.init.body);
		expect(body).toEqual({
			model: 'claude-sonnet-5',
			max_tokens: ANTHROPIC_DEFAULT_MAX_TOKENS,
			system: 'Return strict JSON.\n\nKeep names in the input block.',
			messages: [
				{
					role: 'user',
					content: 'Generate cold-open variants.'
				},
				{
					role: 'assistant',
					content: 'Drafting variants.'
				}
			]
		});
		expect(JSON.stringify(body)).not.toContain('test-key');
		expect(
			(body as { messages: { role: string }[] }).messages.some(
				(message) => message.role === 'system'
			)
		).toBe(false);
	});

	it('joins text blocks and ignores non-text content', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () =>
				jsonResponse({
					content: [
						{ type: 'text', text: '{"first":true}' },
						{ type: 'thinking', thinking: 'hidden' },
						{ type: 'text', text: '{"second":true}' }
					]
				}),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.rawText).toBe('{"first":true}\n{"second":true}');
		}
	});

	it('maps HTTP 401 to provider unavailable', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () =>
				new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 }),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('HTTP 401');
			expect(result.message).toContain('ANTHROPIC_API_KEY');
			expect(result.rawText).toBeUndefined();
		}
	});

	it.each([402, 429])(
		'maps Anthropic quota or billing HTTP %i responses to quota exceeded',
		async (status) => {
			const provider = new AnthropicStoryModuleProvider({
				apiKey: 'test-key',
				model: 'claude-sonnet-5',
				fetch: async () =>
					new Response(
						JSON.stringify({
							error: {
								message: 'Credit balance is too low.'
							}
						}),
						{ status }
					),
				now: fixedNow
			});

			const result = await provider.generateModuleJson(providerRequest);

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.code).toBe('PROVIDER_QUOTA_EXCEEDED');
				expect(result.message).toContain('quota or billing limit');
			}
		}
	);

	it('fails closed on non-JSON provider responses', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () => new Response('not json', { status: 200 }),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('SCHEMA_VALIDATION_FAILED');
		}
	});

	it('marks a max_tokens stop as a partial result instead of accepted output', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () =>
				jsonResponse({
					stop_reason: 'max_tokens',
					content: [{ type: 'text', text: '{"variants":[' }]
				}),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PARTIAL_MODULE_RESULT');
			expect(result.message).toContain('token output budget');
			expect(result.rawText).toBe('{"variants":[');
		}
	});

	it('fails closed when a provider response has no text block', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () => jsonResponse({ content: [{ type: 'thinking', thinking: 'only' }] }),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('SCHEMA_VALIDATION_FAILED');
			expect(result.message).toContain('output text');
		}
	});

	it('fails closed when the provider request times out', async () => {
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			timeoutMs: 1,
			fetch: abortableNeverFetch(),
			now: fixedNow
		});

		const result = await provider.generateModuleJson(providerRequest);

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_TIMEOUT');
			expect(result.message).toContain('timed out');
		}
	});

	it('fails closed when the prompt has no user or assistant message', async () => {
		let calls = 0;
		const provider = new AnthropicStoryModuleProvider({
			apiKey: 'test-key',
			model: 'claude-sonnet-5',
			fetch: async () => {
				calls += 1;
				return jsonResponse(messageResponse('{}'));
			},
			now: fixedNow
		});

		const result = await provider.generateModuleJson({
			...providerRequest,
			messages: [{ role: 'system', content: 'Return strict JSON.' }]
		});

		expect(calls).toBe(0);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('user or assistant');
		}
	});
});

const providerRequest: StoryModuleProviderRequest = {
	moduleId: 'cold-open-lab',
	moduleVersion: '1.0.0',
	promptVersion: 'cold-open-lab.v2',
	mode: 'live',
	messages: [
		{
			role: 'system',
			content: 'Return strict JSON.'
		},
		{
			role: 'user',
			content: 'Generate cold-open variants.'
		},
		{
			role: 'system',
			content: 'Keep names in the input block.'
		},
		{
			role: 'assistant',
			content: 'Drafting variants.'
		}
	],
	input: {
		workingTitle: 'The Crown That Eats Names',
		protagonistName: 'Mara Vey'
	},
	requestedAt
};

interface FetchCall {
	input: string | URL;
	init: RequestInit & {
		method: 'POST';
		body: BodyInit;
	};
}

function createFetchSpy(response: Response): { fetch: AnthropicFetch; calls: FetchCall[] } {
	const calls: FetchCall[] = [];
	const fetch: AnthropicFetch = async (input, init) => {
		if (!init || init.method !== 'POST' || !init.body) {
			throw new Error('Expected a POST request with a body.');
		}

		calls.push({
			input,
			init: {
				...init,
				method: 'POST',
				body: init.body
			}
		});

		return response;
	};

	return { fetch, calls };
}

function messageResponse(text: string): unknown {
	return {
		content: [{ type: 'text', text }]
	};
}

function jsonResponse(body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: {
			'Content-Type': 'application/json'
		}
	});
}

function parseRequestBody(body: BodyInit | undefined): unknown {
	if (typeof body !== 'string') {
		throw new Error('Expected request body to be a JSON string.');
	}

	return JSON.parse(body) as unknown;
}

function abortableNeverFetch(): AnthropicFetch {
	return (_input, init) =>
		new Promise<Response>((_resolve, reject) => {
			const signal = init?.signal;

			if (!signal) {
				throw new Error('Expected timeout test to receive an AbortSignal.');
			}

			signal.addEventListener(
				'abort',
				() => {
					const error = new Error('aborted');
					error.name = 'AbortError';
					reject(error);
				},
				{ once: true }
			);
		});
}

function fixedNow(): Date {
	return new Date(generatedAt);
}
