// Created: 2026-12-15

import { describe, expect, it } from 'vitest';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';
import { createInitialStoryRunSteps } from '#lib/core/contracts/storyRunContract.js';
import { storyStudioRunPlan } from '#lib/core/domain/storyStudioRunPlan.js';
import type { PostgresQueryClient } from './postgresAccessQuota';
import type { SavedStoryRun } from '#lib/core/contracts/storyRunContract.js';
import {
	PostgresStoryRun,
	deleteStoryRunStatement,
	ensureStoryRunSchemaStatements,
	insertStoryRunStatement,
	leaseStoryRunStepsStatement,
	listStoryRunsStatement,
	postgresStoryRunFromEnv,
	readStoryRunStatement,
	saveStoryRunStepStatement
} from './postgresStoryRun';

function seedBrief() {
	const brief = contestBriefs[0];
	if (!brief) throw new Error('Contest brief seed is missing.');
	return brief;
}

describe('postgres story run', () => {
	it('leases only a pending step or a running step whose lease expired', () => {
		expect(leaseStoryRunStepsStatement).toContain("step.status = 'pending'");
		expect(leaseStoryRunStepsStatement).toContain("step.status = 'running'");
		expect(leaseStoryRunStepsStatement).toContain('step.lease_expires_at_ms <= $7');
		expect(leaseStoryRunStepsStatement).toContain('lease_owner = $4');
		expect(leaseStoryRunStepsStatement).not.toContain(';');
		expect(saveStoryRunStepStatement).toContain('step.lease_owner = $3');
		expect(saveStoryRunStepStatement).toContain('step.lease_expires_at_ms > $6');
		expect(readStoryRunStatement).toContain('run.owner_user_id = $2');
		expect(readStoryRunStatement).toContain('run.cookie_token_hash = $3');
		expect(listStoryRunsStatement).toContain('owner_user_id = $1');
		expect(deleteStoryRunStatement).toContain('owner_user_id = $2');
		expect(ensureStoryRunSchemaStatements[0]).toMatch(/CREATE TABLE IF NOT EXISTS story_runs/i);
		expect(ensureStoryRunSchemaStatements[1]).toMatch(
			/CREATE TABLE IF NOT EXISTS story_run_steps/i
		);
		expect(ensureStoryRunSchemaStatements.join('\n')).not.toContain('client_address');
		for (const statement of [
			insertStoryRunStatement,
			leaseStoryRunStepsStatement,
			saveStoryRunStepStatement,
			...ensureStoryRunSchemaStatements
		]) {
			expect(statement).not.toContain(';');
		}
	});

	it('binds the seed instead of interpolating it into SQL', async () => {
		const calls: { statement: string; parameters: readonly unknown[] }[] = [];
		const client: PostgresQueryClient = {
			async query(statement, parameters) {
				calls.push({ statement, parameters });
				if (statement === insertStoryRunStatement) return { rows: [{ id: 'run-1' }] };
				return { rows: [] };
			}
		};
		const title = "Mara'; DROP TABLE story_runs;--";
		const run = sampleRun(title);

		const stored = await new PostgresStoryRun(client).start(run);

		expect(stored).toMatchObject({ status: 'stored', run: { id: 'run-1' } });
		expect(calls[0]?.statement).toBe(insertStoryRunStatement);
		expect(calls[0]?.statement).not.toContain('DROP TABLE');
		expect(calls[0]?.statement).not.toContain(title);
		expect(calls[0]?.parameters?.[8]).toContain(title);
		expect(calls[1]?.statement).not.toContain(title);
	});

	it('returns lease-lost when the update no longer owns the step', async () => {
		const client: PostgresQueryClient = {
			async query(statement) {
				if (statement === saveStoryRunStepStatement) return { rows: [] };
				if (statement === readStoryRunStatement) return { rows: [storedRow()] };
				return { rows: [] };
			}
		};

		const saved = await new PostgresStoryRun(client).saveStep({
			runId: 'run-1',
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
			presentedToken: null,
			stepId: 'cold-open-lab',
			leaseOwner: 'lease-1',
			nowMs: 5_000,
			artifact: {
				id: 'cold-open-lab',
				label: 'Cold open lab',
				status: 'accepted',
				summary: 'late cold open that must not land',
				issues: []
			}
		});

		expect(saved.status).toBe('lease-lost');
		expect(JSON.stringify(saved)).not.toContain('late cold open');
	});

	it('lists an empty library as empty and a missing table as unavailable', async () => {
		const empty: PostgresQueryClient = {
			async query() {
				return { rows: [] };
			}
		};
		const listed = await new PostgresStoryRun(empty).list({
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
		});
		expect(listed).toEqual({ status: 'listed', runs: [] });

		let reads = 0;
		const missing: PostgresQueryClient = {
			async query(statement) {
				if (statement === listStoryRunsStatement) {
					reads += 1;
					const error = new Error('relation "story_runs" does not exist');
					Object.assign(error, { code: '42P01' });
					throw error;
				}
				return { rows: [] };
			}
		};
		const unavailable = await new PostgresStoryRun(missing).list({
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
		});
		expect(unavailable).toMatchObject({ status: 'unavailable', reason: 'run-table-missing' });
		expect(reads).toBe(2);
		expect(unavailable).not.toEqual({ status: 'listed', runs: [] });
	});

	it('does not open a connection when the database url is missing', () => {
		expect(postgresStoryRunFromEnv(undefined)).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
		expect(postgresStoryRunFromEnv('   ')).toEqual({
			status: 'unavailable',
			reason: 'store-not-configured'
		});
	});

	it('does not list anonymous runs by address', async () => {
		let queries = 0;
		const client: PostgresQueryClient = {
			async query() {
				queries += 1;
				return { rows: [] };
			}
		};

		const listed = await new PostgresStoryRun(client).list({ userId: null });

		expect(listed).toEqual({ status: 'listed', runs: [] });
		expect(queries).toBe(0);
	});
});

function sampleRun(title: string): SavedStoryRun {
	const request = {
		...defaultForgeRequest,
		seed: { ...defaultForgeRequest.seed, workingTitle: title }
	};
	const steps = createInitialStoryRunSteps(request, storyStudioRunPlan);
	return {
		id: 'run-1',
		submissionKey: 'submission-1',
		ownerUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
		cookieTokenHash: 'hash',
		modelId: 'grok-4.7',
		provider: 'xai',
		pinnedBriefVersionId: seedBrief().versionId,
		brief: seedBrief(),
		request,
		status: 'started',
		createdAt: '2026-12-15T15:00:00.000Z',
		steps
	};
}

function storedRow() {
	const run = sampleRun('The Crown That Eats Names');
	return {
		id: run.id,
		submission_key: run.submissionKey,
		owner_user_id: run.ownerUserId,
		cookie_token_hash: run.cookieTokenHash,
		model_id: run.modelId,
		provider: run.provider,
		pinned_brief_version_id: run.pinnedBriefVersionId,
		brief_json: run.brief,
		request_json: run.request,
		status: run.status,
		created_at: run.createdAt,
		steps: run.steps.map((step, position) => ({
			position,
			artifact_id: step.id,
			status: step.status,
			attempt: step.attempt,
			lease_owner: step.leaseOwner,
			lease_expires_at_ms: step.leaseExpiresAtMs,
			artifact_json: step.artifact
		}))
	};
}
