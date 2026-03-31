import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { AxiosResponse, AxiosHeaders } from 'axios';
import { UpsAuthService } from '../providers/ups/ups-auth.service';
import { CarrierError, CarrierErrorCode } from '../errors/carrier.error';
import {
    UPS_OAUTH_TOKEN_RESPONSE,
    UPS_OAUTH_SHORT_LIVED_TOKEN,
} from './fixtures/ups-api.fixtures';

describe('UpsAuthService', () => {
    let service: UpsAuthService;
    let httpService: HttpService;

    const mockConfigService = {
        get: jest.fn((key: string, defaultValue?: string) => {
            const config: Record<string, string> = {
                UPS_CLIENT_ID: 'test-client-id',
                UPS_CLIENT_SECRET: 'test-client-secret',
                UPS_API_BASE_URL: 'https://onlinetools.ups.com',
            };
            return config[key] ?? defaultValue;
        }),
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
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                UpsAuthService,
                {
                    provide: HttpService,
                    useValue: { post: jest.fn() },
                },
                {
                    provide: ConfigService,
                    useValue: mockConfigService,
                },
            ],
        }).compile();

        service = module.get<UpsAuthService>(UpsAuthService);
        httpService = module.get<HttpService>(HttpService);
        service.clearCache();
    });

    // ── Token Acquisition ───────────────────────────────────────

    it('should acquire a token on first call', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
        );

        const token = await service.getAccessToken();

        expect(token).toBe(UPS_OAUTH_TOKEN_RESPONSE.access_token);
        expect(httpService.post).toHaveBeenCalledTimes(1);
        expect(httpService.post).toHaveBeenCalledWith(
            'https://onlinetools.ups.com/security/v1/oauth/token',
            'grant_type=client_credentials',
            expect.objectContaining({
                headers: expect.objectContaining({
                    'Content-Type': 'application/x-www-form-urlencoded',
                }),
            }),
        );
    });

    it('should send Basic auth header with base64 credentials', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
        );

        await service.getAccessToken();

        const expectedCredentials = Buffer.from(
            'test-client-id:test-client-secret',
        ).toString('base64');

        expect(httpService.post).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(String),
            expect.objectContaining({
                headers: expect.objectContaining({
                    Authorization: `Basic ${expectedCredentials}`,
                }),
            }),
        );
    });

    // ── Token Caching ───────────────────────────────────────────

    it('should return cached token on subsequent calls', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
        );

        const token1 = await service.getAccessToken();
        const token2 = await service.getAccessToken();

        expect(token1).toBe(token2);
        expect(httpService.post).toHaveBeenCalledTimes(1); // only one HTTP call
    });

    it('should refresh token when it is about to expire', async () => {
        // First call: short-lived token (30s, but buffer is 60s → effectively expired)
        (httpService.post as jest.Mock).mockReturnValueOnce(
            of(makeAxiosResponse(UPS_OAUTH_SHORT_LIVED_TOKEN)),
        );

        const token1 = await service.getAccessToken();
        expect(token1).toBe(UPS_OAUTH_SHORT_LIVED_TOKEN.access_token);

        // Second call: should detect expiry and acquire a new token
        (httpService.post as jest.Mock).mockReturnValueOnce(
            of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
        );

        const token2 = await service.getAccessToken();
        expect(token2).toBe(UPS_OAUTH_TOKEN_RESPONSE.access_token);
        expect(httpService.post).toHaveBeenCalledTimes(2);
    });

    // ── Forced Refresh ──────────────────────────────────────────

    it('should force-refresh token on refreshToken()', async () => {
        (httpService.post as jest.Mock)
            .mockReturnValueOnce(
                of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
            )
            .mockReturnValueOnce(
                of(
                    makeAxiosResponse({
                        ...UPS_OAUTH_TOKEN_RESPONSE,
                        access_token: 'refreshed-token',
                    }),
                ),
            );

        const token1 = await service.getAccessToken();
        const token2 = await service.refreshToken();

        expect(token1).toBe(UPS_OAUTH_TOKEN_RESPONSE.access_token);
        expect(token2).toBe('refreshed-token');
        expect(httpService.post).toHaveBeenCalledTimes(2);
    });

    // ── Concurrent Refresh Guard ────────────────────────────────

    it('should make only one HTTP call for concurrent refreshes', async () => {
        let resolveHttp!: () => void;
        const gate = new Promise<void>((r) => {
            resolveHttp = r;
        });

        (httpService.post as jest.Mock).mockImplementation(() => {
            // Return an Observable that waits for the gate to open
            return new (require('rxjs').Observable)((subscriber: any) => {
                gate.then(() => {
                    subscriber.next(
                        makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE),
                    );
                    subscriber.complete();
                });
            });
        });

        // Start two concurrent refreshes
        const p1 = service.refreshToken();
        const p2 = service.refreshToken();

        // Open the gate so the single HTTP call completes
        resolveHttp();

        const [t1, t2] = await Promise.all([p1, p2]);
        expect(t1).toBe(t2);
        expect(httpService.post).toHaveBeenCalledTimes(1);
    });

    // ── Error Handling ──────────────────────────────────────────

    it('should throw AUTHENTICATION_FAILED when credentials are missing', async () => {
        const noCredsConfig = {
            get: jest.fn(() => undefined),
        };

        const module = await Test.createTestingModule({
            providers: [
                UpsAuthService,
                { provide: HttpService, useValue: { post: jest.fn() } },
                { provide: ConfigService, useValue: noCredsConfig },
            ],
        }).compile();

        const svc = module.get<UpsAuthService>(UpsAuthService);

        await expect(svc.getAccessToken()).rejects.toThrow(CarrierError);
        await expect(svc.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.AUTHENTICATION_FAILED,
        });
    });

    it('should throw AUTHENTICATION_FAILED on 401 response', async () => {
        const axiosError = {
            response: { status: 401, data: {} },
            isAxiosError: true,
            message: 'Request failed with status code 401',
        };

        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => axiosError),
        );

        await expect(service.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.AUTHENTICATION_FAILED,
            carrier: 'UPS',
        });
    });

    it('should throw RATE_LIMIT_EXCEEDED on 429 response', async () => {
        const axiosError = {
            response: { status: 429, data: {} },
            isAxiosError: true,
            message: 'Request failed with status code 429',
        };

        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => axiosError),
        );

        await expect(service.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.RATE_LIMIT_EXCEEDED,
            retryable: true,
        });
    });

    it('should throw TIMEOUT on request timeout', async () => {
        const timeoutError = {
            code: 'ECONNABORTED',
            message: 'timeout of 15000ms exceeded',
        };

        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => timeoutError),
        );

        await expect(service.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.TIMEOUT,
            retryable: true,
        });
    });

    it('should throw SERVICE_UNAVAILABLE on 5xx response', async () => {
        const axiosError = {
            response: { status: 503, data: {} },
            isAxiosError: true,
            message: 'Service Unavailable',
        };

        (httpService.post as jest.Mock).mockReturnValue(
            throwError(() => axiosError),
        );

        await expect(service.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.SERVICE_UNAVAILABLE,
            retryable: true,
        });
    });

    it('should throw MALFORMED_RESPONSE when access_token is missing', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse({ status: 'approved' })),
        );

        await expect(service.getAccessToken()).rejects.toMatchObject({
            code: CarrierErrorCode.MALFORMED_RESPONSE,
        });
    });

    // ── clearCache ──────────────────────────────────────────────

    it('should clear cached token on clearCache()', async () => {
        (httpService.post as jest.Mock).mockReturnValue(
            of(makeAxiosResponse(UPS_OAUTH_TOKEN_RESPONSE)),
        );

        await service.getAccessToken();
        service.clearCache();

        await service.getAccessToken();
        expect(httpService.post).toHaveBeenCalledTimes(2);
    });
});
