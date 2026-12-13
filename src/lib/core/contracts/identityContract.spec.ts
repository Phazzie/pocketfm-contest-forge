// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import {
	authActionHttpStatus,
	identityMessages,
	parseIdentityUserId,
	signedInIdentity,
	validateSignInCredentials
} from './identityContract';

const userId = '11111111-1111-4111-8111-111111111111';

describe('identity contract', () => {
	it('accepts a signed-in user id and keeps it as the only identity key', () => {
		expect(parseIdentityUserId(`  ${userId.toUpperCase()}  `)).toBe(userId);
		expect(signedInIdentity(userId, ' Writer@Example.com ')).toEqual({
			status: 'signed-in',
			userId,
			email: 'writer@example.com'
		});
	});

	it('rejects an address, an email, and a blank value as a user id', () => {
		expect(parseIdentityUserId('203.0.113.8')).toBeUndefined();
		expect(parseIdentityUserId('writer@example.com')).toBeUndefined();
		expect(parseIdentityUserId('   ')).toBeUndefined();
		expect(signedInIdentity('203.0.113.8', 'writer@example.com')).toEqual({
			status: 'unavailable'
		});
	});

	it('omits a display email that is not an email and still keeps the user id', () => {
		expect(signedInIdentity(userId, 'not an email')).toEqual({
			status: 'signed-in',
			userId
		});
	});

	it('requires an email and an 8 to 200 character password before a sign-in call', () => {
		expect(
			validateSignInCredentials({ email: 'writer@example.com', password: 'long-enough' })
		).toEqual({
			ok: true,
			credentials: { email: 'writer@example.com', password: 'long-enough' }
		});

		const invalid = validateSignInCredentials({ email: 'writer', password: 'short' });
		expect(invalid.ok).toBe(false);
		if (!invalid.ok) {
			expect(invalid.issues.map((issue) => issue.field)).toEqual(['email', 'password']);
			expect(invalid.issues[0]?.message).toBe(identityMessages.emailInvalid);
			expect(invalid.issues[1]?.message).toBe(identityMessages.passwordInvalid);
		}
	});

	it('keeps password spaces instead of trimming them away', () => {
		expect(
			validateSignInCredentials({
				email: 'writer@example.com',
				password: '  secret-word  '
			})
		).toEqual({
			ok: true,
			credentials: {
				email: 'writer@example.com',
				password: '  secret-word  '
			}
		});
	});

	it('maps auth failures to statuses that do not start a live run', () => {
		expect(authActionHttpStatus('INVALID_CREDENTIALS')).toBe(401);
		expect(authActionHttpStatus('CONFIRMATION_REQUIRED')).toBe(400);
		expect(authActionHttpStatus('ACCOUNT_EXISTS')).toBe(409);
		expect(authActionHttpStatus('LOGIN_NOT_CONFIGURED')).toBe(503);
		expect(authActionHttpStatus('LOGIN_MISCONFIGURED')).toBe(503);
		expect(authActionHttpStatus('AUTH_UNAVAILABLE')).toBe(503);
	});
});
