import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { CarrierError, CarrierErrorCode } from '../../errors/carrier.error';
import { CarrierCode } from '../../models';
import { UpsOAuthTokenResponse, UpsErrorResponseBody } from './ups-api.types';
import {
    UPS_TOKEN_EXPIRY_BUFFER_MS,
    UPS_HTTP_TIMEOUT_MS,
} from './ups.constants';

interface CachedToken {
    accessToken: string;
    /** Epoch ms when this token becomes invalid */
    expiresAt: number;
}

/**
 * Manages the UPS OAuth 2.0 client-credentials flow.
 *
 * - Acquires tokens on first use
 * - Caches tokens in memory until they are about to expire
 * - Transparently refreshes on expiry or after a 401
 *
 * Thread-safety note: If multiple requests hit `getAccessToken()` while
 * a refresh is in-flight, only ONE HTTP call is made (the pending promise
 * is shared).
 */
@Injectable()
export class UpsAuthService {
    private readonly logger = new Logger(UpsAuthService.name);

    private cachedToken: CachedToken | null = null;
    /** Guards concurrent token refresh requests */
    private pendingRefresh: Promise<string> | null = null;

    constructor(
        private readonly httpService: HttpService,
        private readonly configService: ConfigService,
    ) {}

    /**
     * Return a valid access token, acquiring or refreshing as needed.
     * Callers never need to worry about the OAuth lifecycle.
     */
    async getAccessToken(): Promise<string> {
        if (this.cachedToken && !this.isTokenExpired()) {
            return this.cachedToken.accessToken;
        }
        return this.refreshToken();
    }

    /**
     * Force-refresh the token (e.g. after receiving a 401 from UPS).
     * Safe to call concurrently — only one HTTP request will be made.
     */
    async refreshToken(): Promise<string> {
        if (this.pendingRefresh) {
            return this.pendingRefresh;
        }

        this.pendingRefresh = this.acquireToken().finally(() => {
            this.pendingRefresh = null;
        });

        return this.pendingRefresh;
    }

    /** Clear cached token (useful for testing) */
    clearCache(): void {
        this.cachedToken = null;
        this.pendingRefresh = null;
    }

    // ──────────────────────────────────────────────────────────────
    // Private helpers
    // ──────────────────────────────────────────────────────────────

    private isTokenExpired(): boolean {
        if (!this.cachedToken) return true;
        return (
            Date.now() >=
            this.cachedToken.expiresAt - UPS_TOKEN_EXPIRY_BUFFER_MS
        );
    }

    private async acquireToken(): Promise<string> {
        const clientId = this.configService.get<string>('UPS_CLIENT_ID');
        const clientSecret =
            this.configService.get<string>('UPS_CLIENT_SECRET');
        const baseUrl = this.configService.get<string>(
            'UPS_API_BASE_URL',
            'https://onlinetools.ups.com',
        );

        if (!clientId || !clientSecret) {
            throw new CarrierError(
                'UPS credentials not configured — set UPS_CLIENT_ID and UPS_CLIENT_SECRET',
                CarrierErrorCode.AUTHENTICATION_FAILED,
                CarrierCode.UPS,
            );
        }

        const tokenUrl = `${baseUrl}/security/v1/oauth/token`;
        const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString(
            'base64',
        );

        try {
            this.logger.log('Acquiring UPS OAuth token');

            const response = await firstValueFrom(
                this.httpService.post<UpsOAuthTokenResponse>(
                    tokenUrl,
                    'grant_type=client_credentials',
                    {
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded',
                            Authorization: `Basic ${credentials}`,
                        },
                        timeout: UPS_HTTP_TIMEOUT_MS,
                    },
                ),
            );

            const data = response.data;

            if (!data?.access_token) {
                throw new CarrierError(
                    'UPS OAuth response is missing access_token',
                    CarrierErrorCode.MALFORMED_RESPONSE,
                    CarrierCode.UPS,
                );
            }

            const expiresInMs = parseInt(data.expires_in, 10) * 1000;

            this.cachedToken = {
                accessToken: data.access_token,
                expiresAt: Date.now() + expiresInMs,
            };

            this.logger.log(
                `UPS OAuth token acquired — expires in ${data.expires_in}s`,
            );

            return data.access_token;
        } catch (error) {
            // Re-throw carrier errors as-is
            if (error instanceof CarrierError) throw error;

            // Translate axios errors into structured CarrierErrors
            const axiosError = error as any;
            const status = axiosError?.response?.status;

            if (
                axiosError.code === 'ECONNABORTED' ||
                axiosError.code === 'ETIMEDOUT'
            ) {
                throw new CarrierError(
                    'UPS OAuth token request timed out',
                    CarrierErrorCode.TIMEOUT,
                    CarrierCode.UPS,
                    undefined,
                    undefined,
                    true, // retryable
                );
            }

            if (status === 401 || status === 403) {
                throw new CarrierError(
                    'UPS OAuth credentials are invalid',
                    CarrierErrorCode.AUTHENTICATION_FAILED,
                    CarrierCode.UPS,
                    status,
                );
            }

            if (status === 429) {
                throw new CarrierError(
                    'UPS rate limit exceeded during OAuth token request',
                    CarrierErrorCode.RATE_LIMIT_EXCEEDED,
                    CarrierCode.UPS,
                    429,
                    undefined,
                    true,
                );
            }

            if (status >= 500) {
                throw new CarrierError(
                    'UPS OAuth server error',
                    CarrierErrorCode.SERVICE_UNAVAILABLE,
                    CarrierCode.UPS,
                    status,
                    undefined,
                    true,
                );
            }

            throw new CarrierError(
                `UPS OAuth token acquisition failed: ${axiosError.message || 'Unknown error'}`,
                CarrierErrorCode.NETWORK_ERROR,
                CarrierCode.UPS,
                status,
                undefined,
                true,
            );
        }
    }
}
