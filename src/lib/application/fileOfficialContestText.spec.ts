// Created: 2026-12-15

import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { InMemoryStoryRun } from '#lib/adapters/persistence/inMemoryStoryRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { fileOfficialContestText } from '#lib/application/fileOfficialContestText.js';
import { readSavedStoryRun, startStoryRun } from '#lib/application/startStoryRun.js';
import { toStoryStudioRun } from '#lib/core/contracts/storyRunContract.js';
import type { IdentitySession } from '#lib/core/contracts/identityContract.js';
import { contestBriefModelInstruction } from '#lib/core/domain/contestBriefModelInput.js';
import {
	contestBriefUnstatedJudging,
	contestBriefUnstatedPrize
} from '#lib/core/domain/contestBriefRefresh.js';
import { contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';

const now = new Date('2026-12-15T15:00:00.000Z');
const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const lane = 'medieval-fantasy';
const officialText = 'Writers must submit a nine-minute audio pilot.';
const filedUrl = 'https://www.pocket-fm-writers.com/contests/medieval';
const filedOn = '2026-12-01';

describe('file official contest text', () => {
	it('stores the URL and the date as a filing, not as a live fetch', async () => {
		const store = new InMemoryContestBriefStore();

		const filed = await fileOfficialContestText({
			store,
			lane,
			officialText,
			url: filedUrl,
			filedOn,
			now
		});

		expect(filed.status).toBe('filed');
		if (filed.status !== 'filed') return;
		expect(filed.brief.versionId.startsWith('filing-2026-12-01-')).toBe(true);
		expect(filed.brief.versionId).not.toBe(contestBriefSeedVersionId);
		expect(filed.brief.acquisition).toBe('filing');
		expect(filed.brief.freshness.source).toBe('filing');
		expect(filed.brief.freshness.source).not.toBe('live-research');
		expect(filed.brief.acquisition).not.toBe('live-fetch');
		expect(filed.brief.evidence).toEqual([
			{
				sourceName: 'Filed official text',
				url: filedUrl,
				insight: officialText,
				confidence: 'reported'
			}
		]);
		expect(filed.brief.freshness.retrievedAt).toBe('2026-12-01T00:00:00.000Z');
		expect(filed.brief.freshness.staleAfter).toBe('2026-12-08T00:00:00.000Z');
		expect(filed.brief.prizeSignal).toBe(contestBriefUnstatedPrize);
		expect(filed.brief.prizeSignal).not.toMatch(/\$|USD|INR|10,000/);
		expect(filed.modelFields.applicableRules.promptPressure).toBe(officialText);
		expect(filed.modelFields.applicableRules.formatSignal).toBe(officialText);
		expect(filed.modelFields.applicableRules.mandatoryElements).toContain(officialText);
		expect(filed.modelFields.applicableRules.mandatoryElements).not.toContain(
			'kingdom-scale stakes'
		);
		expect(filed.modelFields.applicableRules.judgingSignals).toEqual([contestBriefUnstatedJudging]);
		expect(filed.brief.promptPressure).not.toMatch(/premise must sound instantly medieval/);
		expect(filed.modelFields.freshness.source).toBe('filing');
		expect(filed.modelFields.freshness.instruction).toBe(contestBriefModelInstruction);
		expect(filed.modelFields.contestBriefVersionId).toBe(filed.brief.versionId);
		expect(objectKeys(filed.modelFields)).not.toContain('deadline');
		expect(JSON.stringify(filed)).not.toContain('live-fetch');
		await expect(store.readCurrent(lane)).resolves.toMatchObject({
			status: 'current',
			brief: {
				versionId: filed.brief.versionId,
				acquisition: 'filing',
				freshness: { source: 'filing' }
			}
		});
		await expect(store.readRefreshAttempts(lane)).resolves.toEqual({
			status: 'recorded',
			attempts: []
		});
	});

	it('keeps a run pinned to seed-2026-05-29 after the filing, and a new run pins the filing', async () => {
		const store = new InMemoryContestBriefStore();
		const runs = new InMemoryStoryRun();
		const quota = new InMemoryAccessQuota();
		const first = await startRun(store, runs, quota, 'submission-seed');

		const filed = await fileOfficialContestText({
			store,
			lane,
			officialText,
			url: filedUrl,
			filedOn,
			now
		});
		if (filed.status !== 'filed') throw new Error('Expected the official text to be filed.');

		const reopened = await readSavedStoryRun(runs, {
			runId: first.run.id,
			userId,
			presentedToken: null
		});
		expect(reopened.status).toBe('stored');
		if (reopened.status !== 'stored') return;
		expect(reopened.run.pinnedBriefVersionId).toBe(contestBriefSeedVersionId);
		expect(reopened.run.brief.versionId).toBe(contestBriefSeedVersionId);
		expect(toStoryStudioRun(reopened.run, now)).toMatchObject({
			pinnedBriefVersionId: contestBriefSeedVersionId,
			brief: { versionId: contestBriefSeedVersionId }
		});

		const second = await startRun(store, runs, quota, 'submission-next');
		expect(second.run.pinnedBriefVersionId).toBe(filed.brief.versionId);
		expect(second.run.brief.acquisition).toBe('filing');
		expect(second.run.brief.freshness.source).not.toBe('live-research');
		expect(second.studio.pinnedBriefVersionId).toBe(filed.brief.versionId);
		expect(first.run.pinnedBriefVersionId).toBe(contestBriefSeedVersionId);
	});

	it('does not store a version when the text, URL, or date is missing', async () => {
		const store = new InMemoryContestBriefStore();

		await expect(
			fileOfficialContestText({
				store,
				lane,
				officialText: '   ',
				url: filedUrl,
				filedOn,
				now
			})
		).resolves.toEqual({ status: 'invalid' });
		await expect(store.readCurrent(lane)).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: contestBriefSeedVersionId }
		});
	});
});

async function startRun(
	store: InMemoryContestBriefStore,
	runs: InMemoryStoryRun,
	quota: InMemoryAccessQuota,
	submissionKey: string
) {
	const identity: IdentitySession = { status: 'signed-in', userId };
	const started = await startStoryRun({
		identity,
		clientAddress: undefined,
		deniedAttemptKey: 'denied',
		verifyAccessCode: () => undefined,
		quota: { port: quota },
		briefs: { port: store },
		runs: { port: runs },
		request: defaultForgeRequest,
		modelId: 'grok-4.7',
		provider: 'xai',
		submissionKey,
		now
	});
	if (!started.ok || !started.exposed) throw new Error('Expected a stored story run.');
	return started;
}

function objectKeys(value: unknown, found: string[] = []): string[] {
	if (Array.isArray(value)) {
		for (const item of value) objectKeys(item, found);
		return found;
	}
	if (value && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) {
			found.push(key);
			objectKeys(child, found);
		}
	}
	return found;
}
