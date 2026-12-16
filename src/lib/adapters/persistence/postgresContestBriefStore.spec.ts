// Created: 2026-12-13

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PostgresQueryClient } from '#lib/adapters/persistence/postgresAccessQuota.js';
import {
	PostgresContestBriefStore,
	activateContestBriefVersionStatement,
	deactivateContestBriefLaneStatement,
	ensureContestBriefSchemaStatements,
	insertContestBriefPinStatement,
	insertContestBriefRefreshAttemptStatement,
	insertContestBriefSeedStatement,
	insertContestBriefVersionStatement,
	postgresContestBriefStoreFromEnv,
	selectContestBriefRefreshAttemptsStatement,
	selectContestBriefVersionStatement,
	selectCurrentContestBriefStatement
} from '#lib/adapters/persistence/postgresContestBriefStore.js';
import { fileOfficialContestText } from '#lib/application/fileOfficialContestText.js';
import { refreshContestBrief } from '#lib/application/refreshContestBrief.js';
import { contestBriefs, contestBriefSeedVersionId } from '#lib/core/domain/contestResearch.js';

const srcRoot = path.resolve(import.meta.dirname, '../../..');

describe('postgres contest brief store', () => {
	it('keeps brief SQL parameterized and free of a second statement', () => {
		for (const statement of [
			...ensureContestBriefSchemaStatements,
			selectCurrentContestBriefStatement,
			insertContestBriefSeedStatement,
			insertContestBriefPinStatement,
			insertContestBriefVersionStatement,
			deactivateContestBriefLaneStatement,
			activateContestBriefVersionStatement,
			insertContestBriefRefreshAttemptStatement,
			selectContestBriefRefreshAttemptsStatement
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
		expect(ensureContestBriefSchemaStatements.join('\n')).toContain(
			'contest_brief_refresh_attempts'
		);
		expect(insertContestBriefVersionStatement).toContain(
			'ON CONFLICT (lane, version_id) DO NOTHING'
		);
		expect(insertContestBriefVersionStatement).toContain('false');
		expect(deactivateContestBriefLaneStatement).toContain('SET is_current = false');
		expect(activateContestBriefVersionStatement).toContain('SET is_current = true');
		expect(activateContestBriefVersionStatement).toContain('RETURNING version_id');
		expect(activateContestBriefVersionStatement).not.toContain('version_id = $2)');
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

	it('records a failed fetch on the seed and stores a filing without labeling it a live fetch', async () => {
		const tables = scriptedBriefTables();
		const store = new PostgresContestBriefStore(tables.client);
		const now = new Date('2026-12-15T15:00:00.000Z');

		const failed = await refreshContestBrief({
			store,
			lane: 'medieval-fantasy',
			url: 'https://www.pocket-fm-writers.com/contests/medieval',
			sentence: 'The medieval fantasy pilot must end on a spoken reversal.',
			fetchPage: async () => ({ status: 'failed', reason: 'timeout' }),
			now
		});

		expect(failed).toMatchObject({
			status: 'kept',
			brief: { versionId: contestBriefSeedVersionId },
			attempt: { outcome: 'failed', keptVersionId: contestBriefSeedVersionId, detail: 'timeout' }
		});
		expect(tables.statements).not.toContain(insertContestBriefVersionStatement);

		const filed = await fileOfficialContestText({
			store,
			lane: 'medieval-fantasy',
			officialText: 'Writers must submit a nine-minute audio pilot.',
			url: 'https://www.pocket-fm-writers.com/contests/medieval',
			filedOn: '2026-12-01',
			now
		});

		expect(filed).toMatchObject({
			status: 'filed',
			brief: {
				acquisition: 'filing',
				freshness: { source: 'filing', retrievedAt: '2026-12-01T00:00:00.000Z' }
			}
		});
		if (filed.status !== 'filed') return;
		expect(filed.brief.freshness.source).not.toBe('live-research');
		await expect(store.readCurrent('medieval-fantasy')).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: filed.brief.versionId, acquisition: 'filing' }
		});
		await expect(store.readRefreshAttempts('medieval-fantasy')).resolves.toMatchObject({
			status: 'recorded',
			attempts: [{ outcome: 'failed', keptVersionId: contestBriefSeedVersionId }]
		});
		expect(tables.versions.some((row) => row.version_id === contestBriefSeedVersionId)).toBe(true);
		const deactivated = tables.statements.lastIndexOf(deactivateContestBriefLaneStatement);
		const activated = tables.statements.lastIndexOf(activateContestBriefVersionStatement);
		expect(deactivated).toBeGreaterThan(-1);
		expect(activated).toBeGreaterThan(deactivated);
	});

	it('does not report a saved version when activation hits the current-row index', async () => {
		const tables = scriptedBriefTables({ failActivation: true });
		const store = new PostgresContestBriefStore(tables.client);
		await store.readCurrent('medieval-fantasy');
		const seed = contestBriefs.find((brief) => brief.id === 'medieval-fantasy');
		if (!seed) throw new Error('Medieval fantasy seed brief is missing.');

		const saved = await store.saveVersion({
			...seed,
			versionId: 'filing-2026-12-01-index',
			acquisition: 'filing',
			freshness: { ...seed.freshness, source: 'filing' }
		});

		expect(saved.status).toBe('unavailable');
		expect(tables.versions.some((row) => row.version_id === 'filing-2026-12-01-index')).toBe(false);
		await expect(store.readCurrent('medieval-fantasy')).resolves.toMatchObject({
			status: 'current',
			brief: { versionId: contestBriefSeedVersionId }
		});
	});

	it('keeps lane history readable when a blank refresh url was stored', async () => {
		const tables = scriptedBriefTables();
		const store = new PostgresContestBriefStore(tables.client);
		const rejected = await store.recordRefreshAttempt({
			attemptId: 'blank-url',
			lane: 'medieval-fantasy',
			url: '   ',
			outcome: 'rejected',
			keptVersionId: contestBriefSeedVersionId,
			bodyHash: null,
			detail: 'url-not-allowlisted',
			recordedAt: '2026-12-15T15:00:00.000Z'
		});
		expect(rejected).toEqual({ status: 'unavailable', reason: 'store-unreachable' });
		expect(tables.statements).not.toContain(insertContestBriefRefreshAttemptStatement);

		tables.attempts.push(
			{
				attempt_id: 'blank',
				lane: 'medieval-fantasy',
				url: ' ',
				outcome: 'rejected',
				kept_version_id: contestBriefSeedVersionId,
				body_hash: null,
				detail: 'url-not-allowlisted',
				recorded_at: '2026-12-15T15:00:00.000Z'
			},
			{
				attempt_id: 'kept',
				lane: 'medieval-fantasy',
				url: 'https://www.pocket-fm-writers.com/contests/medieval',
				outcome: 'failed',
				kept_version_id: contestBriefSeedVersionId,
				body_hash: null,
				detail: 'timeout',
				recorded_at: '2026-12-15T16:00:00.000Z'
			}
		);

		await expect(store.readRefreshAttempts('medieval-fantasy')).resolves.toMatchObject({
			status: 'recorded',
			attempts: [{ attemptId: 'kept', outcome: 'failed' }]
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

function scriptedBriefTables(options?: { failActivation?: boolean }) {
	const versions: Record<string, unknown>[] = [];
	const attempts: Record<string, unknown>[] = [];
	const statements: string[] = [];

	async function query(statement: string, parameters: readonly unknown[]) {
		statements.push(statement);
		if (
			statement === insertContestBriefSeedStatement ||
			statement === insertContestBriefVersionStatement
		) {
			const [lane, versionId, brief, sources, retrievedAt, staleAfter] = parameters;
			const existing = versions.find((row) => row.lane === lane && row.version_id === versionId);
			if (existing) return { rows: [] };
			const row = {
				lane,
				version_id: versionId,
				brief,
				sources,
				retrieved_at: retrievedAt,
				stale_after: staleAfter,
				is_current: statement === insertContestBriefSeedStatement
			};
			versions.push(row);
			return statement === insertContestBriefVersionStatement
				? { rows: [{ version_id: versionId }] }
				: { rows: [] };
		}
		if (statement === deactivateContestBriefLaneStatement) {
			for (const row of versions) {
				if (row.lane === parameters[0]) row.is_current = false;
			}
			return { rows: [] };
		}
		if (statement === activateContestBriefVersionStatement) {
			if (options?.failActivation) {
				const error = new Error('duplicate key value violates unique constraint');
				Object.assign(error, { code: '23505' });
				throw error;
			}
			const [lane, versionId] = parameters;
			const alreadyCurrent = versions.some(
				(row) => row.lane === lane && row.is_current === true && row.version_id !== versionId
			);
			if (alreadyCurrent) {
				const error = new Error('duplicate key value violates unique constraint');
				Object.assign(error, { code: '23505' });
				throw error;
			}
			const target = versions.find((row) => row.lane === lane && row.version_id === versionId);
			if (!target) return { rows: [] };
			target.is_current = true;
			return { rows: [{ version_id: versionId }] };
		}
		if (statement === selectCurrentContestBriefStatement) {
			const row = versions.find((item) => item.lane === parameters[0] && item.is_current);
			return { rows: row ? [row] : [] };
		}
		if (statement === selectContestBriefVersionStatement) {
			const row = versions.find(
				(item) => item.lane === parameters[0] && item.version_id === parameters[1]
			);
			return { rows: row ? [row] : [] };
		}
		if (statement === insertContestBriefRefreshAttemptStatement) {
			const [attemptId, lane, url, outcome, keptVersionId, bodyHash, detail, recordedAt] =
				parameters;
			const row = {
				attempt_id: attemptId,
				lane,
				url,
				outcome,
				kept_version_id: keptVersionId,
				body_hash: bodyHash,
				detail,
				recorded_at: recordedAt
			};
			attempts.push(row);
			return { rows: [row] };
		}
		if (statement === selectContestBriefRefreshAttemptsStatement) {
			return { rows: attempts.filter((item) => item.lane === parameters[0]) };
		}
		if (ensureContestBriefSchemaStatements.includes(statement)) return { rows: [] };
		throw new Error(`Unexpected contest brief statement: ${statement.slice(0, 80)}`);
	}

	const client: PostgresQueryClient = {
		query,
		async transaction(run) {
			const versionSnapshot = versions.map((row) => ({ ...row }));
			const attemptSnapshot = attempts.map((row) => ({ ...row }));
			try {
				return await run(query);
			} catch (error) {
				versions.splice(0, versions.length, ...versionSnapshot);
				attempts.splice(0, attempts.length, ...attemptSnapshot);
				throw error;
			}
		}
	};

	return { client, statements, versions, attempts };
}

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
