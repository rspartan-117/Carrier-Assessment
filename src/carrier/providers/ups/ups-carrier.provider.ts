import { Injectable, Logger } from '@nestjs/common';
import {
    CarrierProvider,
    CarrierOperation,
} from '../../interfaces/carrier-provider.interface';
import { RateRequest, RateQuote, CarrierCode } from '../../models';
import { UpsRatingService } from './ups-rating.service';

/**
 * UPS carrier provider.
 *
 * Implements the `CarrierProvider` interface so UPS plugs into the
 * carrier registry alongside any future providers (FedEx, USPS, DHL).
 *
 * Each UPS operation is delegated to a specialised service:
 * - Rating  → UpsRatingService
 * - Labeling → UpsLabelService  (future)
 * - Tracking → UpsTrackingService (future)
 */
@Injectable()
export class UpsCarrierProvider implements CarrierProvider {
    private readonly logger = new Logger(UpsCarrierProvider.name);

    readonly carrierCode = CarrierCode.UPS;
    readonly carrierName = 'United Parcel Service';

    constructor(private readonly ratingService: UpsRatingService) {}

    getSupportedOperations(): CarrierOperation[] {
        return [CarrierOperation.RATE];
        // Future: CarrierOperation.LABEL, CarrierOperation.TRACK, etc.
    }

    async getRates(request: RateRequest): Promise<RateQuote[]> {
        this.logger.log(
            `Fetching UPS rates: ${request.origin.postalCode} → ${request.destination.postalCode}`,
        );
        return this.ratingService.getRates(request);
    }
}
