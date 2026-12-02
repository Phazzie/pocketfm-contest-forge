// Created: 2026-12-02

import { describe, expect, it } from 'vitest';
import { defaultLiveModelId, findLiveModelChoice, liveModelChoices } from './liveModelCatalog';

describe('live model catalog', () => {
	it('defaults to Grok 4.7 and lists Claude as a second choice', () => {
		expect(defaultLiveModelId).toBe('grok-4.7');
		expect(liveModelChoices.map((choice) => choice.id)).toEqual(['grok-4.7', 'claude-sonnet-5-5']);
	});

	it('rejects a provider name and an unknown model id', () => {
		expect(findLiveModelChoice('grok-4.7')?.provider).toBe('xai');
		expect(findLiveModelChoice('claude-sonnet-5-5')?.provider).toBe('anthropic');
		expect(findLiveModelChoice('xai')).toBeUndefined();
		expect(findLiveModelChoice('grok-4.20-multi-agent')).toBeUndefined();
	});
});
