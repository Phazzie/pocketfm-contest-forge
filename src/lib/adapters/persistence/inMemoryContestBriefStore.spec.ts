// Created: 2026-12-13

import { describe, expect, it } from 'vitest';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';

describe('in-memory contest brief store', () => {
	it('pins the current seed version and replays that pin for the same request', async () => {
		const store = new InMemoryContestBriefStore();
		const first = await store.pinCurrent({
			requestId: 'submission-1',
			lane: 'werewolf-saga'
		});
		const replay = await store.pinCurrent({
			requestId: 'submission-1',
			lane: 'werewolf-saga'
		});

		expect(first).toMatchObject({
			status: 'pinned',
			pin: {
				requestId: 'submission-1',
				lane: 'werewolf-saga',
				versionId: contestBriefSeedVersionId
			}
		});
		expect(replay).toEqual(first);
		if (first.status === 'pinned') {
			expect(first.pin.versionId).not.toBe(first.pin.brief.formatSignal);
			expect(first.pin.brief.freshness.staleAfter).toMatch(/^2026-06-05T/);
		}
		await expect(store.readPin('submission-1')).resolves.toEqual(first);
	});

	it('does not replace a pin when the same request asks for another lane', async () => {
		const store = new InMemoryContestBriefStore();
		await store.pinCurrent({ requestId: 'submission-1', lane: 'romantasy' });

		await expect(
			store.pinCurrent({ requestId: 'submission-1', lane: 'dark-academy' })
		).resolves.toEqual({ status: 'unavailable', reason: 'store-unreachable' });
		await expect(store.readPin('submission-1')).resolves.toMatchObject({
			status: 'pinned',
			pin: { lane: 'romantasy', versionId: contestBriefSeedVersionId }
		});
	});

	it('reports a missing lane without inventing a brief', async () => {
		const store = new InMemoryContestBriefStore([]);

		await expect(
			store.pinCurrent({ requestId: 'submission-1', lane: 'thriller-system' })
		).resolves.toEqual({ status: 'missing' });
	});
});
