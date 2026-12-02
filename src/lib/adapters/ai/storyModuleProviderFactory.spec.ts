// Created: 2026-12-01

import { describe, expect, it } from 'vitest';
import type { StoryModuleProviderRequest } from '#lib/core/ports/storyModuleProviderPort.js';
import { AnthropicStoryModuleProvider } from './anthropicStoryModuleProvider';
import {
	UnavailableStoryModuleProvider,
	createStoryModuleProviderFromEnv
} from './storyModuleProviderFactory';
import { XaiStoryModuleProvider } from './xaiStoryModuleProvider';

describe('story module provider factory', () => {
	it('defaults an unset provider to the xAI adapter', () => {
		const provider = createStoryModuleProviderFromEnv({
			XAI_API_KEY: 'test-key'
		});

		expect(provider).toBeInstanceOf(XaiStoryModuleProvider);
	});

	it('selects the xAI adapter when STORY_AI_PROVIDER is XAI', () => {
		const provider = createStoryModuleProviderFromEnv({
			STORY_AI_PROVIDER: 'XAI',
			XAI_API_KEY: 'test-key'
		});

		expect(provider).toBeInstanceOf(XaiStoryModuleProvider);
	});

	it('selects the Anthropic adapter when STORY_AI_PROVIDER is anthropic', () => {
		const provider = createStoryModuleProviderFromEnv({
			STORY_AI_PROVIDER: 'anthropic',
			ANTHROPIC_API_KEY: 'test-key',
			STORY_AI_MODEL: 'claude-sonnet-5'
		});

		expect(provider).toBeInstanceOf(AnthropicStoryModuleProvider);
	});

	it('fails closed for an unknown provider without calling fetch', async () => {
		let calls = 0;
		const provider = createStoryModuleProviderFromEnv(
			{
				STORY_AI_PROVIDER: 'openai',
				XAI_API_KEY: 'test-key',
				ANTHROPIC_API_KEY: 'test-key'
			},
			{
				fetch: async () => {
					calls += 1;
					return new Response('{}', { status: 200 });
				},
				now: () => new Date('2026-12-01T22:00:01.000Z')
			}
		);

		expect(provider).toBeInstanceOf(UnavailableStoryModuleProvider);

		const result = await provider.generateModuleJson(providerRequest);

		expect(calls).toBe(0);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.code).toBe('PROVIDER_UNAVAILABLE');
			expect(result.message).toContain('openai');
			expect(result.provider).toBe('none');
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
			role: 'user',
			content: 'Generate cold-open variants.'
		}
	],
	input: {},
	requestedAt: '2026-12-01T22:00:00.000Z'
};
