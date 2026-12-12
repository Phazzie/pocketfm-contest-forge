// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { identityMessages } from '#lib/core/contracts/identityContract.js';
import { resolveLiveRunAccess } from './resolveLiveRunAccess';

const userId = '11111111-1111-4111-8111-111111111111';
const clientAddress = '203.0.113.8';

describe('resolve live run access', () => {
	it('keeps the access-code path and uses the client address as the quota key', () => {
		const calls: string[] = [];
		const decision = resolveLiveRunAccess({
			identity: { status: 'unconfigured' },
			clientAddress: ` ${clientAddress} `,
			deniedAttemptKey: clientAddress,
			verifyAccessCode(clientKey) {
				calls.push(clientKey);
				return undefined;
			}
		});

		expect(calls).toEqual([clientAddress]);
		expect(decision).toEqual({ ok: true, quotaKey: clientAddress });
	});

	it('does not use the denied-attempt key as the quota key when the address is missing', () => {
		const decision = resolveLiveRunAccess({
			identity: { status: 'unconfigured' },
			clientAddress: '  ',
			deniedAttemptKey: 'unaddressed-once',
			verifyAccessCode(clientKey) {
				expect(clientKey).toBe('unaddressed-once');
				return undefined;
			}
		});

		expect(decision).toEqual({ ok: true, quotaKey: undefined });
	});

	it('returns the access-code failure and does not invent a quota key', () => {
		const decision = resolveLiveRunAccess({
			identity: { status: 'unconfigured' },
			clientAddress,
			deniedAttemptKey: clientAddress,
			verifyAccessCode() {
				return {
					success: false,
					error: {
						code: 'ACCESS_DENIED',
						message: 'Enter the live AI access code to run Story Studio.'
					}
				};
			}
		});

		expect(decision.ok).toBe(false);
		if (!decision.ok) {
			expect(decision.failure.error.code).toBe('ACCESS_DENIED');
			expect('quotaKey' in decision).toBe(false);
		}
	});

	it('charges the signed-in user id and does not consult the access code or the address', () => {
		const decision = resolveLiveRunAccess({
			identity: { status: 'signed-in', userId, email: 'writer@example.com' },
			clientAddress,
			deniedAttemptKey: clientAddress,
			verifyAccessCode() {
				throw new Error('access code must not be checked for a signed-in writer');
			}
		});

		expect(decision).toEqual({ ok: true, quotaKey: userId });
		if (decision.ok) {
			expect(decision.quotaKey).not.toBe(clientAddress);
			expect(decision.quotaKey).not.toBe('writer@example.com');
		}
	});

	it('requires a user id when login is configured and does not fall back to the address', () => {
		for (const identity of [
			{ status: 'signed-out' as const },
			{ status: 'misconfigured' as const },
			{ status: 'unavailable' as const }
		]) {
			const decision = resolveLiveRunAccess({
				identity,
				clientAddress,
				deniedAttemptKey: clientAddress,
				verifyAccessCode() {
					throw new Error('access code must not bypass a configured login');
				}
			});

			expect(decision.ok).toBe(false);
			if (!decision.ok) {
				expect(JSON.stringify(decision)).not.toContain(clientAddress);
				expect('quotaKey' in decision).toBe(false);
			}
		}
	});

	it('names sign-in, a half configuration, and an auth outage separately', () => {
		const signedOut = resolveLiveRunAccess({
			identity: { status: 'signed-out' },
			clientAddress,
			deniedAttemptKey: clientAddress,
			verifyAccessCode: () => undefined
		});
		const misconfigured = resolveLiveRunAccess({
			identity: { status: 'misconfigured' },
			clientAddress: undefined,
			deniedAttemptKey: 'unaddressed-once',
			verifyAccessCode: () => undefined
		});
		const unavailable = resolveLiveRunAccess({
			identity: { status: 'unavailable' },
			clientAddress,
			deniedAttemptKey: clientAddress,
			verifyAccessCode: () => undefined
		});

		expect(signedOut).toEqual({
			ok: false,
			failure: {
				success: false,
				error: { code: 'SIGN_IN_REQUIRED', message: identityMessages.signInRequired }
			}
		});
		expect(misconfigured).toEqual({
			ok: false,
			failure: {
				success: false,
				error: {
					code: 'LOGIN_MISCONFIGURED',
					message: identityMessages.loginMisconfigured
				}
			}
		});
		expect(unavailable).toEqual({
			ok: false,
			failure: {
				success: false,
				error: { code: 'AUTH_UNAVAILABLE', message: identityMessages.authUnavailable }
			}
		});
	});

	it('does not accept an address stored in the signed-in user id field', () => {
		const decision = resolveLiveRunAccess({
			identity: { status: 'signed-in', userId: clientAddress },
			clientAddress,
			deniedAttemptKey: clientAddress,
			verifyAccessCode() {
				throw new Error('a bad user id must not fall through to the access code');
			}
		});

		expect(decision).toEqual({
			ok: false,
			failure: {
				success: false,
				error: { code: 'AUTH_UNAVAILABLE', message: identityMessages.authUnavailable }
			}
		});
	});
});
