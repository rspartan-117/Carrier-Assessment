import {
    buildUpsRateRequest,
    parseUpsRateResponse,
} from '../providers/ups/ups-mapper';
import { ServiceLevel, CarrierCode } from '../models';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';
import {
    VALID_RATE_REQUEST,
    VALID_RATE_REQUEST_WITH_SERVICE,
    MULTI_PACKAGE_RATE_REQUEST,
    UPS_SHOP_RESPONSE,
    UPS_SINGLE_RATE_RESPONSE,
    UPS_MALFORMED_RESPONSE_EMPTY,
    UPS_MALFORMED_RESPONSE_NO_SHIPMENT,
} from './fixtures/ups-api.fixtures';

describe('UPS Mapper', () => {
    // ── buildUpsRateRequest ─────────────────────────────────────

    describe('buildUpsRateRequest', () => {
        it('should build a Shop request when requestType is Shop', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');

            expect(result.RateRequest.Shipment.Shipper.Address.City).toBe(
                'New York',
            );
            expect(result.RateRequest.Shipment.ShipTo.Address.City).toBe(
                'Los Angeles',
            );
            expect(result.RateRequest.Shipment.Service).toBeUndefined();
        });

        it('should include Service element for Rate request with serviceLevel', () => {
            const result = buildUpsRateRequest(
                VALID_RATE_REQUEST_WITH_SERVICE,
                'Rate',
            );

            expect(result.RateRequest.Shipment.Service).toBeDefined();
            expect(result.RateRequest.Shipment.Service!.Code).toBe('03'); // GROUND
        });

        it('should map multiple packages', () => {
            const result = buildUpsRateRequest(
                MULTI_PACKAGE_RATE_REQUEST,
                'Shop',
            );

            expect(result.RateRequest.Shipment.Package).toHaveLength(2);
            expect(
                result.RateRequest.Shipment.Package[0].PackageWeight.Weight,
            ).toBe('5.0');
            expect(
                result.RateRequest.Shipment.Package[1].PackageWeight.Weight,
            ).toBe('10.0');
        });

        it('should map address lines', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');

            expect(
                result.RateRequest.Shipment.Shipper.Address.AddressLine,
            ).toEqual(['123 Main St']);
        });

        it('should set ResidentialAddressIndicator when isResidential is true', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');

            expect(
                result.RateRequest.Shipment.ShipTo.Address
                    .ResidentialAddressIndicator,
            ).toBe('');
        });

        it('should map weight unit LB to LBS', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');
            const pkg = result.RateRequest.Shipment.Package[0];

            expect(pkg.PackageWeight.UnitOfMeasurement.Code).toBe('LBS');
        });

        it('should include dimensions when present', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');
            const pkg = result.RateRequest.Shipment.Package[0];

            expect(pkg.Dimensions).toBeDefined();
            expect(pkg.Dimensions!.Length).toBe('12.0');
            expect(pkg.Dimensions!.Width).toBe('8.0');
            expect(pkg.Dimensions!.Height).toBe('6.0');
        });

        it('should set CustomerContext in TransactionReference', () => {
            const result = buildUpsRateRequest(VALID_RATE_REQUEST, 'Shop');

            expect(
                result.RateRequest.Request.TransactionReference
                    ?.CustomerContext,
            ).toBe('carrier-integration-service');
        });
    });

    // ── parseUpsRateResponse ────────────────────────────────────

    describe('parseUpsRateResponse', () => {
        it('should parse multi-service Shop response', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);

            expect(quotes).toHaveLength(3);
            expect(quotes.map((q) => q.serviceCode)).toEqual([
                '03',
                '02',
                '01',
            ]);
        });

        it('should parse single-service Rate response (non-array)', () => {
            const quotes = parseUpsRateResponse(UPS_SINGLE_RATE_RESPONSE);

            expect(quotes).toHaveLength(1);
            expect(quotes[0].carrier).toBe(CarrierCode.UPS);
        });

        it('should map service codes to correct ServiceLevel', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);

            const ground = quotes.find((q) => q.serviceCode === '03');
            const twoDay = quotes.find((q) => q.serviceCode === '02');
            const nextDay = quotes.find((q) => q.serviceCode === '01');

            expect(ground!.serviceLevel).toBe(ServiceLevel.GROUND);
            expect(twoDay!.serviceLevel).toBe(ServiceLevel.TWO_DAY);
            expect(nextDay!.serviceLevel).toBe(ServiceLevel.OVERNIGHT);
        });

        it('should parse monetary values correctly', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);
            const ground = quotes.find((q) => q.serviceCode === '03');

            expect(ground!.totalCharge).toEqual({
                amount: 12.5,
                currency: 'USD',
            });
            expect(ground!.transportationCharge).toEqual({
                amount: 12.5,
                currency: 'USD',
            });
            expect(ground!.serviceOptionsCharge).toEqual({
                amount: 0,
                currency: 'USD',
            });
        });

        it('should parse billing weight', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);

            expect(quotes[0].billingWeight).toEqual({
                value: 5.0,
                unit: 'LBS',
            });
        });

        it('should parse guaranteed delivery', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);

            const nextDay = quotes.find((q) => q.serviceCode === '01');
            expect(nextDay!.guaranteedDelivery).toBe(true);
            expect(nextDay!.transitDays).toBe(1);

            const ground = quotes.find((q) => q.serviceCode === '03');
            expect(ground!.guaranteedDelivery).toBe(false);
        });

        it('should merge response-level and shipment-level alerts into warnings', () => {
            const quotes = parseUpsRateResponse(UPS_SHOP_RESPONSE);
            const ground = quotes.find((q) => q.serviceCode === '03');

            // Response-level: "Your invoice may vary..."
            // Shipment-level: "Ground rate estimate"
            expect(ground!.warnings).toContain(
                'Your invoice may vary from the displayed reference rates',
            );
            expect(ground!.warnings).toContain('Ground rate estimate');
        });

        it('should throw MALFORMED_RESPONSE on empty body', () => {
            expect(() =>
                parseUpsRateResponse(UPS_MALFORMED_RESPONSE_EMPTY as any),
            ).toThrow(CarrierError);

            try {
                parseUpsRateResponse(UPS_MALFORMED_RESPONSE_EMPTY as any);
            } catch (error) {
                expect((error as CarrierError).code).toBe(
                    CarrierErrorCode.MALFORMED_RESPONSE,
                );
            }
        });

        it('should throw MALFORMED_RESPONSE when RatedShipment is missing', () => {
            expect(() =>
                parseUpsRateResponse(UPS_MALFORMED_RESPONSE_NO_SHIPMENT as any),
            ).toThrow(CarrierError);
        });
    });
});
