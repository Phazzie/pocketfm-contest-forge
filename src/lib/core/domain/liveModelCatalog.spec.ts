// Created: 2026-12-02

import { describe, expect, it } from 'vitest';
import { defaultLiveModelId, findLiveModelChoice, liveModelChoices } from './liveModelCatalog';

describe('live model catalog', () => {
	it('defaults to Grok 4.7 and lists Claude Sonnet and Claude Opus', () => {
		expect(defaultLiveModelId).toBe('grok-4.7');
		expect(liveModelChoices.map((choice) => choice.id)).toEqual([
			'grok-4.7',
			'claude-sonnet-5-5',
			'claude-opus-5-5'
		]);
	});

	it('accepts Sonnet and Opus by short name and resolves them to the current API ids', () => {
		expect(findLiveModelChoice('sonnet')).toMatchObject({
			id: 'claude-sonnet-5-5',
			provider: 'anthropic'
		});
		expect(findLiveModelChoice('Claude Sonnet')).toMatchObject({ id: 'claude-sonnet-5-5' });
		expect(findLiveModelChoice('opus')).toMatchObject({
			id: 'claude-opus-5-5',
			provider: 'anthropic'
		});
		expect(findLiveModelChoice('CLAUDE_OPUS')).toMatchObject({ id: 'claude-opus-5-5' });
	});

	it('rejects a provider name and an unknown model id', () => {
		expect(findLiveModelChoice('grok-4.7')?.provider).toBe('xai');
		expect(findLiveModelChoice('claude-sonnet-5-5')?.provider).toBe('anthropic');
		expect(findLiveModelChoice('claude-opus-5-5')?.provider).toBe('anthropic');
		expect(findLiveModelChoice('xai')).toBeUndefined();
		expect(findLiveModelChoice('anthropic')).toBeUndefined();
		expect(findLiveModelChoice('claude')).toBeUndefined();
		expect(findLiveModelChoice('grok-4.20-multi-agent')).toBeUndefined();
	});
});
