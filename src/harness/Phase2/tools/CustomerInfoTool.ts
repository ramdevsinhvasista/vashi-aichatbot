import { createTool } from "@mastra/core/tools";
import {z} from 'zod';
import { fetchCustomerProfile } from "../../services/CustomerProfile/CustomerProfileService";

const CustomerProfileOutputSchema = z.object({
    customerID:z.number(),
    customerName: z.string(),
    routeName: z.string(),
    city: z.string(),
    cutOffTime: z.string(),
});

export const customerProfileTool = createTool({
    id:'customer_profile',
    description:'Fetches the distributor identity and configured order cut-off schedule (customerId, customerName, routeName, city, cutOffTime) from CustomerProfileService. Always call this when greeting the customer or verifying distributor identity.',
    inputSchema: z.object({}),
    outputSchema:CustomerProfileOutputSchema,
    execute: async () => {
        const profile = await fetchCustomerProfile();

        return {
            customerID:profile.customerId,
            customerName: profile.customerName,
            routeName: profile.routeName,
            city: profile.city,
            cutOffTime: profile.cutOffTime,
        };
    },
});