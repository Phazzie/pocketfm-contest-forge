// Created: 2026-05-29 03:18

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	findLiveModelChoice,
	liveModelAliases,
	liveModelChoices
} from '../src/lib/core/domain/liveModelCatalog.ts';
import {
	assertLiveSmokeArtifacts,
	chosenSmokeModel,
	expectedSmokeModel,
	isMainModule,
	liveActionRequest,
	liveActionUrl,
	liveSmokeSummary
} from './live-ai-smoke.mjs';

describe('live AI smoke script', () => {
	it('builds the SvelteKit action URL from the deployed target', () => {
		expect(liveActionUrl('https://pocketfm-contest-forge.vercel.app').href).toBe(
			'https://pocketfm-contest-forge.vercel.app/?/runLiveStudio'
		);
	});

	it('posts with a same-origin Origin header for SvelteKit CSRF protection', () => {
		const request = liveActionRequest('https://pocketfm-contest-forge.vercel.app', 'demo-code');
		const body = request.init.body;

		expect(request.url.href).toBe('https://pocketfm-contest-forge.vercel.app/?/runLiveStudio');
		expect(request.init.method).toBe('POST');
		expect(request.init.headers).toMatchObject({
			'Content-Type': 'application/x-www-form-urlencoded',
			Origin: 'https://pocketfm-contest-forge.vercel.app',
			'x-sveltekit-action': 'true'
		});
		expect(body).toBeInstanceOf(URLSearchParams);
		expect(body.get('accessCode')).toBe('demo-code');
		expect(body.get('storyAiModel')).toBeNull();
	});

	it('sends the chosen model as storyAiModel', () => {
		const request = liveActionRequest('https://pocketfm-contest-forge.vercel.app', 'demo-code', {
			model: 'grok-4.7'
		});

		expect(request.init.body.get('storyAiModel')).toBe('grok-4.7');
	});

	it('rejects a blank chosen model before building the request body', () => {
		expect(() =>
			liveActionRequest('https://pocketfm-contest-forge.vercel.app', 'demo-code', { model: ' ' })
		).toThrow('Model must be a non-empty string.');
	});

	it('defaults the live smoke model to grok-4.7', () => {
		expect(chosenSmokeModel({})).toBe('grok-4.7');
		expect(chosenSmokeModel({ LIVE_AI_SMOKE_MODEL: ' grok-4.7 ' })).toBe('grok-4.7');
	});

	it('rejects a blank LIVE_AI_SMOKE_MODEL instead of guessing', () => {
		expect(() => chosenSmokeModel({ LIVE_AI_SMOKE_MODEL: ' ' })).toThrow(
			'LIVE_AI_SMOKE_MODEL must be a non-empty string.'
		);
	});

	it('requires the chosen model and records each module latency', () => {
		const artifacts = requiredArtifacts();
		const storyStudio = {
			data: {
				artifacts,
				generationMode: 'live-ai',
				qualitySummary: { accepted: 5, failed: 0, locked: 0 }
			}
		};

		expect(() =>
			assertLiveSmokeArtifacts({
				artifacts,
				model: 'grok-4.7'
			})
		).not.toThrow();
		expect(
			liveSmokeSummary({ targetUrl: 'https://example.test', storyStudio, model: 'grok-4.7' })
		).toMatchObject({
			model: 'grok-4.7',
			provider: 'xai',
			latencyMs: 1500,
			artifactLatencyMs: {
				'cold-open-lab': 100,
				'binge-debt-ledger': 200,
				'cliffhanger-futures': 300,
				'trope-mutation-lab': 400,
				'council-review': 500
			}
		});
	});

	it('resolves every catalog choice and alias the same way the server does', () => {
		for (const choice of liveModelChoices) {
			expect(expectedSmokeModel(choice.id)).toBe(choice.id);
			expect(findLiveModelChoice(choice.id)?.provider).toBe(choice.provider);
		}

		for (const alias of Object.keys(liveModelAliases)) {
			const choice = findLiveModelChoice(alias);

			expect(choice).toBeDefined();
			expect(expectedSmokeModel(alias)).toBe(choice?.id);
			expect(expectedSmokeModel(alias.toUpperCase())).toBe(choice?.id);
			expect(expectedSmokeModel(alias.replaceAll('-', '_'))).toBe(choice?.id);
			expect(expectedSmokeModel(alias.replaceAll('-', ' '))).toBe(choice?.id);
		}
	});

	it('requires the catalog provider when no smoke provider override is set', () => {
		const claudeReportedAsXai = requiredArtifacts('claude-sonnet-5-5', 'xai');
		const grokReportedAsAnthropic = requiredArtifacts('grok-4.7', 'anthropic');

		expect(() =>
			assertLiveSmokeArtifacts({ artifacts: claudeReportedAsXai, model: 'sonnet' })
		).toThrow('Expected anthropic provider for cold-open-lab');
		expect(() =>
			assertLiveSmokeArtifacts({ artifacts: grokReportedAsAnthropic, model: 'grok-4.7' })
		).toThrow('Expected xai provider for cold-open-lab');
	});

	it('accepts canonical provenance when the smoke model is an alias or a different case', () => {
		const sonnetArtifacts = requiredArtifacts('claude-sonnet-5-5', 'anthropic');
		const grokArtifacts = requiredArtifacts('grok-4.7', 'xai');

		expect(() =>
			assertLiveSmokeArtifacts({ artifacts: sonnetArtifacts, model: 'sonnet' })
		).not.toThrow();
		expect(() => assertLiveSmokeArtifacts({ artifacts: sonnetArtifacts, model: 'opus' })).toThrow(
			'Expected model claude-opus-5-5 for cold-open-lab'
		);
		expect(() =>
			assertLiveSmokeArtifacts({ artifacts: grokArtifacts, model: 'GROK-4.7' })
		).not.toThrow();
	});

	it('rejects an unsupported smoke model before comparing provenance text', () => {
		expect(() => expectedSmokeModel('xai')).toThrow('is not a supported live model');
	});

	it('rejects a live smoke artifact from a different model', () => {
		const artifacts = requiredArtifacts();
		artifacts[0] = {
			...artifacts[0],
			provenance: { ...artifacts[0].provenance, model: 'claude-sonnet-5-5', provider: 'anthropic' }
		};

		expect(() => assertLiveSmokeArtifacts({ artifacts, model: 'grok-4.7' })).toThrow(
			'Expected model grok-4.7 for cold-open-lab'
		);
	});

	it('rejects empty target URLs before building the action URL', () => {
		expect(() => liveActionUrl('')).toThrow('Target URL must be a non-empty string.');
	});

	it('rejects empty access codes before building the request body', () => {
		expect(() => liveActionRequest('https://pocketfm-contest-forge.vercel.app', ' ')).toThrow(
			'Access code must be a non-empty string.'
		);
	});

	it('detects direct script execution on runtimes without import.meta.main', () => {
		const scriptPath = path.resolve('scripts/live-ai-smoke.mjs');
		const meta = { url: pathToFileURL(scriptPath).href };

		expect(isMainModule(meta, ['node', 'scripts/live-ai-smoke.mjs'])).toBe(true);
	});

	it('uses import.meta.main when the runtime provides it', () => {
		const scriptPath = path.resolve('scripts/live-ai-smoke.mjs');
		const meta = { main: true, url: pathToFileURL(scriptPath).href };

		expect(isMainModule(meta, ['node'])).toBe(true);
	});

	it('returns false for malformed entrypoint metadata', () => {
		expect(isMainModule(null, null)).toBe(false);
		expect(isMainModule({ url: 'not-a-file-url' }, ['node', 'scripts/live-ai-smoke.mjs'])).toBe(
			false
		);
	});
});

function requiredArtifacts(model = 'grok-4.7', provider = 'xai') {
	const ids = [
		'cold-open-lab',
		'binge-debt-ledger',
		'cliffhanger-futures',
		'trope-mutation-lab',
		'council-review'
	];

	return ids.map((id, index) => ({
		id,
		status: 'accepted',
		provenance: {
			provider,
			model,
			promptVersion: 'test',
			latencyMs: (index + 1) * 100
		},
		result: id === 'cold-open-lab' ? { output: { variants: [{}, {}, {}], winnerId: 'winner' } } : {}
	}));
}
