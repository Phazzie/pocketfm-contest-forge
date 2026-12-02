// Created: 2026-12-02

import { describe, expect, it } from 'vitest';
import { isStoryAiProviderName, normalizeStoryAiToken } from './storyAiEnv';

describe('story AI environment values', () => {
	it('trims and lowercases provider and model tokens', () => {
		expect(normalizeStoryAiToken('  XAI  ')).toBe('xai');
		expect(normalizeStoryAiToken(' Grok-4.7 ')).toBe('grok-4.7');
		expect(normalizeStoryAiToken('   ')).toBeUndefined();
	});

	it('recognizes provider names that must not be sent as model ids', () => {
		expect(isStoryAiProviderName('xai')).toBe(true);
		expect(isStoryAiProviderName('anthropic')).toBe(true);
		expect(isStoryAiProviderName('grok-4.7')).toBe(false);
		expect(isStoryAiProviderName('claude-sonnet-5-5')).toBe(false);
	});
});
