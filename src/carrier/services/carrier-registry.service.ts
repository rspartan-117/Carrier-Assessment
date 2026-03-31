import { Injectable, Logger } from '@nestjs/common';
import {
    CarrierProvider,
    CarrierOperation,
} from '../interfaces/carrier-provider.interface';
import { CarrierCode } from '../models';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';

/**
 * Central registry of all carrier providers.
 *
 * To add a new carrier:
 * 1. Implement `CarrierProvider` (e.g. FedExCarrierProvider)
 * 2. Call `registry.register(provider)` — typically done in the carrier module
 *
 * No existing code needs to be modified.
 */
@Injectable()
export class CarrierRegistryService {
    private readonly logger = new Logger(CarrierRegistryService.name);
    private readonly providers = new Map<CarrierCode, CarrierProvider>();

    /** Register a carrier provider */
    register(provider: CarrierProvider): void {
        if (this.providers.has(provider.carrierCode)) {
            this.logger.warn(
                `Carrier ${provider.carrierCode} is already registered — replacing`,
            );
        }
        this.providers.set(provider.carrierCode, provider);
        this.logger.log(
            `Registered carrier: ${provider.carrierName} (${provider.carrierCode}) — operations: ${provider.getSupportedOperations().join(', ')}`,
        );
    }

    /** Look up a specific carrier */
    getProvider(code: CarrierCode): CarrierProvider {
        const provider = this.providers.get(code);
        if (!provider) {
            throw new CarrierError(
                `Carrier "${code}" is not registered`,
                CarrierErrorCode.VALIDATION_ERROR,
            );
        }
        return provider;
    }

    /** Return every registered provider */
    getAllProviders(): CarrierProvider[] {
        return Array.from(this.providers.values());
    }

    /** Return providers that support a given operation */
    getProvidersByOperation(operation: CarrierOperation): CarrierProvider[] {
        return this.getAllProviders().filter((p) =>
            p.getSupportedOperations().includes(operation),
        );
    }

    /** List registered carrier codes */
    getRegisteredCarriers(): CarrierCode[] {
        return Array.from(this.providers.keys());
    }
}
