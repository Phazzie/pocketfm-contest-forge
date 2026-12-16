// Created: 2026-12-13

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PostgresQueryClient } from '#lib/adapters/persistence/postgresAccessQuota.js';
import {
	PostgresContestBriefStore,
	ensureContestBriefSchemaStatements,
	insertContestBriefPinStatement,
	insertContestBriefSeedStatement,
	postgresContestBriefStoreFromEnv,
	selectCurrentContestBriefStatement
} from '#lib/adapters/persistence/postgresContestBriefStore.js';
import { contestBriefs, contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';

const srcRoot = path.resolve(import.meta.dirname, '../../..');

describe('postgres contest brief store', () => {
	it('keeps brief SQL parameterized and free of a second statement', () => {
		for (const statement of [
			...ensureContestBriefSchemaStatements,
			selectCurrentContestBriefStatement,
			insertContestBriefSeedStatement,
			insertContestBriefPinStatement
		]) {
			expect(statement).not.toContain(';');
		}
		expect(insertContestBriefSeedStatement).toContain('$3::jsonb');
		expect(insertContestBriefSeedStatement).toContain('ON CONFLICT (lane, version_id) DO NOTHING');
		expect(insertContestBriefPinStatement).toContain('ON CONFLICT (request_id) DO UPDATE');
		expect(insertContestBriefPinStatement).toContain(
			'SET pinned_at = contest_brief_pins.pinned_at'
		);
		expect(insertContestBriefPinStatement).toContain('RETURNING request_id, lane, version_id');
		expect(insertContestBriefPinStatement).not.toContain('DO NOTHING');
		expect(insertContestBriefPinStatement).toContain('clock_timestamp()');
		expect(selectCurrentContestBriefStatement).toContain('WHERE lane = $1 AND is_current');
		expect(ensureContestBriefSchemaStatements.join('\n')).toContain('contest_brief_versions');
		expect(ensureContestBriefSchemaStatements.join('\n')).toContain('contest_brief_pins');
	});

	it('seeds the May 29 briefs and pins the current version id', async () => {
		const calls: { statement: string; parameters: readonly unknown[] }[] = [];
		const rows = new Map<string, Record<string, unknown>>();
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				calls.push({ statement, parameters });
				if (statement === insertContestBriefSeedStatement) {
					const [lane, versionId, briefJson, sourcesJson, retrievedAt, staleAfter] = parameters;
					rows.set(String(lane), {
						lane,
						version_id: versionId,
						brief: briefJson,
						sources: sourcesJson,
						retrieved_at: retrievedAt,
						stale_after: staleAfter,
						is_current: true
					});
					return { rows: [] };
				}
				if (statement === selectCurrentContestBriefStatement) {
					const row = rows.get(String(parameters[0]));
					return { rows: row ? [row] : [] };
				}
				if (statement === insertContestBriefPinStatement) {
					return {
						rows: [
							{
								request_id: parameters[0],
								lane: parameters[1],
								version_id: parameters[2]
							}
						]
					};
				}
				return { rows: [] };
			}
		};
		const requestId = "submission'; DROP TABLE contest_brief_pins;--";

		const pinned = await new PostgresContestBriefStore(client).pinCurrent({
			requestId,
			lane: 'medieval-fantasy'
		});

		expect(pinned.status).toBe('pinned');
		if (pinned.status !== 'pinned') return;
		expect(pinned.pin.versionId).toBe(contestBriefSeedVersionId);
		expect(pinned.pin.versionId).not.toBe(pinned.pin.brief.formatSignal);
		expect(pinned.pin.brief.freshness.retrievedAt).toMatch(/^2026-05-29T/);
		expect(pinned.pin.brief.freshness.staleAfter).toMatch(/^2026-06-05T/);
		expect(calls.some((call) => call.statement === insertContestBriefSeedStatement)).toBe(true);
		expect(calls.filter((call) => call.statement === insertContestBriefSeedStatement)).toHaveLength(
			contestBriefs.length
		);
		for (const call of calls) {
			expect(call.statement).not.toContain('DROP TABLE');
			expect(call.statement).not.toContain('USD 10,000');
		}
		expect(calls.some((call) => call.parameters.includes(requestId))).toBe(true);
	});

	it('accepts seeded evidence when jsonb returns source objects with reordered keys', async () => {
		const brief = contestBriefs.find((item) => item.id === 'medieval-fantasy');
		if (!brief) throw new Error('Medieval fantasy seed brief is missing.');
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				if (statement === selectCurrentContestBriefStatement) {
					return {
						rows: [
							{
								lane: brief.id,
								version_id: brief.versionId,
								brief: JSON.stringify(brief),
								sources: brief.evidence.map((item) => ({
									confidence: item.confidence,
									insight: item.insight,
									url: item.url,
									sourceName: item.sourceName
								})),
								retrieved_at: brief.freshness.retrievedAt,
								stale_after: brief.freshness.staleAfter
							}
						]
					};
				}
				if (statement === insertContestBriefPinStatement) {
					return {
						rows: [
							{
								request_id: parameters[0],
								lane: parameters[1],
								version_id: parameters[2]
							}
						]
					};
				}
				return { rows: [] };
			}
		};

		const pinned = await new PostgresContestBriefStore(client).pinCurrent({
			requestId: 'submission-reordered',
			lane: 'medieval-fantasy'
		});

		expect(pinned).toMatchObject({
			status: 'pinned',
			pin: {
				versionId: contestBriefSeedVersionId,
				brief: { evidence: brief.evidence }
			}
		});
	});

	it('returns the stored pin when two calls race for the same request', async () => {
		const brief = contestBriefs.find((item) => item.id === 'werewolf-saga');
		if (!brief) throw new Error('Werewolf seed brief is missing.');
		const pins = new Map<string, { request_id: string; lane: string; version_id: string }>();
		let arrivals = 0;
		let releaseFirst: () => void = () => undefined;
		const secondArrived = new Promise<void>((resolve) => {
			releaseFirst = resolve;
		});
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				if (statement === selectCurrentContestBriefStatement) {
					return {
						rows: [
							{
								lane: brief.id,
								version_id: brief.versionId,
								brief,
								sources: brief.evidence,
								retrieved_at: brief.freshness.retrievedAt,
								stale_after: brief.freshness.staleAfter
							}
						]
					};
				}
				if (statement === insertContestBriefPinStatement) {
					arrivals += 1;
					if (arrivals === 1) await secondArrived;
					else releaseFirst();

					const requestId = String(parameters[0]);
					const existing = pins.get(requestId);
					if (existing) return { rows: [existing] };

					const created = {
						request_id: requestId,
						lane: String(parameters[1]),
						version_id: String(parameters[2])
					};
					pins.set(requestId, created);
					return { rows: [created] };
				}
				return { rows: [] };
			}
		};
		const firstStore = new PostgresContestBriefStore(client);
		const secondStore = new PostgresContestBriefStore(client);

		const [first, second] = await Promise.all([
			firstStore.pinCurrent({ requestId: 'submission-race', lane: 'werewolf-saga' }),
			secondStore.pinCurrent({ requestId: 'submission-race', lane: 'werewolf-saga' })
		]);

		expect(first).toMatchObject({
			status: 'pinned',
			pin: { requestId: 'submission-race', versionId: contestBriefSeedVersionId }
		});
		expect(second).toEqual(first);
		expect(pins.size).toBe(1);
	});

	it('creates the tables once when Postgres reports that they are missing', async () => {
		const statements: string[] = [];
		let selects = 0;
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				statements.push(statement);
				if (statement === selectCurrentContestBriefStatement && selects === 0) {
					selects += 1;
					const error = new Error('relation "contest_brief_versions" does not exist');
					Object.assign(error, { code: '42P01' });
					throw error;
				}
				if (statement === selectCurrentContestBriefStatement) {
					const brief = contestBriefs.find((item) => item.id === parameters[0]);
					if (!brief) return { rows: [] };
					return {
						rows: [
							{
								lane: brief.id,
								version_id: brief.versionId,
								brief: JSON.stringify(brief),
								sources: JSON.stringify(brief.evidence),
								retrieved_at: brief.freshness.retrievedAt,
								stale_after: brief.freshness.staleAfter
							}
						]
					};
				}
				if (statement === insertContestBriefPinStatement) {
					return {
						rows: [
							{
								request_id: parameters[0],
								lane: parameters[1],
								version_id: parameters[2]
							}
						]
					};
				}
				return { rows: [] };
			}
		};

		const pinned = await new PostgresContestBriefStore(client).pinCurrent({
			requestId: 'submission-schema',
			lane: 'dark-academy'
		});

		expect(pinned.status).toBe('pinned');
		expect(
			statements.filter((statement) => ensureContestBriefSchemaStatements.includes(statement))
		).toHaveLength(ensureContestBriefSchemaStatements.length);
	});

	it('keeps an existing current version when the seed insert conflicts', async () => {
		const seeded = contestBriefs[2];
		if (!seeded) throw new Error('Romantasy seed brief is missing.');
		const current = {
			...seeded,
			versionId: 'operator-2026-12-01'
		};
		let selects = 0;
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				if (statement === selectCurrentContestBriefStatement && parameters[0] === 'romantasy') {
					selects += 1;
					if (selects === 1) return { rows: [] };
					return {
						rows: [
							{
								lane: 'romantasy',
								version_id: current.versionId,
								brief: JSON.stringify(current),
								sources: JSON.stringify(current.evidence),
								retrieved_at: current.freshness.retrievedAt,
								stale_after: current.freshness.staleAfter
							}
						]
					};
				}
				if (statement === insertContestBriefSeedStatement) {
					const error = new Error('duplicate key value violates unique constraint');
					Object.assign(error, { code: '23505' });
					throw error;
				}
				if (statement === insertContestBriefPinStatement) {
					return {
						rows: [
							{
								request_id: parameters[0],
								lane: parameters[1],
								version_id: parameters[2]
							}
						]
					};
				}
				return { rows: [] };
			}
		};

		const pinned = await new PostgresContestBriefStore(client).pinCurrent({
			requestId: 'submission-current',
			lane: 'romantasy'
		});

		expect(pinned).toMatchObject({
			status: 'pinned',
			pin: { versionId: 'operator-2026-12-01', lane: 'romantasy' }
		});
	});

	it('returns unavailable when the database url is missing and does not open a connection', () => {
		expect(postgresContestBriefStoreFromEnv(undefined)).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
		expect(postgresContestBriefStoreFromEnv('   ')).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
	});

	it('is one of the only application sources that speaks SQL', () => {
		const allowed = new Set([
			path.join(srcRoot, 'lib', 'adapters', 'persistence', 'postgresAccessQuota.ts'),
			path.join(srcRoot, 'lib', 'adapters', 'persistence', 'postgresContestBriefStore.ts'),
			path.join(srcRoot, 'lib', 'adapters', 'persistence', 'postgresStoryRun.ts')
		]);
		const offenders: string[] = [];

		for (const filePath of productionSourceFiles(srcRoot)) {
			if (allowed.has(filePath)) continue;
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
