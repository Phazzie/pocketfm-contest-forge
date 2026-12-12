// Created: 2026-12-12

import postgres from 'postgres';
import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';
import type { AccessQuotaPort } from '#lib/core/ports/accessQuotaPort.js';
import { retryAfterSecondsForQuotaWindow } from '#lib/core/domain/accessQuotaWindow.js';

export interface PostgresQueryClient {
	query(statement: string, parameters: readonly unknown[]): Promise<{ rows: readonly unknown[] }>;
}

export const postgresAccessQuotaClientOptions = {
	max: 1,
	idle_timeout: 20,
	connect_timeout: 10,
	prepare: false
} as const;

// One current window per client. charge_accepted is written in this same
// statement so a full bucket can be told apart from a bucket that just filled.
export const consumeAccessQuotaStatement = `
INSERT INTO access_quota_buckets (
  client_key,
  window_started_at_ms,
  request_count,
  charge_accepted
) VALUES ($1, $2::bigint, 1, true)
ON CONFLICT (client_key) DO UPDATE
SET
  window_started_at_ms = CASE
    WHEN $2::bigint - access_quota_buckets.window_started_at_ms >= $3::bigint THEN $2::bigint
    ELSE access_quota_buckets.window_started_at_ms
  END,
  request_count = CASE
    WHEN $2::bigint - access_quota_buckets.window_started_at_ms >= $3::bigint THEN 1
    WHEN access_quota_buckets.request_count >= $4::integer THEN access_quota_buckets.request_count
    ELSE access_quota_buckets.request_count + 1
  END,
  charge_accepted = CASE
    WHEN $2::bigint - access_quota_buckets.window_started_at_ms >= $3::bigint THEN true
    WHEN access_quota_buckets.request_count >= $4::integer THEN false
    ELSE true
  END
RETURNING request_count, window_started_at_ms, charge_accepted
`.trim();

export const ensureAccessQuotaSchemaStatement = `
CREATE TABLE IF NOT EXISTS access_quota_buckets (
  client_key text PRIMARY KEY,
  window_started_at_ms bigint NOT NULL,
  request_count integer NOT NULL,
  charge_accepted boolean NOT NULL
)
`.trim();

const portsByUrl = new Map<string, AccessQuotaPort>();

export class PostgresAccessQuota implements AccessQuotaPort {
	constructor(private readonly client: PostgresQueryClient) {}

	async consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		try {
			return await this.charge(request);
		} catch (error) {
			if (!isUndefinedTable(error)) throw error;
			await this.client.query(ensureAccessQuotaSchemaStatement, []);
			return this.charge(request);
		}
	}

	private async charge(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		const result = await this.client.query(consumeAccessQuotaStatement, [
			request.clientKey,
			request.nowMs,
			request.windowMs,
			request.maxRequests
		]);

		return decisionFromRow(result.rows, request);
	}
}

export function postgresAccessQuotaFromEnv(
	databaseUrl: string | undefined
): AccessQuotaPort | undefined {
	const trimmed = databaseUrl?.trim();
	if (!trimmed) return undefined;

	const existing = portsByUrl.get(trimmed);
	if (existing) return existing;

	const sql = postgres(trimmed, postgresAccessQuotaClientOptions);
	const port = new PostgresAccessQuota({
		async query(statement, parameters) {
			const rows = await sql.unsafe(statement, bindableParameters(parameters));
			return { rows };
		}
	});
	portsByUrl.set(trimmed, port);
	return port;
}

function decisionFromRow(
	rows: readonly unknown[],
	request: AccessQuotaConsumeRequest
): AccessQuotaDecision {
	const row = rows[0];
	if (rows.length !== 1 || !isRecord(row)) {
		throw new Error('Quota statement returned no decision.');
	}

	const requestCount = finiteNumber(row.request_count);
	const windowStartedAtMs = finiteNumber(row.window_started_at_ms);

	if (row.charge_accepted === true) {
		return { status: 'allowed', requestCount, windowStartedAtMs };
	}

	if (row.charge_accepted === false) {
		return {
			status: 'limited',
			requestCount,
			windowStartedAtMs,
			retryAfterSeconds: retryAfterSecondsForQuotaWindow(
				windowStartedAtMs,
				request.windowMs,
				request.nowMs
			)
		};
	}

	throw new Error('Quota statement returned no decision.');
}

function finiteNumber(value: unknown): number {
	const parsed =
		typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
	if (!Number.isFinite(parsed)) {
		throw new Error('Quota statement returned no decision.');
	}
	return parsed;
}

function bindableParameters(
	parameters: readonly unknown[]
): Array<string | number | boolean | null> {
	return parameters.map((parameter) => {
		if (
			typeof parameter === 'string' ||
			typeof parameter === 'number' ||
			typeof parameter === 'boolean' ||
			parameter === null
		) {
			return parameter;
		}

		throw new Error('Quota statement received a parameter it cannot bind.');
	});
}

function isUndefinedTable(error: unknown): boolean {
	return isRecord(error) && error.code === '42P01';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
