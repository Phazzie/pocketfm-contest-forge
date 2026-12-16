// Created: 2026-12-15

import type { ObsessionGraphInput, ObsessionGraphOutput } from './contract';

export const obsessionGraphFixtureInput: ObsessionGraphInput = {
	workingTitle: 'The Crown That Eats Names',
	protagonistName: 'Mara Vey',
	logline:
		'A disgraced royal poisoner discovers the kingdom crown rewrites memory, then uses it to rescue the lover who helped erase them.',
	emotionalPromise: 'Every victory makes desire more dangerous.',
	tabooLever: 'loving the person who benefited from your erasure',
	contestName: 'Medieval Fantasy Power Hook',
	contestLane: 'medieval-fantasy',
	mandatoryElements: ['cursed crown', 'court betrayal'],
	riskTolerance: 4
};

export const obsessionGraphFixtureOutput: ObsessionGraphOutput = {
	nodes: [
		{
			id: 'mara',
			name: 'Mara Vey',
			wants: 'to rescue the lover who benefited from her erasure',
			hides: 'the public name the court already stole',
			punishedFor: 'loving the witness who keeps that erasure'
		},
		{
			id: 'witness',
			name: 'the witness lover',
			wants: 'to keep Mara Vey erasure from becoming a public court price',
			hides: 'the desire that makes every victory more dangerous',
			punishedFor: 'pricing Mara trust as a stolen crown debt'
		}
	],
	variants: [
		{
			id: 'erasure-bargain',
			text: 'Mara Vey loses her public name in court because loving the witness prices her erasure debt.',
			desire: 'loving the person who benefited from her erasure',
			cost: 'the public name and the erasure debt'
		},
		{
			id: 'victory-bargain',
			text: 'Mara Vey wins the court and the victory makes her desire more dangerous to the lover.',
			desire: 'every victory makes desire more dangerous',
			cost: 'the lover and the public name'
		}
	],
	winnerId: 'erasure-bargain',
	winnerRationale: 'Mara Vey, the court, and the erasure debt are audible in one bargain.'
};

export const genericObsessionGraphOutput: ObsessionGraphOutput = {
	nodes: [
		{
			id: 'hero',
			name: 'Mara Vey',
			wants: 'the throne',
			hides: 'a stolen crown',
			punishedFor: 'a public court price'
		},
		{
			id: 'rival',
			name: 'the rival',
			wants: 'the crown',
			hides: 'a court witness',
			punishedFor: 'a public name'
		}
	],
	variants: [
		{
			id: 'throne-bargain',
			text: 'Mara Vey loses her public name in court because a witness prices the stolen crown debt.',
			desire: 'the throne',
			cost: 'a public name'
		}
	],
	winnerId: 'throne-bargain',
	winnerRationale: 'Mara Vey pays a public name price in court.'
};
