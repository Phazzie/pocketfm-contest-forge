// Created: 2026-12-12

import type {
	AuthActionResult,
	IdentitySession,
	SignInCredentials
} from '#lib/core/contracts/identityContract.js';

export interface IdentityPort {
	currentIdentity(): Promise<IdentitySession>;
	signIn(credentials: SignInCredentials): Promise<AuthActionResult>;
	signUp(credentials: SignInCredentials): Promise<AuthActionResult>;
	signOut(): Promise<AuthActionResult>;
}
