// Created: 2026-12-15

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { InMemoryStoryRun } from '#lib/adapters/persistence/inMemoryStoryRun.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { storyRunHasReadyStep } from '#lib/core/contracts/storyRunContract.js';
import { storyStudioRunPlan } from '#lib/core/domain/storyStudioRunPlan.js';
import type { ForgeRequest } from '#lib/core/contracts/contestForgeContract.js';
import type { IdentitySession } from '#lib/core/contracts/identityContract.js';
import type { AccessQuotaConsumeRequest } from '#lib/core/contracts/accessQuotaContract.js';
import type { OpenedStoryRun, StoryRunPort } from '#lib/core/ports/storyRunPort.js';
import {
	deleteSavedStoryRun,
	listOwnedStoryRuns,
	presentStoryRunLibrary,
	parseStoryRunCurrent,
	readSavedStoryRun,
	startStoryRun,
	storyRunCookieOptions,
	storyRunCurrentCookieValue,
	storyRunDeleteOutcome,
	storyRunLibraryForViewer
} from './startStoryRun';

const now = new Date('2026-12-15T15:00:00.000Z');
const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const quotaLimit = { maxRequests: 3, windowMs: 3_600_000 };

describe('start story run', () => {
	it('writes the steps, pins the brief, charges once, and does not call a provider for a signed-in writer', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startStoryRun(baseInput({ quota, runs, identity: signedIn(userId) }));

		expect(started.ok).toBe(true);
		if (!started.ok || !started.exposed) return;
		expect(started.run.ownerUserId).toBe(userId);
		expect(started.run.pinnedBriefVersionId).toBe('seed-2026-05-29');
		expect(started.run.steps).toHaveLength(9);
		expect(
			started.run.steps.every((step) => step.status === 'pending' || step.status === 'locked')
		).toBe(true);
		expect(started.run.steps.every((step) => step.artifact.provenance === undefined)).toBe(true);
		expect(started.studio.pinnedBriefVersionId).toBe('seed-2026-05-29');
		expect(await probe(quota, userId)).toMatchObject({ status: 'allowed', requestCount: 2 });
	});

	it('does not charge or call a provider when login is configured and the writer is signed out', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startStoryRun(
			baseInput({ quota, runs, identity: { status: 'signed-out' }, clientAddress: '203.0.113.8' })
		);

		expect(started.ok).toBe(false);
		if (started.ok) return;
		expect(started.failure.error.code).toBe('SIGN_IN_REQUIRED');
		expect(started.submittedRequest.seed.workingTitle).toBe(defaultForgeRequest.seed.workingTitle);
		expect(await probe(quota, '203.0.113.8')).toMatchObject({ status: 'allowed', requestCount: 1 });
		expect(await listOwnedStoryRuns({ port: runs }, userId)).toEqual({
			status: 'listed',
			runs: []
		});
	});

	it('charges the address key and stores an anonymous run for the cookie holder when login is unset', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const address = '203.0.113.8';
		const started = await startStoryRun(
			baseInput({
				quota,
				runs,
				identity: { status: 'unconfigured' },
				clientAddress: address
			})
		);

		expect(started.ok).toBe(true);
		if (!started.ok || !started.exposed || !started.cookieToken) return;
		expect(started.run.ownerUserId).toBeNull();
		expect(started.run.cookieTokenHash).toBeTruthy();
		const visible = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId: null,
			presentedToken: started.cookieToken
		});
		const hidden = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId: null,
			presentedToken: null
		});
		expect(visible.status).toBe('stored');
		expect(hidden.status).toBe('not-found');
		expect(JSON.stringify(hidden)).not.toContain(defaultForgeRequest.seed.logline);
		expect(await probe(quota, address)).toMatchObject({ status: 'allowed', requestCount: 2 });
	});

	it('charges once when two starts share a submission key', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const input = baseInput({ quota, runs, identity: signedIn(userId), submissionKey: 'same-key' });
		const [first, second] = await Promise.all([startStoryRun(input), startStoryRun(input)]);

		expect(first.ok && second.ok).toBe(true);
		if (!first.ok || !second.ok || !first.exposed || !second.exposed) return;
		expect(first.run.id).toBe(second.run.id);
		expect(await probe(quota, userId)).toMatchObject({ status: 'allowed', requestCount: 2 });
	});

	it('returns unavailable and keeps the submitted seed when the database is not configured', async () => {
		const quota = new InMemoryAccessQuota();
		const started = await startStoryRun(
			baseInput({
				quota,
				runs: { status: 'unavailable', reason: 'store-not-configured' },
				identity: signedIn(userId)
			})
		);

		expect(started.ok).toBe(false);
		if (started.ok) return;
		expect(started.failure.error.code).toBe('RUN_STORE_UNAVAILABLE');
		expect(started.failure.error.message).toContain('configured');
		expect(started.submittedRequest).toBe(defaultForgeRequest);
		expect(await probe(quota, userId)).toMatchObject({ status: 'allowed', requestCount: 1 });
		expect(
			presentStoryRunLibrary({ status: 'unavailable', reason: 'store-not-configured' })
		).toEqual({
			status: 'unconfigured'
		});
	});

	it('returns a distinct unavailable result when the run table is missing and does not pretend the library is empty', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new MissingRunTable();
		const started = await startStoryRun(baseInput({ quota, runs, identity: signedIn(userId) }));

		expect(started.ok).toBe(false);
		if (started.ok) return;
		expect(started.failure.error.code).toBe('RUN_STORE_UNAVAILABLE');
		expect(started.failure.error.message).toContain('run table');
		expect(started.failure.error.message).not.toContain('quota');
		expect(started.submittedRequest.seed.logline).toBe(defaultForgeRequest.seed.logline);
		expect(await probe(quota, userId)).toMatchObject({ status: 'allowed', requestCount: 2 });
		const listed = await listOwnedStoryRuns({ port: runs }, userId);
		expect(presentStoryRunLibrary({ port: runs }, listed)).toEqual({
			status: 'unavailable',
			message: expect.stringContaining('run table')
		});
		expect(presentStoryRunLibrary({ port: runs }, listed)).not.toEqual({
			status: 'ready',
			runs: []
		});
	});

	it('lets the owner delete a run and hides it from a different user', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const started = await startStoryRun(baseInput({ quota, runs, identity: signedIn(userId) }));
		if (!started.ok || !started.exposed) throw new Error('start failed');
		const foreignDelete = await deleteSavedStoryRun(runs, {
			runId: started.run.id,
			userId: otherUserId,
			presentedToken: null
		});
		const foreignRead = await readSavedStoryRun(runs, {
			runId: started.run.id,
			userId: otherUserId,
			presentedToken: started.cookieToken ?? null
		});
		expect(foreignDelete.status).toBe('not-found');
		expect(foreignRead.status).toBe('not-found');
		expect(JSON.stringify(foreignRead)).not.toContain(defaultForgeRequest.seed.workingTitle);

		const owned = await listOwnedStoryRuns({ port: runs }, userId);
		const otherLibrary = await listOwnedStoryRuns({ port: runs }, otherUserId);
		expect(owned.status === 'listed' && owned.runs.map((run) => run.id)).toEqual([started.run.id]);
		expect(otherLibrary).toEqual({ status: 'listed', runs: [] });

		const deleted = await deleteSavedStoryRun(runs, {
			runId: started.run.id,
			userId,
			presentedToken: null
		});
		expect(deleted.status).toBe('deleted');
		expect(
			await readSavedStoryRun(runs, { runId: started.run.id, userId, presentedToken: null })
		).toEqual({ status: 'not-found' });
	});

	it('returns an anonymous replay credential without the saved story', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const first = await startStoryRun(
			baseInput({
				quota,
				runs,
				identity: { status: 'unconfigured' },
				clientAddress: '203.0.113.8',
				submissionKey: 'anon-key'
			})
		);
		const second = await startStoryRun(
			baseInput({
				quota,
				runs,
				identity: { status: 'unconfigured' },
				clientAddress: '203.0.113.8',
				submissionKey: 'anon-key'
			})
		);

		expect(first.ok && second.ok).toBe(true);
		if (!first.ok || !second.ok || !first.cookieToken || !second.cookieToken || second.exposed)
			return;
		expect(second.replayed).toBe(true);
		expect(second.exposed).toBe(false);
		expect(second.cookieToken).toBe(first.cookieToken);
		expect(JSON.stringify(second)).not.toContain(defaultForgeRequest.seed.logline);
		const visible = await readSavedStoryRun(runs, {
			runId: second.runId,
			userId: null,
			presentedToken: second.cookieToken
		});
		expect(visible.status).toBe('stored');
	});

	it('shows a signed-in owner only their runs and does not list a library from a cookie alone', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const owned = await startStoryRun(baseInput({ quota, runs, identity: signedIn(userId) }));
		const other = await startStoryRun(
			baseInput({
				quota,
				runs,
				identity: signedIn(otherUserId),
				submissionKey: 'other-submission'
			})
		);
		if (!owned.ok || !owned.exposed || !other.ok || !other.exposed) throw new Error('start failed');

		const ownerList = await listOwnedStoryRuns({ port: runs }, userId);
		const cookieOnly = await listOwnedStoryRuns({ port: runs }, null);
		expect(storyRunLibraryForViewer(userId, ownerList).map((run) => run.id)).toEqual([
			owned.run.id
		]);
		expect(
			storyRunLibraryForViewer(
				otherUserId,
				await listOwnedStoryRuns({ port: runs }, otherUserId)
			).map((run) => run.id)
		).toEqual([other.run.id]);
		expect(storyRunLibraryForViewer(null, ownerList)).toEqual([]);
		expect(cookieOnly).toEqual({ status: 'listed', runs: [] });
		expect(storyRunLibraryForViewer(null, cookieOnly)).toEqual([]);
	});

	it('continues the current run after refresh without adding a second run to a library', async () => {
		const quota = new InMemoryAccessQuota();
		const runs = new InMemoryStoryRun();
		const first = await startStoryRun(
			baseInput({
				quota,
				runs,
				identity: { status: 'unconfigured' },
				clientAddress: '203.0.113.8',
				submissionKey: 'current-run'
			})
		);
		if (!first.ok || !first.exposed || !first.cookieToken) throw new Error('start failed');
		const currentCookie = storyRunCurrentCookieValue(first.runId, first.cookieToken);
		const replaced = storyRunCurrentCookieValue('run-b', 'token-b');
		expect(parseStoryRunCurrent(`${currentCookie},${replaced}`)).toEqual({
			runId: 'run-b',
			token: 'token-b'
		});
		expect(parseStoryRunCurrent(currentCookie)).toEqual({
			runId: first.runId,
			token: first.cookieToken
		});

		const refreshed = await readSavedStoryRun(runs, {
			runId: first.runId,
			userId: null,
			presentedToken: first.cookieToken
		});
		expect(refreshed.status).toBe('stored');
		if (refreshed.status !== 'stored') return;
		expect(storyRunHasReadyStep(refreshed.run, storyStudioRunPlan)).toBe(true);
		expect(storyRunLibraryForViewer(null, { status: 'listed', runs: [] })).toEqual([]);
	});

	it('reports a delete store failure instead of a missing run', () => {
		expect(
			storyRunDeleteOutcome({ status: 'unavailable', reason: 'run-table-missing' })
		).toMatchObject({
			ok: false,
			httpStatus: 503,
			failure: { error: { code: 'RUN_STORE_UNAVAILABLE' } }
		});
		const unreachable = storyRunDeleteOutcome({
			status: 'unavailable',
			reason: 'store-unreachable'
		});
		expect(unreachable.ok).toBe(false);
		if (unreachable.ok) return;
		expect(unreachable.failure.error.message).not.toContain('could not be found');
	});

	it('keeps the run cookie HttpOnly, SameSite Lax, and Secure only on https', () => {
		expect(storyRunCookieOptions('https:')).toMatchObject({
			httpOnly: true,
			sameSite: 'lax',
			secure: true,
			path: '/'
		});
		expect(storyRunCookieOptions('http:').secure).toBe(false);
	});
});

function signedIn(id: string): IdentitySession {
	return { status: 'signed-in', userId: id };
}

function baseInput(input: {
	quota: InMemoryAccessQuota;
	runs: OpenedStoryRun | StoryRunPort;
	identity: IdentitySession;
	clientAddress?: string;
	submissionKey?: string;
	request?: ForgeRequest;
}) {
	const runs = 'port' in input.runs || 'status' in input.runs ? input.runs : { port: input.runs };
	return {
		identity: input.identity,
		clientAddress: input.clientAddress,
		deniedAttemptKey: 'denied',
		verifyAccessCode: () => undefined,
		quota: { port: input.quota },
		briefs: { port: new InMemoryContestBriefStore() },
		runs,
		request: input.request ?? defaultForgeRequest,
		modelId: 'grok-4.7',
		provider: 'xai',
		submissionKey: input.submissionKey ?? 'submission-1',
		now
	} as const;
}

function probe(quota: InMemoryAccessQuota, clientKey: string) {
	const request: AccessQuotaConsumeRequest = {
		clientKey,
		idempotencyKey: randomUUID(),
		nowMs: now.getTime(),
		...quotaLimit
	};
	return quota.consume(request);
}

class MissingRunTable implements StoryRunPort {
	async start() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async read() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async list() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async lease() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async saveStep() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async releaseStep() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}

	async delete() {
		return { status: 'unavailable' as const, reason: 'run-table-missing' as const };
	}
}
