// Created: 2026-12-15

import type {
	RepeatableRitualGraph,
	RepeatableRitualInput,
	RepeatableRitualOutput
} from './contract';

export const repeatableRitualOpening =
	'Mara Vey loses her public name in court because her lover brings proof of the stolen crown debt.';

export const repeatableRitualEndings =
	'The antagonist speaks Mara Vey old name, and the stolen crown answers him like a bride.';

export const repeatableRitualGraph: RepeatableRitualGraph = {
	desire: 'loving the person who benefited from her erasure',
	cost: 'the public name and the erasure debt',
	nodes: [
		{
			name: 'Mara Vey',
			wants: 'to rescue the lover who benefited from her erasure',
			punishedFor: 'loving the witness who keeps that erasure'
		}
	]
};

export const repeatableRitualFixtureInput: RepeatableRitualInput = {
	protagonistName: 'Mara Vey',
	opening: repeatableRitualOpening,
	endings: repeatableRitualEndings,
	graph: repeatableRitualGraph
};

export const repeatableRitualInputWithoutGraph: RepeatableRitualInput = {
	protagonistName: 'Mara Vey',
	opening: repeatableRitualOpening,
	endings: repeatableRitualEndings
};

export const repeatableRitualFixtureOutput: RepeatableRitualOutput = {
	ritual:
		'Mara Vey kneels in court and repeats the stolen name before the crown prices her erasure debt.',
	forbiddenVariation:
		'Mara Vey must not say the lover name in court until the erasure debt has a public price.',
	escalation:
		'Each court hearing makes Mara Vey pay the stolen name before the lover answers the crown.',
	variants: [
		{
			id: 'crown-name-tap',
			text: 'Mara Vey taps the crown once in court, then the crowd repeats her stolen name.'
		}
	]
};

export const repeatableRitualOutputWithoutGraph: RepeatableRitualOutput = {
	ritual:
		'Mara Vey kneels in court and repeats the stolen name before the crown prices her public debt.',
	forbiddenVariation:
		'Mara Vey must not say the lover name in court until the stolen crown debt has a public price.',
	escalation:
		'Each court hearing makes Mara Vey pay the stolen name before the lover answers the crown.',
	variants: [
		{
			id: 'crown-name-tap',
			text: 'Mara Vey taps the crown once in court, then the crowd repeats her stolen name.'
		}
	]
};

export const graphIgnoringRitualOutput: RepeatableRitualOutput = {
	ritual: 'Mara Vey rings a bronze bell in the hall before the witness counts her shame.',
	forbiddenVariation:
		'Mara Vey must not ring that bell in the hall until the witness has paid the shame.',
	escalation:
		'Each hall hearing makes Mara Vey ring the bell before the witness counts a new shame.',
	variants: [
		{
			id: 'hall-bell',
			text: 'Mara Vey rings the bell once in the hall, then the witness counts her shame.'
		}
	]
};
