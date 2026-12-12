// Created: 2026-12-12

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	PostgresAccessQuota,
	consumeAccessQuotaStatement,
	ensureAccessQuotaSchemaStatement,
	postgresAccessQuotaClientOptions,
	postgresAccessQuotaFromEnv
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
		expect(consumeAccessQuotaStatement).toContain(
			'$2::bigint - access_quota_buckets.window_started_at_ms >= $3::bigint'
		);
		expect(consumeAccessQuotaStatement).toContain(
			'RETURNING request_count, window_started_at_ms, charge_accepted'
		);
		expect(ensureAccessQuotaSchemaStatement).toMatch(
			/CREATE TABLE IF NOT EXISTS access_quota_buckets/i
		);
		expect(ensureAccessQuotaSchemaStatement).not.toContain(';');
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
		expect(calls[0]?.parameters).toEqual([clientKey, 1_000, 3_600_000, 3]);
	});

	it('maps a rejected charge to the remaining window without a second query', async () => {
		const client: PostgresQueryClient = {
			async query() {
				return {
					rows: [{ request_count: '3', window_started_at_ms: '1000', charge_accepted: false }]
				};
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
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
				if (statement === ensureAccessQuotaSchemaStatement) {
					return { rows: [] };
				}
				return {
					rows: [{ request_count: 1, window_started_at_ms: 4_000, charge_accepted: true }]
				};
			}
		};

		const decision = await new PostgresAccessQuota(client).consume({
			clientKey: 'local',
			nowMs: 4_000,
			maxRequests: 3,
			windowMs: 3_600_000
		});

		expect(decision.status).toBe('allowed');
		expect(statements).toEqual([
			consumeAccessQuotaStatement,
			ensureAccessQuotaSchemaStatement,
			consumeAccessQuotaStatement
		]);
	});

	it('leaves connection failures for the caller to fail closed', async () => {
		const client: PostgresQueryClient = {
			async query() {
				throw new Error('connect ECONNREFUSED');
			}
		};

		await expect(
			new PostgresAccessQuota(client).consume({
				clientKey: 'local',
				nowMs: 1_000,
				maxRequests: 3,
				windowMs: 3_600_000
			})
		).rejects.toThrow('connect ECONNREFUSED');
	});

	it('does not construct a client when no database url is configured', () => {
		expect(postgresAccessQuotaFromEnv(undefined)).toBeUndefined();
		expect(postgresAccessQuotaFromEnv('   ')).toBeUndefined();
	});

	it('uses one unprepared connection so a pooled Postgres url can run the statement', () => {
		expect(postgresAccessQuotaClientOptions.max).toBe(1);
		expect(postgresAccessQuotaClientOptions.prepare).toBe(false);
	});

	it('rejects a consume result that does not include one charge decision', async () => {
		const client: PostgresQueryClient = {
			async query() {
				return { rows: [] };
			}
		};

		await expect(
			new PostgresAccessQuota(client).consume({
				clientKey: 'local',
				nowMs: 1_000,
				maxRequests: 3,
				windowMs: 3_600_000
			})
		).rejects.toThrow('Quota statement returned no decision.');
	});

	it('is the only application source that speaks SQL', () => {
		const offenders: string[] = [];

		for (const filePath of productionSourceFiles(srcRoot)) {
			if (filePath.endsWith(`${path.sep}postgresAccessQuota.ts`)) continue;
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
