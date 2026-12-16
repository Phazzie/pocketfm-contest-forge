// Created: 2026-12-13

import postgres from 'postgres';
import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import { isContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import { parseContestBrief } from '#lib/core/contracts/contestBriefStoreContract.js';
import type {
	ContestBriefCurrentResult,
	ContestBriefPin,
	ContestBriefPinRequest,
	ContestBriefReadAttemptsResult,
	ContestBriefRecordAttemptResult,
	ContestBriefRefreshAttempt,
	ContestBriefRefreshOutcome,
	ContestBriefSaveVersionResult,
	ContestBriefStoreResult
} from '#lib/core/contracts/contestBriefStoreContract.js';
import type {
	ContestBriefStorePort,
	OpenedContestBriefStore
} from '#lib/core/ports/contestBriefStorePort.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';
import {
	postgresAccessQuotaClientOptions,
	type PostgresQueryClient
} from '#lib/adapters/persistence/postgresAccessQuota.js';

export const ensureContestBriefVersionSchemaStatement = `
CREATE TABLE IF NOT EXISTS contest_brief_versions (
  lane text NOT NULL,
  version_id text NOT NULL,
  brief jsonb NOT NULL,
  sources jsonb NOT NULL,
  retrieved_at timestamptz NOT NULL,
  stale_after timestamptz NOT NULL,
  is_current boolean NOT NULL,
  PRIMARY KEY (lane, version_id)
)
`.trim();

export const ensureContestBriefCurrentIndexStatement = `
CREATE UNIQUE INDEX IF NOT EXISTS contest_brief_versions_one_current
ON contest_brief_versions (lane)
WHERE is_current
`.trim();

export const ensureContestBriefPinSchemaStatement = `
CREATE TABLE IF NOT EXISTS contest_brief_pins (
  request_id text PRIMARY KEY,
  lane text NOT NULL,
  version_id text NOT NULL,
  pinned_at timestamptz NOT NULL
)
`.trim();

export const ensureContestBriefRefreshAttemptSchemaStatement = `
CREATE TABLE IF NOT EXISTS contest_brief_refresh_attempts (
  attempt_id text PRIMARY KEY,
  lane text NOT NULL,
  url text NOT NULL,
  outcome text NOT NULL,
  kept_version_id text NOT NULL,
  body_hash text,
  detail text NOT NULL,
  recorded_at timestamptz NOT NULL
)
`.trim();

export const ensureContestBriefSchemaStatements = [
	ensureContestBriefVersionSchemaStatement,
	ensureContestBriefCurrentIndexStatement,
	ensureContestBriefPinSchemaStatement,
	ensureContestBriefRefreshAttemptSchemaStatement
];

export const selectCurrentContestBriefStatement = `
SELECT lane, version_id, brief, sources, retrieved_at, stale_after, is_current
FROM contest_brief_versions
WHERE lane = $1 AND is_current
`.trim();

export const selectContestBriefVersionStatement = `
SELECT lane, version_id, brief, sources, retrieved_at, stale_after, is_current
FROM contest_brief_versions
WHERE lane = $1 AND version_id = $2
`.trim();

export const insertContestBriefSeedStatement = `
INSERT INTO contest_brief_versions (
  lane, version_id, brief, sources, retrieved_at, stale_after, is_current
)
VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::timestamptz, $6::timestamptz, true)
ON CONFLICT (lane, version_id) DO NOTHING
`.trim();

// A conflicting insert updates nothing and still returns the stored pin. RETURNING
// reads that row in this statement, so a concurrent pin is not hidden by the
// snapshot that a later SELECT in the same statement would keep.
export const insertContestBriefPinStatement = `
INSERT INTO contest_brief_pins (request_id, lane, version_id, pinned_at)
VALUES ($1, $2, $3, clock_timestamp())
ON CONFLICT (request_id) DO UPDATE
SET pinned_at = contest_brief_pins.pinned_at
RETURNING request_id, lane, version_id
`.trim();

export const insertContestBriefVersionStatement = `
INSERT INTO contest_brief_versions (
  lane, version_id, brief, sources, retrieved_at, stale_after, is_current
)
VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::timestamptz, $6::timestamptz, false)
ON CONFLICT (lane, version_id) DO NOTHING
RETURNING version_id
`.trim();

// The partial unique index is checked as each row changes. Clear the current
// row before marking the new one, inside one transaction, so both updates
// never leave two current rows.
export const deactivateContestBriefLaneStatement = `
UPDATE contest_brief_versions
SET is_current = false
WHERE lane = $1 AND is_current
`.trim();

export const activateContestBriefVersionStatement = `
UPDATE contest_brief_versions
SET is_current = true
WHERE lane = $1 AND version_id = $2
RETURNING version_id
`.trim();

export const insertContestBriefRefreshAttemptStatement = `
INSERT INTO contest_brief_refresh_attempts (
  attempt_id, lane, url, outcome, kept_version_id, body_hash, detail, recorded_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)
ON CONFLICT (attempt_id) DO NOTHING
RETURNING attempt_id, lane, url, outcome, kept_version_id, body_hash, detail, recorded_at
`.trim();

export const selectContestBriefRefreshAttemptsStatement = `
SELECT attempt_id, lane, url, outcome, kept_version_id, body_hash, detail, recorded_at
FROM contest_brief_refresh_attempts
WHERE lane = $1
ORDER BY recorded_at ASC, attempt_id ASC
`.trim();

export const selectContestBriefPinStatement = `
SELECT
  pin.request_id,
  pin.lane,
  pin.version_id,
  version.brief,
  version.sources,
  version.retrieved_at,
  version.stale_after
FROM contest_brief_pins AS pin
JOIN contest_brief_versions AS version
  ON version.lane = pin.lane
 AND version.version_id = pin.version_id
WHERE pin.request_id = $1
`.trim();

interface StoredContestBrief {
	lane: ContestGenre;
	versionId: string;
	brief: ContestBrief;
}

interface StoredPinIdentity {
	requestId: string;
	lane: ContestGenre;
	versionId: string;
}

const portsByUrl = new Map<string, ContestBriefStorePort>();

export class PostgresContestBriefStore implements ContestBriefStorePort {
	constructor(private readonly client: PostgresQueryClient) {}

	async pinCurrent(request: ContestBriefPinRequest): Promise<ContestBriefStoreResult> {
		const requestId = request.requestId.trim();
		if (!requestId) return unreachable(new Error('Contest brief pin is missing a request id.'));

		try {
			return await this.pin(requestId, request.lane);
		} catch (error) {
			if (!isUndefinedTable(error)) return unreachable(error);
			try {
				await this.ensureSchema();
			} catch (schemaError) {
				return unreachable(schemaError);
			}
			try {
				return await this.pin(requestId, request.lane);
			} catch (retryError) {
				return unreachable(retryError);
			}
		}
	}

	async readPin(requestId: string): Promise<ContestBriefStoreResult> {
		const trimmed = requestId.trim();
		if (!trimmed) return { status: 'missing' };

		try {
			return await this.read(trimmed);
		} catch (error) {
			if (!isUndefinedTable(error)) return unreachable(error);
			try {
				await this.ensureSchema();
			} catch (schemaError) {
				return unreachable(schemaError);
			}
			try {
				return await this.read(trimmed);
			} catch (retryError) {
				return unreachable(retryError);
			}
		}
	}

	async readCurrent(lane: ContestGenre): Promise<ContestBriefCurrentResult> {
		try {
			return await this.queryThroughSchema(() => this.currentResult(lane));
		} catch (error) {
			return unreachable(error);
		}
	}

	async saveVersion(brief: ContestBrief): Promise<ContestBriefSaveVersionResult> {
		try {
			return await this.queryThroughSchema(() => this.writeVersion(brief));
		} catch (error) {
			return unreachable(error);
		}
	}

	async recordRefreshAttempt(
		attempt: ContestBriefRefreshAttempt
	): Promise<ContestBriefRecordAttemptResult> {
		if (!attempt.url.trim()) return { status: 'unavailable', reason: 'store-unreachable' };

		try {
			return await this.queryThroughSchema(() => this.writeAttempt(attempt));
		} catch (error) {
			return unreachable(error);
		}
	}

	async readRefreshAttempts(lane: ContestGenre): Promise<ContestBriefReadAttemptsResult> {
		try {
			return await this.queryThroughSchema(() => this.readAttempts(lane));
		} catch (error) {
			return unreachable(error);
		}
	}

	private async pin(requestId: string, lane: ContestGenre): Promise<ContestBriefStoreResult> {
		const current = await this.currentOrSeed(lane);
		if (!current) return { status: 'missing' };

		const pinned = await this.insertPin(requestId, current);
		if (!pinned) return unreachable(new Error('Contest brief pin returned no row.'));
		if (pinned.lane !== lane)
			return unreachable(new Error('Contest brief pin lane did not match.'));

		const stored =
			pinned.versionId === current.versionId
				? current
				: await this.selectVersion(pinned.lane, pinned.versionId);
		if (!stored) return unreachable(new Error('Pinned contest brief version is missing.'));

		return {
			status: 'pinned',
			pin: {
				requestId,
				lane: stored.lane,
				versionId: stored.versionId,
				brief: stored.brief
			}
		};
	}

	private async read(requestId: string): Promise<ContestBriefStoreResult> {
		const result = await this.client.query(selectContestBriefPinStatement, [requestId]);
		if (result.rows.length === 0) return { status: 'missing' };
		const pin = pinFromRow(result.rows[0]);
		if (!pin) return unreachable(new Error('Stored contest brief pin did not match the contract.'));
		return { status: 'pinned', pin };
	}

	private async currentOrSeed(lane: ContestGenre): Promise<StoredContestBrief | undefined> {
		const current = await this.selectCurrent(lane);
		if (current) return current;
		await this.seedMissingVersions();
		return this.selectCurrent(lane);
	}

	private async selectCurrent(lane: ContestGenre): Promise<StoredContestBrief | undefined> {
		const result = await this.client.query(selectCurrentContestBriefStatement, [lane]);
		if (result.rows.length === 0) return undefined;
		const stored = storedBriefFromRow(result.rows[0]);
		if (!stored) throw new Error('Current contest brief row did not match the contract.');
		return stored;
	}

	private async selectVersion(
		lane: ContestGenre,
		versionId: string
	): Promise<StoredContestBrief | undefined> {
		const result = await this.client.query(selectContestBriefVersionStatement, [lane, versionId]);
		if (result.rows.length === 0) return undefined;
		const stored = storedBriefFromRow(result.rows[0]);
		if (!stored) throw new Error('Contest brief version row did not match the contract.');
		return stored;
	}

	private async seedMissingVersions(): Promise<void> {
		for (const brief of contestBriefs) {
			try {
				await this.client.query(insertContestBriefSeedStatement, [
					brief.id,
					brief.versionId,
					JSON.stringify(brief),
					JSON.stringify(brief.evidence),
					brief.freshness.retrievedAt,
					brief.freshness.staleAfter
				]);
			} catch (error) {
				if (!isUniqueViolation(error)) throw error;
			}
		}
	}

	private async insertPin(
		requestId: string,
		current: StoredContestBrief
	): Promise<StoredPinIdentity | undefined> {
		const result = await this.client.query(insertContestBriefPinStatement, [
			requestId,
			current.lane,
			current.versionId
		]);
		if (result.rows.length !== 1) return undefined;
		return pinIdentityFromRow(result.rows[0]);
	}

	private async currentResult(lane: ContestGenre): Promise<ContestBriefCurrentResult> {
		const current = await this.currentOrSeed(lane);
		if (!current) return { status: 'missing' };
		return { status: 'current', brief: current.brief };
	}

	private async writeVersion(brief: ContestBrief): Promise<ContestBriefSaveVersionResult> {
		const transaction = this.client.transaction;
		if (!transaction) {
			return unreachable(new Error('Contest brief activation requires a transaction.'));
		}

		let inserted: boolean;
		try {
			inserted = await transaction(async (query) => {
				const result = await query(insertContestBriefVersionStatement, [
					brief.id,
					brief.versionId,
					JSON.stringify(brief),
					JSON.stringify(brief.evidence),
					brief.freshness.retrievedAt,
					brief.freshness.staleAfter
				]);
				if (result.rows.length === 0) return false;

				await query(deactivateContestBriefLaneStatement, [brief.id]);
				const activated = await query(activateContestBriefVersionStatement, [
					brief.id,
					brief.versionId
				]);
				if (activated.rows.length !== 1) {
					throw new Error('Contest brief version activation did not mark the new version current.');
				}
				return true;
			});
		} catch (error) {
			if (isUndefinedTable(error)) throw error;
			return unreachable(error);
		}

		if (!inserted) {
			const current = await this.selectCurrent(brief.id);
			if (!current) return unreachable(new Error('Current contest brief disappeared during save.'));
			return { status: 'unchanged', brief: current.brief };
		}

		const stored = await this.selectVersion(brief.id, brief.versionId);
		const current = await this.selectCurrent(brief.id);
		if (!stored || !current || current.versionId !== brief.versionId) {
			return unreachable(new Error('Saved contest brief version is not the current version.'));
		}
		return { status: 'saved', brief: stored.brief };
	}

	private async writeAttempt(
		attempt: ContestBriefRefreshAttempt
	): Promise<ContestBriefRecordAttemptResult> {
		const result = await this.client.query(insertContestBriefRefreshAttemptStatement, [
			attempt.attemptId,
			attempt.lane,
			attempt.url,
			attempt.outcome,
			attempt.keptVersionId,
			attempt.bodyHash,
			attempt.detail,
			attempt.recordedAt
		]);
		const inserted = result.rows.length === 1 ? attemptFromRow(result.rows[0]) : undefined;
		if (inserted) return { status: 'recorded', attempt: inserted };

		const listed = await this.readAttempts(attempt.lane);
		const stored = listed.attempts.find((item) => item.attemptId === attempt.attemptId);
		if (!stored) return unreachable(new Error('Contest brief refresh attempt returned no row.'));
		return { status: 'recorded', attempt: stored };
	}

	private async readAttempts(
		lane: ContestGenre
	): Promise<Extract<ContestBriefReadAttemptsResult, { status: 'recorded' }>> {
		const result = await this.client.query(selectContestBriefRefreshAttemptsStatement, [lane]);
		const attempts: ContestBriefRefreshAttempt[] = [];
		for (const row of result.rows) {
			const attempt = attemptFromRow(row);
			if (!attempt || attempt.lane !== lane) continue;
			attempts.push(attempt);
		}
		return { status: 'recorded', attempts };
	}

	private async queryThroughSchema<T>(run: () => Promise<T>): Promise<T> {
		try {
			return await run();
		} catch (error) {
			if (!isUndefinedTable(error)) throw error;
			await this.ensureSchema();
			return await run();
		}
	}

	private async ensureSchema(): Promise<void> {
		for (const statement of ensureContestBriefSchemaStatements) {
			try {
				await this.client.query(statement, []);
			} catch (error) {
				if (!isConcurrentSchemaCreation(error)) throw error;
			}
		}
	}
}

export function postgresContestBriefStoreFromEnv(
	databaseUrl: string | undefined
): OpenedContestBriefStore {
	try {
		const trimmed = databaseUrl?.trim();
		if (!trimmed) return { status: 'unavailable', reason: 'store-not-configured' };

		const existing = portsByUrl.get(trimmed);
		if (existing) return { port: existing };

		const sql = postgres(trimmed, postgresAccessQuotaClientOptions(trimmed));
		const query = async (statement: string, parameters: readonly unknown[]) => {
			const rows = await sql.unsafe(statement, bindableParameters(parameters));
			return { rows };
		};
		const port = new PostgresContestBriefStore({
			query,
			async transaction(run) {
				return sql.begin(async (tx) =>
					run(async (statement, parameters) => {
						const rows = await tx.unsafe(statement, bindableParameters(parameters));
						return { rows };
					})
				);
			}
		});
		portsByUrl.set(trimmed, port);
		return { port };
	} catch (cause) {
		return unreachable(cause);
	}
}

function storedBriefFromRow(value: unknown): StoredContestBrief | undefined {
	if (!isRecord(value)) return undefined;
	const lane = nonEmptyString(value.lane);
	const versionId = nonEmptyString(value.version_id);
	const brief = parseContestBrief(jsonValue(value.brief));
	const sources = jsonValue(value.sources);
	if (!lane || !isContestGenre(lane) || !versionId || !brief) return undefined;
	if (brief.id !== lane || brief.versionId !== versionId) return undefined;
	if (!sameEvidence(brief.evidence, sources)) return undefined;
	if (!sameInstant(brief.freshness.retrievedAt, value.retrieved_at)) return undefined;
	if (!sameInstant(brief.freshness.staleAfter, value.stale_after)) return undefined;
	return { lane, versionId, brief };
}

function pinFromRow(value: unknown): ContestBriefPin | undefined {
	const identity = pinIdentityFromRow(value);
	const stored = storedBriefFromRow(value);
	if (!identity || !stored) return undefined;
	if (identity.lane !== stored.lane || identity.versionId !== stored.versionId) return undefined;
	return {
		requestId: identity.requestId,
		lane: stored.lane,
		versionId: stored.versionId,
		brief: stored.brief
	};
}

function attemptFromRow(value: unknown): ContestBriefRefreshAttempt | undefined {
	if (!isRecord(value)) return undefined;
	const attemptId = nonEmptyString(value.attempt_id);
	const lane = nonEmptyString(value.lane);
	const url = nonEmptyString(value.url);
	const outcome = nonEmptyString(value.outcome);
	const keptVersionId = nonEmptyString(value.kept_version_id);
	const detail = nonEmptyString(value.detail);
	const recordedAt = instantText(value.recorded_at);
	const bodyHash = value.body_hash === null ? null : nonEmptyString(value.body_hash);
	if (
		!attemptId ||
		!lane ||
		!isContestGenre(lane) ||
		!url ||
		!outcome ||
		!isRefreshOutcome(outcome) ||
		!keptVersionId ||
		!detail ||
		!recordedAt ||
		bodyHash === undefined
	) {
		return undefined;
	}

	return {
		attemptId,
		lane,
		url,
		outcome,
		keptVersionId,
		bodyHash,
		detail,
		recordedAt
	};
}

function isRefreshOutcome(value: string): value is ContestBriefRefreshOutcome {
	return value === 'version' || value === 'unchanged' || value === 'rejected' || value === 'failed';
}

function instantText(value: unknown): string | undefined {
	if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
	if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
		return new Date(value).toISOString();
	}
	return undefined;
}

function pinIdentityFromRow(value: unknown): StoredPinIdentity | undefined {
	if (!isRecord(value)) return undefined;
	const requestId = nonEmptyString(value.request_id);
	const lane = nonEmptyString(value.lane);
	const versionId = nonEmptyString(value.version_id);
	if (!requestId || !lane || !isContestGenre(lane) || !versionId) return undefined;
	return { requestId, lane, versionId };
}

function sameEvidence(expected: ContestBrief['evidence'], stored: unknown): boolean {
	if (!Array.isArray(stored) || stored.length !== expected.length) return false;

	return expected.every((item, index) => {
		const candidate = stored[index];
		return (
			isRecord(candidate) &&
			candidate.sourceName === item.sourceName &&
			candidate.url === item.url &&
			candidate.insight === item.insight &&
			candidate.confidence === item.confidence
		);
	});
}

function sameInstant(left: string, right: unknown): boolean {
	const parsedLeft = Date.parse(left);
	const parsedRight =
		right instanceof Date
			? right.getTime()
			: typeof right === 'string'
				? Date.parse(right)
				: Number.NaN;
	return Number.isFinite(parsedLeft) && parsedLeft === parsedRight;
}

function jsonValue(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value) as unknown;
	} catch {
		return undefined;
	}
}

function bindableParameters(
	parameters: readonly unknown[]
): Array<string | number | boolean | null> {
	return parameters.map((parameter) => {
		if (
			typeof parameter === 'string' ||
			typeof parameter === 'number' ||
			typeof parameter === 'boolean' ||
			parameter === null
		) {
			return parameter;
		}

		throw new Error('Contest brief statement received a parameter it cannot bind.');
	});
}

function unreachable(cause: unknown): Extract<ContestBriefStoreResult, { status: 'unavailable' }> {
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function isUndefinedTable(error: unknown): boolean {
	return isRecord(error) && error.code === '42P01';
}

function isUniqueViolation(error: unknown): boolean {
	return isRecord(error) && error.code === '23505';
}

function isConcurrentSchemaCreation(error: unknown): boolean {
	return isRecord(error) && (error.code === '23505' || error.code === '42P07');
}

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
