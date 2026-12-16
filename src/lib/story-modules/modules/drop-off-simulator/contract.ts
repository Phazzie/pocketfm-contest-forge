// Created: 2026-12-15

import { z } from 'zod';

export const dropOffSimulatorInputSchema = z.object({
	protagonistName: z.string().min(1),
	opening: z.string().min(20)
});

export const dropOffReplacementSchema = z.object({
	id: z.string().min(1),
	text: z.string().min(20)
});

export const dropOffSimulatorOutputSchema = z.object({
	minute: z.string().min(1),
	precedingSentence: z.string().min(20),
	reason: z.string().min(1),
	variants: z.array(dropOffReplacementSchema).min(1).max(1)
});

export type DropOffSimulatorInput = z.infer<typeof dropOffSimulatorInputSchema>;
export type DropOffReplacement = z.infer<typeof dropOffReplacementSchema>;
export type DropOffSimulatorOutput = z.infer<typeof dropOffSimulatorOutputSchema>;
