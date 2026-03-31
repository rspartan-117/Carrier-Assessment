import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
    IsString,
    IsOptional,
    IsEnum,
    IsNumber,
    IsBoolean,
    IsArray,
    ValidateNested,
    Min,
    Max,
    MinLength,
    MaxLength,
    Length,
} from 'class-validator';
import { ServiceLevel, CarrierCode } from '../models';

// ──────────────────────────────────────────────────────────────────
// Nested sub-DTOs
// ──────────────────────────────────────────────────────────────────

export class AddressDto {
    @ApiPropertyOptional({ example: 'John Doe' })
    @IsOptional()
    @IsString()
    @MaxLength(35)
    name?: string;

    @ApiPropertyOptional({ example: 'Acme Corp' })
    @IsOptional()
    @IsString()
    @MaxLength(35)
    company?: string;

    @ApiProperty({ example: '123 Main St' })
    @IsString()
    @MinLength(1)
    @MaxLength(35)
    street1: string;

    @ApiPropertyOptional({ example: 'Suite 100' })
    @IsOptional()
    @IsString()
    @MaxLength(35)
    street2?: string;

    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(35)
    street3?: string;

    @ApiProperty({ example: 'New York' })
    @IsString()
    @MinLength(1)
    @MaxLength(30)
    city: string;

    @ApiProperty({ example: 'NY' })
    @IsString()
    @MinLength(1)
    @MaxLength(5)
    state: string;

    @ApiProperty({ example: '10001' })
    @IsString()
    @MinLength(1)
    @MaxLength(10)
    postalCode: string;

    @ApiProperty({ example: 'US' })
    @IsString()
    @Length(2, 2)
    countryCode: string;

    @ApiPropertyOptional({ example: false })
    @IsOptional()
    @IsBoolean()
    isResidential?: boolean;
}

export class WeightDto {
    @ApiProperty({ example: 10 })
    @IsNumber()
    @Min(0.1)
    value: number;

    @ApiProperty({ enum: ['LB', 'KG'], example: 'LB' })
    @IsString()
    @IsEnum(['LB', 'KG'])
    unit: 'LB' | 'KG';
}

export class DimensionsDto {
    @ApiProperty({ example: 12 })
    @IsNumber()
    @Min(0.1)
    length: number;

    @ApiProperty({ example: 8 })
    @IsNumber()
    @Min(0.1)
    width: number;

    @ApiProperty({ example: 6 })
    @IsNumber()
    @Min(0.1)
    height: number;

    @ApiProperty({ enum: ['IN', 'CM'], example: 'IN' })
    @IsString()
    @IsEnum(['IN', 'CM'])
    unit: 'IN' | 'CM';
}

export class PackageDto {
    @ApiProperty({ type: WeightDto })
    @ValidateNested()
    @Type(() => WeightDto)
    weight: WeightDto;

    @ApiPropertyOptional({ type: DimensionsDto })
    @IsOptional()
    @ValidateNested()
    @Type(() => DimensionsDto)
    dimensions?: DimensionsDto;

    @ApiPropertyOptional({ example: 'CUSTOM' })
    @IsOptional()
    @IsString()
    packagingType?: string;
}

// ──────────────────────────────────────────────────────────────────
// Main request DTO
// ──────────────────────────────────────────────────────────────────

export class RateRequestDto {
    @ApiProperty({ type: AddressDto })
    @ValidateNested()
    @Type(() => AddressDto)
    origin: AddressDto;

    @ApiProperty({ type: AddressDto })
    @ValidateNested()
    @Type(() => AddressDto)
    destination: AddressDto;

    @ApiProperty({ type: [PackageDto] })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => PackageDto)
    packages: PackageDto[];

    @ApiPropertyOptional({
        enum: ServiceLevel,
        description: 'Omit to shop all available services',
    })
    @IsOptional()
    @IsEnum(ServiceLevel)
    serviceLevel?: ServiceLevel;

    @ApiPropertyOptional({
        example: '2026-04-01',
        description: 'Ship date in YYYY-MM-DD format',
    })
    @IsOptional()
    @IsString()
    shipDate?: string;

    @ApiPropertyOptional({
        enum: CarrierCode,
        description: 'Omit to shop all registered carriers',
    })
    @IsOptional()
    @IsEnum(CarrierCode)
    carrier?: CarrierCode;

    @ApiPropertyOptional({
        example: '12345678',
        description:
            'UPS shipper account number for negotiated rates (max 10 chars)',
    })
    @IsOptional()
    @IsString()
    @MaxLength(10)
    shipperAccountNumber?: string;
}
