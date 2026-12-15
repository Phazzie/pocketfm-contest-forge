// Created: 2026-12-15

import postgres from 'postgres';
import {
	postgresAccessQuotaClientOptions,
	type PostgresQueryClient
} from '#lib/adapters/persistence/postgresAccessQuota.js';
import { parseContestBrief } from '#lib/core/contracts/contestBriefStoreContract.js';
import {
	isContestGenre,
	isMechanismId,
	type ForgeRequest,
	type StoryModulePlanProvenance,
	type StoryModulePlanResult
} from '#lib/core/contracts/contestForgeContract.js';
import {
	hashStoryRunCookieToken,
	storyRunLibraryLimit,
	storyRunTokensMatch,
	isKnownStoryRunArtifactId,
	isStoryRunStepStatus,
	isStoryStudioArtifactStatus,
	storyRunStatusFromSteps,
	toStoryRunSummary,
	type SavedStoryRun,
	type SavedStoryRunStep,
	type StoryRunStatus
} from '#lib/core/contracts/storyRunContract.js';
import type { StoryStudioArtifact } from '#lib/core/contracts/storyStudioContract.js';
import type {
	OpenedStoryRun,
	StoryRunAccessQuery,
	StoryRunDeleteResult,
	StoryRunLeaseCommand,
	StoryRunLeaseResult,
	StoryRunListQuery,
	StoryRunListResult,
	StoryRunPort,
	StoryRunReleaseCommand,
	StoryRunSaveResult,
	StoryRunSaveStepCommand,
	StoryRunStartAccess,
	StoryRunStartResult,
	StoryRunStoreResult
} from '#lib/core/ports/storyRunPort.js';

export const insertStoryRunWithStepsStatement = `
WITH inserted AS (
  INSERT INTO story_runs (
    id,
    submission_key,
    owner_user_id,
    cookie_token_hash,
    cookie_token,
    model_id,
    provider,
    pinned_brief_version_id,
    brief_json,
    request_json,
    status,
    created_at
  )
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)
  ON CONFLICT (submission_key) DO NOTHING
  RETURNING id
),
written AS (
  INSERT INTO story_run_steps (
    run_id,
    position,
    artifact_id,
    status,
    attempt,
    artifact_json
  )
  SELECT
    inserted.id,
    step.position,
    step.artifact_id,
    step.status,
    step.attempt,
    step.artifact_json
  FROM inserted
  CROSS JOIN jsonb_to_recordset($13::jsonb) AS step(
    position integer,
    artifact_id text,
    status text,
    attempt integer,
    artifact_json jsonb
  )
  RETURNING run_id
)
SELECT id FROM inserted
`.trim();

export const insertStoryRunStepsStatement = `
INSERT INTO story_run_steps (
  run_id,
  position,
  artifact_id,
  status,
  attempt,
  artifact_json
)
SELECT
  $1,
  step.position,
  step.artifact_id,
  step.status,
  step.attempt,
  step.artifact_json
FROM jsonb_to_recordset($2::jsonb) AS step(
  position integer,
  artifact_id text,
  status text,
  attempt integer,
  artifact_json jsonb
)
`.trim();

export const readStoryRunStatement = `
SELECT
  run.id,
  run.submission_key,
  run.owner_user_id,
  run.cookie_token_hash,
  run.model_id,
  run.provider,
  run.pinned_brief_version_id,
  run.brief_json,
  run.request_json,
  run.status,
  run.created_at,
  COALESCE(
    json_agg(
      json_build_object(
        'position', step.position,
        'artifact_id', step.artifact_id,
        'status', step.status,
        'attempt', step.attempt,
        'lease_owner', step.lease_owner,
        'lease_expires_at_ms', step.lease_expires_at_ms,
        'artifact_json', step.artifact_json
      )
      ORDER BY step.position
    ) FILTER (WHERE step.artifact_id IS NOT NULL),
    '[]'::json
  ) AS steps
FROM story_runs AS run
LEFT JOIN story_run_steps AS step ON step.run_id = run.id
WHERE run.id = $1
  AND (
    (run.owner_user_id IS NOT NULL AND run.owner_user_id = $2)
    OR (run.owner_user_id IS NULL AND run.cookie_token_hash = $3)
  )
GROUP BY run.id
`.trim();

export const readStoryRunBySubmissionStatement = `
SELECT id, owner_user_id, cookie_token_hash, cookie_token
FROM story_runs
WHERE submission_key = $1
`.trim();

export const countStoryRunStepsStatement = `
SELECT COUNT(*)::int AS step_count
FROM story_run_steps
WHERE run_id = $1
`.trim();

export const listStoryRunsStatement = `
SELECT
  run.id,
  run.request_json,
  run.pinned_brief_version_id,
  run.created_at,
  CASE
    WHEN COUNT(step.artifact_id) FILTER (WHERE step.status <> 'locked') > 0
      AND COUNT(step.artifact_id) FILTER (WHERE step.status <> 'locked') =
        COUNT(step.artifact_id) FILTER (WHERE step.status = 'accepted')
      THEN 'complete'
    WHEN COUNT(step.artifact_id) FILTER (WHERE step.status IN ('failed', 'rejected')) > 0
      THEN 'needs-writer'
    WHEN COUNT(step.artifact_id) FILTER (WHERE step.status IN ('accepted', 'running')) > 0
      THEN 'advancing'
    ELSE 'started'
  END AS status
FROM story_runs AS run
LEFT JOIN story_run_steps AS step ON step.run_id = run.id
WHERE run.owner_user_id = $1
GROUP BY run.id
ORDER BY run.created_at ASC
LIMIT $2
`.trim();

export const leaseStoryRunStepsStatement = `
UPDATE story_run_steps AS step
SET
  status = 'running',
  attempt = step.attempt + 1,
  lease_owner = $4,
  lease_expires_at_ms = $5,
  artifact_json = jsonb_set(step.artifact_json, '{status}', '"running"'::jsonb, true)
FROM story_runs AS run
WHERE step.run_id = run.id
  AND run.id = $1
  AND step.artifact_id = ANY($6::text[])
  AND (
    (run.owner_user_id IS NOT NULL AND run.owner_user_id = $2)
    OR (run.owner_user_id IS NULL AND run.cookie_token_hash = $3)
  )
  AND (
    step.status = 'pending'
    OR (step.status = 'running' AND step.lease_expires_at_ms <= $7)
  )
RETURNING step.artifact_id
`.trim();

export const saveStoryRunStepStatement = `
UPDATE story_run_steps AS step
SET
  status = $4,
  artifact_json = $5::jsonb,
  lease_owner = NULL,
  lease_expires_at_ms = NULL
FROM story_runs AS run
WHERE step.run_id = run.id
  AND run.id = $1
  AND step.artifact_id = $2
  AND step.lease_owner = $3
  AND step.lease_expires_at_ms > $6
  AND (
    (run.owner_user_id IS NOT NULL AND run.owner_user_id = $7)
    OR (run.owner_user_id IS NULL AND run.cookie_token_hash = $8)
  )
RETURNING step.artifact_id
`.trim();

export const releaseStoryRunStepStatement = `
UPDATE story_run_steps AS step
SET
  status = 'pending',
  lease_owner = NULL,
  lease_expires_at_ms = NULL,
  artifact_json = jsonb_set(
    jsonb_set(step.artifact_json, '{status}', '"locked"'::jsonb, true),
    '{summary}',
    to_jsonb(COALESCE(step.artifact_json->>'label', step.artifact_id) || ' is waiting for the next wave.')
  )
FROM story_runs AS run
WHERE step.run_id = run.id
  AND run.id = $1
  AND step.artifact_id = $2
  AND step.lease_owner = $3
  AND (step.lease_expires_at_ms IS NULL OR step.lease_expires_at_ms > $4)
  AND (
    (run.owner_user_id IS NOT NULL AND run.owner_user_id = $5)
    OR (run.owner_user_id IS NULL AND run.cookie_token_hash = $6)
  )
RETURNING step.artifact_id
`.trim();

export const readStoryRunForOwnerStatement = `
SELECT
  run.id,
  run.submission_key,
  run.owner_user_id,
  run.cookie_token_hash,
  run.model_id,
  run.provider,
  run.pinned_brief_version_id,
  run.brief_json,
  run.request_json,
  run.status,
  run.created_at,
  COALESCE(
    json_agg(
      json_build_object(
        'position', step.position,
        'artifact_id', step.artifact_id,
        'status', step.status,
        'attempt', step.attempt,
        'lease_owner', step.lease_owner,
        'lease_expires_at_ms', step.lease_expires_at_ms,
        'artifact_json', step.artifact_json
      )
      ORDER BY step.position
    ) FILTER (WHERE step.artifact_id IS NOT NULL),
    '[]'::json
  ) AS steps
FROM story_runs AS run
LEFT JOIN story_run_steps AS step ON step.run_id = run.id
WHERE run.id = $1
  AND run.owner_user_id IS NOT DISTINCT FROM $2
GROUP BY run.id
`.trim();

export const deleteStoryRunStatement = `
DELETE FROM story_runs
WHERE id = $1
  AND (
    (owner_user_id IS NOT NULL AND owner_user_id = $2)
    OR (owner_user_id IS NULL AND cookie_token_hash = $3)
  )
RETURNING id
`.trim();

export const ensureStoryRunSchemaStatement = `
CREATE TABLE IF NOT EXISTS story_runs (
  id text PRIMARY KEY,
  submission_key text NOT NULL UNIQUE,
  owner_user_id text,
  cookie_token_hash text,
  cookie_token text,
  model_id text NOT NULL,
  provider text NOT NULL,
  pinned_brief_version_id text NOT NULL,
  brief_json jsonb NOT NULL,
  request_json jsonb NOT NULL,
  status text NOT NULL,
  created_at text NOT NULL
)
`.trim();

export const ensureStoryRunStepsSchemaStatement = `
CREATE TABLE IF NOT EXISTS story_run_steps (
  run_id text NOT NULL REFERENCES story_runs (id) ON DELETE CASCADE,
  position integer NOT NULL,
  artifact_id text NOT NULL,
  status text NOT NULL,
  attempt integer NOT NULL,
  lease_owner text,
  lease_expires_at_ms bigint,
  artifact_json jsonb NOT NULL,
  PRIMARY KEY (run_id, artifact_id)
)
`.trim();

export const ensureStoryRunOwnerIndexStatement = `
CREATE INDEX IF NOT EXISTS story_runs_owner_created_idx
ON story_runs (owner_user_id, created_at)
`.trim();

export const ensureStoryRunSchemaStatements = [
	ensureStoryRunSchemaStatement,
	ensureStoryRunStepsSchemaStatement,
	ensureStoryRunOwnerIndexStatement
];

const portsByUrl = new Map<string, StoryRunPort>();

export class PostgresStoryRun implements StoryRunPort {
	constructor(private readonly client: PostgresQueryClient) {}

	async start(run: SavedStoryRun, access: StoryRunStartAccess): Promise<StoryRunStartResult> {
		try {
			const inserted = await this.query(insertStoryRunWithStepsStatement, [
				run.id,
				run.submissionKey,
				run.ownerUserId,
				run.cookieTokenHash,
				access.cookieToken,
				run.modelId,
				run.provider,
				run.pinnedBriefVersionId,
				JSON.stringify(run.brief),
				JSON.stringify(run.request),
				run.status,
				run.createdAt,
				JSON.stringify(stepRecords(run))
			]);
			if (inserted.rows.length === 1) return { status: 'stored', run };

			const existing = await this.query(readStoryRunBySubmissionStatement, [run.submissionKey]);
			const row = existing.rows[0];
			const storedOwner = isRecord(row) ? (row.owner_user_id ?? null) : undefined;
			if (!isRecord(row) || storedOwner !== run.ownerUserId || typeof row.id !== 'string') {
				return { status: 'unavailable', reason: 'store-unreachable' };
			}
			await this.repairEmptySteps(row.id, run);
			if (storedOwner) {
				const replay = await this.query(readStoryRunForOwnerStatement, [row.id, storedOwner]);
				const stored = runFromRow(replay.rows[0]);
				if (!stored) return { status: 'unavailable', reason: 'store-unreachable' };
				return { status: 'stored', run: stored };
			}
			const hash = typeof row.cookie_token_hash === 'string' ? row.cookie_token_hash : '';
			const token = typeof row.cookie_token === 'string' ? row.cookie_token : '';
			if (access.presentedToken && hash && storyRunTokensMatch(hash, access.presentedToken)) {
				const replay = await this.query(readStoryRunForOwnerStatement, [row.id, null]);
				const stored = runFromRow(replay.rows[0]);
				if (!stored) return { status: 'unavailable', reason: 'store-unreachable' };
				return { status: 'stored', run: stored };
			}
			if (!token) return { status: 'unavailable', reason: 'store-unreachable' };
			return { status: 'credential', runId: row.id, cookieToken: token };
		} catch (cause) {
			return unavailable(cause);
		}
	}

	async read(query: StoryRunAccessQuery): Promise<StoryRunStoreResult> {
		try {
			const result = await this.query(readStoryRunStatement, accessParameters(query));
			if (result.rows.length === 0) return { status: 'not-found' };
			const run = runFromRow(result.rows[0]);
			if (!run) return { status: 'unavailable', reason: 'store-unreachable' };
			return { status: 'stored', run };
		} catch (cause) {
			return unavailable(cause);
		}
	}

	async list(query: StoryRunListQuery): Promise<StoryRunListResult> {
		if (!query.userId) return { status: 'listed', runs: [] };
		try {
			const result = await this.query(listStoryRunsStatement, [query.userId, storyRunLibraryLimit]);
			const runs = [];
			for (const row of result.rows) {
				const summary = summaryFromRow(row);
				if (!summary) return { status: 'unavailable', reason: 'store-unreachable' };
				runs.push(summary);
			}
			return { status: 'listed', runs };
		} catch (cause) {
			return listUnavailable(cause);
		}
	}

	async lease(command: StoryRunLeaseCommand): Promise<StoryRunLeaseResult> {
		try {
			const result = await this.query(leaseStoryRunStepsStatement, [
				command.runId,
				command.userId,
				tokenHash(command.presentedToken),
				command.leaseOwner,
				command.nowMs + command.leaseMs,
				[...command.stepIds],
				command.nowMs
			]);
			const leasedStepIds = result.rows.flatMap((row) => {
				if (!isRecord(row) || typeof row.artifact_id !== 'string') return [];
				return isKnownStoryRunArtifactId(row.artifact_id) ? [row.artifact_id] : [];
			});
			if (leasedStepIds.length === 0) {
				const existing = await this.read(command);
				if (existing.status === 'stored')
					return { status: 'leased', run: existing.run, leasedStepIds: [] };
				return existing.status === 'not-found'
					? { status: 'not-found' }
					: { status: 'unavailable', reason: existing.reason, cause: existing.cause };
			}
			const stored = await this.read(command);
			if (stored.status !== 'stored') {
				return stored.status === 'not-found'
					? { status: 'not-found' }
					: { status: 'unavailable', reason: stored.reason, cause: stored.cause };
			}
			return { status: 'leased', run: stored.run, leasedStepIds };
		} catch (cause) {
			return leaseUnavailable(cause);
		}
	}

	async saveStep(command: StoryRunSaveStepCommand): Promise<StoryRunSaveResult> {
		try {
			const result = await this.query(saveStoryRunStepStatement, [
				command.runId,
				command.stepId,
				command.leaseOwner,
				stepStatusFromArtifact(command.artifact.status),
				JSON.stringify(command.artifact),
				command.nowMs,
				command.userId,
				tokenHash(command.presentedToken)
			]);
			if (result.rows.length === 0) {
				const existing = await this.read(command);
				if (existing.status === 'not-found') return { status: 'not-found' };
				if (existing.status === 'unavailable') return existing;
				return { status: 'lease-lost' };
			}
			const stored = await this.read(command);
			if (stored.status !== 'stored') {
				return stored.status === 'not-found'
					? { status: 'not-found' }
					: { status: 'unavailable', reason: stored.reason, cause: stored.cause };
			}
			return { status: 'saved', run: stored.run };
		} catch (cause) {
			return saveUnavailable(cause);
		}
	}

	async releaseStep(command: StoryRunReleaseCommand): Promise<StoryRunSaveResult> {
		try {
			const result = await this.query(releaseStoryRunStepStatement, [
				command.runId,
				command.stepId,
				command.leaseOwner,
				command.nowMs,
				command.userId,
				tokenHash(command.presentedToken)
			]);
			if (result.rows.length === 0) {
				const existing = await this.read(command);
				if (existing.status === 'not-found') return { status: 'not-found' };
				if (existing.status === 'unavailable') return existing;
				return { status: 'lease-lost' };
			}
			const stored = await this.read(command);
			return stored.status === 'stored'
				? { status: 'saved', run: stored.run }
				: stored.status === 'not-found'
					? { status: 'not-found' }
					: { status: 'unavailable', reason: stored.reason, cause: stored.cause };
		} catch (cause) {
			return saveUnavailable(cause);
		}
	}

	async delete(query: StoryRunAccessQuery): Promise<StoryRunDeleteResult> {
		try {
			const result = await this.query(deleteStoryRunStatement, accessParameters(query));
			return result.rows.length === 1 ? { status: 'deleted' } : { status: 'not-found' };
		} catch (cause) {
			return deleteUnavailable(cause);
		}
	}

	private async repairEmptySteps(runId: string, proposed: SavedStoryRun): Promise<void> {
		if (proposed.steps.length === 0) return;
		const counted = await this.query(countStoryRunStepsStatement, [runId]);
		const row = counted.rows[0];
		const stepCount = isRecord(row) ? finiteNumber(row.step_count) : undefined;
		if (stepCount === undefined || stepCount > 0) return;
		await this.query(insertStoryRunStepsStatement, [runId, JSON.stringify(stepRecords(proposed))]);
	}

	private async query(statement: string, parameters: readonly unknown[]) {
		try {
			return await this.client.query(statement, parameters);
		} catch (error) {
			if (isUndefinedTable(error)) throw runTableMissing(error);
			throw error;
		}
	}
}

export function postgresStoryRunFromEnv(databaseUrl: string | undefined): OpenedStoryRun {
	try {
		const trimmed = databaseUrl?.trim();
		if (!trimmed) return { status: 'unavailable', reason: 'store-not-configured' };

		const existing = portsByUrl.get(trimmed);
		if (existing) return { port: existing };

		const sql = postgres(trimmed, postgresAccessQuotaClientOptions(trimmed));
		const port = new PostgresStoryRun({
			async query(statement, parameters) {
				const rows = await sql.unsafe(statement, bindableParameters(parameters));
				return { rows };
			}
		});
		portsByUrl.set(trimmed, port);
		return { port };
	} catch (cause) {
		return { status: 'unavailable', reason: 'store-unreachable', cause };
	}
}

function accessParameters(query: StoryRunAccessQuery): readonly unknown[] {
	return [query.runId, query.userId, tokenHash(query.presentedToken)];
}

function tokenHash(token: string | null): string | null {
	const trimmed = token?.trim();
	return trimmed ? hashStoryRunCookieToken(trimmed) : null;
}

function stepRecords(run: SavedStoryRun) {
	return run.steps.map((step, position) => ({
		position,
		artifact_id: step.id,
		status: step.status,
		attempt: step.attempt,
		artifact_json: step.artifact
	}));
}

function runFromRow(value: unknown): SavedStoryRun | undefined {
	if (!isRecord(value)) return undefined;
	const id = text(value.id);
	const submissionKey = text(value.submission_key);
	const modelId = text(value.model_id);
	const provider = text(value.provider);
	const pinnedBriefVersionId = text(value.pinned_brief_version_id);
	const createdAt = text(value.created_at);
	const status = text(value.status);
	const brief = parseContestBrief(jsonValue(value.brief_json));
	const request = parseStoredRequest(jsonValue(value.request_json));
	const steps = parseSteps(jsonValue(value.steps));
	if (
		!id ||
		!submissionKey ||
		!modelId ||
		!provider ||
		!pinnedBriefVersionId ||
		!createdAt ||
		!status ||
		!isStoryRunStatus(status) ||
		!brief ||
		!request ||
		!steps
	) {
		return undefined;
	}

	const owner = value.owner_user_id;
	const cookie = value.cookie_token_hash;
	return {
		id,
		submissionKey,
		ownerUserId: typeof owner === 'string' && owner.trim() ? owner : null,
		cookieTokenHash: typeof cookie === 'string' && cookie.trim() ? cookie : null,
		modelId,
		provider,
		pinnedBriefVersionId,
		brief,
		request,
		status: storyRunStatusFromSteps(steps),
		createdAt,
		steps
	};
}

function summaryFromRow(value: unknown) {
	if (!isRecord(value)) return undefined;
	const id = text(value.id);
	const pinnedBriefVersionId = text(value.pinned_brief_version_id);
	const createdAt = text(value.created_at);
	const status = text(value.status);
	const request = parseStoredRequest(jsonValue(value.request_json));
	if (
		!id ||
		!pinnedBriefVersionId ||
		!createdAt ||
		!status ||
		!isStoryRunStatus(status) ||
		!request
	) {
		return undefined;
	}
	return toStoryRunSummary({
		id,
		submissionKey: '',
		ownerUserId: null,
		cookieTokenHash: null,
		modelId: '',
		provider: '',
		pinnedBriefVersionId,
		brief: {
			...request,
			id: request.contestId,
			versionId: pinnedBriefVersionId,
			contestName: '',
			formatSignal: '',
			prizeSignal: '',
			promptPressure: '',
			mandatoryElements: [],
			judgingSignals: [],
			evidence: [],
			freshness: { source: 'curated', retrievedAt: createdAt, staleAfter: createdAt }
		},
		request,
		status,
		createdAt,
		steps: []
	});
}

function parseSteps(value: unknown): SavedStoryRunStep[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const steps: SavedStoryRunStep[] = [];
	const ordered = [...value].sort((left, right) => {
		const leftPosition = isRecord(left) ? (finiteNumber(left.position) ?? 0) : 0;
		const rightPosition = isRecord(right) ? (finiteNumber(right.position) ?? 0) : 0;
		return leftPosition - rightPosition;
	});
	for (const entry of ordered) {
		const step = parseStep(entry);
		if (!step) return undefined;
		steps.push(step);
	}
	return steps;
}

function parseStep(value: unknown): SavedStoryRunStep | undefined {
	if (!isRecord(value)) return undefined;
	const id = text(value.artifact_id);
	const status = text(value.status);
	const attempt = finiteNumber(value.attempt);
	const artifact = parseArtifact(jsonValue(value.artifact_json));
	if (
		!id ||
		!isKnownStoryRunArtifactId(id) ||
		!status ||
		!isStoryRunStepStatus(status) ||
		attempt === undefined
	) {
		return undefined;
	}
	if (!artifact || artifact.id !== id) return undefined;
	const leaseOwner = value.lease_owner;
	return {
		id,
		status,
		attempt,
		leaseOwner: typeof leaseOwner === 'string' && leaseOwner.trim() ? leaseOwner : null,
		leaseExpiresAtMs: finiteNumber(value.lease_expires_at_ms) ?? null,
		artifact
	};
}

function parseArtifact(value: unknown): StoryStudioArtifact | undefined {
	if (!isRecord(value)) return undefined;
	const id = text(value.id);
	const label = text(value.label);
	const status = text(value.status);
	const summary = text(value.summary);
	if (
		!id ||
		!isKnownStoryRunArtifactId(id) ||
		!label ||
		!status ||
		!isStoryStudioArtifactStatus(status) ||
		summary === undefined
	) {
		return undefined;
	}
	const artifact: StoryStudioArtifact = {
		id,
		label,
		status,
		summary,
		issues: Array.isArray(value.issues) ? (value.issues as StoryStudioArtifact['issues']) : []
	};
	if (typeof value.wave === 'number') artifact.wave = value.wave;
	if (value.availability === 'live' || value.availability === 'not-shipped') {
		artifact.availability = value.availability;
	}
	if (isRecord(value.nextAction) && typeof value.nextAction.label === 'string') {
		artifact.nextAction = {
			label: value.nextAction.label,
			reason: typeof value.nextAction.reason === 'string' ? value.nextAction.reason : '',
			retryable: value.nextAction.retryable === true
		};
	}
	const result = parsePlanResult(value.result);
	if (result) artifact.result = result;
	const provenance = parseProvenance(value.provenance);
	if (provenance) artifact.provenance = provenance;
	return artifact;
}

function parsePlanResult(value: unknown): StoryModulePlanResult | undefined {
	if (!isRecord(value)) return undefined;
	const provenance = parseProvenance(value.provenance);
	const status = value.status;
	const moduleId = text(value.moduleId);
	const label = text(value.label);
	const category = text(value.category);
	const summary = text(value.summary);
	if (
		!provenance ||
		(status !== 'success' && status !== 'partial' && status !== 'failed') ||
		!moduleId ||
		!label ||
		!category ||
		summary === undefined
	) {
		return undefined;
	}
	const result: StoryModulePlanResult = {
		moduleId,
		label,
		category,
		status,
		summary,
		issues: Array.isArray(value.issues) ? (value.issues as StoryModulePlanResult['issues']) : [],
		provenance,
		trackingEvents: Array.isArray(value.trackingEvents)
			? (value.trackingEvents as StoryModulePlanResult['trackingEvents'])
			: []
	};
	if ('output' in value) result.output = value.output;
	return result;
}

function parseProvenance(value: unknown): StoryModulePlanProvenance | undefined {
	if (!isRecord(value)) return undefined;
	const moduleId = text(value.moduleId);
	const moduleVersion = text(value.moduleVersion);
	const promptVersion = text(value.promptVersion);
	const provider = text(value.provider);
	const model = text(value.model);
	const mode = text(value.mode);
	const sourceContestBriefId = text(value.sourceContestBriefId);
	const sourceContestBriefVersion = text(value.sourceContestBriefVersion);
	const generatedAt = text(value.generatedAt);
	const latencyMs = finiteNumber(value.latencyMs);
	if (
		!moduleId ||
		!moduleVersion ||
		!promptVersion ||
		!provider ||
		!model ||
		!mode ||
		!sourceContestBriefId ||
		!sourceContestBriefVersion ||
		!generatedAt ||
		latencyMs === undefined
	) {
		return undefined;
	}
	const provenance: StoryModulePlanProvenance = {
		moduleId,
		moduleVersion,
		promptVersion,
		provider,
		model,
		mode,
		latencyMs,
		sourceContestBriefId,
		sourceContestBriefVersion,
		generatedAt
	};
	const repairAttempts = finiteNumber(value.repairAttempts);
	if (repairAttempts !== undefined) provenance.repairAttempts = repairAttempts;
	return provenance;
}

function parseStoredRequest(value: unknown): ForgeRequest | undefined {
	if (!isRecord(value) || !isRecord(value.seed)) return undefined;
	const contestId = text(value.contestId);
	const workingTitle = text(value.seed.workingTitle);
	const protagonistName = text(value.seed.protagonistName);
	const logline = text(value.seed.logline);
	const mechanisms = value.selectedMechanisms;
	if (!contestId || !isContestGenre(contestId) || !workingTitle || !protagonistName || !logline) {
		return undefined;
	}
	if (
		!Array.isArray(mechanisms) ||
		mechanisms.some((item) => typeof item !== 'string' || !isMechanismId(item))
	) {
		return undefined;
	}
	return value as unknown as ForgeRequest;
}

function stepStatusFromArtifact(
	status: StoryStudioArtifact['status']
): SavedStoryRunStep['status'] {
	if (status === 'stale') return 'failed';
	return status;
}

function isStoryRunStatus(value: string): value is StoryRunStatus {
	return (
		value === 'started' || value === 'advancing' || value === 'complete' || value === 'needs-writer'
	);
}

function jsonValue(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return undefined;
	}
}

function text(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value : undefined;
}

function finiteNumber(value: unknown): number | undefined {
	const parsed =
		typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
	return Number.isFinite(parsed) ? parsed : undefined;
}

function bindableParameters(
	parameters: readonly unknown[]
): Array<string | number | boolean | null | string[]> {
	return parameters.map((parameter) => {
		if (
			typeof parameter === 'string' ||
			typeof parameter === 'number' ||
			typeof parameter === 'boolean' ||
			parameter === null
		) {
			return parameter;
		}
		if (Array.isArray(parameter) && parameter.every((item) => typeof item === 'string')) {
			return [...parameter];
		}
		throw new Error('Story run statement received a parameter it cannot bind.');
	});
}

function unavailable(cause: unknown): Extract<StoryRunStoreResult, { status: 'unavailable' }> {
	if (isRunTableMissing(cause))
		return { status: 'unavailable', reason: 'run-table-missing', cause };
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function listUnavailable(cause: unknown): Extract<StoryRunListResult, { status: 'unavailable' }> {
	if (isRunTableMissing(cause))
		return { status: 'unavailable', reason: 'run-table-missing', cause };
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function leaseUnavailable(cause: unknown): Extract<StoryRunLeaseResult, { status: 'unavailable' }> {
	if (isRunTableMissing(cause))
		return { status: 'unavailable', reason: 'run-table-missing', cause };
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function saveUnavailable(cause: unknown): Extract<StoryRunSaveResult, { status: 'unavailable' }> {
	if (isRunTableMissing(cause))
		return { status: 'unavailable', reason: 'run-table-missing', cause };
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function deleteUnavailable(
	cause: unknown
): Extract<StoryRunDeleteResult, { status: 'unavailable' }> {
	if (isRunTableMissing(cause))
		return { status: 'unavailable', reason: 'run-table-missing', cause };
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function runTableMissing(cause: unknown): Error {
	const error = new Error('Story run table is missing.');
	Object.assign(error, { code: 'RUN_TABLE_MISSING', cause });
	return error;
}

function isRunTableMissing(error: unknown): boolean {
	return isRecord(error) && error.code === 'RUN_TABLE_MISSING';
}

function isUndefinedTable(error: unknown): boolean {
	return isRecord(error) && error.code === '42P01';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
