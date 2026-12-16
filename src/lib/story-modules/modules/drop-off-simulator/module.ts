// Created: 2026-12-15

import {
	dropOffSimulatorInputSchema,
	dropOffSimulatorOutputSchema,
	type DropOffSimulatorInput,
	type DropOffSimulatorOutput
} from './contract';
import { dropOffSimulatorFixtureOutput } from './fixtures';
import { DROP_OFF_SIMULATOR_PROMPT_VERSION } from './prompts';
import type { StoryModule } from '#lib/story-modules/types.js';
import { createFixtureProvenance, moduleCompletedEvent } from '#lib/story-modules/types.js';

export const dropOffSimulatorModule: StoryModule<DropOffSimulatorInput, DropOffSimulatorOutput> = {
	id: 'drop-off-simulator',
	version: '1.0.0',
	label: 'Drop-off Simulator',
	category: 'retention',
	inputSchema: dropOffSimulatorInputSchema,
	outputSchema: dropOffSimulatorOutputSchema,
	requiredState: ['protagonist', 'contestBrief'],
	promptVersion: DROP_OFF_SIMULATOR_PROMPT_VERSION,
	qualityGates: ['opening-minute'],
	async run(context) {
		if (context.mode === 'live') {
			return {
				status: 'failed',
				summary: 'Drop-off Simulator requires a live AI provider before production generation.',
				issues: [
					{
						code: 'PROVIDER_UNAVAILABLE',
						message: 'No live AI adapter is wired for Drop-off Simulator.',
						severity: 'error'
					}
				],
				provenance: createFixtureProvenance(dropOffSimulatorModule, context),
				trackingEvents: [
					{
						type: 'quality-rejection',
						moduleId: 'drop-off-simulator',
						subjectId: 'drop-off-simulator',
						summary: 'Failed closed instead of substituting a deterministic drop-off.'
					}
				]
			};
		}

		return {
			status: 'success',
			output: personalizeOutput(dropOffSimulatorFixtureOutput, context.input.protagonistName),
			summary: 'Named the first minute of the accepted cold open and rewrote the drop.',
			issues: [],
			provenance: createFixtureProvenance(dropOffSimulatorModule, context),
			trackingEvents: [
				{
					type: 'promise-created',
					moduleId: 'drop-off-simulator',
					subjectId: 'rewrite-first-minute',
					summary: 'The first minute keeps the court name and the stolen crown debt.'
				},
				moduleCompletedEvent(
					'drop-off-simulator',
					'Drop-off simulator fixture output accepted in demo mode.'
				)
			]
		};
	}
};

function personalizeOutput(
	output: DropOffSimulatorOutput,
	protagonistName: string
): DropOffSimulatorOutput {
	if (protagonistName === 'Mara Vey') return output;

	const replaceName = (value: string) => value.replaceAll('Mara Vey', protagonistName);

	return {
		...output,
		precedingSentence: replaceName(output.precedingSentence),
		reason: replaceName(output.reason),
		variants: output.variants.map((variant) => ({
			...variant,
			text: replaceName(variant.text)
		}))
	};
}
