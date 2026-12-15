// Created: 2026-12-13

import type { ContestBrief, ContestGenre } from '#lib/core/contracts/contestForgeContract.js';
import type {
	ContestBriefPin,
	ContestBriefPinRequest,
	ContestBriefStoreResult
} from '#lib/core/contracts/contestBriefStoreContract.js';
import type { ContestBriefStorePort } from '#lib/core/ports/contestBriefStorePort.js';
import { contestBriefs } from '#lib/core/domain/contestResearch.js';

export class InMemoryContestBriefStore implements ContestBriefStorePort {
	private readonly current = new Map<ContestGenre, ContestBrief>();
	private readonly pins = new Map<string, ContestBriefPin>();

	constructor(briefs: ContestBrief[] = contestBriefs) {
		for (const brief of briefs) {
			this.current.set(brief.id, brief);
		}
	}

	async pinCurrent(request: ContestBriefPinRequest): Promise<ContestBriefStoreResult> {
		const requestId = request.requestId.trim();
		if (!requestId) return { status: 'unavailable', reason: 'store-unreachable' };

		const existing = this.pins.get(requestId);
		if (existing) {
			if (existing.lane !== request.lane) {
				return { status: 'unavailable', reason: 'store-unreachable' };
			}
			return { status: 'pinned', pin: existing };
		}

		const brief = this.current.get(request.lane);
		if (!brief) return { status: 'missing' };

		const pin: ContestBriefPin = {
			requestId,
			lane: request.lane,
			versionId: brief.versionId,
			brief
		};
		this.pins.set(requestId, pin);
		return { status: 'pinned', pin };
	}

	async readPin(requestId: string): Promise<ContestBriefStoreResult> {
		const pin = this.pins.get(requestId.trim());
		return pin ? { status: 'pinned', pin } : { status: 'missing' };
	}
}
