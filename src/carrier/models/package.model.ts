import { z } from 'zod';

/** Weight unit of measurement */
export const WeightUnitSchema = z.enum(['LB', 'KG']);
export type WeightUnit = z.infer<typeof WeightUnitSchema>;

/** Dimension unit of measurement */
export const DimensionUnitSchema = z.enum(['IN', 'CM']);
export type DimensionUnit = z.infer<typeof DimensionUnitSchema>;

/** Package weight */
export const WeightSchema = z.object({
    value: z.number().positive(),
    unit: WeightUnitSchema,
});
export type Weight = z.infer<typeof WeightSchema>;

/** Package dimensions */
export const DimensionsSchema = z.object({
    length: z.number().positive(),
    width: z.number().positive(),
    height: z.number().positive(),
    unit: DimensionUnitSchema,
});
export type Dimensions = z.infer<typeof DimensionsSchema>;

/** Monetary value */
export const MoneySchema = z.object({
    amount: z.number().nonnegative(),
    currency: z.string().length(3).toUpperCase(),
});
export type Money = z.infer<typeof MoneySchema>;

/**
 * Carrier-agnostic package model.
 * Represents a single package/parcel to be shipped.
 */
export const PackageSchema = z.object({
    weight: WeightSchema,
    dimensions: DimensionsSchema.optional(),
    packagingType: z.string().optional().default('CUSTOM'),
    insuredValue: MoneySchema.optional(),
    description: z.string().max(100).optional(),
});
export type Package = z.infer<typeof PackageSchema>;
