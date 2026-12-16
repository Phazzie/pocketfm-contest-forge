// Created: 2026-12-15

import type { DropOffSimulatorInput, DropOffSimulatorOutput } from './contract';

export const dropOffSimulatorFixtureInput: DropOffSimulatorInput = {
	protagonistName: 'Mara Vey',
	opening:
		'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.'
};

export const minuteThreeOpening =
	'At minute three, Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.';

export const dropOffSimulatorFixtureOutput: DropOffSimulatorOutput = {
	minute: 'the first minute',
	precedingSentence:
		'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.',
	reason: 'The listener leaves when the court names the debt and Mara has no next proof to pay.',
	variants: [
		{
			id: 'rewrite-first-minute',
			text: 'Mara Vey loses her public name in court, and the lover hides the proof that prices the stolen crown debt.'
		}
	]
};

export const minuteThreeDropOffOutput: DropOffSimulatorOutput = {
	...dropOffSimulatorFixtureOutput,
	minute: 'minute three'
};

export const wrongMinuteDropOffOutput: DropOffSimulatorOutput = {
	...dropOffSimulatorFixtureOutput,
	minute: 'minute nine'
};
