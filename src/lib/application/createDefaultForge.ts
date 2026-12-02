// Created: 2026-05-26 01:22

import { DeterministicStoryIntelligence } from '#lib/adapters/ai/deterministicStoryIntelligence.js';
import { InMemoryContestResearchRepository } from '#lib/adapters/research/inMemoryContestResearchRepository.js';
import { ForgeContestStory } from '#lib/application/forgeContestStory.js';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';
import { defaultStoryModuleRegistry } from '#lib/story-modules/registry.js';

export function createDefaultForge(): ForgeContestStory {
	return new ForgeContestStory(
		new InMemoryContestResearchRepository(),
		new DeterministicStoryIntelligence(),
		defaultStoryModuleRegistry
	);
}

export { defaultForgeRequest };
