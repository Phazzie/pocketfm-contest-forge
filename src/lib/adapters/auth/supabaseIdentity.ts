// Created: 2026-12-12

import {
	identityMessages,
	signedInIdentity,
	validateSignInCredentials,
	type AuthActionResult,
	type IdentitySession,
	type SignInCredentials
} from '#lib/core/contracts/identityContract.js';
import type { IdentityPort } from '#lib/core/ports/identityPort.js';
import {
	classifyLoginConfiguration,
	configuredLoginCredentials
} from '#lib/core/domain/loginConfiguration.js';
import { createSupabaseAuthGateway } from './supabaseAuthGateway.js';
import type { AuthCookieStore, AuthGateway, AuthRead, AuthWrite } from './authGateway.js';

export function createRequestIdentity(input: {
	supabaseUrl?: string | undefined;
	supabaseAnonKey?: string | undefined;
	cookies?: AuthCookieStore;
	gateway?: AuthGateway;
}): IdentityPort {
	const configuration = classifyLoginConfiguration(input);
	const credentials = configuredLoginCredentials(input);
	let cached: Promise<IdentitySession> | undefined;

	function loadGateway(): AuthGateway {
		if (input.gateway) return input.gateway;
		if (!credentials || !input.cookies) {
			throw new Error('Supabase auth gateway is not configured.');
		}

		return createSupabaseAuthGateway({
			supabaseUrl: credentials.supabaseUrl,
			supabaseAnonKey: credentials.supabaseAnonKey,
			cookies: input.cookies
		});
	}

	async function currentIdentity(): Promise<IdentitySession> {
		cached ??= readCurrent();
		return cached;
	}

	async function readCurrent(): Promise<IdentitySession> {
		if (configuration === 'unconfigured') return { status: 'unconfigured' };
		if (configuration === 'misconfigured') return { status: 'misconfigured' };

		try {
			return mapRead(await loadGateway().readUser());
		} catch {
			return { status: 'unavailable' };
		}
	}

	return {
		currentIdentity,
		async signIn(credentialsInput) {
			const result = await writeIdentity(credentialsInput, (gateway, credentials) =>
				gateway.signIn(credentials)
			);
			if (result.success && result.identity.status === 'signed-in') {
				cached = Promise.resolve(result.identity);
			}
			return result;
		},
		async signUp(credentialsInput) {
			const result = await writeIdentity(credentialsInput, (gateway, credentials) =>
				gateway.signUp(credentials)
			);
			if (result.success && result.identity.status === 'signed-in') {
				cached = Promise.resolve(result.identity);
			}
			return result;
		},
		async signOut() {
			if (configuration === 'unconfigured') {
				return actionFailure('LOGIN_NOT_CONFIGURED', identityMessages.loginNotConfigured);
			}
			if (configuration === 'misconfigured') {
				return actionFailure('LOGIN_MISCONFIGURED', identityMessages.loginMisconfigured);
			}

			try {
				const result = mapWrite(await loadGateway().signOut());
				if (result.success) cached = Promise.resolve(result.identity);
				return result;
			} catch {
				return actionFailure('AUTH_UNAVAILABLE', identityMessages.authActionUnavailable);
			}
		}
	};

	async function writeIdentity(
		credentialsInput: SignInCredentials,
		write: (gateway: AuthGateway, credentials: SignInCredentials) => Promise<AuthWrite>
	): Promise<AuthActionResult> {
		const validated = validateSignInCredentials(credentialsInput);
		if (!validated.ok) {
			return {
				success: false,
				error: {
					code: 'INVALID_INPUT',
					message: identityMessages.invalidInput,
					issues: validated.issues
				}
			};
		}

		if (configuration === 'unconfigured') {
			return actionFailure('LOGIN_NOT_CONFIGURED', identityMessages.loginNotConfigured);
		}
		if (configuration === 'misconfigured') {
			return actionFailure('LOGIN_MISCONFIGURED', identityMessages.loginMisconfigured);
		}

		try {
			return mapWrite(await write(loadGateway(), validated.credentials));
		} catch {
			return actionFailure('AUTH_UNAVAILABLE', identityMessages.authActionUnavailable);
		}
	}
}

function mapRead(read: AuthRead): IdentitySession {
	if (read.status === 'signed-out') return { status: 'signed-out' };
	if (read.status === 'unavailable') return { status: 'unavailable' };
	return signedInIdentity(read.userId, read.email);
}

function mapWrite(write: AuthWrite): AuthActionResult {
	switch (write.status) {
		case 'user': {
			const identity = signedInIdentity(write.userId, write.email);
			if (identity.status !== 'signed-in') {
				return actionFailure('AUTH_UNAVAILABLE', identityMessages.authActionUnavailable);
			}
			return { success: true, identity };
		}
		case 'signed-out':
			return { success: true, identity: { status: 'signed-out' } };
		case 'confirmation-required':
			return actionFailure('CONFIRMATION_REQUIRED', identityMessages.confirmationRequired);
		case 'invalid-credentials':
			return actionFailure('INVALID_CREDENTIALS', identityMessages.invalidCredentials);
		case 'account-exists':
			return actionFailure('ACCOUNT_EXISTS', identityMessages.accountExists);
		case 'unavailable':
			return actionFailure('AUTH_UNAVAILABLE', identityMessages.authActionUnavailable);
	}
}

function actionFailure(
	code:
		| 'INVALID_CREDENTIALS'
		| 'ACCOUNT_EXISTS'
		| 'CONFIRMATION_REQUIRED'
		| 'AUTH_UNAVAILABLE'
		| 'LOGIN_NOT_CONFIGURED'
		| 'LOGIN_MISCONFIGURED',
	message: string
): AuthActionResult {
	return {
		success: false,
		error: { code, message }
	};
}
