import {
    Controller,
    Post,
    Body,
    Logger,
    HttpCode,
    HttpStatus,
    HttpException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { RateRequestDto } from './dto/rate-request.dto';
import { RateShoppingResponseDto } from './dto/rate-response.dto';
import { RateShoppingService } from './services/rate-shopping.service';
import { CarrierError, CarrierErrorCode } from './errors/carrier.error';
import { RateRequest } from './models';

@ApiTags('Carrier — Rate Shopping')
@Controller('carrier/rates')
export class CarrierController {
    private readonly logger = new Logger(CarrierController.name);

    constructor(private readonly rateShoppingService: RateShoppingService) {}

    @Post()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get shipping rates',
        description:
            'Fetch normalized rate quotes across all registered carriers. ' +
            'Optionally filter by carrier or service level.',
    })
    @ApiResponse({ status: 200, type: RateShoppingResponseDto })
    @ApiResponse({ status: 400, description: 'Validation error' })
    @ApiResponse({ status: 502, description: 'All carriers failed' })
    async getRates(
        @Body() dto: RateRequestDto,
    ): Promise<RateShoppingResponseDto> {
        try {
            const request = dto as unknown as RateRequest;

            if (dto.carrier) {
                const quotes =
                    await this.rateShoppingService.getRatesFromCarrier(
                        dto.carrier,
                        request,
                    );
                return { quotes, errors: [] };
            }

            const result = await this.rateShoppingService.getRates(request);
            return {
                quotes: result.quotes,
                errors: result.errors.map((e) => ({
                    carrier: e.carrier,
                    code: e.error.code,
                    message: e.error.message,
                })),
            };
        } catch (error) {
            if (error instanceof CarrierError) {
                const status = this.mapErrorToHttpStatus(error.code);
                throw new HttpException(error.toJSON(), status);
            }
            throw error;
        }
    }

    private mapErrorToHttpStatus(code: CarrierErrorCode): number {
        switch (code) {
            case CarrierErrorCode.VALIDATION_ERROR:
                return HttpStatus.BAD_REQUEST;
            case CarrierErrorCode.AUTHENTICATION_FAILED:
            case CarrierErrorCode.TOKEN_EXPIRED:
                return HttpStatus.UNAUTHORIZED;
            case CarrierErrorCode.RATE_LIMIT_EXCEEDED:
                return HttpStatus.TOO_MANY_REQUESTS;
            case CarrierErrorCode.SERVICE_UNAVAILABLE:
                return HttpStatus.SERVICE_UNAVAILABLE;
            case CarrierErrorCode.TIMEOUT:
            case CarrierErrorCode.NETWORK_ERROR:
            case CarrierErrorCode.CARRIER_API_ERROR:
                return HttpStatus.BAD_GATEWAY;
            default:
                return HttpStatus.INTERNAL_SERVER_ERROR;
        }
    }
}
