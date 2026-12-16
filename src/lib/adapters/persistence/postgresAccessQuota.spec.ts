// Created: 2026-12-12

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	PostgresAccessQuota,
	consumeAccessQuotaStatement,
	ensureAccessQuotaSchemaStatements,
	postgresAccessQuotaClientOptions,
	postgresAccessQuotaFromEnv,
	postgresQuotaUrlRequiresTls,
	quotaQueryTimeoutSeconds
} from './postgresAccessQuota';
import type { PostgresQueryClient } from './postgresAccessQuota';

const srcRoot = path.resolve(import.meta.dirname, '../../..');

describe('postgres access quota', () => {
	it('checks the limit and increments the count in one parameterized statement', () => {
		expect(consumeAccessQuotaStatement).not.toContain(';');
		expect(consumeAccessQuotaStatement).toMatch(/INSERT\s+INTO\s+access_quota_buckets/i);
		expect(consumeAccessQuotaStatement).toMatch(/ON CONFLICT\s+\(client_key\)\s+DO UPDATE/i);
		expect(consumeAccessQuotaStatement).toContain('request_count + 1');
		expect(consumeAccessQuotaStatement).toContain('request_count >= $4::integer');
		expect(consumeAccessQuotaStatement).toContain('$4::integer < 1');
		expect(consumeAccessQuotaStatement).toContain('clock_timestamp()');
		expect(consumeAccessQuotaStatement).toContain(
			'access_quota_buckets.window_started_at_ms > (SELECT now_ms FROM clock)'
		);
		expect(consumeAccessQuotaStatement).toContain('DELETE FROM access_quota_buckets');
		expect(consumeAccessQuotaStatement).toContain('DELETE FROM access_quota_submissions');
		expect(consumeAccessQuotaStatement).toContain('ON CONFLICT (idempotency_key)');
		expect(consumeAccessQuotaStatement).toContain(
			'RETURNING request_count, window_started_at_ms, window_ms, charge_accepted'
		);
		expect(ensureAccessQuotaSchemaStatements[0]).toMatch(
			/CREATE TABLE IF NOT EXISTS access_quota_buckets/i
		);
		expect(ensureAccessQuotaSchemaStatements[1]).toMatch(
			/CREATE TABLE IF NOT EXISTS access_quota_submissions/i
		);
		for (const statement of ensureAccessQuotaSchemaStatements) {
			expect(statement).not.toContain(';');
		}
	});

	it('binds the client key instead of interpolating it into SQL', async () => {
		const calls: { statement: string; parameters: readonly unknown[] }[] = [];
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				calls.push({ statement, parameters });
				return {
					rows: [{ request_count: 1, window_started_at_ms: 1_000, charge_accepted: true }]
				};
			}
		};
		const clientKey = "local'; DROP TABLE access_quota_buckets;--";

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey,
			idempotencyKey: 'submission-1',
			nowMs: 1_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision).toEqual({
			status: 'allowed',
			requestCount: 1,
			windowStartedAtMs: 1_000
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]?.statement).toBe(consumeAccessQuotaStatement);
		expect(calls[0]?.statement).not.toContain('DROP TABLE');
		expect(calls[0]?.parameters).toEqual(['submission-1', clientKey, 3_600_000, 3]);
	});

	it('maps a rejected charge to the remaining window without a second query', async () => {
		const client: PostgresQueryClient = {
			async query() {
				return {
					rows: [
						{
							request_count: '3',
							window_started_at_ms: '1000',
							charge_accepted: false,
							retry_after_seconds: '59'
						}
					]
				};
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			idempotencyKey: 'submission-limited',
			nowMs: 2_000,
			maxRequests: 3,
			windowMs: 60_000
		});

		expect(decision).toEqual({
			status: 'limited',
			requestCount: 3,
			windowStartedAtMs: 1_000,
			retryAfterSeconds: 59
		});
	});

	it('creates the table once when Postgres reports that it is missing, then charges', async () => {
		const statements: string[] = [];
		let consumeAttempts = 0;
		const client: PostgresQueryClient = {
			async query(statement) {
				statements.push(statement);
				if (statement === consumeAccessQuotaStatement && consumeAttempts === 0) {
					consumeAttempts += 1;
					const error = new Error('relation "access_quota_buckets" does not exist');
					Object.assign(error, { code: '42P01' });
					throw error;
				}
				if (ensureAccessQuotaSchemaStatements.includes(statement)) {
					return { rows: [] };
				}
				return {
					rows: [{ request_count: 1, window_started_at_ms: 4_000, charge_accepted: true }]
				};
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			idempotencyKey: 'submission-create',
			nowMs: 4_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision.status).toBe('allowed');
		expect(statements).toEqual([
			consumeAccessQuotaStatement,
			...ensureAccessQuotaSchemaStatements,
			consumeAccessQuotaStatement
		]);
	});

	it('charges after two requests create the tables at the same time', async () => {
		const statements: string[] = [];
		let consumeAttempts = 0;
		const client: PostgresQueryClient = {
			async query(statement) {
				statements.push(statement);
				if (statement === consumeAccessQuotaStatement && consumeAttempts === 0) {
					consumeAttempts += 1;
					const error = new Error('relation "access_quota_buckets" does not exist');
					Object.assign(error, { code: '42P01' });
					throw error;
				}
				if (statement === ensureAccessQuotaSchemaStatements[0]) {
					const error = new Error('duplicate key value violates unique constraint');
					Object.assign(error, { code: '23505' });
					throw error;
				}
				if (statement === ensureAccessQuotaSchemaStatements[1]) {
					const error = new Error('duplicate table');
					Object.assign(error, { code: '42P07' });
					throw error;
				}
				return {
					rows: [{ request_count: 1, window_started_at_ms: 4_000, charge_accepted: true }]
				};
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			idempotencyKey: 'submission-race',
			nowMs: 4_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision.status).toBe('allowed');
		expect(statements).toEqual([
			consumeAccessQuotaStatement,
			...ensureAccessQuotaSchemaStatements,
			consumeAccessQuotaStatement
		]);
	});

	it('returns an unreachable decision when the statement fails', async () => {
		const cause = new Error('connect ECONNREFUSED');
		const client: PostgresQueryClient = {
			async query() {
				throw cause;
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			idempotencyKey: 'submission-down',
			nowMs: 1_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision).toEqual({
			status: 'unavailable',
			reason: 'store-unreachable',
			cause
		});
	});

	it('does not construct a client when no database url is configured', () => {
		expect(postgresAccessQuotaFromEnv(undefined)).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
		expect(postgresAccessQuotaFromEnv('   ')).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
	});

	it('uses one unprepared connection with a query timeout and TLS for remote hosts', () => {
		const remote = postgresAccessQuotaClientOptions('postgres://db.example/forge?sslmode=disable');
		const local = postgresAccessQuotaClientOptions('postgres://localhost/forge');

		expect(remote.max).toBe(1);
		expect(remote.prepare).toBe(false);
		expect(remote.query_timeout).toBe(quotaQueryTimeoutSeconds);
		expect(quotaQueryTimeoutSeconds).toBeGreaterThan(0);
		expect(quotaQueryTimeoutSeconds).toBeLessThanOrEqual(5);
		expect(remote.ssl).toBe('require');
		expect(local.ssl).toBe(false);
		expect(postgresQuotaUrlRequiresTls('postgres://127.0.0.1:5432/forge')).toBe(false);
		expect(postgresQuotaUrlRequiresTls('postgres://[::1]/forge')).toBe(false);
		expect(postgresQuotaUrlRequiresTls('postgres://localhost,db.example/forge')).toBe(true);
	});

	it('returns an unreachable decision when the statement has no charge row', async () => {
		const client: PostgresQueryClient = {
			async query() {
				return { rows: [] };
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			idempotencyKey: 'submission-empty',
			nowMs: 1_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision.status).toBe('unavailable');
		if (decision.status !== 'unavailable') {
			throw new Error('Expected an unavailable quota decision.');
		}
		expect(decision.reason).toBe('store-unreachable');
	});

	it('is the only application source that speaks SQL', () => {
		const offenders: string[] = [];

		for (const filePath of productionSourceFiles(srcRoot)) {
			if (filePath.endsWith(`${path.sep}postgresAccessQuota.ts`)) continue;
			if (filePath.endsWith(`${path.sep}postgresContestBriefStore.ts`)) continue;
			if (filePath.endsWith(`${path.sep}postgresStoryRun.ts`)) continue;
			const source = readFileSync(filePath, 'utf8');
			if (
				/\bINSERT\s+INTO\b/i.test(source) ||
				/\bCREATE\s+TABLE\b/i.test(source) ||
				/\bON CONFLICT\b/i.test(source) ||
				/from 'postgres'/.test(source) ||
				/from 'pg'/.test(source)
			) {
				offenders.push(path.relative(srcRoot, filePath));
			}
		}

		expect(offenders).toEqual([]);
	});
});

function productionSourceFiles(directory: string): string[] {
	const files: string[] = [];

	for (const entry of readdirSync(directory)) {
		const filePath = path.join(directory, entry);
		const stat = statSync(filePath);
		if (stat.isDirectory()) {
			if (entry === 'node_modules') continue;
			files.push(...productionSourceFiles(filePath));
			continue;
		}
		if (!/\.(ts|js|svelte|sql)$/.test(entry)) continue;
		if (/\.(spec|test)\.(ts|js)$/.test(entry)) continue;
		files.push(filePath);
	}

	return files;
}
