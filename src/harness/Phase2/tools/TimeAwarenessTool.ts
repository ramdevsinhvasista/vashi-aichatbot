import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

// 1. Define strict Zod schemas so inputs and outputs are 100% type-safe at runtime
const TimeAwarenessInputSchema = z.object({
    customerName: z.string(),
    isRepeatedSession: z.boolean()
});

const TimeAwarenessOutputSchema = z.object({
    salutationLine: z.string(),
});

export const timeAwarenessTool = createTool({
    id:'time_awareness',
    description:'Builds time-aware greeting line with Welcome Back check.',
    inputSchema: TimeAwarenessInputSchema,
    outputSchema:TimeAwarenessOutputSchema,

    execute: async ( inputData ) => {
        const currentHours = new Date().getHours();
        let timeSalutation : 'Good Morning' | 'Good Afternoon' | 'Good Evening' | 'Good Night' = 'Good Morning';
        if (currentHours > 5 && currentHours < 12) {
            timeSalutation = 'Good Morning';
        } else if (currentHours >= 12 && currentHours < 16) {
            timeSalutation = 'Good Afternoon';
        } else if (currentHours >= 16 && currentHours < 22) {
            timeSalutation = 'Good Evening';
        } else {
            timeSalutation = 'Good Night';
        }

        // const timeSalutation : 'Good Morning' | 'Good Afternoon' | 'Good Evening' = currentHours < 12 ? 'Good Morning' : currentHours < 17 ? 'Good Afternoon' : 'Good Evening'

        const salutationLine = inputData.isRepeatedSession
      ? `${timeSalutation} ${inputData.customerName}, Welcome Back!`
      : `${timeSalutation} ${inputData.customerName}!`;

        return {
            salutationLine
        };
    },
});