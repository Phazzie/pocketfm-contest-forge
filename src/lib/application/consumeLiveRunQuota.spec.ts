// Created: 2026-12-12

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { InMemoryAccessQuota } from '#lib/adapters/persistence/inMemoryAccessQuota.js';
import { postgresAccessQuotaFromEnv } from '#lib/adapters/persistence/postgresAccessQuota.js';
import type { AccessQuotaPort } from '#lib/core/ports/accessQuotaPort.js';
import { consumeLiveRunQuota } from './consumeLiveRunQuota';

describe('consume live run quota', () => {
	it('returns unavailable and does not call a port when the database is not configured', async () => {
		const result = await consumeLiveRunQuota({
			openPort: () => ({ status: 'unavailable', reason: 'store-not-configured' }),
			clientKey: 'local',
			idempotencyKey: 'submission-unconfigured',
			nowMs: 1_000
		});

		expect(result).toEqual({
			success: false,
			error: {
				code: 'QUOTA_STORE_UNAVAILABLE',
				message: 'Live Story Studio is unavailable until the quota database is configured.'
			}
		});
	});

	it('returns unavailable when the quota port cannot be reached', async () => {
		const port: AccessQuotaPort = {
			consume() {
				return Promise.reject(new Error('connect ECONNREFUSED'));
			}
		};

		const result = await consumeLiveRunQuota({
			openPort: () => ({ port }),
			clientKey: 'local',
			idempotencyKey: 'submission-refused',
			nowMs: 1_000
		});

		expect(result).toEqual({
			success: false,
			error: {
				code: 'QUOTA_STORE_UNAVAILABLE',
				message: 'Live Story Studio is unavailable because the quota database could not be reached.'
			}
		});
	});

	it('returns that same failure when opening the quota adapter throws', async () => {
		const cause = new Error('could not match 3 port numbers to 2 hosts');
		const logged: unknown[] = [];
		const result = await consumeLiveRunQuota({
			openPort() {
				throw cause;
			},
			clientKey: 'local',
			idempotencyKey: 'submission-throw',
			nowMs: 1_000,
			log: (error) => logged.push(error)
		});

		expect(result).toEqual({
			success: false,
			error: {
				code: 'QUOTA_STORE_UNAVAILABLE',
				message: 'Live Story Studio is unavailable because the quota database could not be reached.'
			}
		});
		expect(result?.error.message).not.toContain('port numbers');
		expect(logged).toEqual([cause]);
	});

	it('does not charge the shared unknown-client key', async () => {
		let opened = false;
		const result = await consumeLiveRunQuota({
			openPort() {
				opened = true;
				return { port: new InMemoryAccessQuota() };
			},
			clientKey: 'unknown-client',
			idempotencyKey: 'submission-unknown',
			nowMs: 1_000
		});

		expect(opened).toBe(false);
		expect(result).toEqual({
			success: false,
			error: {
				code: 'QUOTA_STORE_UNAVAILABLE',
				message:
					'Live Story Studio is unavailable because the client address could not be determined.'
			}
		});
	});

	it('treats a connection string the Postgres client rejects as an unreachable quota store', async () => {
		const logged: unknown[] = [];
		const result = await consumeLiveRunQuota({
			openPort: () =>
				postgresAccessQuotaFromEnv(
					'postgres://db.example,backup.example/forge?port=5432,5433,5434'
				),
			clientKey: 'local',
			idempotencyKey: 'submission-malformed',
			nowMs: 1_000,
			log: (error) => logged.push(error)
		});

		expect(result).toEqual({
			success: false,
			error: {
				code: 'QUOTA_STORE_UNAVAILABLE',
				message: 'Live Story Studio is unavailable because the quota database could not be reached.'
			}
		});
		expect(logged).toHaveLength(1);
		expect(JSON.stringify(result)).not.toContain('port numbers');
	});

	it('charges the default three-per-hour quota through a test double', async () => {
		const port = new InMemoryAccessQuota();

		for (let attempt = 0; attempt < 3; attempt += 1) {
			expect(
				await consumeLiveRunQuota({
					openPort: () => ({ port }),
					clientKey: 'local',
					idempotencyKey: `hour-${attempt}`,
					nowMs: 1_000
				})
			).toBeUndefined();
		}

		const blocked = await consumeLiveRunQuota({
			openPort: () => ({ port }),
			clientKey: 'local',
			idempotencyKey: 'hour-blocked',
			nowMs: 1_000
		});

		expect(blocked?.success).toBe(false);
		if (!blocked || blocked.success) {
			throw new Error('Expected the fourth live run to be rate limited.');
		}
		expect(blocked.error.code).toBe('RATE_LIMITED');
		expect(blocked.error.message).toBe('Live AI request limit reached for this demo window.');
		expect(blocked.error.retryAfterSeconds).toBe(3_600);
	});

	it('passes an explicit window through to the port', async () => {
		const seen: unknown[] = [];
		const port: AccessQuotaPort = {
			consume(request) {
				seen.push(request);
				return Promise.resolve({
					status: 'limited',
					requestCount: 1,
					windowStartedAtMs: request.nowMs,
					retryAfterSeconds: 60
				});
			}
		};

		const result = await consumeLiveRunQuota({
			openPort: () => ({ port }),
			clientKey: 'writer',
			idempotencyKey: 'writer-window',
			nowMs: 5_000,
			limit: { maxRequests: 1, windowMs: 60_000 }
		});

		expect(seen).toEqual([
			{
				clientKey: 'writer',
				idempotencyKey: 'writer-window',
				nowMs: 5_000,
				maxRequests: 1,
				windowMs: 60_000
			}
		]);
		expect(result?.success).toBe(false);
		if (!result || result.success) {
			throw new Error('Expected the explicit window to rate limit.');
		}
		expect(result.error.retryAfterSeconds).toBe(60);
	});

	it('keeps SQL and the Postgres driver out of the application module', () => {
		const source = readFileSync(new URL('./consumeLiveRunQuota.ts', import.meta.url), 'utf8');

		expect(source).not.toMatch(/\bINSERT\s+INTO\b/i);
		expect(source).not.toContain('postgres');
		expect(source).not.toContain('InMemoryAccessQuota');
	});
});
