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
	parseProcStat,
	previewServerManifestPath,
	processGroupAlive,
	terminateProcessGroup
} from './verify-ui.mjs';

const describeUnixProcessGroup = process.platform === 'win32' ? describe.skip : describe;
const describeLinuxProcessGroup = process.platform === 'linux' ? describe : describe.skip;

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
			expect(pidIsRunning(grandchildPid)).toBe(false);
		} finally {
			await forceStop(group);
		}
	});

	it('parses process state after a command name that contains parentheses', () => {
		expect(parseProcStat('42 (node) Z 1 99 99 0 0 0')).toEqual({
			pid: 42,
			state: 'Z',
			pgrp: 99
		});
		expect(parseProcStat('7 (weird) name) S 1 7 8 0')).toMatchObject({
			pid: 7,
			state: 'S',
			pgrp: 7
		});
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

describeLinuxProcessGroup('UI smoke zombie process group', () => {
	it('treats a zombie grandchild as a stopped process group', async () => {
		const group = await startZombieGrandchildGroup();

		try {
			const stat = readFileSync(`/proc/${group.zombiePid}/stat`, 'utf8');
			expect(parseProcStat(stat)).toMatchObject({
				pid: group.zombiePid,
				state: 'Z',
				pgrp: group.pgid
			});
			expect(groupAcceptsSignal(group.pgid)).toBe(true);
			expect(processGroupAlive(group.pgid)).toBe(false);
			await expect(
				assertProcessGroupStopped({ pid: group.pgid }, { timeoutMs: 500 })
			).resolves.toBeUndefined();
			expect(groupAcceptsSignal(group.pgid)).toBe(true);
		} finally {
			await stopHolder(group);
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

function pidIsRunning(pid) {
	if (process.platform === 'linux') {
		try {
			const parsed = parseProcStat(readFileSync(`/proc/${pid}/stat`, 'utf8'));
			return parsed !== null && parsed.state !== 'Z';
		} catch (error) {
			if (error?.code === 'ENOENT') return false;
			throw error;
		}
	}

	return pidAlive(pid);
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

const zombieHolderSource = `import ctypes
import os
import signal
import sys
import time

libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1) != 0:
    raise SystemExit(f'prctl failed: {ctypes.get_errno()}')

parent = os.fork()
if parent == 0:
    os.setsid()
    grandchild = os.fork()
    if grandchild == 0:
        os._exit(0)
    os._exit(0)

os.waitpid(parent, 0)
pgid = parent
zombie = None
for _ in range(50):
    for entry in os.listdir('/proc'):
        if not entry.isdigit():
            continue
        pid = int(entry)
        try:
            with open(f'/proc/{pid}/stat', encoding='utf-8') as handle:
                stat = handle.read()
        except OSError:
            continue
        command_end = stat.rfind(')')
        if command_end == -1:
            continue
        fields = stat[command_end + 2 :].split()
        if len(fields) >= 3 and fields[0] == 'Z' and fields[2] == str(pgid):
            zombie = pid
            break
    if zombie is not None:
        break
    time.sleep(0.01)

if zombie is None:
    raise SystemExit('zombie grandchild disappeared before it could be observed')

sys.stdout.write(f'{pgid}\\n{zombie}\\n')
sys.stdout.flush()
signal.pause()
`;

async function startZombieGrandchildGroup() {
	const dir = await mkdtemp(path.join(tmpdir(), 'ui-smoke-zombie-'));
	const holderPath = path.join(dir, 'hold-zombie.py');
	await writeFile(holderPath, zombieHolderSource);

	const output = { stdout: '', stderr: '' };
	const child = spawn('python3', [holderPath], {
		stdio: ['ignore', 'pipe', 'pipe']
	});
	child.stdout.on('data', (chunk) => {
		output.stdout += chunk.toString();
	});
	child.stderr.on('data', (chunk) => {
		output.stderr += chunk.toString();
	});

	const group = { dir, child, output, pgid: 0, zombiePid: 0 };
	const [pgidLine, zombieLine] = await readStdoutLines(group, 2);
	group.pgid = Number.parseInt(pgidLine, 10);
	group.zombiePid = Number.parseInt(zombieLine, 10);

	if (!Number.isInteger(group.pgid) || group.pgid <= 0) {
		throw new Error(`Expected a process group id, received ${pgidLine}`);
	}
	if (!Number.isInteger(group.zombiePid) || group.zombiePid <= 0) {
		throw new Error(`Expected a zombie pid, received ${zombieLine}`);
	}

	return group;
}

async function readStdoutLines(group, count) {
	const deadline = Date.now() + 5_000;
	let lines = [];

	while (lines.length < count) {
		lines = group.output.stdout.split('\n').filter((line) => line.length > 0);
		if (lines.length >= count) break;
		if (group.child.exitCode !== null) {
			throw new Error(
				`Zombie holder exited ${group.child.exitCode}. stderr: ${group.output.stderr || '(empty)'}`
			);
		}
		if (Date.now() >= deadline) {
			throw new Error(
				`Timed out waiting for zombie grandchild. stderr: ${group.output.stderr || '(empty)'}`
			);
		}
		await new Promise((resolve) => setTimeout(resolve, 20));
	}

	return lines.slice(0, count);
}

function groupAcceptsSignal(pgid) {
	try {
		process.kill(-pgid, 0);
		return true;
	} catch (error) {
		if (error?.code === 'ESRCH') return false;
		throw error;
	}
}

async function stopHolder(group) {
	if (group.child.pid && group.child.exitCode === null) {
		try {
			process.kill(group.child.pid, 'SIGKILL');
		} catch {
			// The holder already exited.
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
