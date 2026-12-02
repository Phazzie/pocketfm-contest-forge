// Created: 2026-12-02

export const liveModelChoices = [
	{ id: 'grok-4.7', provider: 'xai', label: 'Grok 4.7' },
	{ id: 'claude-sonnet-5-5', provider: 'anthropic', label: 'Claude Sonnet 5.5' }
] as const;

export type LiveModelChoice = (typeof liveModelChoices)[number];
export type LiveModelId = LiveModelChoice['id'];

export const defaultLiveModelId: LiveModelId = 'grok-4.7';

export function findLiveModelChoice(id: string): LiveModelChoice | undefined {
	return liveModelChoices.find((choice) => choice.id === id);
}
