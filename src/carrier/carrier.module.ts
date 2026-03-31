import { Module, OnModuleInit } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';

// Controller
import { CarrierController } from './carrier.controller';

// Core services
import { CarrierRegistryService } from './services/carrier-registry.service';
import { RateShoppingService } from './services/rate-shopping.service';

// UPS provider
import { UpsCarrierProvider } from './providers/ups/ups-carrier.provider';
import { UpsAuthService } from './providers/ups/ups-auth.service';
import { UpsRatingService } from './providers/ups/ups-rating.service';

/**
 * Carrier Integration Module.
 *
 * To add a new carrier provider:
 * 1. Create files under `src/carrier/providers/<carrier>/`
 * 2. Add the provider's services to the `providers` array below
 * 3. Register the carrier in `onModuleInit()`
 *
 * No existing carrier code needs to be modified.
 */
@Module({
    imports: [
        ConfigModule,
        HttpModule.register({
            timeout: 15_000,
            maxRedirects: 3,
        }),
    ],
    controllers: [CarrierController],
    providers: [
        // Core
        CarrierRegistryService,
        RateShoppingService,

        // UPS
        UpsAuthService,
        UpsRatingService,
        UpsCarrierProvider,
    ],
    exports: [CarrierRegistryService, RateShoppingService],
})
export class CarrierModule implements OnModuleInit {
    constructor(
        private readonly registry: CarrierRegistryService,
        private readonly upsProvider: UpsCarrierProvider,
    ) {}

    onModuleInit() {
        // Register all carrier providers at startup
        this.registry.register(this.upsProvider);

        // Future carriers register here too:
        // this.registry.register(this.fedExProvider);
        // this.registry.register(this.uspsProvider);
    }
}
