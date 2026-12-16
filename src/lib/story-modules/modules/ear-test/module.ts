// Created: 2026-12-15

import {
	earTestInputSchema,
	earTestOutputSchema,
	type EarTestInput,
	type EarTestOutput
} from './contract';
import { earTestFixtureOutput } from './fixtures';
import { EAR_TEST_PROMPT_VERSION } from './prompts';
import type { StoryModule } from '#lib/story-modules/types.js';
import { createFixtureProvenance, moduleCompletedEvent } from '#lib/story-modules/types.js';

export const earTestModule: StoryModule<EarTestInput, EarTestOutput> = {
	id: 'ear-test',
	version: '1.0.0',
	label: 'Ear Test',
	category: 'voice',
	inputSchema: earTestInputSchema,
	outputSchema: earTestOutputSchema,
	requiredState: ['protagonist', 'contestBrief'],
	promptVersion: EAR_TEST_PROMPT_VERSION,
	qualityGates: ['audio-readability'],
	async run(context) {
		if (context.mode === 'live') {
			return {
				status: 'failed',
				summary: 'Ear Test requires a live AI provider before production generation.',
				issues: [
					{
						code: 'PROVIDER_UNAVAILABLE',
						message: 'No live AI adapter is wired for Ear Test.',
						severity: 'error'
					}
				],
				provenance: createFixtureProvenance(earTestModule, context),
				trackingEvents: [
					{
						type: 'quality-rejection',
						moduleId: 'ear-test',
						subjectId: 'ear-test',
						summary: 'Failed closed instead of substituting a deterministic ear test.'
					}
				]
			};
		}

		return {
			status: 'success',
			output: personalizeOutput(earTestFixtureOutput, context.input.protagonistName),
			summary: 'Quoted a spoken line from the accepted cold open and rewrote it for one breath.',
			issues: [],
			provenance: createFixtureProvenance(earTestModule, context),
			trackingEvents: [
				{
					type: 'promise-created',
					moduleId: 'ear-test',
					subjectId: 'breath-the-name',
					summary: 'The spoken line keeps the court name and the stolen crown debt.'
				},
				moduleCompletedEvent('ear-test', 'Ear test fixture output accepted in demo mode.')
			]
		};
	}
};

function personalizeOutput(output: EarTestOutput, protagonistName: string): EarTestOutput {
	if (protagonistName === 'Mara Vey') return output;

	const replaceName = (value: string) => value.replaceAll('Mara Vey', protagonistName);

	return {
		...output,
		quotedLine: replaceName(output.quotedLine),
		reason: replaceName(output.reason),
		variants: output.variants.map((variant) => ({
			...variant,
			text: replaceName(variant.text)
		}))
	};
}
