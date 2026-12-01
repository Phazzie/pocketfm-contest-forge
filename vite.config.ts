import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';
import kitConfig from './kit.config.js';

export default defineConfig({
	plugins: [sveltekit(kitConfig)],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
