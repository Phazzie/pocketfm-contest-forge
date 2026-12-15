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
	countStoryRunStepsStatement,
	deleteStoryRunStatement,
	ensureStoryRunOwnerIndexStatement,
	ensureStoryRunSchemaStatements,
	insertStoryRunStepsStatement,
	insertStoryRunWithStepsStatement,
	leaseStoryRunStepsStatement,
	listStoryRunsStatement,
	postgresStoryRunFromEnv,
	readStoryRunBySubmissionStatement,
	readStoryRunStatement,
	saveStoryRunStepStatement
} from './postgresStoryRun';
import { storyRunLibraryLimit } from '#lib/core/contracts/storyRunContract.js';

function seedBrief() {
	const brief = contestBriefs[0];
	if (!brief) throw new Error('Contest brief seed is missing.');
	return brief;
}

describe('postgres story run', () => {
	it('leases only a pending step or a running step whose lease expired', () => {
		expect(leaseStoryRunStepsStatement).toMatch(
			/step\.status = 'pending'\s+OR \(step\.status = 'running' AND step\.lease_expires_at_ms <= \$7\)/
		);
		expect(leaseStoryRunStepsStatement).toContain('jsonb_set(step.artifact_json');
		expect(leaseStoryRunStepsStatement).toContain(`'"running"'::jsonb`);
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
		expect(listStoryRunsStatement).toContain("step.status = 'accepted'");
		expect(listStoryRunsStatement).toContain('LIMIT $2');
		expect(listStoryRunsStatement).not.toContain('run.status');
		expect(ensureStoryRunOwnerIndexStatement).toContain('(owner_user_id, created_at)');
		for (const statement of [
			insertStoryRunWithStepsStatement,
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
				if (statement === insertStoryRunWithStepsStatement) return { rows: [{ id: 'run-1' }] };
				return { rows: [] };
			}
		};
		const title = "Mara'; DROP TABLE story_runs;--";
		const run = sampleRun(title);

		const stored = await new PostgresStoryRun(client).start(run, {
			cookieToken: 'token-1',
			presentedToken: null
		});

		expect(stored).toMatchObject({ status: 'stored', run: { id: 'run-1' } });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.statement).toBe(insertStoryRunWithStepsStatement);
		expect(calls[0]?.statement).toContain('INSERT INTO story_run_steps');
		expect(calls[0]?.statement).not.toContain('DROP TABLE');
		expect(calls[0]?.statement).not.toContain(title);
		expect(calls[0]?.parameters?.[9]).toContain(title);
	});

	it('repairs an empty step list without returning an anonymous story', async () => {
		const calls: string[] = [];
		const run = sampleRun('Secret saved title');
		const client: PostgresQueryClient = {
			async query(statement) {
				calls.push(statement);
				if (statement === insertStoryRunWithStepsStatement) return { rows: [] };
				if (statement === readStoryRunBySubmissionStatement) {
					return {
						rows: [
							{
								id: 'run-1',
								owner_user_id: null,
								cookie_token_hash: run.cookieTokenHash,
								cookie_token: 'token-1'
							}
						]
					};
				}
				if (statement === countStoryRunStepsStatement) return { rows: [{ step_count: 0 }] };
				if (statement === insertStoryRunStepsStatement) return { rows: [] };
				throw new Error(`Unexpected statement ${statement.slice(0, 40)}`);
			}
		};
		const anonymous = {
			...run,
			ownerUserId: null
		};
		const stored = await new PostgresStoryRun(client).start(anonymous, {
			cookieToken: 'token-1',
			presentedToken: null
		});

		expect(stored).toEqual({ status: 'credential', runId: 'run-1', cookieToken: 'token-1' });
		expect(JSON.stringify(stored)).not.toContain('Secret saved title');
		expect(calls).toContain(insertStoryRunStepsStatement);
		expect(calls).not.toContain(readStoryRunStatement);
	});

	it('returns lease-lost when the update no longer owns the step', async () => {
		const calls: string[] = [];
		const client: PostgresQueryClient = {
			async query(statement) {
				calls.push(statement);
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

		expect(calls).toContain(saveStoryRunStepStatement);
		expect(saved.status).toBe('lease-lost');
		expect(JSON.stringify(saved)).not.toContain('late cold open');
	});

	it('restores generated result and provenance from a saved artifact', async () => {
		const row = storedRow();
		const steps = row.steps as unknown as Array<{ artifact_json: Record<string, unknown> }>;
		const coldOpen = steps.find((step) => step.artifact_json.id === 'cold-open-lab');
		if (!coldOpen) throw new Error('missing cold open');
		coldOpen.artifact_json.result = {
			moduleId: 'cold-open-lab',
			label: 'Cold open lab',
			category: 'hook',
			status: 'success',
			summary: 'accepted cold open',
			issues: [],
			trackingEvents: [],
			output: { winnerId: 'court-name-theft' },
			provenance: provenance()
		};
		coldOpen.artifact_json.provenance = provenance();
		const client: PostgresQueryClient = {
			async query(statement) {
				if (statement === readStoryRunStatement) return { rows: [row] };
				return { rows: [] };
			}
		};

		const stored = await new PostgresStoryRun(client).read({
			runId: 'run-1',
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
			presentedToken: null
		});

		expect(stored.status).toBe('stored');
		if (stored.status !== 'stored') return;
		const artifact = stored.run.steps.find((step) => step.id === 'cold-open-lab')?.artifact;
		expect(artifact?.result?.output).toEqual({ winnerId: 'court-name-theft' });
		expect(artifact?.provenance?.model).toBe('grok-4.7');
	});

	it('lists an empty library as empty and a missing table as unavailable', async () => {
		const parameters: unknown[][] = [];
		const empty: PostgresQueryClient = {
			async query(_statement, queryParameters) {
				parameters.push([...queryParameters]);
				return { rows: [] };
			}
		};
		const listed = await new PostgresStoryRun(empty).list({
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
		});
		expect(listed).toEqual({ status: 'listed', runs: [] });
		expect(parameters[0]?.[1]).toBe(storyRunLibraryLimit);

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
		expect(reads).toBe(1);
		expect(unavailable).not.toEqual({ status: 'listed', runs: [] });
		const statements: string[] = [];
		const recording: PostgresQueryClient = {
			async query(statement) {
				statements.push(statement);
				if (statement === listStoryRunsStatement) {
					const error = new Error('relation "story_runs" does not exist');
					Object.assign(error, { code: '42P01' });
					throw error;
				}
				return { rows: [] };
			}
		};
		await new PostgresStoryRun(recording).list({
			userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
		});
		expect(statements.some((statement) => statement.startsWith('CREATE'))).toBe(false);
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

function provenance() {
	return {
		moduleId: 'cold-open-lab',
		moduleVersion: '1',
		promptVersion: 'cold-open-lab.v2',
		provider: 'xai',
		model: 'grok-4.7',
		mode: 'live',
		latencyMs: 10,
		sourceContestBriefId: 'medieval-fantasy',
		sourceContestBriefVersion: 'seed-2026-05-29',
		generatedAt: '2026-12-15T15:00:00.000Z'
	};
}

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
