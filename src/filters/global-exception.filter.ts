import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(GlobalExceptionFilter.name);

    catch(exception: unknown, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        const status =
            exception instanceof HttpException
                ? exception.getStatus()
                : HttpStatus.INTERNAL_SERVER_ERROR;
        let message = 'Internal server error';
        let responseData: any = {
            statusCode: status,
            timestamp: new Date().toISOString(),
            path: request.url,
        };

        if (exception instanceof HttpException) {
            const exceptionResponse = exception.getResponse();

            if (typeof exceptionResponse === 'string') {
                message = exceptionResponse;
                responseData.message = message;
            } else if (
                typeof exceptionResponse === 'object' &&
                exceptionResponse !== null
            ) {
                responseData = {
                    ...responseData,
                    ...exceptionResponse,
                };

                if ('message' in exceptionResponse) {
                    message = (exceptionResponse as any).message;
                } else {
                    message = exception.message;
                    responseData.message = message;
                }
            } else {
                message = exception.message;
                responseData.message = message;
            }
        }

        if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
            responseData.message = 'Internal server error';
        }

        this.logger.error(
            `[${request.method}] ${request.url} - Status: ${status} - ${
                exception instanceof Error ? exception.stack : 'Unknown error'
            }`,
        );

        response.status(status).json(responseData);
    }
}
