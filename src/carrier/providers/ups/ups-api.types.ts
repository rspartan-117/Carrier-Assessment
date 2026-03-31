/**
 * Raw UPS API request/response types.
 * These mirror the UPS Rating API v2403 JSON schema exactly.
 * They are NEVER exposed to callers — the mapper converts between
 * these types and the carrier-agnostic domain models.
 *
 * Reference: https://developer.ups.com/api/reference/rating/v2403
 */

// ──────────────────────────────────────────────────────────────────
// REQUEST TYPES
// ──────────────────────────────────────────────────────────────────

export interface UpsRateRequestBody {
    RateRequest: {
        Request: {
            SubVersion?: string;
            TransactionReference?: {
                CustomerContext?: string;
            };
        };
        Shipment: UpsShipment;
    };
}

export interface UpsShipment {
    Shipper: UpsShipper;
    ShipTo: UpsShipEndpoint;
    ShipFrom: UpsShipEndpoint;
    Service?: UpsServiceCode;
    Package: UpsPackage[];
    ShipmentRatingOptions?: {
        NegotiatedRatesIndicator?: string;
    };
}

export interface UpsShipper {
    Name?: string;
    ShipperNumber?: string;
    Address: UpsAddress;
}

export interface UpsShipEndpoint {
    Name?: string;
    Address: UpsAddress;
}

export interface UpsAddress {
    AddressLine?: string[];
    City: string;
    StateProvinceCode: string;
    PostalCode: string;
    CountryCode: string;
    ResidentialAddressIndicator?: string;
}

export interface UpsServiceCode {
    Code: string;
    Description?: string;
}

export interface UpsPackage {
    PackagingType: {
        Code: string;
        Description?: string;
    };
    Dimensions?: {
        UnitOfMeasurement: {
            Code: string;
            Description?: string;
        };
        Length: string;
        Width: string;
        Height: string;
    };
    PackageWeight: {
        UnitOfMeasurement: {
            Code: string;
            Description?: string;
        };
        Weight: string;
    };
}

// ──────────────────────────────────────────────────────────────────
// RESPONSE TYPES
// ──────────────────────────────────────────────────────────────────

export interface UpsRateResponseBody {
    RateResponse: {
        Response: {
            ResponseStatus: {
                Code: string;
                Description: string;
            };
            Alert?: UpsAlert[];
            TransactionReference?: {
                CustomerContext?: string;
            };
        };
        RatedShipment: UpsRatedShipment | UpsRatedShipment[];
    };
}

export interface UpsAlert {
    Code: string;
    Description: string;
}

export interface UpsRatedShipment {
    Service: UpsServiceCode;
    RatedShipmentAlert?: UpsAlert[];
    BillingWeight: {
        UnitOfMeasurement: {
            Code: string;
            Description?: string;
        };
        Weight: string;
    };
    TransportationCharges: UpsCharge;
    ServiceOptionsCharges: UpsCharge;
    TotalCharges: UpsCharge;
    GuaranteedDelivery?: {
        BusinessDaysInTransit?: string;
        DeliveryByTime?: string;
    };
    RatedPackage?: UpsRatedPackage[];
    NegotiatedRateCharges?: {
        TotalCharge: UpsCharge;
    };
}

export interface UpsCharge {
    CurrencyCode: string;
    MonetaryValue: string;
}

export interface UpsRatedPackage {
    TransportationCharges: UpsCharge;
    ServiceOptionsCharges: UpsCharge;
    TotalCharges: UpsCharge;
    Weight: string;
    BillingWeight?: {
        UnitOfMeasurement: {
            Code: string;
            Description?: string;
        };
        Weight: string;
    };
}

// ──────────────────────────────────────────────────────────────────
// ERROR RESPONSE TYPES
// ──────────────────────────────────────────────────────────────────

export interface UpsErrorResponseBody {
    response: {
        errors: UpsApiError[];
    };
}

export interface UpsApiError {
    code: string;
    message: string;
}

// ──────────────────────────────────────────────────────────────────
// OAUTH TYPES
// ──────────────────────────────────────────────────────────────────

export interface UpsOAuthTokenResponse {
    token_type: string;
    issued_at: string;
    client_id: string;
    access_token: string;
    expires_in: string;
    status: string;
}
