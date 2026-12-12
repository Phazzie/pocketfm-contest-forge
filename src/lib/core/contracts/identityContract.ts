// Created: 2026-12-12

export const identityMessages = {
	signInRequired: 'Sign in to run Story Studio.',
	authUnavailable: 'Sign-in could not be checked, so this live run stays closed.',
	loginMisconfigured:
		'Sign-in is only half configured on this deployment, so a live run stays closed.',
	loginNotConfigured: 'Sign-in is not configured on this deployment.',
	invalidCredentials: 'That email or password did not match.',
	accountExists: 'That email is already registered. Sign in instead.',
	confirmationRequired: 'Confirm that email, then sign in.',
	authActionUnavailable: 'Sign-in could not be completed. Retry in a moment.',
	invalidInput: 'Check the email and password, then try again.',
	emailInvalid: 'Enter a valid email.',
	passwordInvalid: 'Use 8 to 200 characters.'
} as const;

const identityUserIdPattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const identityEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type IdentitySession =
	| { status: 'unconfigured' }
	| { status: 'misconfigured' }
	| { status: 'unavailable' }
	| { status: 'signed-out' }
	| { status: 'signed-in'; userId: string; email?: string };

export interface IdentityFieldIssue {
	field: string;
	message: string;
	severity: 'error';
}

export interface SignInCredentials {
	email: string;
	password: string;
}

export type AuthActionErrorCode =
	| 'INVALID_INPUT'
	| 'INVALID_CREDENTIALS'
	| 'ACCOUNT_EXISTS'
	| 'CONFIRMATION_REQUIRED'
	| 'AUTH_UNAVAILABLE'
	| 'LOGIN_NOT_CONFIGURED'
	| 'LOGIN_MISCONFIGURED';

export type AuthActionResult =
	| {
			success: true;
			identity: Extract<IdentitySession, { status: 'signed-in' | 'signed-out' }>;
	  }
	| {
			success: false;
			error: {
				code: AuthActionErrorCode;
				message: string;
				issues?: IdentityFieldIssue[];
			};
	  };

export type ValidatedSignInCredentials =
	| { ok: true; credentials: SignInCredentials }
	| { ok: false; issues: IdentityFieldIssue[] };

export function parseIdentityUserId(value: string | undefined): string | undefined {
	const normalized = value?.trim().toLowerCase();
	if (!normalized || !identityUserIdPattern.test(normalized)) return undefined;
	return normalized;
}

export function parseIdentityEmail(value: string | null | undefined): string | undefined {
	const normalized = value?.trim().toLowerCase();
	if (!normalized || normalized.length > 320 || !identityEmailPattern.test(normalized)) {
		return undefined;
	}
	return normalized;
}

export function signedInIdentity(
	userId: string | undefined,
	email?: string | null
): IdentitySession {
	const parsedUserId = parseIdentityUserId(userId);
	if (!parsedUserId) return { status: 'unavailable' };

	const parsedEmail = parseIdentityEmail(email);
	return parsedEmail
		? { status: 'signed-in', userId: parsedUserId, email: parsedEmail }
		: { status: 'signed-in', userId: parsedUserId };
}

export function validateSignInCredentials(input: SignInCredentials): ValidatedSignInCredentials {
	const email = parseIdentityEmail(input.email);
	const issues: IdentityFieldIssue[] = [];

	if (!email) {
		issues.push({ field: 'email', message: identityMessages.emailInvalid, severity: 'error' });
	}

	if (input.password.length < 8 || input.password.length > 200) {
		issues.push({
			field: 'password',
			message: identityMessages.passwordInvalid,
			severity: 'error'
		});
	}

	if (!email || issues.length > 0) {
		return { ok: false, issues };
	}

	return {
		ok: true,
		credentials: {
			email,
			password: input.password
		}
	};
}

export function authActionHttpStatus(code: AuthActionErrorCode): 400 | 401 | 409 | 503 {
	switch (code) {
		case 'INVALID_INPUT':
		case 'CONFIRMATION_REQUIRED':
			return 400;
		case 'INVALID_CREDENTIALS':
			return 401;
		case 'ACCOUNT_EXISTS':
			return 409;
		case 'AUTH_UNAVAILABLE':
		case 'LOGIN_NOT_CONFIGURED':
		case 'LOGIN_MISCONFIGURED':
			return 503;
	}
}
