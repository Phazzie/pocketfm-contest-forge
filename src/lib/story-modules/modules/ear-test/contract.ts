// Created: 2026-12-15

import { z } from 'zod';

export const earTestInputSchema = z.object({
	protagonistName: z.string().min(1),
	opening: z.string().min(20)
});

export const earTestSpokenLineSchema = z.object({
	id: z.string().min(1),
	text: z.string().min(20)
});

export const earTestOutputSchema = z.object({
	quotedLine: z.string().min(20),
	reason: z.string().min(1),
	variants: z.array(earTestSpokenLineSchema).min(1).max(1)
});

export type EarTestInput = z.infer<typeof earTestInputSchema>;
export type EarTestSpokenLine = z.infer<typeof earTestSpokenLineSchema>;
export type EarTestOutput = z.infer<typeof earTestOutputSchema>;
