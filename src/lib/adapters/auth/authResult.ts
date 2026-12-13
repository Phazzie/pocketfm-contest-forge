// Created: 2026-12-12

import type { AuthRead, AuthWrite } from './authGateway.js';

export function interpretUserRead(input: {
	userId?: string | null | undefined;
	email?: string | null | undefined;
	errorCode?: string | null | undefined;
	errorMessage?: string | null | undefined;
}): AuthRead {
	if (isMissingSession(input.errorCode, input.errorMessage)) return { status: 'signed-out' };
	if (input.errorMessage || input.errorCode) return { status: 'unavailable' };
	if (!input.userId) return { status: 'signed-out' };

	return {
		status: 'user',
		userId: input.userId,
		...(input.email ? { email: input.email } : {})
	};
}

export function interpretAuthWrite(input: {
	userId?: string | null | undefined;
	email?: string | null | undefined;
	hasSession: boolean;
	errorCode?: string | null | undefined;
	errorMessage?: string | null | undefined;
}): AuthWrite {
	if (isInvalidCredentials(input.errorCode, input.errorMessage)) {
		return { status: 'invalid-credentials' };
	}
	if (isAccountExists(input.errorCode, input.errorMessage)) return { status: 'account-exists' };
	if (isConfirmationRequired(input.errorCode, input.errorMessage)) {
		return { status: 'confirmation-required' };
	}
	if (input.errorMessage || input.errorCode) return { status: 'unavailable' };
	if (input.userId && input.hasSession) {
		return {
			status: 'user',
			userId: input.userId,
			...(input.email ? { email: input.email } : {})
		};
	}
	if (input.userId) return { status: 'confirmation-required' };
	return { status: 'unavailable' };
}

export function interpretSignOut(errorMessage: string | null | undefined): AuthWrite {
	return errorMessage ? { status: 'unavailable' } : { status: 'signed-out' };
}

function isMissingSession(
	code: string | null | undefined,
	message: string | null | undefined
): boolean {
	return code === 'session_not_found' || /auth session missing/i.test(message ?? '');
}

function isInvalidCredentials(
	code: string | null | undefined,
	message: string | null | undefined
): boolean {
	return code === 'invalid_credentials' || /invalid login credentials/i.test(message ?? '');
}

function isAccountExists(
	code: string | null | undefined,
	message: string | null | undefined
): boolean {
	return code === 'user_already_exists' || /already registered/i.test(message ?? '');
}

function isConfirmationRequired(
	code: string | null | undefined,
	message: string | null | undefined
): boolean {
	return code === 'email_not_confirmed' || /email not confirmed/i.test(message ?? '');
}
