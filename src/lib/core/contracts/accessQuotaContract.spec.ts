// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { defaultLiveRunQuota } from './accessQuotaContract';

describe('access quota contract', () => {
	it('caps a live run at three charges per hour', () => {
		expect(defaultLiveRunQuota).toEqual({
			maxRequests: 3,
			windowMs: 3_600_000
		});
	});
});
