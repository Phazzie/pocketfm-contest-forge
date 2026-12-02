// Created: 2026-05-27 14:08

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PREVIEW_SERVER_SCRIPT = 'preview';
const PROCESS_GROUP_STOP_TIMEOUT_MS = 10_000;

if (isMainModule()) {
	try {
		await runUiSmoke();
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

export async function runUiSmoke() {
	const host = '127.0.0.1';
	const port = await findOpenPort(host, Number(process.env.VERIFY_UI_PORT ?? 5173));
	const timeoutMs = positiveIntegerFromEnv(process.env.VERIFY_UI_TIMEOUT_MS, 180_000);
	const probeTimeoutMs = positiveIntegerFromEnv(process.env.VERIFY_UI_PROBE_TIMEOUT_MS, 2_000);
	const browserTimeoutMs = positiveIntegerFromEnv(
		process.env.VERIFY_UI_BROWSER_TIMEOUT_MS,
		240_000
	);
	const url = `http://${host}:${port}/`;
	const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
	const serverScript = process.env.VERIFY_UI_SERVER_SCRIPT ?? 'dev';

	assertPreviewBuildReady(serverScript);

	const devServer = spawn(npmCommand, serverArgs(serverScript, host, port), {
		stdio: ['ignore', 'pipe', 'pipe'],
		env: process.env,
		detached: process.platform !== 'win32'
	});

	devServer.stdout.on('data', (chunk) => process.stdout.write(chunk));
	devServer.stderr.on('data', (chunk) => process.stderr.write(chunk));

	try {
		await waitForHttp(url, timeoutMs, probeTimeoutMs, devServer);
		await run(npmCommand, ['run', 'test:browser'], {
			env: { ...process.env, BROWSER_SMOKE_URL: url },
			timeoutMs: browserTimeoutMs
		});
	} finally {
		terminateProcessGroup(devServer);
		await assertProcessGroupStopped(devServer);
	}

	console.log(`UI verification passed at ${url}`);
}

export function previewServerManifestPath(root = process.cwd()) {
	return path.join(root, '.svelte-kit', 'output', 'server', 'manifest.js');
}

export function assertPreviewBuildReady(serverScript, options = {}) {
	if (serverScript !== PREVIEW_SERVER_SCRIPT) return;

	const root = options.root ?? process.cwd();
	const exists = options.exists ?? existsSync;
	const manifestPath = previewServerManifestPath(root);

	if (!exists(manifestPath)) {
		throw new Error(
			`Preview UI smoke needs the production server build at ${manifestPath}. Run \`npm run verify\` or \`npm run build\` before \`VERIFY_UI_SERVER_SCRIPT=preview npm run verify:ui\`.`
		);
	}
}

export function terminateProcessGroup(child) {
	if (!child.pid) return;

	if (process.platform === 'win32') {
		child.kill('SIGTERM');
		return;
	}

	try {
		process.kill(-child.pid, 'SIGTERM');
	} catch (error) {
		if (error?.code !== 'ESRCH') throw error;
	}
}

export function processGroupAlive(pid) {
	if (process.platform === 'win32') return false;

	try {
		process.kill(-pid, 0);
	} catch (error) {
		if (error?.code === 'ESRCH') return false;
		if (error?.code === 'EPERM') return true;
		throw error;
	}

	const members = listProcessGroupMembers(pid);
	// Zombies still accept signals, but they are not running servers. A PID 1 that does not
	// reap orphans can leave a terminated grandchild in the group after the leader exits.
	if (members === null) return true;
	return members.some((member) => member.state !== 'Z');
}

export function parseProcStat(stat) {
	const commandEnd = stat.lastIndexOf(')');
	const pid = Number.parseInt(stat, 10);
	if (commandEnd === -1 || !Number.isInteger(pid)) return null;

	const fields = stat
		.slice(commandEnd + 2)
		.trim()
		.split(/\s+/);
	const state = fields[0];
	const pgrp = Number.parseInt(fields[2] ?? '', 10);
	if (!state || !Number.isInteger(pgrp)) return null;

	return { pid, state, pgrp };
}

export async function assertProcessGroupStopped(child, options = {}) {
	if (!child?.pid || process.platform === 'win32') return;

	const timeoutMs = options.timeoutMs ?? PROCESS_GROUP_STOP_TIMEOUT_MS;
	const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	const deadline = Date.now() + timeoutMs;

	while (processGroupAlive(child.pid)) {
		if (Date.now() >= deadline) {
			try {
				process.kill(-child.pid, 'SIGKILL');
			} catch (error) {
				if (error?.code !== 'ESRCH') throw error;
			}

			throw new Error(`UI smoke left server process group ${child.pid} running after cleanup.`);
		}

		await sleep(50);
	}
}

function listProcessGroupMembers(pgid) {
	if (process.platform !== 'linux' || !existsSync('/proc')) return null;

	let entries;
	try {
		entries = readdirSync('/proc');
	} catch {
		return null;
	}

	const members = [];
	for (const entry of entries) {
		if (!/^\d+$/.test(entry)) continue;
		const stat = readProcStat(Number(entry));
		if (!stat || stat.pgrp !== pgid) continue;
		members.push(stat);
	}

	return members;
}

function readProcStat(pid) {
	try {
		return parseProcStat(readFileSync(`/proc/${pid}/stat`, 'utf8'));
	} catch {
		return null;
	}
}

function findOpenPort(host, startPort) {
	return new Promise((resolve, reject) => {
		const server = createServer();

		server.once('error', (error) => {
			if (error.code === 'EADDRINUSE') {
				resolve(findOpenPort(host, startPort + 1));
				return;
			}

			reject(error);
		});

		server.listen(startPort, host, () => {
			const address = server.address();
			const selectedPort = typeof address === 'object' && address ? address.port : startPort;
			server.close(() => resolve(selectedPort));
		});
	});
}

async function waitForHttp(targetUrl, timeoutMs, probeTimeoutMs, devServerProcess) {
	const startedAt = Date.now();
	let lastError;

	while (Date.now() - startedAt < timeoutMs) {
		if (devServerProcess.exitCode !== null || devServerProcess.signalCode) {
			const reason = devServerProcess.signalCode
				? `signal ${devServerProcess.signalCode}`
				: `exit code ${devServerProcess.exitCode}`;
			throw new Error(`Dev server exited with ${reason} before ${targetUrl} became available.`);
		}

		try {
			if (await probeHttp(targetUrl, probeTimeoutMs)) return;
		} catch (error) {
			lastError = error;
		}

		await new Promise((resolve) => setTimeout(resolve, 500));
	}

	throw new Error(
		`Timed out waiting for ${targetUrl}${lastError instanceof Error ? `: ${lastError.message}` : ''}`
	);
}

function probeHttp(targetUrl, timeoutMs) {
	return new Promise((resolve, reject) => {
		const probe = request(targetUrl, { method: 'GET', timeout: timeoutMs }, (response) => {
			response.resume();
			resolve(
				response.statusCode !== undefined && response.statusCode >= 200 && response.statusCode < 500
			);
		});

		probe.on('timeout', () =>
			probe.destroy(new Error(`HTTP probe timed out after ${timeoutMs}ms`))
		);
		probe.on('error', reject);
		probe.end();
	});
}

function run(command, args, options = {}) {
	return new Promise((resolve, reject) => {
		let settled = false;
		const child = spawn(command, args, {
			stdio: 'inherit',
			env: options.env ?? process.env,
			detached: process.platform !== 'win32'
		});
		const timeout =
			options.timeoutMs === undefined
				? undefined
				: setTimeout(() => {
						terminateProcessGroup(child);
						settle(
							reject,
							new Error(`${command} ${args.join(' ')} timed out after ${options.timeoutMs}ms`)
						);
					}, options.timeoutMs);

		child.on('error', (error) => settle(reject, error));
		child.on('close', (code) => {
			if (code === 0) {
				settle(resolve);
				return;
			}

			settle(reject, new Error(`${command} ${args.join(' ')} exited with ${code}`));
		});

		function settle(done, value) {
			if (settled) return;
			settled = true;
			if (timeout) clearTimeout(timeout);
			done(value);
		}
	});
}

function positiveIntegerFromEnv(value, fallback) {
	const parsed = Number.parseInt(value ?? '', 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function serverArgs(scriptName, host, port) {
	return ['run', scriptName, '--', '--host', host, '--port', String(port), '--strictPort'];
}

export function isMainModule(meta = import.meta, argv = globalThis.process?.argv) {
	if (meta?.main === true) return true;

	const entrypoint = argv?.[1];
	if (typeof entrypoint !== 'string' || typeof meta?.url !== 'string') return false;

	try {
		return fileURLToPath(meta.url) === path.resolve(entrypoint);
	} catch {
		return false;
	}
}
