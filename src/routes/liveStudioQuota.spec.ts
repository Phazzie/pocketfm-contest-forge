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
		const actionSource = source.slice(source.indexOf('runLiveStudio'));
		const quotaAt = actionSource.indexOf('consumeLiveRunQuota');
		const briefAt = actionSource.indexOf('pinLiveContestBrief');
		const providerAt = actionSource.indexOf('createStoryModuleProviderFromEnv');

		expect(loadSource).not.toContain('DATABASE_URL');
		expect(loadSource).not.toContain('postgres');
		expect(loadSource).not.toContain('consumeLiveRunQuota');
		expect(loadSource).toContain('currentIdentity');
		expect(loadSource).not.toContain('@supabase');
		expect(actionSource).toMatch(
			/openPort:\s*\(\)\s*=>\s*postgresAccessQuotaFromEnv\(DATABASE_URL\)/
		);
		expect(actionSource).toContain('liveActionData(submittedRequest, quotaFailure)');
		expect(actionSource).toContain('submittedRequest');
		expect(actionSource).not.toContain('InMemoryAccessQuota');
		expect(actionSource).not.toContain('unknown-client');
		expect(actionSource).toContain('resolveLiveRunAccess');
		expect(actionSource).toContain('clientKey: access.quotaKey');
		expect(actionSource).not.toContain('clientKey: clientAddress');
		expect(actionSource).not.toContain('@supabase');
		expect(actionSource).toContain('quotaSubmissionId');
		expect(actionSource).toMatch(/case 'SIGN_IN_REQUIRED':\s*return 401;/);
		expect(actionSource).toMatch(/case 'AUTH_UNAVAILABLE':\s*return 503;/);
		expect(actionSource).toMatch(/case 'LOGIN_MISCONFIGURED':\s*return 503;/);
		expect(actionSource).toContain('rememberStudioDraft(cookies, studioDraft)');
		expect(actionSource).toContain('rememberStudioDraft(event.cookies, studioDraft)');
		expect(actionSource).toContain('studioDraft');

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
		expect(actionSource).toContain('nextQuotaSubmissionId');
		expect(quotaAt).toBeGreaterThan(-1);
		expect(briefAt).toBeGreaterThan(quotaAt);
		expect(providerAt).toBeGreaterThan(briefAt);
		expect(actionSource).toContain('if (quotaFailure)');
		expect(actionSource).toContain('if (!pinnedBrief.ok)');
		expect(actionSource).toContain('liveActionData(submittedRequest, pinnedBrief.failure)');
		expect(actionSource).toContain('.run(submittedRequest, pinnedBrief.pin)');
		expect(actionSource).not.toContain('InMemoryContestBriefStore');
		expect(actionSource).toMatch(/case 'QUOTA_STORE_UNAVAILABLE':\s*return 503;/);
		expect(actionSource).toMatch(/case 'BRIEF_STORE_UNAVAILABLE':\s*return 503;/);
	});
});
