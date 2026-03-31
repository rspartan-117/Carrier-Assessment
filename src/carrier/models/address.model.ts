import { z } from 'zod';

/**
 * Carrier-agnostic address model.
 * Used across all carriers — UPS, FedEx, USPS, DHL, etc.
 */
export const AddressSchema = z.object({
    name: z.string().max(35).optional(),
    company: z.string().max(35).optional(),
    street1: z.string().min(1).max(35),
    street2: z.string().max(35).optional(),
    street3: z.string().max(35).optional(),
    city: z.string().min(1).max(30),
    state: z.string().min(1).max(5),
    postalCode: z.string().min(1).max(10),
    countryCode: z.string().length(2).toUpperCase(),
    isResidential: z.boolean().optional(),
    phone: z.string().max(15).optional(),
    email: z.string().email().optional(),
});

export type Address = z.infer<typeof AddressSchema>;
