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
			openPort: () => undefined,
			clientKey: 'local',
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
			openPort: () => port,
			clientKey: 'local',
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
		const result = await consumeLiveRunQuota({
			openPort() {
				throw new Error('could not match 3 port numbers to 2 hosts');
			},
			clientKey: 'local',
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

	it('treats a connection string the Postgres client rejects as an unreachable quota store', async () => {
		const result = await consumeLiveRunQuota({
			openPort: () =>
				postgresAccessQuotaFromEnv(
					'postgres://db.example,backup.example/forge?port=5432,5433,5434'
				),
			clientKey: 'local',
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

	it('charges the default three-per-hour quota through a test double', async () => {
		const port = new InMemoryAccessQuota();

		for (let attempt = 0; attempt < 3; attempt += 1) {
			expect(
				await consumeLiveRunQuota({
					openPort: () => port,
					clientKey: 'local',
					nowMs: 1_000
				})
			).toBeUndefined();
		}

		const blocked = await consumeLiveRunQuota({
			openPort: () => port,
			clientKey: 'local',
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
			openPort: () => port,
			clientKey: 'writer',
			nowMs: 5_000,
			limit: { maxRequests: 1, windowMs: 60_000 }
		});

		expect(seen).toEqual([
			{
				clientKey: 'writer',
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
