import { ServiceLevel } from '../../models';

/**
 * UPS service code ↔ normalized ServiceLevel mapping.
 *
 * Reference: UPS Service Codes (US Domestic — international codes may differ)
 * https://developer.ups.com/api/reference/rating/v2403
 */
export const UPS_SERVICE_CODE_MAP: Record<
    string,
    { serviceLevel: ServiceLevel; serviceName: string }
> = {
    '01': {
        serviceLevel: ServiceLevel.OVERNIGHT,
        serviceName: 'UPS Next Day Air',
    },
    '02': {
        serviceLevel: ServiceLevel.TWO_DAY,
        serviceName: 'UPS 2nd Day Air',
    },
    '03': {
        serviceLevel: ServiceLevel.GROUND,
        serviceName: 'UPS Ground',
    },
    '07': {
        serviceLevel: ServiceLevel.EXPRESS,
        serviceName: 'UPS Worldwide Express',
    },
    '08': {
        serviceLevel: ServiceLevel.PRIORITY,
        serviceName: 'UPS Worldwide Expedited',
    },
    '11': {
        serviceLevel: ServiceLevel.ECONOMY,
        serviceName: 'UPS Standard',
    },
    '12': {
        serviceLevel: ServiceLevel.THREE_DAY,
        serviceName: 'UPS 3 Day Select',
    },
    '13': {
        serviceLevel: ServiceLevel.OVERNIGHT,
        serviceName: 'UPS Next Day Air Saver',
    },
    '14': {
        serviceLevel: ServiceLevel.OVERNIGHT_EARLY,
        serviceName: 'UPS Next Day Air Early',
    },
    '54': {
        serviceLevel: ServiceLevel.EXPRESS,
        serviceName: 'UPS Worldwide Express Plus',
    },
    '59': {
        serviceLevel: ServiceLevel.TWO_DAY,
        serviceName: 'UPS 2nd Day Air A.M.',
    },
    '65': {
        serviceLevel: ServiceLevel.ECONOMY,
        serviceName: 'UPS Saver',
    },
    '93': {
        serviceLevel: ServiceLevel.GROUND,
        serviceName: 'UPS SurePost',
    },
};

/**
 * Reverse map: ServiceLevel → UPS service code.
 * When a specific service level is requested, we send its UPS code.
 * If multiple codes map to the same level we pick the most common one.
 */
export const SERVICE_LEVEL_TO_UPS_CODE: Record<ServiceLevel, string> = {
    [ServiceLevel.GROUND]: '03',
    [ServiceLevel.THREE_DAY]: '12',
    [ServiceLevel.TWO_DAY]: '02',
    [ServiceLevel.EXPRESS]: '07',
    [ServiceLevel.OVERNIGHT]: '01',
    [ServiceLevel.OVERNIGHT_EARLY]: '14',
    [ServiceLevel.ECONOMY]: '11',
    [ServiceLevel.PRIORITY]: '08',
    [ServiceLevel.FREIGHT]: '03', // Fallback — UPS freight has separate APIs
};

/** UPS packaging type codes */
export const UPS_PACKAGING_TYPES: Record<string, string> = {
    CUSTOM: '02',
    UPS_LETTER: '01',
    UPS_TUBE: '03',
    UPS_PAK: '04',
    UPS_EXPRESS_BOX: '21',
    UPS_25KG_BOX: '24',
    UPS_10KG_BOX: '25',
};

/** Default API version for UPS Rating */
export const UPS_RATING_API_VERSION = 'v2403';

/** Default token expiry buffer in ms (refresh 60s before actual expiry) */
export const UPS_TOKEN_EXPIRY_BUFFER_MS = 60_000;

/** Default HTTP timeout for UPS API calls in ms */
export const UPS_HTTP_TIMEOUT_MS = 15_000;
