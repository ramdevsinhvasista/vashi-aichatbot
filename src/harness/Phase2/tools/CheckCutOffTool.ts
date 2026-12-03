import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

// 1. Define strict Zod schemas so inputs and outputs are 100% type-safe at runtime
const CutOffTimeInputSchema = z.object({
    cutOffTime: z.string(),
});

const CutoffTimeOutputSchema = z.object({
    cutoffLine: z.string(),
    status: z.enum(['SAFE', 'WARNING', 'DANGER', 'EXPIRED']),
});

export const cutoffTimeTool = createTool({
    id:'cutoffs_time_statsu',
    description:'Fetches the customer configured cutOffTime from CustomerProfileService and computes whether the cutoff has passed, remaining/elapsed minutes, and alert severity (safe, warning, danger, expired).',
    inputSchema: CutOffTimeInputSchema,
    outputSchema:CutoffTimeOutputSchema,

    execute: async ( inputData ) => {
        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();
        const cutoffMins = parseCutoffToMinutes(inputData.cutOffTime);
        const minuteRemaining = cutoffMins - nowMins;

        let status : 'SAFE' | 'WARNING' | 'DANGER'| 'EXPIRED' = 'SAFE';
        if (minuteRemaining < 0) {
            status = 'EXPIRED';
        } else if (minuteRemaining < 10) {
            status = 'DANGER';
        } else if (minuteRemaining <= 60) {
            status = 'WARNING'
        } else {
            status = 'SAFE';
        }

        let cutOffLine = '';
        if (status == 'EXPIRED') {
            cutOffLine = `The ${inputData.cutOffTime} cut-off has passed. Advance orders are closed.`;
        } else if (status == 'DANGER') {
            cutOffLine = `The ${inputData.cutOffTime} cut-off is near. Place order in priority if not.`;
        }  else if (status == 'WARNING') {
            cutOffLine = `The ${inputData.cutOffTime} cut-off will be in ${minuteRemaining} minutes.`;
        } else {
            cutOffLine = '';
        }

        return {
            cutoffLine: cutOffLine,
            status: status,
        };
    },
});

function parseCutoffToMinutes(cutOffTime: string): number {
  const match = cutOffTime.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return 11 * 60;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const period = match[3].toLowerCase();

  if (period === 'am') {
    if (hours === 12) hours = 0;
  } else if (hours !== 12) {
    hours += 12;
  }
  return hours * 60 + mins;
}