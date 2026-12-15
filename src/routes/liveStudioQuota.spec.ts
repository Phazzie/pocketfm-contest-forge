// Created: 2026-12-12

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createRequestIdentity } from '#lib/adapters/auth/supabaseIdentity.js';
import { load } from './+page.server';

describe('live studio quota wiring', () => {
	it('loads the locked studio without a database url', async () => {
		const previous = process.env.DATABASE_URL;
		delete process.env.DATABASE_URL;

		try {
			const data = await load({
				locals: {
					identity: createRequestIdentity({})
				},
				cookies: {
					get: () => undefined,
					set: () => undefined,
					delete: () => undefined
				}
			});

			expect(data.identity.status).toBe('unconfigured');
			expect(data.initialStudioRun.artifacts.length).toBeGreaterThan(0);
			expect(
				data.initialStudioRun.artifacts.every((artifact) => artifact.status === 'locked')
			).toBe(true);
			expect(data.briefs.length).toBeGreaterThan(0);
			expect(data.briefs.every((brief) => brief.versionId === 'seed-2026-05-29')).toBe(true);
			expect(data.initialStudioRun.contestFreshness.status).toBe('stale');
			expect(data.initialStudioRun.contestFreshness.staleAfter).toMatch(/^2026-06-05T/);
			expect(data.quotaSubmissionId.length).toBeGreaterThan(0);
			expect(data.libraryStatus).toBe('unconfigured');
			expect(data.currentRun).toBeNull();
			expect(data.savedRuns).toEqual([]);
			expect(data.canContinue).toBe(false);
		} finally {
			if (previous === undefined) delete process.env.DATABASE_URL;
			else process.env.DATABASE_URL = previous;
		}
	});

	it('keeps the home page off the quota database and fails a live start closed before the provider', () => {
		const source = readFileSync(new URL('./+page.server.ts', import.meta.url), 'utf8');
		const loadSource = source.slice(
			source.indexOf('export async function load'),
			source.indexOf('export const actions')
		);
		const startSource = source.slice(
			source.indexOf('runLiveStudio:'),
			source.indexOf('advanceStoryRun:')
		);
		const advanceSource = source.slice(
			source.indexOf('advanceStoryRun:'),
			source.indexOf('deleteStoryRun:')
		);

		expect(loadSource).not.toContain('consumeLiveRunQuota');
		expect(loadSource).not.toContain('createStoryModuleProviderFromEnv');
		expect(loadSource).toContain('currentIdentity');
		expect(loadSource).not.toContain('@supabase');
		expect(loadSource).toContain('postgresStoryRunFromEnv');
		expect(loadSource).toContain('currentRunRequest');
		expect(loadSource).toContain('currentRunModel');
		expect(startSource).toContain('postgresAccessQuotaFromEnv(DATABASE_URL)');
		expect(startSource).toContain('startStoryRun');
		expect(startSource).not.toContain('createStoryModuleProviderFromEnv');
		expect(startSource).toContain('submittedRequest');
		expect(startSource).not.toContain('InMemoryAccessQuota');
		expect(startSource).not.toContain('unknown-client');
		expect(startSource).toContain('resolveLiveRunAccess');
		expect(startSource).not.toContain('clientKey: clientAddress');
		expect(startSource).not.toContain('@supabase');
		expect(startSource).toContain('quotaSubmissionId');
		expect(source).toMatch(/case 'SIGN_IN_REQUIRED':\s*return 401;/);
		expect(source).toMatch(/case 'AUTH_UNAVAILABLE':\s*return 503;/);
		expect(source).toMatch(/case 'LOGIN_MISCONFIGURED':\s*return 503;/);
		expect(source).toContain('rememberStudioDraft(cookies, studioDraft)');
		expect(source).toContain('rememberStudioDraft(event.cookies, studioDraft)');
		expect(source).toContain('studioDraft');
		expect(advanceSource).toContain('createStoryModuleProviderFromEnv');
		expect(advanceSource).toContain('runSavedStep');
		expect(advanceSource).not.toContain('consumeLiveRunQuota');
		expect(advanceSource).not.toContain('postgresAccessQuotaFromEnv');
		expect(advanceSource).toContain("stringValue(formData, 'runId')");
		expect(advanceSource).not.toContain('cookies.get(storyRunCookieName)');
		const page = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');
		expect(page).toContain('data.currentRunRequest');
		expect(page).toContain('name="runId"');

		const panel = readFileSync(
			new URL('../lib/components/story-studio/SeedPanel.svelte', import.meta.url),
			'utf8'
		);
		const signedIn = panel.slice(
			panel.indexOf("identity.status === 'signed-in'"),
			panel.indexOf("identity.status === 'signed-out'")
		);
		expect(signedIn).toContain('studioDraftFields');
		expect(signedIn).toContain('authMessage');
		expect(signedIn).toContain('role="alert"');
		const signedOut = panel.slice(
			panel.indexOf("identity.status === 'signed-out'"),
			panel.indexOf("identity.status === 'misconfigured'")
		);
		expect(signedOut).toContain('studioDraftFields');
		expect(source).toContain('nextQuotaSubmissionId');
		expect(startSource).not.toContain('InMemoryContestBriefStore');
		expect(source).toMatch(/case 'QUOTA_STORE_UNAVAILABLE':\s*return 503;/);
		expect(source).toMatch(/case 'BRIEF_STORE_UNAVAILABLE':\s*return 503;/);
		expect(source).toMatch(/case 'RUN_STORE_UNAVAILABLE':\s*return 503;/);
		const startUseCase = readFileSync(
			new URL('../lib/application/startStoryRun.ts', import.meta.url),
			'utf8'
		);
		const quotaAt = startUseCase.indexOf('consumeLiveRunQuota');
		const briefAt = startUseCase.indexOf('pinLiveContestBrief');
		const writeAt = startUseCase.indexOf('runs.port.start');
		expect(quotaAt).toBeGreaterThan(-1);
		expect(briefAt).toBeGreaterThan(quotaAt);
		expect(writeAt).toBeGreaterThan(briefAt);
		expect(startUseCase).not.toContain('createStoryModuleProviderFromEnv');
	});
});
