// Created: 2026-12-12

import { describe, expect, it } from 'vitest';
import { identityMessages } from '#lib/core/contracts/identityContract.js';
import type { AuthGateway } from './authGateway.js';
import { createRequestIdentity } from './supabaseIdentity';

const userId = '11111111-1111-4111-8111-111111111111';
const configured = {
	supabaseUrl: 'https://example.supabase.co',
	supabaseAnonKey: 'test-anon-key'
};

describe('request identity', () => {
	it('stays unconfigured and does not call auth when Supabase values are missing', async () => {
		const gateway = unreachableGateway();
		const identity = createRequestIdentity({ gateway });

		await expect(identity.currentIdentity()).resolves.toEqual({ status: 'unconfigured' });
		await expect(
			identity.signIn({ email: 'writer@example.com', password: 'long-enough' })
		).resolves.toEqual({
			success: false,
			error: {
				code: 'LOGIN_NOT_CONFIGURED',
				message: identityMessages.loginNotConfigured
			}
		});
		expect(gateway.calls).toEqual([]);
	});

	it('fails closed when only one Supabase value is set', async () => {
		const gateway = unreachableGateway();
		const identity = createRequestIdentity({
			supabaseUrl: 'https://example.supabase.co',
			gateway
		});

		await expect(identity.currentIdentity()).resolves.toEqual({ status: 'misconfigured' });
		await expect(
			identity.signIn({ email: 'writer@example.com', password: 'long-enough' })
		).resolves.toMatchObject({
			success: false,
			error: { code: 'LOGIN_MISCONFIGURED' }
		});
		expect(gateway.calls).toEqual([]);
	});

	it('returns the signed-in user id from the auth gateway', async () => {
		const gateway = unreachableGateway();
		gateway.readUser = () => {
			gateway.calls.push('readUser');
			return Promise.resolve({ status: 'user', userId, email: 'writer@example.com' });
		};
		const identity = createRequestIdentity({ ...configured, gateway });

		await expect(identity.currentIdentity()).resolves.toEqual({
			status: 'signed-in',
			userId,
			email: 'writer@example.com'
		});
		await expect(identity.currentIdentity()).resolves.toMatchObject({ userId });
		expect(gateway.calls).toEqual(['readUser']);
	});

	it('does not treat a non-user id as signed in', async () => {
		const gateway = unreachableGateway();
		gateway.readUser = () => Promise.resolve({ status: 'user', userId: '203.0.113.8' });
		const identity = createRequestIdentity({ ...configured, gateway });

		await expect(identity.currentIdentity()).resolves.toEqual({ status: 'unavailable' });
	});

	it('reports auth unavailable when the gateway throws', async () => {
		const gateway = unreachableGateway();
		gateway.readUser = () => Promise.reject(new Error('network down'));
		const identity = createRequestIdentity({ ...configured, gateway });

		await expect(identity.currentIdentity()).resolves.toEqual({ status: 'unavailable' });
	});

	it('rejects a short password before calling auth', async () => {
		const gateway = unreachableGateway();
		const identity = createRequestIdentity({ ...configured, gateway });
		const result = await identity.signIn({ email: 'writer@example.com', password: 'short' });

		expect(result.success).toBe(false);
		if (!result.success) expect(result.error.code).toBe('INVALID_INPUT');
		expect(gateway.calls).toEqual([]);
		expect(JSON.stringify(result)).not.toContain('short');
	});

	it('signs in with the normalized email and returns that user id', async () => {
		const gateway = unreachableGateway();
		gateway.signIn = (credentials) => {
			gateway.calls.push(`signIn:${credentials.email}`);
			return Promise.resolve({ status: 'user', userId, email: credentials.email });
		};
		const identity = createRequestIdentity({ ...configured, gateway });
		const result = await identity.signIn({
			email: ' Writer@Example.com ',
			password: 'long-enough'
		});

		expect(gateway.calls).toEqual(['signIn:writer@example.com']);
		expect(result).toEqual({
			success: true,
			identity: { status: 'signed-in', userId, email: 'writer@example.com' }
		});
		expect(JSON.stringify(result)).not.toContain('long-enough');
		await expect(identity.currentIdentity()).resolves.toMatchObject({ userId });
		expect(gateway.calls).toEqual(['signIn:writer@example.com']);
	});

	it('keeps a confirmation-required account signed out', async () => {
		const gateway = unreachableGateway();
		gateway.signUp = () => Promise.resolve({ status: 'confirmation-required' });
		const identity = createRequestIdentity({ ...configured, gateway });

		await expect(
			identity.signUp({ email: 'writer@example.com', password: 'long-enough' })
		).resolves.toMatchObject({
			success: false,
			error: { code: 'CONFIRMATION_REQUIRED', message: identityMessages.confirmationRequired }
		});
	});

	it('signs out through the gateway and remembers the signed-out session', async () => {
		const gateway = unreachableGateway();
		gateway.signOut = () => {
			gateway.calls.push('signOut');
			return Promise.resolve({ status: 'signed-out' });
		};
		const identity = createRequestIdentity({ ...configured, gateway });

		await expect(identity.signOut()).resolves.toEqual({
			success: true,
			identity: { status: 'signed-out' }
		});
		await expect(identity.currentIdentity()).resolves.toEqual({ status: 'signed-out' });
		expect(gateway.calls).toEqual(['signOut']);
	});
});

function unreachableGateway(): AuthGateway & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		readUser() {
			calls.push('readUser');
			return Promise.reject(new Error('readUser should not be called'));
		},
		signIn() {
			calls.push('signIn');
			return Promise.reject(new Error('signIn should not be called'));
		},
		signUp() {
			calls.push('signUp');
			return Promise.reject(new Error('signUp should not be called'));
		},
		signOut() {
			calls.push('signOut');
			return Promise.reject(new Error('signOut should not be called'));
		}
	};
}
