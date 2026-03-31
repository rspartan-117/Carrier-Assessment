import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MoneyResponseDto {
    @ApiProperty({ example: 15.45 })
    amount: number;

    @ApiProperty({ example: 'USD' })
    currency: string;
}

export class RateQuoteResponseDto {
    @ApiProperty({ example: 'UPS' })
    carrier: string;

    @ApiProperty({ example: 'GROUND' })
    serviceLevel: string;

    @ApiProperty({ example: 'UPS Ground' })
    serviceName: string;

    @ApiProperty({ example: '03' })
    serviceCode: string;

    @ApiProperty({ type: MoneyResponseDto })
    totalCharge: MoneyResponseDto;

    @ApiProperty({ type: MoneyResponseDto })
    transportationCharge: MoneyResponseDto;

    @ApiProperty({ type: MoneyResponseDto })
    serviceOptionsCharge: MoneyResponseDto;

    @ApiPropertyOptional({ example: 5 })
    transitDays?: number;

    @ApiProperty({ example: true })
    guaranteedDelivery: boolean;

    @ApiPropertyOptional()
    billingWeight?: { value: number; unit: string };

    @ApiProperty({ type: [String] })
    warnings: string[];
}

export class CarrierErrorResponseDto {
    @ApiProperty({ example: 'FEDEX' })
    carrier: string;

    @ApiProperty({ example: 'CARRIER_API_ERROR' })
    code: string;

    @ApiProperty({ example: 'FedEx service unavailable' })
    message: string;
}

export class RateShoppingResponseDto {
    @ApiProperty({ type: [RateQuoteResponseDto] })
    quotes: RateQuoteResponseDto[];

    @ApiProperty({ type: [CarrierErrorResponseDto] })
    errors: CarrierErrorResponseDto[];
}
