// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { IdentityPort } from '#lib/core/ports/identityPort.js';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			identity: IdentityPort;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
