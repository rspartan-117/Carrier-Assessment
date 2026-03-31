import { RateRequest, RateQuote, CarrierCode } from '../models';

/**
 * Operations a carrier can support.
 * New operations (label, tracking, address validation) are added here
 * and implemented by each carrier provider independently.
 */
export enum CarrierOperation {
    RATE = 'RATE',
    LABEL = 'LABEL',
    TRACK = 'TRACK',
    ADDRESS_VALIDATION = 'ADDRESS_VALIDATION',
}

/**
 * Core interface every carrier must implement.
 *
 * To add a new carrier (e.g. FedEx):
 * 1. Create `src/carrier/providers/fedex/fedex-carrier.provider.ts`
 * 2. Implement `CarrierProvider`
 * 3. Register in `CarrierRegistryService`
 *
 * Existing UPS code is never touched.
 */
export interface CarrierProvider {
    /** Unique carrier identifier */
    readonly carrierCode: CarrierCode;

    /** Human-readable carrier name */
    readonly carrierName: string;

    /** Which operations this provider supports */
    getSupportedOperations(): CarrierOperation[];

    /**
     * Fetch normalized rate quotes from this carrier.
     * @param request  Carrier-agnostic rate request (already validated)
     * @returns        Array of normalized rate quotes
     */
    getRates(request: RateRequest): Promise<RateQuote[]>;

    // ──────────────────────────────────────────────────────────────────
    // Future operations — uncomment & implement as the platform grows.
    // Each carrier opts in by listing the operation in getSupportedOperations().
    // ──────────────────────────────────────────────────────────────────
    // purchaseLabel?(request: LabelRequest): Promise<Label>;
    // trackShipment?(trackingNumber: string): Promise<TrackingEvent[]>;
    // validateAddress?(address: Address): Promise<AddressValidationResult>;
}
