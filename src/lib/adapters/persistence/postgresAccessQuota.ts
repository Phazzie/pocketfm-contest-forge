// Created: 2026-12-12

import postgres from 'postgres';
import type {
	AccessQuotaConsumeRequest,
	AccessQuotaDecision
} from '#lib/core/contracts/accessQuotaContract.js';
import type { AccessQuotaPort, OpenedAccessQuota } from '#lib/core/ports/accessQuotaPort.js';

export interface PostgresQueryClient {
	query(statement: string, parameters: readonly unknown[]): Promise<{ rows: readonly unknown[] }>;
	transaction?<T>(
		run: (
			query: (
				statement: string,
				parameters: readonly unknown[]
			) => Promise<{ rows: readonly unknown[] }>
		) => Promise<T>
	): Promise<T>;
}

export const quotaQueryTimeoutSeconds = 5;

const localPostgresHosts = new Set(['localhost', '127.0.0.1', '::1']);

// One current window per client. charge_accepted is written in this same
// statement so a full bucket can be told apart from a bucket that just filled.
// The database clock owns the window, a repeated idempotency key returns the
// stored decision, and expired rows for other clients are removed here.
export const consumeAccessQuotaStatement = `
WITH clock AS (
  SELECT (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint AS now_ms
),
expired_buckets AS (
  DELETE FROM access_quota_buckets AS bucket
  USING clock
  WHERE bucket.client_key <> $2
    AND (
      bucket.window_started_at_ms > clock.now_ms
      OR clock.now_ms - bucket.window_started_at_ms >= bucket.window_ms
    )
  RETURNING bucket.client_key
),
expired_submissions AS (
  DELETE FROM access_quota_submissions AS submission
  USING clock
  WHERE submission.idempotency_key <> $1
    AND submission.window_started_at_ms IS NOT NULL
    AND (
      submission.window_started_at_ms > clock.now_ms
      OR clock.now_ms - submission.window_started_at_ms >= submission.window_ms
    )
  RETURNING submission.idempotency_key
),
replay AS (
  SELECT
    submission.charge_accepted,
    submission.request_count,
    submission.window_started_at_ms,
    submission.retry_after_seconds
  FROM access_quota_submissions AS submission
  CROSS JOIN clock
  WHERE submission.idempotency_key = $1
    AND submission.client_key = $2
    AND submission.charge_accepted IS NOT NULL
    AND submission.window_started_at_ms IS NOT NULL
    AND submission.window_started_at_ms <= clock.now_ms
    AND clock.now_ms - submission.window_started_at_ms < submission.window_ms
),
claimed AS (
  INSERT INTO access_quota_submissions (idempotency_key, client_key, window_ms)
  SELECT $1, $2, $3::bigint
  WHERE NOT EXISTS (SELECT 1 FROM replay)
  ON CONFLICT (idempotency_key) DO UPDATE
  SET
    client_key = EXCLUDED.client_key,
    window_ms = EXCLUDED.window_ms,
    charge_accepted = NULL,
    request_count = NULL,
    window_started_at_ms = NULL,
    retry_after_seconds = NULL
  WHERE access_quota_submissions.client_key = EXCLUDED.client_key
    AND NOT EXISTS (SELECT 1 FROM replay)
  RETURNING idempotency_key
),
charged AS (
  INSERT INTO access_quota_buckets (
    client_key,
    window_started_at_ms,
    window_ms,
    request_count,
    charge_accepted
  )
  SELECT
    $2,
    clock.now_ms,
    $3::bigint,
    CASE WHEN $4::integer < 1 THEN 0 ELSE 1 END,
    CASE WHEN $4::integer < 1 THEN false ELSE true END
  FROM clock
  WHERE EXISTS (SELECT 1 FROM claimed)
  ON CONFLICT (client_key) DO UPDATE
  SET
    window_ms = $3::bigint,
    window_started_at_ms = CASE
      WHEN access_quota_buckets.window_started_at_ms > (SELECT now_ms FROM clock)
        OR (SELECT now_ms FROM clock) - access_quota_buckets.window_started_at_ms >= access_quota_buckets.window_ms
      THEN (SELECT now_ms FROM clock)
      ELSE access_quota_buckets.window_started_at_ms
    END,
    request_count = CASE
      WHEN access_quota_buckets.window_started_at_ms > (SELECT now_ms FROM clock)
        OR (SELECT now_ms FROM clock) - access_quota_buckets.window_started_at_ms >= access_quota_buckets.window_ms
      THEN CASE WHEN $4::integer < 1 THEN 0 ELSE 1 END
      WHEN $4::integer < 1 OR access_quota_buckets.request_count >= $4::integer
      THEN access_quota_buckets.request_count
      ELSE access_quota_buckets.request_count + 1
    END,
    charge_accepted = CASE
      WHEN $4::integer < 1 THEN false
      WHEN access_quota_buckets.window_started_at_ms > (SELECT now_ms FROM clock)
        OR (SELECT now_ms FROM clock) - access_quota_buckets.window_started_at_ms >= access_quota_buckets.window_ms
      THEN true
      WHEN access_quota_buckets.request_count >= $4::integer THEN false
      ELSE true
    END
  RETURNING request_count, window_started_at_ms, window_ms, charge_accepted
),
recorded AS (
  UPDATE access_quota_submissions AS submission
  SET
    charge_accepted = charged.charge_accepted,
    request_count = charged.request_count,
    window_started_at_ms = charged.window_started_at_ms,
    window_ms = charged.window_ms,
    retry_after_seconds = CASE
      WHEN charged.charge_accepted THEN NULL
      ELSE GREATEST(
        1,
        CEIL(
          (charged.window_started_at_ms + charged.window_ms - (SELECT now_ms FROM clock)) / 1000.0
        )
      )::integer
    END
  FROM charged
  WHERE submission.idempotency_key = $1
  RETURNING
    submission.charge_accepted,
    submission.request_count,
    submission.window_started_at_ms,
    submission.retry_after_seconds
)
SELECT charge_accepted, request_count, window_started_at_ms, retry_after_seconds
FROM recorded
UNION ALL
SELECT charge_accepted, request_count, window_started_at_ms, retry_after_seconds
FROM replay
WHERE NOT EXISTS (SELECT 1 FROM claimed)
`.trim();

export const ensureAccessQuotaBucketSchemaStatement = `
CREATE TABLE IF NOT EXISTS access_quota_buckets (
  client_key text PRIMARY KEY,
  window_started_at_ms bigint NOT NULL,
  window_ms bigint NOT NULL,
  request_count integer NOT NULL,
  charge_accepted boolean NOT NULL
)
`.trim();

export const ensureAccessQuotaSubmissionSchemaStatement = `
CREATE TABLE IF NOT EXISTS access_quota_submissions (
  idempotency_key text PRIMARY KEY,
  client_key text NOT NULL,
  window_ms bigint NOT NULL,
  window_started_at_ms bigint,
  request_count integer,
  charge_accepted boolean,
  retry_after_seconds integer
)
`.trim();

export const ensureAccessQuotaSchemaStatements = [
	ensureAccessQuotaBucketSchemaStatement,
	ensureAccessQuotaSubmissionSchemaStatement
];

const portsByUrl = new Map<string, AccessQuotaPort>();

export class PostgresAccessQuota implements AccessQuotaPort {
	constructor(private readonly client: PostgresQueryClient) {}

	async consume(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		try {
			return await this.charge(request);
		} catch (error) {
			if (!isUndefinedTable(error)) return unreachable(error);
			try {
				await this.ensureSchema();
			} catch (schemaError) {
				return unreachable(schemaError);
			}
			try {
				return await this.charge(request);
			} catch (retryError) {
				return unreachable(retryError);
			}
		}
	}

	private async charge(request: AccessQuotaConsumeRequest): Promise<AccessQuotaDecision> {
		const result = await this.client.query(consumeAccessQuotaStatement, [
			request.idempotencyKey,
			request.clientKey,
			request.windowMs,
			request.maxRequests
		]);
		const decision = decisionFromRow(result.rows);
		if (!decision) return unreachable(new Error('Quota statement returned no decision.'));
		return decision;
	}

	private async ensureSchema(): Promise<void> {
		for (const statement of ensureAccessQuotaSchemaStatements) {
			try {
				await this.client.query(statement, []);
			} catch (error) {
				if (!isConcurrentSchemaCreation(error)) throw error;
			}
		}
	}
}

export function postgresAccessQuotaClientOptions(databaseUrl: string): {
	max: 1;
	idle_timeout: 20;
	connect_timeout: 10;
	query_timeout: number;
	prepare: false;
	ssl: 'require' | false;
} {
	return {
		max: 1,
		idle_timeout: 20,
		connect_timeout: 10,
		query_timeout: quotaQueryTimeoutSeconds,
		prepare: false,
		ssl: postgresQuotaUrlRequiresTls(databaseUrl) ? 'require' : false
	};
}

export function postgresQuotaUrlRequiresTls(databaseUrl: string): boolean {
	const hosts = postgresQuotaHosts(databaseUrl);
	if (!hosts) return true;
	return hosts.some((host) => !localPostgresHosts.has(host.toLowerCase()));
}

export function postgresAccessQuotaFromEnv(databaseUrl: string | undefined): OpenedAccessQuota {
	try {
		const trimmed = databaseUrl?.trim();
		if (!trimmed) return { status: 'unavailable', reason: 'store-not-configured' };

		const existing = portsByUrl.get(trimmed);
		if (existing) return { port: existing };

		const sql = postgres(trimmed, postgresAccessQuotaClientOptions(trimmed));
		const port = new PostgresAccessQuota({
			async query(statement, parameters) {
				const rows = await sql.unsafe(statement, bindableParameters(parameters));
				return { rows };
			}
		});
		portsByUrl.set(trimmed, port);
		return { port };
	} catch (cause) {
		return unreachable(cause);
	}
}

function decisionFromRow(rows: readonly unknown[]): AccessQuotaDecision | undefined {
	const row = rows[0];
	if (rows.length !== 1 || !isRecord(row)) return undefined;

	const requestCount = finiteNumber(row.request_count);
	const windowStartedAtMs = finiteNumber(row.window_started_at_ms);
	if (requestCount === undefined || windowStartedAtMs === undefined) return undefined;

	if (row.charge_accepted === true) {
		return { status: 'allowed', requestCount, windowStartedAtMs };
	}

	if (row.charge_accepted === false) {
		const retryAfterSeconds = finiteNumber(row.retry_after_seconds);
		if (retryAfterSeconds === undefined) return undefined;
		return { status: 'limited', requestCount, windowStartedAtMs, retryAfterSeconds };
	}

	return undefined;
}

function finiteNumber(value: unknown): number | undefined {
	const parsed =
		typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
	return Number.isFinite(parsed) ? parsed : undefined;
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

function unreachable(cause: unknown): Extract<AccessQuotaDecision, { status: 'unavailable' }> {
	return { status: 'unavailable', reason: 'store-unreachable', cause };
}

function isUndefinedTable(error: unknown): boolean {
	return isRecord(error) && error.code === '42P01';
}

function isConcurrentSchemaCreation(error: unknown): boolean {
	return isRecord(error) && (error.code === '23505' || error.code === '42P07');
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function postgresQuotaHosts(databaseUrl: string): string[] | undefined {
	const scheme = databaseUrl.indexOf('://');
	if (scheme === -1) return undefined;

	const rest = databaseUrl.slice(scheme + 3);
	const end = rest.search(/[/?]/);
	const authority = end === -1 ? rest : rest.slice(0, end);
	const at = authority.lastIndexOf('@');
	const hostList = at === -1 ? authority : authority.slice(at + 1);
	if (!hostList) return [];

	return hostList.split(',').filter(Boolean).map(hostOf);
}

function hostOf(value: string): string {
	if (value.startsWith('[')) {
		const end = value.indexOf(']');
		return end === -1 ? value : value.slice(1, end);
	}

	const colon = value.lastIndexOf(':');
	if (colon > 0 && /^\d+$/.test(value.slice(colon + 1))) return value.slice(0, colon);
	return value;
}
