// Created: 2026-12-02

export const liveModelChoices = [
	{ id: 'grok-4.7', provider: 'xai', label: 'Grok 4.7' },
	{ id: 'claude-sonnet-5-5', provider: 'anthropic', label: 'Claude Sonnet 5.5' },
	{ id: 'claude-opus-5-5', provider: 'anthropic', label: 'Claude Opus 5.5' }
] as const;

export type LiveModelChoice = (typeof liveModelChoices)[number];
export type LiveModelId = LiveModelChoice['id'];

export const defaultLiveModelId: LiveModelId = 'grok-4.7';

export const liveModelAliases: Record<string, LiveModelId> = {
	sonnet: 'claude-sonnet-5-5',
	'claude-sonnet': 'claude-sonnet-5-5',
	opus: 'claude-opus-5-5',
	'claude-opus': 'claude-opus-5-5'
};

export function findLiveModelChoice(id: string): LiveModelChoice | undefined {
	const token = liveModelToken(id);
	const canonicalId = liveModelAliases[token] ?? token;
	return liveModelChoices.find((choice) => choice.id === canonicalId);
}

function liveModelToken(id: string): string {
	return id
		.trim()
		.toLowerCase()
		.replace(/[\s_]+/g, '-');
}
