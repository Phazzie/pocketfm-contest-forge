// Created: 2026-12-15

import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createInitialStoryStudioRun } from '#lib/application/createInitialStoryStudioRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';
import type { ActionData, PageData } from './$types';
import Page from './+page.svelte';
import { chainAdvance } from './savedRunControls';

function pageBrief() {
	const value = contestBriefs[0];
	if (!value) throw new Error('Contest brief seed is missing.');
	return value;
}

describe('saved run controls', () => {
	it('renders continue and delete for the run shown on the page', () => {
		const { body } = render(Page, {
			props: {
				data: pageData({
					currentRunId: 'run-shown-here',
					canContinue: true,
					canDelete: true,
					currentRunRequest: {
						...defaultForgeRequest,
						seed: { ...defaultForgeRequest.seed, workingTitle: 'Saved lane title' }
					}
				}) as unknown as PageData
			}
		});

		expect(body).toContain('Continue');
		expect(body).toContain('Delete this run');
		expect(body).toContain('name="runId"');
		expect(body).toContain('value="run-shown-here"');
		expect(body).toContain('Saved lane title');
	});

	it('asks for the next wave once per chain ticket', () => {
		const calls: string[] = [];
		const form = {
			requestSubmit() {
				calls.push('submit');
			}
		} as HTMLFormElement;

		chainAdvance('ticket-1')(form);
		chainAdvance('ticket-1')(form);
		chainAdvance('')(form);
		expect(calls).toEqual(['submit']);
		chainAdvance('ticket-2')(form);
		expect(calls).toEqual(['submit', 'submit']);
	});

	it('keeps a failed advance on the saved run instead of the starter studio', () => {
		const saved = createInitialStoryStudioRun(pageBrief());
		saved.brief = { ...pageBrief(), contestName: 'Saved contest brief' };
		const { body } = render(Page, {
			props: {
				data: pageData({ currentRun: null, canContinue: false }) as unknown as PageData,
				form: {
					storyStudio: {
						success: false as const,
						error: { code: 'RUN_STORE_UNAVAILABLE' as const, message: 'The run store is down.' }
					},
					savedRun: saved,
					runId: 'run-shown-here',
					canContinue: true,
					canDelete: true,
					chainAdvance: false,
					advanceTicket: ''
				} as ActionData
			}
		});

		expect(body).toContain('Saved contest brief');
		expect(body).toContain('The run store is down.');
		expect(body).toContain('value="run-shown-here"');
	});
});

function pageData(overrides: Record<string, unknown>) {
	const brief = pageBrief();
	const initial = createInitialStoryStudioRun(brief);
	return {
		initialStudioRun: initial,
		initialStudioRuns: { [brief.id]: initial },
		defaultRequest: defaultForgeRequest,
		briefs: [brief],
		mechanisms: [],
		liveModels: [],
		quotaSubmissionId: 'quota-1',
		identity: { status: 'unconfigured' as const },
		studioDraft: null,
		currentRun: initial,
		currentRunId: null,
		currentRunRequest: null,
		currentRunModel: null,
		savedRuns: [],
		libraryStatus: 'unconfigured' as const,
		libraryMessage: '',
		canContinue: false,
		canDelete: false,
		...overrides
	};
}
