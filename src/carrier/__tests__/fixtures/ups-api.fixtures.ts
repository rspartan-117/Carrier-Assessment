import {
    UpsOAuthTokenResponse,
    UpsRateResponseBody,
    UpsErrorResponseBody,
} from '../../providers/ups/ups-api.types';
import { RateRequest, ServiceLevel, CarrierCode } from '../../models/index';

// ──────────────────────────────────────────────────────────────────
// DOMAIN FIXTURES — carrier-agnostic models used as test inputs
// ──────────────────────────────────────────────────────────────────

export const VALID_ORIGIN = {
    name: 'Test Shipper',
    company: 'Acme Corp',
    street1: '123 Main St',
    city: 'New York',
    state: 'NY',
    postalCode: '10001',
    countryCode: 'US',
};

export const VALID_DESTINATION = {
    name: 'Jane Doe',
    street1: '456 Oak Ave',
    city: 'Los Angeles',
    state: 'CA',
    postalCode: '90001',
    countryCode: 'US',
    isResidential: true,
};

export const VALID_PACKAGE = {
    weight: { value: 5.0, unit: 'LB' as const },
    dimensions: {
        length: 12,
        width: 8,
        height: 6,
        unit: 'IN' as const,
    },
    packagingType: 'CUSTOM',
};

export const VALID_RATE_REQUEST: RateRequest = {
    origin: VALID_ORIGIN,
    destination: VALID_DESTINATION,
    packages: [VALID_PACKAGE],
};

export const VALID_RATE_REQUEST_WITH_SERVICE: RateRequest = {
    ...VALID_RATE_REQUEST,
    serviceLevel: ServiceLevel.GROUND,
};

export const MULTI_PACKAGE_RATE_REQUEST: RateRequest = {
    origin: VALID_ORIGIN,
    destination: VALID_DESTINATION,
    packages: [
        VALID_PACKAGE,
        {
            weight: { value: 10.0, unit: 'LB' as const },
            dimensions: {
                length: 20,
                width: 15,
                height: 10,
                unit: 'IN' as const,
            },
            packagingType: 'CUSTOM',
        },
    ],
};

// ──────────────────────────────────────────────────────────────────
// UPS OAUTH RESPONSE FIXTURES
// ──────────────────────────────────────────────────────────────────

export const UPS_OAUTH_TOKEN_RESPONSE: UpsOAuthTokenResponse = {
    token_type: 'Bearer',
    issued_at: '1719424800000',
    client_id: 'test-client-id',
    access_token: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.test-token',
    expires_in: '14399', // ~ 4 hours
    status: 'approved',
};

export const UPS_OAUTH_SHORT_LIVED_TOKEN: UpsOAuthTokenResponse = {
    ...UPS_OAUTH_TOKEN_RESPONSE,
    access_token: 'short-lived-token',
    expires_in: '30', // 30 seconds — will be treated as expired with 60s buffer
};

// ──────────────────────────────────────────────────────────────────
// UPS RATING "SHOP" RESPONSE (multiple services)
// ──────────────────────────────────────────────────────────────────

export const UPS_SHOP_RESPONSE: UpsRateResponseBody = {
    RateResponse: {
        Response: {
            ResponseStatus: {
                Code: '1',
                Description: 'Success',
            },
            Alert: [
                {
                    Code: '110971',
                    Description:
                        'Your invoice may vary from the displayed reference rates',
                },
            ],
        },
        RatedShipment: [
            {
                Service: { Code: '03', Description: 'Ground' },
                BillingWeight: {
                    UnitOfMeasurement: { Code: 'LBS', Description: 'Pounds' },
                    Weight: '5.0',
                },
                TransportationCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '12.50',
                },
                ServiceOptionsCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '0.00',
                },
                TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
                RatedShipmentAlert: [
                    { Code: '110971', Description: 'Ground rate estimate' },
                ],
            },
            {
                Service: { Code: '02', Description: '2nd Day Air' },
                BillingWeight: {
                    UnitOfMeasurement: { Code: 'LBS', Description: 'Pounds' },
                    Weight: '5.0',
                },
                TransportationCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '28.75',
                },
                ServiceOptionsCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '2.00',
                },
                TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '30.75' },
                GuaranteedDelivery: { BusinessDaysInTransit: '2' },
            },
            {
                Service: { Code: '01', Description: 'Next Day Air' },
                BillingWeight: {
                    UnitOfMeasurement: { Code: 'LBS', Description: 'Pounds' },
                    Weight: '5.0',
                },
                TransportationCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '55.00',
                },
                ServiceOptionsCharges: {
                    CurrencyCode: 'USD',
                    MonetaryValue: '3.50',
                },
                TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '58.50' },
                GuaranteedDelivery: {
                    BusinessDaysInTransit: '1',
                    DeliveryByTime: '10:30',
                },
            },
        ],
    },
};

// ──────────────────────────────────────────────────────────────────
// UPS RATING "RATE" RESPONSE (single service — non-array)
// ──────────────────────────────────────────────────────────────────

export const UPS_SINGLE_RATE_RESPONSE: UpsRateResponseBody = {
    RateResponse: {
        Response: {
            ResponseStatus: { Code: '1', Description: 'Success' },
        },
        RatedShipment: {
            Service: { Code: '03', Description: 'Ground' },
            BillingWeight: {
                UnitOfMeasurement: { Code: 'LBS', Description: 'Pounds' },
                Weight: '5.0',
            },
            TransportationCharges: {
                CurrencyCode: 'USD',
                MonetaryValue: '12.50',
            },
            ServiceOptionsCharges: {
                CurrencyCode: 'USD',
                MonetaryValue: '0.00',
            },
            TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '12.50' },
        },
    },
};

// ──────────────────────────────────────────────────────────────────
// UPS ERROR RESPONSES
// ──────────────────────────────────────────────────────────────────

export const UPS_ERROR_RESPONSE_INVALID_ADDRESS: UpsErrorResponseBody = {
    response: {
        errors: [
            {
                code: '111100',
                message: 'The postal code 00000 is invalid for the state NY.',
            },
        ],
    },
};

export const UPS_ERROR_RESPONSE_MULTI: UpsErrorResponseBody = {
    response: {
        errors: [
            {
                code: '111210',
                message:
                    'The requested service is unavailable between the two cities.',
            },
            {
                code: '111035',
                message:
                    'The maximum per package weight for the service is 150 lbs.',
            },
        ],
    },
};

// ──────────────────────────────────────────────────────────────────
// MALFORMED RESPONSES (edge cases)
// ──────────────────────────────────────────────────────────────────

export const UPS_MALFORMED_RESPONSE_EMPTY = {};

export const UPS_MALFORMED_RESPONSE_NO_SHIPMENT = {
    RateResponse: {
        Response: {
            ResponseStatus: { Code: '1', Description: 'Success' },
        },
    },
};
