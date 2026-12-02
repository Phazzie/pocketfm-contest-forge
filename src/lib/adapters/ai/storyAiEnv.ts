// Created: 2026-12-02

const storyAiProviderNames = new Set([
	'xai',
	'anthropic',
	'openai',
	'google',
	'fixture',
	'demo-deterministic',
	'none'
]);

export function normalizeStoryAiToken(value: string | undefined): string | undefined {
	const normalized = value?.trim().toLowerCase();
	return normalized && normalized.length > 0 ? normalized : undefined;
}

export function isStoryAiProviderName(value: string): boolean {
	return storyAiProviderNames.has(value);
}
