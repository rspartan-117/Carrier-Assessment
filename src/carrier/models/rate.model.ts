import { z } from 'zod';
import { AddressSchema, type Address } from './address.model';
import {
    PackageSchema,
    type Package,
    MoneySchema,
    type Money,
} from './package.model';

/**
 * Carrier-agnostic service levels.
 * Each carrier maps their service codes to these normalized levels.
 */
export enum ServiceLevel {
    GROUND = 'GROUND',
    THREE_DAY = 'THREE_DAY',
    TWO_DAY = 'TWO_DAY',
    EXPRESS = 'EXPRESS',
    OVERNIGHT = 'OVERNIGHT',
    OVERNIGHT_EARLY = 'OVERNIGHT_EARLY',
    ECONOMY = 'ECONOMY',
    PRIORITY = 'PRIORITY',
    FREIGHT = 'FREIGHT',
}

/** Known carrier identifiers */
export enum CarrierCode {
    UPS = 'UPS',
    FEDEX = 'FEDEX',
    USPS = 'USPS',
    DHL = 'DHL',
}

/**
 * Carrier-agnostic rate request.
 * The caller never needs to know about any carrier's raw request format.
 */
export const RateRequestSchema = z.object({
    origin: AddressSchema,
    destination: AddressSchema,
    packages: z.array(PackageSchema).min(1).max(200),
    serviceLevel: z.nativeEnum(ServiceLevel).optional(),
    shipDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ship date must be YYYY-MM-DD format')
        .optional(),
    shipperAccountNumber: z.string().max(10).optional(),
});
export type RateRequest = z.infer<typeof RateRequestSchema>;

/** A single surcharge line item */
export interface Surcharge {
    description: string;
    amount: number;
    currency: string;
}

/**
 * Carrier-agnostic rate quote.
 * Normalized from each carrier's raw response into a common shape.
 */
export interface RateQuote {
    carrier: CarrierCode;
    serviceLevel: ServiceLevel;
    serviceName: string;
    serviceCode: string;
    totalCharge: Money;
    transportationCharge: Money;
    serviceOptionsCharge: Money;
    transitDays?: number;
    guaranteedDelivery: boolean;
    billingWeight?: { value: number; unit: string };
    surcharges: Surcharge[];
    warnings: string[];
}
