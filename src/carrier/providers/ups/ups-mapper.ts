import {
    RateRequest,
    RateQuote,
    CarrierCode,
    ServiceLevel,
    Address,
    Package,
} from '../../models';
import {
    UpsRateRequestBody,
    UpsRatedShipment,
    UpsAddress,
    UpsPackage,
    UpsCharge,
    UpsRateResponseBody,
} from './ups-api.types';
import {
    UPS_SERVICE_CODE_MAP,
    SERVICE_LEVEL_TO_UPS_CODE,
    UPS_PACKAGING_TYPES,
} from './ups.constants';
import { CarrierError, CarrierErrorCode } from '../../errors/carrier.error';

/**
 * Pure mapping functions between carrier-agnostic domain models and UPS API types.
 * No side effects, no I/O — easy to unit-test independently.
 */

// ──────────────────────────────────────────────────────────────────
// DOMAIN → UPS (request building)
// ──────────────────────────────────────────────────────────────────

export function buildUpsRateRequest(
    request: RateRequest,
    requestType: 'Rate' | 'Shop',
): UpsRateRequestBody {
    const body: UpsRateRequestBody = {
        RateRequest: {
            Request: {
                SubVersion: '2403',
                TransactionReference: {
                    CustomerContext: 'carrier-integration-service',
                },
            },
            Shipment: {
                Shipper: {
                    Name:
                        request.origin.company ||
                        request.origin.name ||
                        'Shipper',
                    ShipperNumber: request.shipperAccountNumber || '',
                    Address: mapAddressToUps(request.origin),
                },
                ShipTo: {
                    Name:
                        request.destination.name ||
                        request.destination.company ||
                        'Recipient',
                    Address: {
                        ...mapAddressToUps(request.destination),
                        // Only set indicator when explicitly residential
                        ...(request.destination.isResidential === true && {
                            ResidentialAddressIndicator: '',
                        }),
                    },
                },
                ShipFrom: {
                    Name:
                        request.origin.name ||
                        request.origin.company ||
                        'Shipper',
                    Address: mapAddressToUps(request.origin),
                },
                Package: request.packages.map(mapPackageToUps),
            },
        },
    };

    // If a specific service is requested, include the Service element
    if (request.serviceLevel && requestType === 'Rate') {
        const upsCode = SERVICE_LEVEL_TO_UPS_CODE[request.serviceLevel];
        if (upsCode) {
            body.RateRequest.Shipment.Service = {
                Code: upsCode,
                Description: '',
            };
        }
    }

    return body;
}

function mapAddressToUps(address: Address): UpsAddress {
    const addressLines: string[] = [address.street1];
    if (address.street2) addressLines.push(address.street2);
    if (address.street3) addressLines.push(address.street3);

    return {
        AddressLine: addressLines,
        City: address.city,
        StateProvinceCode: address.state,
        PostalCode: address.postalCode,
        CountryCode: address.countryCode,
    };
}

function mapPackageToUps(pkg: Package): UpsPackage {
    const packagingCode =
        UPS_PACKAGING_TYPES[pkg.packagingType || 'CUSTOM'] || '02';

    const upsPackage: UpsPackage = {
        PackagingType: {
            Code: packagingCode,
            Description: pkg.packagingType || 'Package',
        },
        PackageWeight: {
            UnitOfMeasurement: {
                Code: pkg.weight.unit === 'KG' ? 'KGS' : 'LBS',
                Description: pkg.weight.unit === 'KG' ? 'Kilograms' : 'Pounds',
            },
            Weight: pkg.weight.value.toFixed(1),
        },
    };

    if (pkg.dimensions) {
        upsPackage.Dimensions = {
            UnitOfMeasurement: {
                Code: pkg.dimensions.unit,
                Description:
                    pkg.dimensions.unit === 'IN' ? 'Inches' : 'Centimeters',
            },
            Length: pkg.dimensions.length.toFixed(1),
            Width: pkg.dimensions.width.toFixed(1),
            Height: pkg.dimensions.height.toFixed(1),
        };
    }

    return upsPackage;
}

// ──────────────────────────────────────────────────────────────────
// UPS → DOMAIN (response parsing)
// ──────────────────────────────────────────────────────────────────

/**
 * Parse a full UPS RateResponse into normalized RateQuotes.
 * Handles both single-service (Rate) and multi-service (Shop) responses.
 */
export function parseUpsRateResponse(body: UpsRateResponseBody): RateQuote[] {
    if (!body?.RateResponse?.RatedShipment) {
        throw new CarrierError(
            'UPS API returned an empty or malformed RateResponse',
            CarrierErrorCode.MALFORMED_RESPONSE,
            CarrierCode.UPS,
        );
    }

    // Normalise to array — single-service "Rate" returns a single object
    const shipments = Array.isArray(body.RateResponse.RatedShipment)
        ? body.RateResponse.RatedShipment
        : [body.RateResponse.RatedShipment];

    // Collect any response-level alerts
    const responseWarnings =
        body.RateResponse.Response.Alert?.map((a) => a.Description) || [];

    return shipments.map((shipment) =>
        mapRatedShipmentToQuote(shipment, responseWarnings),
    );
}

function mapRatedShipmentToQuote(
    shipment: UpsRatedShipment,
    responseWarnings: string[],
): RateQuote {
    const serviceCode = shipment.Service.Code;
    const serviceMapping = UPS_SERVICE_CODE_MAP[serviceCode];

    const serviceLevel = serviceMapping?.serviceLevel ?? ServiceLevel.GROUND;
    const serviceName =
        serviceMapping?.serviceName ??
        shipment.Service.Description ??
        `UPS Service ${serviceCode}`;

    // Merge response-level and shipment-level alerts
    const warnings = [
        ...responseWarnings,
        ...(shipment.RatedShipmentAlert?.map((a) => a.Description) || []),
    ];

    return {
        carrier: CarrierCode.UPS,
        serviceLevel,
        serviceName,
        serviceCode,
        totalCharge: parseCharge(shipment.TotalCharges),
        transportationCharge: parseCharge(shipment.TransportationCharges),
        serviceOptionsCharge: parseCharge(shipment.ServiceOptionsCharges),
        transitDays: shipment.GuaranteedDelivery?.BusinessDaysInTransit
            ? parseInt(shipment.GuaranteedDelivery.BusinessDaysInTransit, 10)
            : undefined,
        guaranteedDelivery: !!shipment.GuaranteedDelivery,
        billingWeight: {
            value: parseFloat(shipment.BillingWeight.Weight),
            unit: shipment.BillingWeight.UnitOfMeasurement.Code,
        },
        surcharges: [],
        warnings,
    };
}

function parseCharge(charge: UpsCharge): { amount: number; currency: string } {
    return {
        amount: parseFloat(charge.MonetaryValue),
        currency: charge.CurrencyCode,
    };
}
