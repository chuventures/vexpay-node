import type { HttpClient, QueryValue, RequestOptions } from './core';
import { VexPayInvalidRequestError } from './errors';
import { ROUTES } from './generated/routes';
import type { OperationId, ResponseBody } from './types';

export type CallArgs = {
  path?: Record<string, string>;
  query?: object;
  body?: unknown;
};

/** Base class for resources: turns an operationId + args into a typed HTTP call. */
export abstract class APIResource {
  constructor(protected readonly http: HttpClient) {}

  private fillPath(operationId: OperationId, params?: Record<string, string>): string {
    return ROUTES[operationId].path.replace(/\{(\w+)\}/g, (_match, name: string) => {
      const value = params?.[name];
      if (typeof value !== 'string' || value === '') {
        throw new VexPayInvalidRequestError(`Missing required path parameter "${name}" for ${operationId}.`);
      }
      return encodeURIComponent(value);
    });
  }

  /** Async so a bad argument surfaces as a rejected promise, never a synchronous throw. */
  protected async call<O extends OperationId>(
    operationId: O,
    args: CallArgs = {},
    options?: RequestOptions,
  ): Promise<ResponseBody<O>> {
    const route = ROUTES[operationId];
    const path = this.fillPath(operationId, args.path);
    return this.http.request<ResponseBody<O>>(
      route.method,
      path,
      { query: args.query as Record<string, QueryValue> | undefined, body: args.body },
      options,
    );
  }

  /** Like `call`, for operations whose success body is text (e.g. `text/csv`): returns it unparsed. */
  protected async callText<O extends OperationId>(
    operationId: O,
    args: CallArgs & { accept: string },
    options?: RequestOptions,
  ): Promise<string> {
    const route = ROUTES[operationId];
    return this.http.request<string>(
      route.method,
      this.fillPath(operationId, args.path),
      {
        query: args.query as Record<string, QueryValue> | undefined,
        body: args.body,
        responseType: 'text',
        accept: args.accept,
      },
      options,
    );
  }
}
