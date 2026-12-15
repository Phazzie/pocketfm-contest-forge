// Created: 2026-12-13

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { briefFailureLog, pinLiveContestBrief } from '#lib/application/pinLiveContestBrief.js';
import { InMemoryContestBriefStore } from '#lib/adapters/persistence/inMemoryContestBriefStore.js';
import { contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';
import type { OpenedContestBriefStore } from '#lib/core/ports/contestBriefStorePort.js';

describe('pin live contest brief', () => {
	it('pins the current version through the port', async () => {
		const store = new InMemoryContestBriefStore();
		const result = await pinLiveContestBrief({
			openPort: () => ({ port: store }),
			requestId: 'submission-1',
			lane: 'medieval-fantasy'
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.pin.versionId).toBe(contestBriefSeedVersionId);
		expect(result.pin.versionId).not.toBe(result.pin.brief.formatSignal);
		await expect(store.readPin('submission-1')).resolves.toMatchObject({
			status: 'pinned',
			pin: { versionId: contestBriefSeedVersionId }
		});
	});

	it('fails closed when the brief store is not configured and preserves no model call', async () => {
		const result = await pinLiveContestBrief({
			openPort: () => ({ status: 'unavailable', reason: 'store-not-configured' }),
			requestId: 'submission-1',
			lane: 'medieval-fantasy'
		});

		expect(result).toEqual({
			ok: false,
			failure: {
				success: false,
				error: {
					code: 'BRIEF_STORE_UNAVAILABLE',
					message:
						'Live Story Studio is unavailable until the contest brief database is configured.'
				}
			}
		});
	});

	it('fails closed when opening the store throws and logs the cause without the url', async () => {
		const log = vi.fn();
		const result = await pinLiveContestBrief({
			openPort(): OpenedContestBriefStore {
				throw new Error('postgres://secret.example/forge rejected the connection string');
			},
			requestId: 'submission-1',
			lane: 'thriller-system',
			log
		});

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.failure.error.code).toBe('BRIEF_STORE_UNAVAILABLE');
		expect(result.failure.error.message).not.toContain('secret.example');
		expect(log).toHaveBeenCalledOnce();
		expect(briefFailureLog(log.mock.calls[0]?.[0]).message).toContain('[redacted-url]');
		expect(briefFailureLog(log.mock.calls[0]?.[0]).message).not.toContain('secret.example');
	});

	it('does not import a database client', () => {
		const source = readFileSync(new URL('./pinLiveContestBrief.ts', import.meta.url), 'utf8');

		expect(source).not.toContain('postgres');
		expect(source).not.toContain('DATABASE_URL');
		expect(source).not.toContain('INSERT');
	});
});
