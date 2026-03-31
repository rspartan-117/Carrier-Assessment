import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { AxiosResponse, AxiosHeaders } from 'axios';
import { UpsRatingService } from '../providers/ups/ups-rating.service';
import { UpsAuthService } from '../providers/ups/ups-auth.service';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';
import { ServiceLevel } from '../models';
import {
    VALID_RATE_REQUEST,
    VALID_RATE_REQUEST_WITH_SERVICE,
    UPS_SHOP_RESPONSE,
    UPS_SINGLE_RATE_RESPONSE,
    UPS_ERROR_RESPONSE_INVALID_ADDRESS,
    UPS_ERROR_RESPONSE_MULTI,
} from './fixtures/ups-api.fixtures';

describe('UpsRatingService', () => {
    let service: UpsRatingService;
    let httpService: HttpService;
    let authService: UpsAuthService;

    const mockConfigService = {
        get: jest.fn((key: string, defaultValue?: string) => {
            const config: Record<string, string> = {
                UPS_API_BASE_URL: 'https://onlinetools.ups.com',
            };
            return config[key] ?? defaultValue;
        }),
    };

    const mockAuthService = {
        getAccessToken: jest.fn().mockResolvedValue('test-bearer-token'),
        refreshToken: jest.fn().mockResolvedValue('refreshed-bearer-token'),
    };

    function makeAxiosResponse<T>(data: T): AxiosResponse<T> {
        return {
            data,
            status: 200,
            statusText: 'OK',
            headers: {},
            config: { headers: new AxiosHeaders() },
        };
    }

    beforeEach(async () => {
        jest.clearAllMocks();

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                UpsRatingService,
                {
                    provide: HttpService,
                    useValue: { post: jest.fn() },
                },
                {
                    provide: ConfigService,
                    useValue: mockConfigService,
                },
                {
                    provide: UpsAuthService,
                    useValue: mockAuthService,
                },
            ],
        }).compile();

        service = module.get<UpsRatingService>(UpsRatingService);
        httpService = module.get<HttpService>(HttpService);
        authService = module.get<UpsAuthService>(UpsAuthService);
    });

    // ── Correct Endpoint Selection ──────────────────────────────

    it('should call /Shop when no serviceLevel is specified', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        await service.getRates(VALID_RATE_REQUEST);

        expect(httpService.post).toHaveBeenCalledWith(
            expect.stringContaining('/Shop'),
            expect.any(Object),
            expect.any(Object),
        );
    });

    it('should call /Rate when serviceLevel is specified', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SINGLE_RATE_RESPONSE)),
        );

        await service.getRates(VALID_RATE_REQUEST_WITH_SERVICE);

        expect(httpService.post).toHaveBeenCalledWith(
            expect.stringContaining('/Rate'),
            expect.any(Object),
            expect.any(Object),
        );
    });

    // ── Request Payload ─────────────────────────────────────────

    it('should include Bearer token in Authorization header', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        await service.getRates(VALID_RATE_REQUEST);

        expect(httpService.post).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(Object),
            expect.objectContaining({
                headers: expect.objectContaining({
                    Authorization: 'Bearer test-bearer-token',
                }),
            }),
        );
    });

    it('should build proper UPS request body with Shipper, ShipTo, ShipFrom, Package', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        await service.getRates(VALID_RATE_REQUEST);

        const requestBody = (httpService.post as jest.Mock).mock.calls[0][1];
        expect(requestBody).toHaveProperty('RateRequest.Shipment.Shipper');
        expect(requestBody).toHaveProperty('RateRequest.Shipment.ShipTo');
        expect(requestBody).toHaveProperty('RateRequest.Shipment.ShipFrom');
        expect(requestBody).toHaveProperty('RateRequest.Shipment.Package');
        expect(requestBody.RateRequest.Shipment.Package).toHaveLength(1);
    });

    // ── Response Parsing ────────────────────────────────────────

    it('should parse Shop response into multiple RateQuotes', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        const quotes = await service.getRates(VALID_RATE_REQUEST);

        expect(quotes).toHaveLength(3);
        expect(quotes[0]).toEqual(
            expect.objectContaining({
                carrier: 'UPS',
                serviceLevel: ServiceLevel.GROUND,
                serviceName: 'UPS Ground',
                serviceCode: '03',
                totalCharge: { amount: 12.5, currency: 'USD' },
            }),
        );
    });

    it('should parse single-service Rate response (non-array RatedShipment)', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SINGLE_RATE_RESPONSE)),
        );

        const quotes = await service.getRates(VALID_RATE_REQUEST_WITH_SERVICE);

        expect(quotes).toHaveLength(1);
        expect(quotes[0].serviceCode).toBe('03');
        expect(quotes[0].totalCharge.amount).toBe(12.5);
    });

    it('should include response-level and shipment-level warnings', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        const quotes = await service.getRates(VALID_RATE_REQUEST);

        // Ground service has both response-level alert + shipment-level alert
        const groundQuote = quotes.find((q) => q.serviceCode === '03');
        expect(groundQuote!.warnings.length).toBeGreaterThanOrEqual(2);
    });

    it('should parse guaranteedDelivery and transitDays', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_SHOP_RESPONSE)),
        );

        const quotes = await service.getRates(VALID_RATE_REQUEST);

        const nextDay = quotes.find((q) => q.serviceCode === '01');
        expect(nextDay!.guaranteedDelivery).toBe(true);
        expect(nextDay!.transitDays).toBe(1);

        const ground = quotes.find((q) => q.serviceCode === '03');
        expect(ground!.guaranteedDelivery).toBe(false);
        expect(ground!.transitDays).toBeUndefined();
    });

    // ── 401 Auto-Retry ──────────────────────────────────────────

    it('should retry exactly once on 401 with refreshed token', async () => {
        const error401 = {
            response: { status: 401, data: {} },
            isAxiosError: true,
            message: 'Unauthorized',
        };

        (httpService.post as jest.Mock)
            .mockReturnValueOnce(throwError(() => error401))
            .mockReturnValueOnce(of(makeAxiosResponse(UPS_SHOP_RESPONSE)));

        const quotes = await service.getRates(VALID_RATE_REQUEST);

        expect(authService.refreshToken).toHaveBeenCalledTimes(1);
        expect(httpService.post).toHaveBeenCalledTimes(2);
        expect(quotes).toHaveLength(3);
    });

    it('should NOT retry more than once on consecutive 401s', async () => {
        const error401 = {
            response: { status: 401, data: {} },
            isAxiosError: true,
            message: 'Unauthorized',
        };

        (httpService.post as jest.Mock)
            .mockReturnValueOnce(throwError(() => error401))
            .mockReturnValueOnce(throwError(() => error401));

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.CARRIER_API_ERROR,
        });

        expect(httpService.post).toHaveBeenCalledTimes(2);
    });

    // ── Error Mapping ───────────────────────────────────────────

    it('should throw TIMEOUT on request timeout', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                code: 'ECONNABORTED',
                message: 'timeout of 15000ms exceeded',
            })),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.TIMEOUT,
            carrier: 'UPS',
            retryable: true,
        });
    });

    it('should throw NETWORK_ERROR when no response status', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                message: 'getaddrinfo ENOTFOUND onlinetools.ups.com',
            })),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.NETWORK_ERROR,
            retryable: true,
        });
    });

    it('should throw RATE_LIMIT_EXCEEDED on 429', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                response: { status: 429, data: {} },
                isAxiosError: true,
            })),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.RATE_LIMIT_EXCEEDED,
        });
    });

    it('should throw SERVICE_UNAVAILABLE on 5xx', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                response: { status: 503, data: {} },
                isAxiosError: true,
            })),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.SERVICE_UNAVAILABLE,
            retryable: true,
        });
    });

    it('should extract UPS-specific error messages on 4xx', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                response: {
                    status: 400,
                    data: UPS_ERROR_RESPONSE_INVALID_ADDRESS,
                },
                isAxiosError: true,
            })),
        );

        try {
            await service.getRates(VALID_RATE_REQUEST);
            fail('Expected CarrierError');
        } catch (error) {
            expect(error).toBeInstanceOf(CarrierError);
            const carrierError = error as CarrierError;
            expect(carrierError.code).toBe(CarrierErrorCode.CARRIER_API_ERROR);
            expect(carrierError.message).toContain('00000');
        }
    });

    it('should concatenate multiple UPS errors', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => ({
                response: {
                    status: 400,
                    data: UPS_ERROR_RESPONSE_MULTI,
                },
                isAxiosError: true,
            })),
        );

        try {
            await service.getRates(VALID_RATE_REQUEST);
            fail('Expected CarrierError');
        } catch (error) {
            const carrierError = error as CarrierError;
            expect(carrierError.message).toContain('unavailable');
            expect(carrierError.message).toContain('150');
        }
    });

    // ── Malformed Responses ─────────────────────────────────────

    it('should throw MALFORMED_RESPONSE on empty response body', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse({})),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.MALFORMED_RESPONSE,
        });
    });

    it('should throw MALFORMED_RESPONSE when RatedShipment is missing', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(
                makeAxiosResponse({
                    RateResponse: {
                        Response: {
                            ResponseStatus: {
                                Code: '1',
                                Description: 'Success',
                            },
                        },
                    },
                }),
            ),
        );

        await expect(
            service.getRates(VALID_RATE_REQUEST),
        ).rejects.toMatchObject({
            code: CarrierErrorCode.MALFORMED_RESPONSE,
        });
    });
});
