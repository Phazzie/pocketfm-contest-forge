// Created: 2026-12-12

import { createHash, timingSafeEqual } from 'node:crypto';

export function accessCodesMatch(configured: string, submitted: string): boolean {
	const configuredDigest = createHash('sha256').update(configured, 'utf8').digest();
	const submittedDigest = createHash('sha256').update(submitted, 'utf8').digest();

	return timingSafeEqual(configuredDigest, submittedDigest);
}
