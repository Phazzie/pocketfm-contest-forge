// Created: 2026-12-15

import { z } from 'zod';

export const repeatableRitualGraphNodeSchema = z.object({
	name: z.string().min(1),
	wants: z.string().min(1),
	punishedFor: z.string().min(1)
});

export const repeatableRitualGraphSchema = z.object({
	desire: z.string().min(1),
	cost: z.string().min(1),
	nodes: z.array(repeatableRitualGraphNodeSchema).min(1).max(4)
});

export const repeatableRitualInputSchema = z.object({
	protagonistName: z.string().min(1),
	opening: z.string().min(20),
	endings: z.string().min(20),
	graph: repeatableRitualGraphSchema.optional()
});

export const repeatableRitualCueSchema = z.object({
	id: z.string().min(1),
	text: z.string().min(20)
});

export const repeatableRitualOutputSchema = z.object({
	ritual: z.string().min(1),
	forbiddenVariation: z.string().min(1),
	escalation: z.string().min(1),
	variants: z.array(repeatableRitualCueSchema).min(1).max(1)
});

export type RepeatableRitualGraph = z.infer<typeof repeatableRitualGraphSchema>;
export type RepeatableRitualInput = z.infer<typeof repeatableRitualInputSchema>;
export type RepeatableRitualCue = z.infer<typeof repeatableRitualCueSchema>;
export type RepeatableRitualOutput = z.infer<typeof repeatableRitualOutputSchema>;
