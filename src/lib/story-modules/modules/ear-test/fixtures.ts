// Created: 2026-12-15

import type { EarTestInput, EarTestOutput } from './contract';

export const earTestSpokenLine =
	'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.';

export const earTestFixtureInput: EarTestInput = {
	protagonistName: 'Mara Vey',
	opening: earTestSpokenLine
};

export const earTestFixtureOutput: EarTestOutput = {
	quotedLine: earTestSpokenLine,
	reason:
		'The ear drops when the court names the debt and Mara Vey has no breath left to price the proof.',
	variants: [
		{
			id: 'breath-the-name',
			text: 'Mara Vey loses her public name in court, then stops before the lover prices the stolen crown debt.'
		}
	]
};

export const earTestQuestionOnly = 'What proof can force Mara to pay a debt everyone hears?';

export const paraphrasedEarTestOutput: EarTestOutput = {
	...earTestFixtureOutput,
	quotedLine:
		'Mara Vey loses her public name in court because her lover prices the stolen crown debt.'
};
