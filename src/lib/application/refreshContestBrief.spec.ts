// Created: 2026-12-15

import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { InMemoryStoryRun } from '#lib/adapters/persistence/inMemoryStoryRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { refreshContestBrief } from '#lib/application/refreshContestBrief.js';
import { readSavedStoryRun, startStoryRun } from '#lib/application/startStoryRun.js';
import { toStoryStudioRun } from '#lib/core/contracts/storyRunContract.js';
import type { IdentitySession } from '#lib/core/contracts/identityContract.js';
import {
	contestBriefModelFields,
	contestBriefModelInstruction
} from '#lib/core/domain/contestBriefModelInput.js';
import {
	contestBriefStaleAfter,
	contestBriefUnstatedPrize
} from '#lib/core/domain/contestBriefRefresh.js';
import { contestBriefs, contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';

const now = new Date('2026-12-15T15:00:00.000Z');
const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const lane = 'medieval-fantasy';
const officialUrl = 'https://www.pocket-fm-writers.com/contests/medieval';
const claimedSentence = 'The medieval fantasy pilot must end on a spoken reversal.';

describe('refresh contest brief', () => {
	it('keeps seed-2026-05-29, records the failure, and does not invent a prize when the fetch fails', async () => {
		const store = new InMemoryContestBriefStore();
		const seed = contestBriefs.find((brief) => brief.id === lane);
		if (!seed) throw new Error('Medieval fantasy seed brief is missing.');

		const refreshed = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({ status: 'failed', reason: 'timeout' }),
			now
		});

		expect(refreshed.status).toBe('kept');
		if (refreshed.status !== 'kept') return;
		expect(refreshed.brief.versionId).toBe(contestBriefSeedVersionId);
		expect(refreshed.brief.freshness.staleAfter).toMatch(/^2026-06-05T/);
		expect(refreshed.brief.prizeSignal).toBe(seed.prizeSignal);
		expect(refreshed.modelFields).toEqual(contestBriefModelFields(seed, now));
		expect(refreshed.modelFields.freshness.status).toBe('stale');
		expect(refreshed.modelFields.freshness.instruction).toBe(contestBriefModelInstruction);
		expect(refreshed.modelFields.applicableRules.prizeSignal).toBe(seed.prizeSignal);
		expect(refreshed.modelFields.sourceConfidence).toEqual(
			seed.evidence.map((item) => ({ sourceName: item.sourceName, confidence: item.confidence }))
		);
		expect(objectKeys(refreshed.modelFields)).not.toContain('deadline');
		expect(refreshed.attempt).toMatchObject({
			outcome: 'failed',
			keptVersionId: contestBriefSeedVersionId,
			detail: 'timeout',
			bodyHash: null
		});
		expect(JSON.stringify(refreshed.attempt)).not.toMatch(/\$|USD|INR|10,000/);
		await expect(store.readCurrent(lane)).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: contestBriefSeedVersionId, prizeSignal: seed.prizeSignal }
		});
		await expect(store.readRefreshAttempts(lane)).resolves.toMatchObject({
			status: 'recorded',
			attempts: [{ outcome: 'failed', keptVersionId: contestBriefSeedVersionId }]
		});
	});

	it('does not store a version when the fetched page lacks the claimed sentence', async () => {
		const store = new InMemoryContestBriefStore();
		const refreshed = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({
				status: 'fetched',
				body: 'The medieval fantasy pilot must end on a quiet scene.'
			}),
			now
		});

		expect(refreshed.status).toBe('kept');
		if (refreshed.status !== 'kept') return;
		expect(refreshed.brief.versionId).toBe(contestBriefSeedVersionId);
		expect(refreshed.attempt).toMatchObject({
			outcome: 'rejected',
			detail: 'quoted-sentence-missing',
			keptVersionId: contestBriefSeedVersionId
		});
		expect(refreshed.attempt.bodyHash).toMatch(/^[a-f0-9]{64}$/);
		const attempts = await store.readRefreshAttempts(lane);
		expect(attempts.status).toBe('recorded');
		if (attempts.status !== 'recorded') return;
		expect(attempts.attempts.some((attempt) => attempt.outcome === 'version')).toBe(false);
		await expect(store.readCurrent(lane)).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: contestBriefSeedVersionId }
		});
	});

	it('does not fetch a page outside the official Pocket FM allowlist', async () => {
		const store = new InMemoryContestBriefStore();
		let called = false;
		const refreshed = await refreshContestBrief({
			store,
			lane,
			url: 'https://www.reddit.com/r/literarycontests/comments/1p4qazr/fictionfantasy_jan_20_2026_pocket_fm_medieval/',
			sentence: claimedSentence,
			fetchPage: async () => {
				called = true;
				return { status: 'fetched', body: claimedSentence };
			},
			now
		});

		expect(called).toBe(false);
		expect(refreshed).toMatchObject({
			status: 'kept',
			brief: { versionId: contestBriefSeedVersionId },
			attempt: { outcome: 'rejected', detail: 'url-not-allowlisted', bodyHash: null }
		});
	});

	it('keeps a run on seed-2026-05-29 after a newer fetched version, and a new run pins that version', async () => {
		const store = new InMemoryContestBriefStore();
		const runs = new InMemoryStoryRun();
		const quota = new InMemoryAccessQuota();
		const first = await startRun(store, runs, quota, 'submission-seed');

		const refreshed = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({
				status: 'fetched',
				body: `House rules. ${claimedSentence} Send the audio file.`
			}),
			now
		});

		expect(refreshed.status).toBe('version-added');
		if (refreshed.status !== 'version-added') return;
		expect(refreshed.brief.versionId).not.toBe(contestBriefSeedVersionId);
		expect(refreshed.brief.versionId.startsWith('fetch-')).toBe(true);
		expect(refreshed.brief.acquisition).toBe('live-fetch');
		expect(refreshed.brief.prizeSignal).toBe(contestBriefUnstatedPrize);
		expect(refreshed.brief.prizeSignal).not.toMatch(/10,000|USD|\$/);
		expect(refreshed.modelFields.freshness.instruction).toBe(contestBriefModelInstruction);
		expect(refreshed.modelFields.applicableRules.promptPressure).toBe(claimedSentence);
		expect(refreshed.modelFields.applicableRules.mandatoryElements).toContain(claimedSentence);
		expect(refreshed.modelFields.applicableRules.mandatoryElements).not.toContain(
			'kingdom-scale stakes'
		);
		expect(refreshed.modelFields.sourceConfidence).toEqual([
			{ sourceName: 'Pocket FM official page', confidence: 'direct' }
		]);
		expect(objectKeys(refreshed.modelFields)).not.toContain('deadline');

		const reopened = await readSavedStoryRun(runs, {
			runId: first.run.id,
			userId,
			presentedToken: null
		});
		expect(reopened.status).toBe('stored');
		if (reopened.status !== 'stored') return;
		expect(reopened.run.pinnedBriefVersionId).toBe(contestBriefSeedVersionId);
		expect(reopened.run.brief.versionId).toBe(contestBriefSeedVersionId);
		expect(reopened.run.brief.prizeSignal).toMatch(/10,000/);
		expect(toStoryStudioRun(reopened.run, now).pinnedBriefVersionId).toBe(
			contestBriefSeedVersionId
		);

		const second = await startRun(store, runs, quota, 'submission-next');
		expect(second.run.pinnedBriefVersionId).toBe(refreshed.brief.versionId);
		expect(second.run.brief.acquisition).toBe('live-fetch');
		expect(second.studio.pinnedBriefVersionId).toBe(refreshed.brief.versionId);
		expect(second.studio.brief.versionId).not.toBe(contestBriefSeedVersionId);
		expect(first.run.pinnedBriefVersionId).toBe(contestBriefSeedVersionId);
	});

	it('records a fresh snapshot when the same page is fetched again and leaves the pinned run unchanged', async () => {
		const store = new InMemoryContestBriefStore();
		const runs = new InMemoryStoryRun();
		const quota = new InMemoryAccessQuota();
		const firstNow = new Date('2026-12-15T15:00:00.000Z');
		const secondNow = new Date('2026-12-23T15:00:00.000Z');
		const body = `House rules. ${claimedSentence} Send the audio file.`;

		const firstFetch = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({ status: 'fetched', body }),
			now: firstNow
		});
		if (firstFetch.status !== 'version-added') throw new Error('Expected the first fetch to save.');
		const started = await startRun(store, runs, quota, 'submission-revalidated', firstNow);

		const secondFetch = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({ status: 'fetched', body }),
			now: secondNow
		});

		expect(secondFetch.status).toBe('version-added');
		if (secondFetch.status !== 'version-added') return;
		expect(secondFetch.brief.versionId).not.toBe(firstFetch.brief.versionId);
		expect(secondFetch.brief.freshness.retrievedAt).toBe(secondNow.toISOString());
		expect(secondFetch.brief.freshness.staleAfter).toBe(
			contestBriefStaleAfter(secondNow.toISOString())
		);
		expect(secondFetch.modelFields.freshness.status).toBe('fresh');
		expect(secondFetch.attempt.outcome).toBe('version');

		const reopened = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId,
			presentedToken: null
		});
		expect(reopened.status).toBe('stored');
		if (reopened.status !== 'stored') return;
		expect(reopened.run.pinnedBriefVersionId).toBe(firstFetch.brief.versionId);
		expect(reopened.run.brief.freshness.retrievedAt).toBe(firstNow.toISOString());
		expect(reopened.run.brief.freshness.staleAfter).toBe(
			contestBriefStaleAfter(firstNow.toISOString())
		);

		const next = await startRun(store, runs, quota, 'submission-after-revalidation', secondNow);
		expect(next.run.pinnedBriefVersionId).toBe(secondFetch.brief.versionId);
		expect(next.run.brief.freshness.retrievedAt).toBe(secondNow.toISOString());
		expect(started.run.pinnedBriefVersionId).toBe(firstFetch.brief.versionId);
	});

	it('rejects a blank url before writing a refresh attempt', async () => {
		const store = new InMemoryContestBriefStore();

		await expect(
			refreshContestBrief({
				store,
				lane,
				url: '   ',
				sentence: claimedSentence,
				fetchPage: async () => {
					throw new Error('blank url must not be fetched');
				},
				now
			})
		).resolves.toEqual({ status: 'invalid' });

		await expect(store.readCurrent(lane)).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: contestBriefSeedVersionId }
		});
		await expect(store.readRefreshAttempts(lane)).resolves.toEqual({
			status: 'recorded',
			attempts: []
		});

		const failed = await refreshContestBrief({
			store,
			lane,
			url: officialUrl,
			sentence: claimedSentence,
			fetchPage: async () => ({ status: 'failed', reason: 'timeout' }),
			now
		});
		expect(failed.status).toBe('kept');
		await expect(store.readRefreshAttempts(lane)).resolves.toMatchObject({
			status: 'recorded',
			attempts: [{ outcome: 'failed', url: officialUrl }]
		});
	});
});

async function startRun(
	store: InMemoryContestBriefStore,
	runs: InMemoryStoryRun,
	quota: InMemoryAccessQuota,
	submissionKey: string,
	requestedAt = now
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
		now: requestedAt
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
