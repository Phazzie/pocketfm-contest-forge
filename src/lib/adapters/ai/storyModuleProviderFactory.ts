// Created: 2026-12-01

import type {
	StoryModuleProvider,
	StoryModuleProviderResult
} from '#lib/core/ports/storyModuleProviderPort.js';
import {
	createAnthropicStoryModuleProviderFromEnv,
	type AnthropicFetch,
	type AnthropicStoryModuleProviderConfig
} from './anthropicStoryModuleProvider';
import {
	createXaiStoryModuleProviderFromEnv,
	type XaiFetch,
	type XaiStoryModuleProviderConfig
} from './xaiStoryModuleProvider';

export interface StoryModuleProviderFactoryOverrides {
	timeoutMs?: number | undefined;
	fetch?: (AnthropicFetch & XaiFetch) | undefined;
	now?: (() => Date) | undefined;
}

export function createStoryModuleProviderFromEnv(
	env: Record<string, string | undefined>,
	overrides: StoryModuleProviderFactoryOverrides = {}
): StoryModuleProvider {
	const provider = normalizeProvider(env['STORY_AI_PROVIDER']);

	if (provider === 'anthropic') {
		return createAnthropicStoryModuleProviderFromEnv(env, anthropicOverrides(overrides));
	}

	if (provider === 'xai') {
		return createXaiStoryModuleProviderFromEnv(env, xaiOverrides(overrides));
	}

	return new UnavailableStoryModuleProvider(
		`STORY_AI_PROVIDER must be "xai" or "anthropic". Received "${provider}".`,
		overrides.now
	);
}

export class UnavailableStoryModuleProvider implements StoryModuleProvider {
	constructor(
		private readonly message: string,
		private readonly now: (() => Date) | undefined = undefined
	) {}

	generateModuleJson(): Promise<StoryModuleProviderResult> {
		const clock = this.now ?? (() => new Date());

		return Promise.resolve({
			success: false,
			code: 'PROVIDER_UNAVAILABLE',
			message: this.message,
			provider: 'none',
			model: 'unconfigured',
			latencyMs: 0,
			generatedAt: clock().toISOString()
		});
	}
}

function normalizeProvider(value: string | undefined): string {
	const normalized = value?.trim();
	return normalized && normalized.length > 0 ? normalized : 'xai';
}

function anthropicOverrides(
	overrides: StoryModuleProviderFactoryOverrides
): Omit<AnthropicStoryModuleProviderConfig, 'apiKey' | 'model'> {
	return {
		...(overrides.timeoutMs !== undefined ? { timeoutMs: overrides.timeoutMs } : {}),
		...(overrides.fetch !== undefined ? { fetch: overrides.fetch } : {}),
		...(overrides.now !== undefined ? { now: overrides.now } : {})
	};
}

function xaiOverrides(
	overrides: StoryModuleProviderFactoryOverrides
): Omit<XaiStoryModuleProviderConfig, 'apiKey' | 'model' | 'reasoningEffort'> {
	return {
		...(overrides.timeoutMs !== undefined ? { timeoutMs: overrides.timeoutMs } : {}),
		...(overrides.fetch !== undefined ? { fetch: overrides.fetch } : {}),
		...(overrides.now !== undefined ? { now: overrides.now } : {})
	};
}
