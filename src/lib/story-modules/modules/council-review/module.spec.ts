// Created: 2026-05-26 14:50

import { describe, expect, it } from 'vitest';
import { ModuleRunner } from '#lib/application/moduleRunner.js';
import {
	councilRoleIds,
	type CouncilReviewInput
} from '#lib/story-modules/modules/council-review/contract.js';
import { councilReviewFixtureInput } from '#lib/story-modules/modules/council-review/fixtures.js';
import { councilReviewModule } from '#lib/story-modules/modules/council-review/module.js';
import {
	buildCouncilReviewProviderInput,
	buildCouncilReviewProviderMessages
} from '#lib/story-modules/modules/council-review/prompts.js';
import { createModuleFixtureContext } from '#lib/story-modules/testSupport.js';

describe('council-review module', () => {
	it('returns all six council roles in fixture mode', async () => {
		const result = await new ModuleRunner().run(
			councilReviewModule,
			createModuleFixtureContext(councilReviewFixtureInput)
		);

		expect(result.status).toBe('success');
		expect(result.output?.roles.map((role) => role.role)).toEqual(councilRoleIds);
		expect(result.output?.topRevisionMove).toContain('court witness');
		expect(result.provenance.moduleId).toBe('council-review');
	});

	it('keeps an accepted obsession desire and omits locked or failed optional tools', () => {
		const input: CouncilReviewInput = {
			...councilReviewFixtureInput,
			acceptedArtifacts: [
				...councilReviewFixtureInput.acceptedArtifacts,
				{
					artifactId: 'obsession-graph',
					label: 'Obsession graph',
					summary: 'Obsession Graph accepted live provider output.',
					evidence: ['loving the person who benefited from her erasure']
				}
			],
			rejectedArtifacts: [
				{
					artifactId: 'ear-test',
					label: 'Ear test',
					status: 'locked',
					summary: 'Ear test is locked because its mechanism is not selected.',
					issues: []
				},
				{
					artifactId: 'drop-off-simulator',
					label: 'Drop-off simulator',
					status: 'failed',
					summary: 'Drop-off Simulator did not produce accepted live output.',
					issues: [
						{
							artifactId: 'drop-off-simulator',
							code: 'PROVIDER_UNAVAILABLE',
							message: 'The drop-off provider failed.',
							severity: 'error'
						}
					]
				}
			],
			priorQualityIssues: [
				{
					artifactId: 'drop-off-simulator',
					code: 'PROVIDER_UNAVAILABLE',
					message: 'The drop-off provider failed.',
					severity: 'error'
				}
			]
		};
		const providerInput = JSON.stringify(buildCouncilReviewProviderInput(input));
		const promptText = buildCouncilReviewProviderMessages(input)
			.map((message) => message.content)
			.join('\n');

		expect(providerInput).toContain('obsession-graph');
		expect(providerInput).toContain('loving the person who benefited from her erasure');
		expect(providerInput).not.toContain('ear-test');
		expect(providerInput).not.toContain('drop-off-simulator');
		expect(providerInput).not.toContain('mechanism is not selected');
		expect(providerInput).not.toContain('did not produce accepted live output');
		expect(providerInput).not.toContain('The drop-off provider failed.');
		expect(promptText).toContain('did not produce prose');
		expect(promptText).not.toContain('ear-test');
		expect(promptText).not.toContain('The drop-off provider failed.');
		expect(councilReviewModule.qualityGates).toEqual([
			'role-evidence',
			'revision-move',
			'contest-fit'
		]);
	});

	it('keeps the ear test and the drop-off simulator out when the cold open is absent', () => {
		const earReason =
			'The ear drops when the court names the debt and Mara Vey has no breath left to price the proof.';
		const dropReason =
			'The listener leaves when the court names the debt and Mara has no next proof to pay.';
		const input: CouncilReviewInput = {
			...councilReviewFixtureInput,
			acceptedArtifacts: [
				...councilReviewFixtureInput.acceptedArtifacts.filter(
					(artifact) => artifact.artifactId !== 'cold-open-lab'
				),
				{
					artifactId: 'ear-test',
					label: 'Ear test',
					summary: 'Ear Test accepted live provider output.',
					evidence: [earReason]
				},
				{
					artifactId: 'drop-off-simulator',
					label: 'Drop-off simulator',
					summary: 'Drop-off Simulator accepted live provider output.',
					evidence: [dropReason]
				}
			]
		};
		const providerInput = JSON.stringify(buildCouncilReviewProviderInput(input));

		expect(providerInput).not.toContain('ear-test');
		expect(providerInput).not.toContain('drop-off-simulator');
		expect(providerInput).not.toContain(earReason);
		expect(providerInput).not.toContain(dropReason);
		expect(providerInput).toContain('binge-debt-ledger');
	});
});
