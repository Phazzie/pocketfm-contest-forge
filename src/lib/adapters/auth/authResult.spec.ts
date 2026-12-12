// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { interpretAuthWrite, interpretSignOut, interpretUserRead } from './authResult';

const userId = '11111111-1111-4111-8111-111111111111';

describe('supabase auth result mapping', () => {
	it('reads a user id from a validated auth user', () => {
		expect(
			interpretUserRead({
				userId,
				email: 'writer@example.com',
				errorMessage: null,
				errorCode: null
			})
		).toEqual({
			status: 'user',
			userId,
			email: 'writer@example.com'
		});
	});

	it('treats a missing session as signed out and any other read error as unavailable', () => {
		expect(interpretUserRead({ errorCode: null, errorMessage: 'Auth session missing!' })).toEqual({
			status: 'signed-out'
		});
		expect(interpretUserRead({ userId: null, errorMessage: null })).toEqual({
			status: 'signed-out'
		});
		expect(
			interpretUserRead({ errorCode: 'unexpected_failure', errorMessage: 'auth down' })
		).toEqual({ status: 'unavailable' });
	});

	it('maps password sign-in outcomes without using an address as the user', () => {
		expect(
			interpretAuthWrite({
				userId,
				email: 'writer@example.com',
				hasSession: true,
				errorMessage: null
			})
		).toEqual({ status: 'user', userId, email: 'writer@example.com' });
		expect(
			interpretAuthWrite({
				hasSession: false,
				errorCode: 'invalid_credentials',
				errorMessage: 'Invalid login credentials'
			})
		).toEqual({ status: 'invalid-credentials' });
		expect(
			interpretAuthWrite({
				userId,
				hasSession: false,
				errorMessage: null
			})
		).toEqual({ status: 'confirmation-required' });
		expect(
			interpretAuthWrite({
				hasSession: false,
				errorCode: 'user_already_exists',
				errorMessage: 'User already registered'
			})
		).toEqual({ status: 'account-exists' });
		expect(interpretAuthWrite({ hasSession: false, errorMessage: 'fetch failed' })).toEqual({
			status: 'unavailable'
		});
	});

	it('keeps a failed sign-out from looking signed out', () => {
		expect(interpretSignOut(null)).toEqual({ status: 'signed-out' });
		expect(interpretSignOut('network down')).toEqual({ status: 'unavailable' });
	});
});
