// Created: 2026-12-01 19:40

import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	assertPreviewBuildReady,
	assertProcessGroupStopped,
	previewServerManifestPath,
	processGroupAlive,
	terminateProcessGroup
} from './verify-ui.mjs';

const describeUnixProcessGroup = process.platform === 'win32' ? describe.skip : describe;

describe('UI smoke preview build preflight', () => {
	it('rejects preview smoke when the production server manifest is missing', () => {
		const root = path.join(tmpdir(), 'missing-ui-smoke-build');

		expect(() => assertPreviewBuildReady('preview', { root, exists: () => false })).toThrow(
			/production server build/
		);
		expect(() => assertPreviewBuildReady('preview', { root, exists: () => false })).toThrow(
			/npm run verify/
		);
		expect(() => assertPreviewBuildReady('preview', { root, exists: () => false })).toThrow(
			previewServerManifestPath(root)
		);
	});

	it('allows the dev server script without a production build', () => {
		expect(() =>
			assertPreviewBuildReady('dev', { root: tmpdir(), exists: () => false })
		).not.toThrow();
	});

	it('accepts preview smoke when the production server manifest exists', async () => {
		const root = await mkdtemp(path.join(tmpdir(), 'ui-smoke-build-'));

		try {
			const manifestPath = previewServerManifestPath(root);
			await mkdir(path.dirname(manifestPath), { recursive: true });
			await writeFile(manifestPath, 'export const manifest = {};\n');

			expect(() => assertPreviewBuildReady('preview', { root })).not.toThrow();
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it('keeps app verify ahead of preview UI smoke in CI', () => {
		const workflowPath = fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url));
		const workflow = readFileSync(workflowPath, 'utf8');
		const verifyStep = workflow.indexOf('run: npm run verify\n');
		const uiSmokeStep = workflow.indexOf('run: npm run verify:ui\n');

		expect(verifyStep).toBeGreaterThanOrEqual(0);
		expect(uiSmokeStep).toBeGreaterThan(verifyStep);
		expect(workflow.indexOf('VERIFY_UI_SERVER_SCRIPT: preview')).toBeGreaterThan(uiSmokeStep);
	});
});

describeUnixProcessGroup('UI smoke server process group cleanup', () => {
	it('terminates the server process group, including child processes', async () => {
		const group = await startProcessGroup();

		try {
			const grandchildPid = await readPid(group);
			terminateProcessGroup(group.child);
			await assertProcessGroupStopped(group.child, { timeoutMs: 10_000 });

			expect(processGroupAlive(group.child.pid)).toBe(false);
			expect(pidAlive(grandchildPid)).toBe(false);
		} finally {
			await forceStop(group);
		}
	});

	it('fails closed when the server process group is still running after cleanup', async () => {
		const group = await startProcessGroup();

		try {
			await readPid(group);
			await expect(assertProcessGroupStopped(group.child, { timeoutMs: 200 })).rejects.toThrow(
				/left server process group/
			);
			await waitUntil(() => !processGroupAlive(group.child.pid), 2_000);
			expect(processGroupAlive(group.child.pid)).toBe(false);
		} finally {
			await forceStop(group);
		}
	});
});

async function startProcessGroup() {
	const dir = await mkdtemp(path.join(tmpdir(), 'ui-smoke-group-'));
	const grandchildPath = path.join(dir, 'grandchild.mjs');
	const parentPath = path.join(dir, 'parent.mjs');

	await writeFile(grandchildPath, 'setInterval(() => {}, 1000);\n');
	await writeFile(
		parentPath,
		`import { spawn } from 'node:child_process';
const child = spawn(process.execPath, [${JSON.stringify(grandchildPath)}], { stdio: 'ignore' });
if (!child.pid) throw new Error('grandchild pid missing');
process.stdout.write(String(child.pid) + '\\n');
setInterval(() => {}, 1000);
`
	);

	const output = { stdout: '', stderr: '' };
	const child = spawn(process.execPath, [parentPath], {
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	child.stdout.on('data', (chunk) => {
		output.stdout += chunk.toString();
	});
	child.stderr.on('data', (chunk) => {
		output.stderr += chunk.toString();
	});

	return { dir, child, output };
}

async function readPid(group) {
	const deadline = Date.now() + 5_000;
	let line = '';

	while (!line) {
		const newline = group.output.stdout.indexOf('\n');
		if (newline !== -1) {
			line = group.output.stdout.slice(0, newline).trim();
			break;
		}

		if (Date.now() >= deadline) {
			throw new Error(
				`Timed out waiting for process group pid. stderr: ${group.output.stderr || '(empty)'}`
			);
		}

		await new Promise((resolve) => setTimeout(resolve, 20));
	}

	const pid = Number.parseInt(line, 10);

	if (!Number.isInteger(pid) || pid <= 0) {
		throw new Error(`Expected a child pid, received ${line}. stderr: ${group.output.stderr}`);
	}

	await waitUntil(() => processGroupAlive(group.child.pid), 2_000);
	return pid;
}

function pidAlive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		if (error?.code === 'ESRCH') return false;
		throw error;
	}
}

async function waitUntil(predicate, timeoutMs) {
	const deadline = Date.now() + timeoutMs;

	while (!predicate()) {
		if (Date.now() >= deadline) {
			throw new Error(`Timed out after ${timeoutMs}ms waiting for process group state.`);
		}

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
}

async function forceStop(group) {
	if (group.child.pid) {
		try {
			process.kill(-group.child.pid, 'SIGKILL');
		} catch {
			// The regression check already stopped the group.
		}
	}

	await new Promise((resolve) => {
		if (group.child.exitCode !== null || group.child.signalCode) {
			resolve();
			return;
		}

		const timer = setTimeout(resolve, 1_000);
		group.child.once('exit', () => {
			clearTimeout(timer);
			resolve();
		});
	});
	await rm(group.dir, { recursive: true, force: true });
}
