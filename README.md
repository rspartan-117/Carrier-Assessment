# Carrier Integration Service

A multi-carrier shipping rate-shopping service built with NestJS. Currently implements the **UPS Rating API v2403** with an extensible architecture that supports adding FedEx, USPS, DHL, or any other carrier without modifying existing code.

---

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment file and add your UPS credentials
cp .env.example .env

# Run tests (no credentials needed — all carrier calls are mocked)
npm test

# Start in development mode
npm run start:dev

# Swagger docs available at http://localhost:4000/api
```

---

## Table of Contents

- [Architecture](#architecture)
- [Design Decisions](#design-decisions)
- [Setup & Configuration](#setup--configuration)
- [API Usage](#api-usage)
- [Running Tests](#running-tests)
- [Adding a New Carrier](#adding-a-new-carrier)
- [What I Would Improve](#what-i-would-improve)

---

## Architecture

```
src/
├── carrier/
│   ├── models/                 # Carrier-agnostic domain types + Zod schemas
│   │   ├── address.model.ts
│   │   ├── package.model.ts
│   │   ├── rate.model.ts
│   │   └── index.ts
│   ├── interfaces/             # CarrierProvider interface (strategy pattern)
│   │   └── carrier-provider.interface.ts
│   ├── errors/                 # Structured CarrierError with error codes
│   │   └── carrier.error.ts
│   ├── services/               # Core orchestration layer
│   │   ├── carrier-registry.service.ts   # Registry pattern — register/lookup
│   │   └── rate-shopping.service.ts      # Parallel multi-carrier rate queries
│   ├── providers/
│   │   └── ups/                # UPS-specific implementation (adapter pattern)
│   │       ├── ups-api.types.ts          # Raw UPS JSON types
│   │       ├── ups.constants.ts          # Service code mappings
│   │       ├── ups-auth.service.ts       # OAuth 2.0 client-credentials flow
│   │       ├── ups-mapper.ts             # Domain ↔ UPS type conversion
│   │       ├── ups-rating.service.ts     # UPS Rating API HTTP client
│   │       └── ups-carrier.provider.ts   # Implements CarrierProvider
│   ├── dto/                    # NestJS request/response DTOs
│   │   ├── rate-request.dto.ts
│   │   └── rate-response.dto.ts
│   ├── __tests__/              # Integration + unit tests
│   │   ├── fixtures/
│   │   │   └── ups-api.fixtures.ts
│   │   ├── ups-auth.integration.spec.ts
│   │   ├── ups-rating.integration.spec.ts
│   │   ├── ups-mapper.spec.ts
│   │   └── rate-shopping.integration.spec.ts
│   ├── carrier.controller.ts   # POST /carrier/rates endpoint
│   └── carrier.module.ts       # NestJS module with OnModuleInit registration
├── filters/
│   └── global-exception.filter.ts
├── app.module.ts
├── app.controller.ts
├── app.service.ts
├── logging.interceptor.ts
└── main.ts
```

### Key Patterns

| Pattern         | Where                       | Why                                                                                                                                |
| --------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Strategy**    | `CarrierProvider` interface | Each carrier implements a common interface so the orchestrator doesn't know or care about carrier internals                        |
| **Registry**    | `CarrierRegistryService`    | Carriers register themselves at startup; consumers look up providers by code or by operation                                       |
| **Adapter**     | `ups-mapper.ts`             | Pure functions convert between carrier-agnostic domain models and UPS-specific JSON — no leaky abstractions                        |
| **Token Cache** | `UpsAuthService`            | Tokens are cached in memory, refreshed on expiry (with 60s buffer), and concurrent refreshes are collapsed into a single HTTP call |

---

## Design Decisions

### 1. Zod + class-validator (dual validation)

- **Zod schemas** validate at the service boundary (runtime shape guarantee before any network call)
- **class-validator decorators** handle the NestJS DTO/pipe layer (auto 400 on bad requests)
- This avoids silent truncation and catches issues before they hit UPS

### 2. Carrier-agnostic domain models

All callers work with `RateRequest`, `RateQuote`, `ServiceLevel`, etc. — never with UPS-specific JSON. This means:

- Switching carriers is transparent to the frontend
- Adding a carrier is purely additive (OCP)
- Tests can use the same fixtures regardless of carrier

### 3. Structured error codes

`CarrierError` carries a machine-readable `CarrierErrorCode` (e.g. `TIMEOUT`, `RATE_LIMIT_EXCEEDED`, `CARRIER_API_ERROR`) plus optional `details`, `httpStatus`, and `retryable` flag. The controller maps these to proper HTTP statuses.

### 4. OAuth token lifecycle

- Tokens are cached with a **60-second expiry buffer** to prevent stale-token 401s
- On 401 during rating, the service **automatically refreshes and retries once**
- Concurrent callers share a single pending refresh (via promise coalescence)

### 5. Rate vs Shop request type

- When a `serviceLevel` is specified, we send a **Rate** request (single service, exact price)
- When no service level is given, we send a **Shop** request (all available services returned)

### 6. Partial failure tolerance

`RateShoppingService` uses `Promise.allSettled` to query all carriers in parallel. If one carrier fails but others succeed, the caller gets the successful quotes plus a list of per-carrier errors.

---

## Setup & Configuration

### Environment Variables

Add these to your `.env` (see `.env.example`):

```bash
# Required
UPS_CLIENT_ID=your-ups-client-id
UPS_CLIENT_SECRET=your-ups-client-secret

# Optional (defaults to production)
UPS_API_BASE_URL=https://onlinetools.ups.com
```

Obtain credentials from the [UPS Developer Portal](https://developer.ups.com/apps).

---

## API Usage

### `POST /carrier/rates`

Fetch normalized rate quotes from all registered carriers.

**Request Body:**

```json
{
    "origin": {
        "name": "Acme Corp",
        "street1": "123 Main St",
        "city": "New York",
        "state": "NY",
        "postalCode": "10001",
        "countryCode": "US"
    },
    "destination": {
        "name": "Jane Doe",
        "street1": "456 Oak Ave",
        "city": "Los Angeles",
        "state": "CA",
        "postalCode": "90001",
        "countryCode": "US",
        "isResidential": true
    },
    "packages": [
        {
            "weight": { "value": 5.0, "unit": "LB" },
            "dimensions": {
                "length": 12,
                "width": 8,
                "height": 6,
                "unit": "IN"
            }
        }
    ]
}
```

**Optional fields:**

- `serviceLevel` — e.g. `"GROUND"`, `"OVERNIGHT"`, `"TWO_DAY"` (omit to shop all)
- `carrier` — e.g. `"UPS"` (omit to query all registered carriers)

**Response (200):**

```json
{
    "quotes": [
        {
            "carrier": "UPS",
            "serviceLevel": "GROUND",
            "serviceName": "UPS Ground",
            "serviceCode": "03",
            "totalCharge": { "amount": 12.5, "currency": "USD" },
            "transportationCharge": { "amount": 12.5, "currency": "USD" },
            "serviceOptionsCharge": { "amount": 0.0, "currency": "USD" },
            "guaranteedDelivery": false,
            "billingWeight": { "value": 5.0, "unit": "LBS" },
            "surcharges": [],
            "warnings": [
                "Your invoice may vary from the displayed reference rates"
            ]
        }
    ],
    "errors": []
}
```

---

## Running Tests

```bash
# Run carrier tests only
npx jest --testPathPatterns=carrier

# Run all tests
npm test

# With coverage
npm run test:cov
```

Tests use `@nestjs/testing` with mocked `HttpService` — no network calls, no UPS credentials needed.

---

## Adding a New Carrier

1. **Create provider files** under `src/carrier/providers/<carrier>/`:
    - `<carrier>-auth.service.ts` (if the carrier has its own auth)
    - `<carrier>-mapper.ts` (domain ↔ raw API types)
    - `<carrier>-rating.service.ts` (HTTP client)
    - `<carrier>-carrier.provider.ts` (implements `CarrierProvider`)

2. **Add providers** to `carrier.module.ts`:

    ```ts
    providers: [
      // ... existing
      FedExAuthService,
      FedExRatingService,
      FedExCarrierProvider,
    ],
    ```

3. **Register** in `onModuleInit()`:
    ```ts
    this.registry.register(this.fedExProvider);
    ```

No changes to existing UPS code, the controller, or the rate-shopping service are needed.

---

## What I Would Improve

Given more time, here is what I would add:

1. **Circuit breaker** — wrap each carrier's HTTP calls in a circuit breaker (e.g. `opossum`) to fail fast when a carrier is consistently down
2. **Response caching** — cache rate responses in Redis with a short TTL (30–60s) keyed on origin+destination+packages hash
3. **Retry with exponential backoff** — instead of a single 401 retry, implement configurable retry policies per carrier
4. **Rate limiting on our end** — track outgoing request counts per carrier to stay within their rate limits proactively
5. **Webhook / async flow** — for carriers with slow APIs, support async rate requests with webhook callbacks
6. **OpenTelemetry tracing** — instrument each carrier call with spans for observability
7. **Contract tests** — record real UPS responses and replay them as contract tests to catch API drift
8. **Label generation + tracking** — the `CarrierProvider` interface already defines `LABEL` and `TRACK` operations; implementing them follows the same pattern
