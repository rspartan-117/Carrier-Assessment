import { Injectable, Logger } from '@nestjs/common';
import { CarrierRegistryService } from './carrier-registry.service';
import { CarrierOperation } from '../interfaces/carrier-provider.interface';
import {
    RateRequest,
    RateRequestSchema,
    RateQuote,
    CarrierCode,
} from '../models';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';

export interface RateShoppingResult {
    quotes: RateQuote[];
    errors: Array<{
        carrier: CarrierCode;
        error: CarrierError;
    }>;
}

/**
 * Orchestrates rate shopping across one or more carriers.
 *
 * - Validates the request before any network call
 * - Queries all registered carriers that support RATE (or a specific subset)
 * - Returns a merged, sorted list of quotes plus any per-carrier errors
 * - Never throws if at least one carrier succeeds — partial results are fine
 */
@Injectable()
export class RateShoppingService {
    private readonly logger = new Logger(RateShoppingService.name);

    constructor(private readonly registry: CarrierRegistryService) {}

    /**
     * Get rates from ALL registered carriers that support the RATE operation.
     */
    async getRates(request: RateRequest): Promise<RateShoppingResult> {
        this.validateRequest(request);

        const providers = this.registry.getProvidersByOperation(
            CarrierOperation.RATE,
        );

        if (providers.length === 0) {
            throw new CarrierError(
                'No carrier providers are registered for rate shopping',
                CarrierErrorCode.VALIDATION_ERROR,
            );
        }

        this.logger.log(
            `Rate shopping across ${providers.length} carrier(s): ${providers.map((p) => p.carrierCode).join(', ')}`,
        );

        const allQuotes: RateQuote[] = [];
        const allErrors: RateShoppingResult['errors'] = [];

        // Query carriers in parallel
        const results = await Promise.allSettled(
            providers.map(async (provider) => {
                const quotes = await provider.getRates(request);
                return { carrier: provider.carrierCode, quotes };
            }),
        );

        for (const result of results) {
            if (result.status === 'fulfilled') {
                allQuotes.push(...result.value.quotes);
            } else {
                const err =
                    result.reason instanceof CarrierError
                        ? result.reason
                        : new CarrierError(
                              result.reason?.message || 'Unknown carrier error',
                              CarrierErrorCode.UNKNOWN,
                          );
                allErrors.push({
                    carrier: err.carrier || CarrierCode.UPS,
                    error: err,
                });
                this.logger.warn(
                    `Carrier ${err.carrier} failed: ${err.message}`,
                );
            }
        }

        // If everything failed, throw so the caller knows
        if (allQuotes.length === 0 && allErrors.length > 0) {
            throw new CarrierError(
                `All carriers failed: ${allErrors.map((e) => `${e.carrier}: ${e.error.message}`).join('; ')}`,
                CarrierErrorCode.CARRIER_API_ERROR,
                undefined,
                undefined,
                {
                    carrierErrors: allErrors.map((e) => ({
                        carrier: e.carrier,
                        ...e.error.toJSON(),
                    })),
                },
            );
        }

        // Sort by total charge ascending
        allQuotes.sort((a, b) => a.totalCharge.amount - b.totalCharge.amount);

        return { quotes: allQuotes, errors: allErrors };
    }

    /**
     * Get rates from a single specific carrier.
     */
    async getRatesFromCarrier(
        carrierCode: CarrierCode,
        request: RateRequest,
    ): Promise<RateQuote[]> {
        this.validateRequest(request);

        const provider = this.registry.getProvider(carrierCode);
        if (
            !provider.getSupportedOperations().includes(CarrierOperation.RATE)
        ) {
            throw new CarrierError(
                `Carrier "${carrierCode}" does not support the RATE operation`,
                CarrierErrorCode.VALIDATION_ERROR,
                carrierCode,
            );
        }

        return provider.getRates(request);
    }

    /**
     * Validate the rate request using the Zod schema.
     * Throws a structured `CarrierError` with details on failure.
     */
    private validateRequest(request: RateRequest): void {
        const result = RateRequestSchema.safeParse(request);
        if (!result.success) {
            const formatted = result.error.issues.map(
                (issue) => `${issue.path.join('.')}: ${issue.message}`,
            );
            throw new CarrierError(
                `Invalid rate request: ${formatted.join('; ')}`,
                CarrierErrorCode.VALIDATION_ERROR,
                undefined,
                undefined,
                { validationErrors: result.error.issues },
            );
        }
    }
}
