import { CarrierCode } from '../models';

/**
 * Structured error codes that callers can match on programmatically.
 */
export enum CarrierErrorCode {
    /** OAuth token acquisition or refresh failed */
    AUTHENTICATION_FAILED = 'AUTHENTICATION_FAILED',
    /** Token was rejected by carrier (401) */
    TOKEN_EXPIRED = 'TOKEN_EXPIRED',
    /** Carrier returned 429 Too Many Requests */
    RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
    /** Input validation failed before any HTTP call */
    VALIDATION_ERROR = 'VALIDATION_ERROR',
    /** Carrier returned a structured error (4xx) */
    CARRIER_API_ERROR = 'CARRIER_API_ERROR',
    /** TCP/DNS/socket-level failure */
    NETWORK_ERROR = 'NETWORK_ERROR',
    /** HTTP request exceeded configured timeout */
    TIMEOUT = 'TIMEOUT',
    /** Carrier response could not be parsed */
    MALFORMED_RESPONSE = 'MALFORMED_RESPONSE',
    /** Carrier returned 503 / Service Unavailable */
    SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
    /** Catch-all for unexpected failures */
    UNKNOWN = 'UNKNOWN',
}

/**
 * Structured error thrown by all carrier operations.
 * Callers can inspect `code`, `carrier`, `httpStatus`, and `details`
 * to build actionable user-facing messages or trigger retries.
 */
export class CarrierError extends Error {
    public readonly name = 'CarrierError';

    constructor(
        message: string,
        public readonly code: CarrierErrorCode,
        public readonly carrier?: CarrierCode,
        public readonly httpStatus?: number,
        public readonly details?: Record<string, unknown>,
        /** Whether the caller may retry the same request */
        public readonly retryable: boolean = false,
    ) {
        super(message);

        // Maintain proper stack trace in V8
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, CarrierError);
        }
    }

    /** Serialise for structured logging / API responses */
    toJSON() {
        return {
            name: this.name,
            code: this.code,
            message: this.message,
            carrier: this.carrier,
            httpStatus: this.httpStatus,
            retryable: this.retryable,
            details: this.details,
        };
    }
}
