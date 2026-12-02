// Created: 2026-12-01 19:40

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defaultForgeRequest } from '#lib/application/defaultForgeRequest.js';

const deprecatedAlias = '$' + 'lib';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const scannedExtensions = new Set(['.ts', '.js', '.mjs', '.svelte', '.json']);
const skippedDirectories = new Set(['node_modules', '.svelte-kit', 'build', '.output']);

function collectSourceFiles(directory: string, files: string[] = []): string[] {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		if (skippedDirectories.has(entry.name)) continue;
		const fullPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			collectSourceFiles(fullPath, files);
			continue;
		}
		if (scannedExtensions.has(path.extname(entry.name))) files.push(fullPath);
	}
	return files;
}

describe('#lib subpath imports', () => {
	it('resolves application code through the package imports map', () => {
		expect(defaultForgeRequest.seed.protagonistName.length).toBeGreaterThan(0);
		expect(defaultForgeRequest.selectedMechanisms.length).toBeGreaterThan(0);
	});

	it('keeps source imports off the deprecated alias', () => {
		const files = [
			...collectSourceFiles(path.join(repoRoot, 'src')),
			...collectSourceFiles(path.join(repoRoot, 'scripts')),
			path.join(repoRoot, 'kit.config.js')
		];
		const offenders = files.filter((file) => readFileSync(file, 'utf8').includes(deprecatedAlias));

		expect(offenders).toEqual([]);
	});
});
