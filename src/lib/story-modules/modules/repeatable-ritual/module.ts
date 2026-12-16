// Created: 2026-12-15

import {
	repeatableRitualInputSchema,
	repeatableRitualOutputSchema,
	type RepeatableRitualInput,
	type RepeatableRitualOutput
} from './contract';
import { repeatableRitualFixtureOutput } from './fixtures';
import { REPEATABLE_RITUAL_PROMPT_VERSION } from './prompts';
import type { StoryModule } from '#lib/story-modules/types.js';
import { createFixtureProvenance, moduleCompletedEvent } from '#lib/story-modules/types.js';

export const repeatableRitualModule: StoryModule<RepeatableRitualInput, RepeatableRitualOutput> = {
	id: 'repeatable-ritual',
	version: '1.0.0',
	label: 'Repeatable Ritual',
	category: 'continuity',
	inputSchema: repeatableRitualInputSchema,
	outputSchema: repeatableRitualOutputSchema,
	requiredState: ['protagonist', 'contestBrief'],
	promptVersion: REPEATABLE_RITUAL_PROMPT_VERSION,
	qualityGates: ['audio-readability'],
	async run(context) {
		if (context.mode === 'live') {
			return {
				status: 'failed',
				summary: 'Repeatable Ritual requires a live AI provider before production generation.',
				issues: [
					{
						code: 'PROVIDER_UNAVAILABLE',
						message: 'No live AI adapter is wired for Repeatable Ritual.',
						severity: 'error'
					}
				],
				provenance: createFixtureProvenance(repeatableRitualModule, context),
				trackingEvents: [
					{
						type: 'quality-rejection',
						moduleId: 'repeatable-ritual',
						subjectId: 'repeatable-ritual',
						summary: 'Failed closed instead of substituting a deterministic repeatable ritual.'
					}
				]
			};
		}

		return {
			status: 'success',
			output: personalizeOutput(repeatableRitualFixtureOutput, context.input.protagonistName),
			summary:
				'Installed a repeatable ritual from the accepted cold open and the accepted endings.',
			issues: [],
			provenance: createFixtureProvenance(repeatableRitualModule, context),
			trackingEvents: [
				{
					type: 'promise-created',
					moduleId: 'repeatable-ritual',
					subjectId: 'crown-name-tap',
					summary: 'The ritual repeats the stolen name before the crown prices the erasure debt.'
				},
				moduleCompletedEvent(
					'repeatable-ritual',
					'Repeatable ritual fixture output accepted in demo mode.'
				)
			]
		};
	}
};

function personalizeOutput(
	output: RepeatableRitualOutput,
	protagonistName: string
): RepeatableRitualOutput {
	if (protagonistName === 'Mara Vey') return output;

	const replaceName = (value: string) => value.replaceAll('Mara Vey', protagonistName);

	return {
		...output,
		ritual: replaceName(output.ritual),
		forbiddenVariation: replaceName(output.forbiddenVariation),
		escalation: replaceName(output.escalation),
		variants: output.variants.map((variant) => ({
			...variant,
			text: replaceName(variant.text)
		}))
	};
}
