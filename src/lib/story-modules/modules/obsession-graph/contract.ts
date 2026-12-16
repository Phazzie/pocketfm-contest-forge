// Created: 2026-12-15

import { z } from 'zod';

export const obsessionGraphInputSchema = z.object({
	workingTitle: z.string().min(1),
	protagonistName: z.string().min(1),
	logline: z.string().min(35),
	emotionalPromise: z.string().min(1),
	tabooLever: z.string().min(1),
	contestName: z.string().min(1),
	contestLane: z.string().min(1),
	mandatoryElements: z.array(z.string().min(1)).min(1),
	riskTolerance: z.number().int().min(1).max(5)
});

export const obsessionNodeSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	wants: z.string().min(1),
	hides: z.string().min(1),
	punishedFor: z.string().min(1)
});

export const obsessionBargainSchema = z.object({
	id: z.string().min(1),
	text: z.string().min(20),
	desire: z.string().min(1),
	cost: z.string().min(1)
});

export const obsessionGraphOutputSchema = z.object({
	nodes: z.array(obsessionNodeSchema).min(2).max(4),
	variants: z.array(obsessionBargainSchema).min(1).max(4),
	winnerId: z.string().min(1),
	winnerRationale: z.string().min(1)
});

export type ObsessionGraphInput = z.infer<typeof obsessionGraphInputSchema>;
export type ObsessionNode = z.infer<typeof obsessionNodeSchema>;
export type ObsessionBargain = z.infer<typeof obsessionBargainSchema>;
export type ObsessionGraphOutput = z.infer<typeof obsessionGraphOutputSchema>;
