// Created: 2026-12-12

export interface AuthCookieOptions {
	domain?: string;
	expires?: Date;
	httpOnly?: boolean;
	maxAge?: number;
	path?: string;
	priority?: 'low' | 'medium' | 'high';
	sameSite?: true | false | 'lax' | 'strict' | 'none';
	secure?: boolean;
	partitioned?: boolean;
}

export interface AuthCookieStore {
	getAll(): { name: string; value: string }[];
	setAll(
		cookies: { name: string; value: string; options: AuthCookieOptions }[],
		headers: Record<string, string>
	): void;
}

export type AuthRead =
	| { status: 'user'; userId: string; email?: string | null }
	| { status: 'signed-out' }
	| { status: 'unavailable' };

export type AuthWrite =
	| { status: 'user'; userId: string; email?: string | null }
	| { status: 'signed-out' }
	| { status: 'confirmation-required' }
	| { status: 'invalid-credentials' }
	| { status: 'account-exists' }
	| { status: 'unavailable' };

export interface AuthGateway {
	readUser(): Promise<AuthRead>;
	signIn(credentials: { email: string; password: string }): Promise<AuthWrite>;
	signUp(credentials: { email: string; password: string }): Promise<AuthWrite>;
	signOut(): Promise<AuthWrite>;
}
