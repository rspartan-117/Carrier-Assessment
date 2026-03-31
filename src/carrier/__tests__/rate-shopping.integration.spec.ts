import { Test, TestingModule } from '@nestjs/testing';
import {
    RateShoppingService,
    RateShoppingResult,
} from '../services/rate-shopping.service';
import { CarrierRegistryService } from '../services/carrier-registry.service';
import {
    CarrierProvider,
    CarrierOperation,
} from '../interfaces/carrier-provider.interface';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';
import { CarrierCode, ServiceLevel, RateQuote } from '../models';
import { VALID_RATE_REQUEST } from './fixtures/ups-api.fixtures';

// ── Mock Carrier Providers ──────────────────────────────────────

function createMockProvider(
    carrierCode: CarrierCode,
    quotes: RateQuote[],
): CarrierProvider {
    return {
        carrierCode,
        carrierName: `Mock ${carrierCode}`,
        getSupportedOperations: () => [CarrierOperation.RATE],
        getRates: jest.fn().mockResolvedValue(quotes),
    };
}

function createFailingProvider(
    carrierCode: CarrierCode,
    error: CarrierError,
): CarrierProvider {
    return {
        carrierCode,
        carrierName: `Mock ${carrierCode}`,
        getSupportedOperations: () => [CarrierOperation.RATE],
        getRates: jest.fn().mockRejectedValue(error),
    };
}

const UPS_GROUND_QUOTE: RateQuote = {
    carrier: CarrierCode.UPS,
    serviceLevel: ServiceLevel.GROUND,
    serviceName: 'UPS Ground',
    serviceCode: '03',
    totalCharge: { amount: 12.5, currency: 'USD' },
    transportationCharge: { amount: 12.5, currency: 'USD' },
    serviceOptionsCharge: { amount: 0, currency: 'USD' },
    guaranteedDelivery: false,
    billingWeight: { value: 5, unit: 'LBS' },
    surcharges: [],
    warnings: [],
};

const UPS_OVERNIGHT_QUOTE: RateQuote = {
    ...UPS_GROUND_QUOTE,
    serviceLevel: ServiceLevel.OVERNIGHT,
    serviceName: 'UPS Next Day Air',
    serviceCode: '01',
    totalCharge: { amount: 58.5, currency: 'USD' },
    transportationCharge: { amount: 55, currency: 'USD' },
    serviceOptionsCharge: { amount: 3.5, currency: 'USD' },
    guaranteedDelivery: true,
    transitDays: 1,
};

const FEDEX_GROUND_QUOTE: RateQuote = {
    carrier: CarrierCode.FEDEX,
    serviceLevel: ServiceLevel.GROUND,
    serviceName: 'FedEx Ground',
    serviceCode: 'FEDEX_GROUND',
    totalCharge: { amount: 11.0, currency: 'USD' },
    transportationCharge: { amount: 11.0, currency: 'USD' },
    serviceOptionsCharge: { amount: 0, currency: 'USD' },
    guaranteedDelivery: false,
    surcharges: [],
    warnings: [],
};

describe('RateShoppingService', () => {
    let service: RateShoppingService;
    let registry: CarrierRegistryService;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            providers: [RateShoppingService, CarrierRegistryService],
        }).compile();

        service = module.get<RateShoppingService>(RateShoppingService);
        registry = module.get<CarrierRegistryService>(CarrierRegistryService);
    });

    // ── Single Carrier ──────────────────────────────────────────

    it('should return quotes from a single registered carrier', async () => {
        const upsProvider = createMockProvider(CarrierCode.UPS, [
            UPS_GROUND_QUOTE,
            UPS_OVERNIGHT_QUOTE,
        ]);
        registry.register(upsProvider);

        const result = await service.getRates(VALID_RATE_REQUEST);

        expect(result.quotes).toHaveLength(2);
        expect(result.errors).toHaveLength(0);
    });

    it('should sort quotes by totalCharge ascending', async () => {
        const upsProvider = createMockProvider(CarrierCode.UPS, [
            UPS_OVERNIGHT_QUOTE, // 58.50 — more expensive
            UPS_GROUND_QUOTE, // 12.50 — cheaper
        ]);
        registry.register(upsProvider);

        const result = await service.getRates(VALID_RATE_REQUEST);

        expect(result.quotes[0].totalCharge.amount).toBe(12.5);
        expect(result.quotes[1].totalCharge.amount).toBe(58.5);
    });

    // ── Multi-Carrier Parallel Queries ──────────────────────────

    it('should query multiple carriers in parallel and merge results', async () => {
        const upsProvider = createMockProvider(CarrierCode.UPS, [
            UPS_GROUND_QUOTE,
        ]);
        const fedExProvider = createMockProvider(CarrierCode.FEDEX, [
            FEDEX_GROUND_QUOTE,
        ]);
        registry.register(upsProvider);
        registry.register(fedExProvider);

        const result = await service.getRates(VALID_RATE_REQUEST);

        expect(result.quotes).toHaveLength(2);
        // Sorted by price: FedEx $11 < UPS $12.50
        expect(result.quotes[0].carrier).toBe(CarrierCode.FEDEX);
        expect(result.quotes[1].carrier).toBe(CarrierCode.UPS);
    });

    // ── Partial Failure ─────────────────────────────────────────

    it('should return partial results when one carrier fails', async () => {
        const upsProvider = createMockProvider(CarrierCode.UPS, [
            UPS_GROUND_QUOTE,
        ]);
        const failingProvider = createFailingProvider(
            CarrierCode.FEDEX,
            new CarrierError(
                'FedEx service unavailable',
                CarrierErrorCode.SERVICE_UNAVAILABLE,
                CarrierCode.FEDEX,
            ),
        );
        registry.register(upsProvider);
        registry.register(failingProvider);

        const result = await service.getRates(VALID_RATE_REQUEST);

        expect(result.quotes).toHaveLength(1);
        expect(result.quotes[0].carrier).toBe(CarrierCode.UPS);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0].carrier).toBe(CarrierCode.FEDEX);
    });

    // ── Total Failure ───────────────────────────────────────────

    it('should throw when ALL carriers fail', async () => {
        const failingUps = createFailingProvider(
            CarrierCode.UPS,
            new CarrierError(
                'UPS timeout',
                CarrierErrorCode.TIMEOUT,
                CarrierCode.UPS,
            ),
        );
        registry.register(failingUps);

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.CARRIER_API_ERROR,
        });
    });

    it('should include all carrier errors in the thrown error details', async () => {
        const failingUps = createFailingProvider(
            CarrierCode.UPS,
            new CarrierError(
                'UPS down',
                CarrierErrorCode.SERVICE_UNAVAILABLE,
                CarrierCode.UPS,
            ),
        );
        const failingFedEx = createFailingProvider(
            CarrierCode.FEDEX,
            new CarrierError(
                'FedEx down',
                CarrierErrorCode.NETWORK_ERROR,
                CarrierCode.FEDEX,
            ),
        );
        registry.register(failingUps);
        registry.register(failingFedEx);

        try {
            await service.getRates(VALID_RATE_REQUEST);
            fail('Expected CarrierError');
        } catch (error) {
            const carrierError = error as CarrierError;
            expect(carrierError.details).toBeDefined();
            expect(carrierError.message).toContain('UPS');
            expect(carrierError.message).toContain('FedEx');
        }
    });

    // ── No Providers ────────────────────────────────────────────

    it('should throw when no carriers are registered', async () => {
        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.VALIDATION_ERROR,
        });
    });

    // ── Zod Validation ──────────────────────────────────────────

    it('should reject request with missing origin', async () => {
        registry.register(
            createMockProvider(CarrierCode.UPS, [UPS_GROUND_QUOTE]),
        );

        const badRequest = {
            destination: VALID_RATE_REQUEST.destination,
            packages: VALID_RATE_REQUEST.packages,
        } as any;

        await expect(service.getRates(badRequest)).rejects.toMatchObject({
            code: CarrierErrorCode.VALIDATION_ERROR,
        });
    });

    it('should reject request with empty packages array', async () => {
        registry.register(
            createMockProvider(CarrierCode.UPS, [UPS_GROUND_QUOTE]),
        );

        const badRequest = {
            ...VALID_RATE_REQUEST,
            packages: [],
        };

        await expect(service.getRates(badRequest)).rejects.toMatchObject({
            code: CarrierErrorCode.VALIDATION_ERROR,
        });
    });

    it('should reject request with negative weight', async () => {
        registry.register(
            createMockProvider(CarrierCode.UPS, [UPS_GROUND_QUOTE]),
        );

        const badRequest = {
            ...VALID_RATE_REQUEST,
            packages: [
                {
                    weight: { value: -1, unit: 'LB' as const },
                    packagingType: 'CUSTOM',
                },
            ],
        };

        await expect(service.getRates(badRequest)).rejects.toMatchObject({
            code: CarrierErrorCode.VALIDATION_ERROR,
        });
    });

    it('should include validation error details in the thrown error', async () => {
        registry.register(
            createMockProvider(CarrierCode.UPS, [UPS_GROUND_QUOTE]),
        );

        const badRequest = {
            origin: { ...VALID_RATE_REQUEST.origin, countryCode: 'TOOLONG' },
            destination: VALID_RATE_REQUEST.destination,
            packages: VALID_RATE_REQUEST.packages,
        };

        try {
            await service.getRates(badRequest);
            fail('Expected CarrierError');
        } catch (error) {
            const carrierError = error as CarrierError;
            expect(carrierError.code).toBe(CarrierErrorCode.VALIDATION_ERROR);
            expect(carrierError.details).toBeDefined();
            expect(carrierError.details!['validationErrors']).toBeDefined();
        }
    });

    // ── getRatesFromCarrier ─────────────────────────────────────

    it('should get rates from a specific carrier', async () => {
        const upsProvider = createMockProvider(CarrierCode.UPS, [
            UPS_GROUND_QUOTE,
        ]);
        registry.register(upsProvider);

        const quotes = await service.getRatesFromCarrier(
            CarrierCode.UPS,
            VALID_RATE_REQUEST,
        );

        expect(quotes).toHaveLength(1);
        expect(quotes[0].carrier).toBe(CarrierCode.UPS);
    });

    it('should throw when carrier is not registered', async () => {
        await expect(
            service.getRatesFromCarrier(CarrierCode.FEDEX, VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.VALIDATION_ERROR,
        });
    });
});
