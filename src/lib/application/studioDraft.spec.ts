// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import {
	readStudioDraft,
	rememberStudioDraft,
	takeStudioDraft,
	type StudioDraftCookies
} from './studioDraft';

describe('studio draft', () => {
	it('keeps the edited story, model, and access code and leaves the password out', () => {
		const formData = new FormData();
		formData.set('workingTitle', 'The Bell That Remembers');
		formData.set('protagonistName', 'Inez Calder');
		formData.set('logline', 'A night clerk sells names the city has forgotten.');
		formData.set('emotionalPromise', 'Every saved name costs a living one.');
		formData.set('tabooLever', 'selling her sister’s name');
		formData.set('contestId', 'thriller-system');
		formData.set('riskTolerance', '2');
		formData.append('selectedMechanisms', 'cold-open-split-test');
		formData.append('selectedMechanisms', 'not-a-mechanism');
		formData.set('episodeCountTarget', '80');
		formData.set('minutesPerEpisode', '11');
		formData.set('storyAiModel', 'claude-opus-5-5');
		formData.set('accessCode', 'studio-gate');
		formData.set('email', 'writer@example.com');
		formData.set('password', 'wrong-password');

		const draft = readStudioDraft(formData);

		expect(draft.request.seed.workingTitle).toBe('The Bell That Remembers');
		expect(draft.request.seed.protagonistName).toBe('Inez Calder');
		expect(draft.request.seed.logline).toBe('A night clerk sells names the city has forgotten.');
		expect(draft.request.seed.emotionalPromise).toBe('Every saved name costs a living one.');
		expect(draft.request.seed.tabooLever).toBe('selling her sister’s name');
		expect(draft.request.contestId).toBe('thriller-system');
		expect(draft.request.riskTolerance).toBe(2);
		expect(draft.request.selectedMechanisms).toEqual(['cold-open-split-test']);
		expect(draft.request.seed.episodeCountTarget).toBe(80);
		expect(draft.request.seed.minutesPerEpisode).toBe(11);
		expect(draft.storyAiModel).toBe('claude-opus-5-5');
		expect(draft.accessCode).toBe('studio-gate');
		expect(JSON.stringify(draft)).not.toContain('wrong-password');
	});

	it('round-trips a draft through the redirect cookie, including a logline past one cookie', () => {
		const formData = new FormData();
		formData.set('workingTitle', 'Names for Sale');
		formData.set('logline', 'A '.repeat(4000));
		formData.set('password', 'confirmation-required-secret');
		const draft = readStudioDraft(formData);
		const cookies = memoryCookies();

		expect(rememberStudioDraft(cookies, draft)).toBe(true);
		expect(takeStudioDraft(cookies)).toEqual(draft);
		expect(takeStudioDraft(cookies)).toBeUndefined();
		expect(JSON.stringify(cookies.values)).not.toContain('confirmation-required-secret');
	});

	it('ignores a broken draft cookie and still clears it', () => {
		const cookies = memoryCookies();
		cookies.values.set('studio-draft-count', '1');
		cookies.values.set('studio-draft-0', '{not json');

		expect(takeStudioDraft(cookies)).toBeUndefined();
		expect(cookies.values.size).toBe(0);
	});

	it('does not replace a missing draft with a second copy of the default story', () => {
		const draft = readStudioDraft(new FormData());

		expect(draft.request.seed.workingTitle).toBe(defaultForgeRequest.seed.workingTitle);
		expect(draft.storyAiModel).toBe('grok-4.7');
		expect(draft.accessCode).toBe('');
	});
});

function memoryCookies(): StudioDraftCookies & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		get(name) {
			return values.get(name);
		},
		set(name, value) {
			values.set(name, value);
		},
		delete(name) {
			values.delete(name);
		}
	};
}
