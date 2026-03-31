import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { RateRequest, RateQuote, CarrierCode } from '../../models';
import { CarrierError, CarrierErrorCode } from '../../errors/carrier.error';
import { UpsAuthService } from './ups-auth.service';
import { buildUpsRateRequest, parseUpsRateResponse } from './ups-mapper';
import { UpsRateResponseBody, UpsErrorResponseBody } from './ups-api.types';
import { UPS_RATING_API_VERSION, UPS_HTTP_TIMEOUT_MS } from './ups.constants';

/**
 * UPS Rating API client.
 *
 * Handles:
 * - Building the correct UPS HTTP request (Rate vs Shop)
 * - Attaching the OAuth bearer token
 * - Automatic token refresh on 401
 * - Translating HTTP / carrier errors into `CarrierError`
 * - Parsing the response via the mapper
 *
 * To add another UPS operation (e.g. label purchase), create a new
 * service file (ups-label.service.ts) that follows the same pattern.
 */
@Injectable()
export class UpsRatingService {
    private readonly logger = new Logger(UpsRatingService.name);

    constructor(
        private readonly httpService: HttpService,
        private readonly configService: ConfigService,
        private readonly authService: UpsAuthService,
    ) {}

    /**
     * Fetch rates from the UPS Rating API.
     *
     * @param request  Carrier-agnostic, already-validated rate request
     * @returns        Normalised rate quotes
     */
    async getRates(request: RateRequest): Promise<RateQuote[]> {
        // Decide request type: specific service → Rate, all services → Shop
        const requestType = request.serviceLevel ? 'Rate' : 'Shop';
        const upsBody = buildUpsRateRequest(request, requestType);

        const baseUrl = this.configService.get<string>(
            'UPS_API_BASE_URL',
            'https://onlinetools.ups.com',
        );
        const url = `${baseUrl}/api/rating/${UPS_RATING_API_VERSION}/${requestType}`;

        return this.executeWithAuth(url, upsBody);
    }

    // ──────────────────────────────────────────────────────────────
    // Private helpers
    // ──────────────────────────────────────────────────────────────

    /**
     * Execute the rating request with automatic token refresh on 401.
     */
    private async executeWithAuth(
        url: string,
        body: unknown,
        isRetry = false,
    ): Promise<RateQuote[]> {
        const token = await this.authService.getAccessToken();

        try {
            this.logger.log(`UPS Rating → ${url}`);

            const response = await firstValueFrom(
                this.httpService.post<UpsRateResponseBody>(url, body, {
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                        transId: `txn_${Date.now()}`,
                        transactionSrc: 'carrier-integration-service',
                    },
                    timeout: UPS_HTTP_TIMEOUT_MS,
                }),
            );

            return parseUpsRateResponse(response.data);
        } catch (error) {
            // Re-throw known CarrierErrors (e.g. from parseUpsRateResponse)
            if (error instanceof CarrierError) throw error;

            return this.handleAxiosError(error, url, body, isRetry);
        }
    }

    /**
     * Map axios errors to `CarrierError` with proper codes.
     */
    private async handleAxiosError(
        error: any,
        url: string,
        body: unknown,
        isRetry: boolean,
    ): Promise<RateQuote[]> {
        const status: number | undefined = error?.response?.status;
        const responseData: any = error?.response?.data;

        // ── Timeout ──
        if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
            throw new CarrierError(
                'UPS Rating API request timed out',
                CarrierErrorCode.TIMEOUT,
                CarrierCode.UPS,
                undefined,
                undefined,
                true,
            );
        }

        // ── Network error (DNS, socket) ──
        if (!status) {
            throw new CarrierError(
                `UPS Rating API network error: ${error.message || 'Connection failed'}`,
                CarrierErrorCode.NETWORK_ERROR,
                CarrierCode.UPS,
                undefined,
                undefined,
                true,
            );
        }

        // ── 401 — token expired; retry once with a fresh token ──
        if (status === 401 && !isRetry) {
            this.logger.warn(
                'UPS returned 401 — refreshing OAuth token and retrying',
            );
            await this.authService.refreshToken();
            return this.executeWithAuth(url, body, true);
        }

        // ── 429 — rate limited ──
        if (status === 429) {
            throw new CarrierError(
                'UPS Rate limit exceeded',
                CarrierErrorCode.RATE_LIMIT_EXCEEDED,
                CarrierCode.UPS,
                429,
                undefined,
                true,
            );
        }

        // ── 5xx — service unavailable ──
        if (status >= 500) {
            throw new CarrierError(
                `UPS Rating API server error (${status})`,
                CarrierErrorCode.SERVICE_UNAVAILABLE,
                CarrierCode.UPS,
                status,
                undefined,
                true,
            );
        }

        // ── 4xx with structured UPS error body ──
        const upsErrors = this.extractUpsErrors(responseData);
        if (upsErrors.length > 0) {
            throw new CarrierError(
                upsErrors.map((e) => e.message).join('; '),
                CarrierErrorCode.CARRIER_API_ERROR,
                CarrierCode.UPS,
                status,
                { upsErrors },
            );
        }

        // ── Catch-all ──
        throw new CarrierError(
            `UPS Rating API error (HTTP ${status})`,
            CarrierErrorCode.CARRIER_API_ERROR,
            CarrierCode.UPS,
            status,
        );
    }

    private extractUpsErrors(
        data: any,
    ): Array<{ code: string; message: string }> {
        if (!data) return [];

        // UPS error envelope: { response: { errors: [...] } }
        const errors = data?.response?.errors;
        if (Array.isArray(errors)) {
            return errors.map((e: any) => ({
                code: String(e.code ?? ''),
                message: String(e.message ?? 'Unknown UPS error'),
            }));
        }

        return [];
    }
}
