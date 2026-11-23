import type { RequestOptions } from '../core';
import { PagePromise } from '../pagination';
import { APIResource } from '../resource';
import type { QueryParams, RequestBody, Schemas } from '../types';

/** Filters shared by `payments.list()` and `payments.export()`. */
export type PaymentListParams = QueryParams<'Payments_listPayments'>;
export type PaymentExportParams = QueryParams<'Payments_exportPayments'>;

/** Pago Móvil C2P: request the bank OTP, then charge with the customer's token. */
export class C2p extends APIResource {
  /** Create a C2P intent; the payer's bank sends them a token (see `otpRequested`). */
  request(params: RequestBody<'Payments_requestC2p'>, options?: RequestOptions) {
    return this.call('Payments_requestC2p', { body: params }, options);
  }

  /** Charge with the bank-issued token. Pass `intentId` from `request()`. */
  execute(params: RequestBody<'Payments_executeC2p'>, options?: RequestOptions) {
    return this.call('Payments_executeC2p', { body: params }, options);
  }
}

/** Card payments (VPOS). Prefer the hosted/embedded checkout so card data never touches your servers. */
export class Vpos extends APIResource {
  create(params: RequestBody<'Payments_executeVpos'>, options?: RequestOptions) {
    return this.call('Payments_executeVpos', { body: params }, options);
  }
}

/** Confirm a Pago Móvil the customer already sent to you. */
export class PagoMovil extends APIResource {
  /**
   * The account your customers must send the Pago Móvil to (bank, phone, identification).
   * Don't offer Pago Móvil while `configured` is false.
   */
  receivingAccount(options?: RequestOptions) {
    return this.call('Payments_getPagoMovilReceivingAccount', {}, options);
  }

  verify(params: RequestBody<'Payments_verifyPagoMovil'>, options?: RequestOptions) {
    return this.call('Payments_verifyPagoMovil', { body: params }, options);
  }
}

/** Débito inmediato (advanced payments, enabled per account). */
export class Debit extends APIResource {
  requestOtp(params: RequestBody<'R4Operations_generarOtp'>, options?: RequestOptions) {
    return this.call('R4Operations_generarOtp', { body: params }, options);
  }

  execute(params: RequestBody<'R4Operations_debitoInmediato'>, options?: RequestOptions) {
    return this.call('R4Operations_debitoInmediato', { body: params }, options);
  }
}

/** Crédito inmediato and disbursements (advanced payments, enabled per account). */
export class Credit extends APIResource {
  /** Instant credit to a Pago Móvil phone. */
  create(params: RequestBody<'R4Operations_creditoInmediato'>, options?: RequestOptions) {
    return this.call('R4Operations_creditoInmediato', { body: params }, options);
  }

  /** Instant credit to a bank account. */
  toAccount(params: RequestBody<'R4Operations_creditoCuentas'>, options?: RequestOptions) {
    return this.call('R4Operations_creditoCuentas', { body: params }, options);
  }

  /** Disburse one credit across several recipients. */
  disburse(params: RequestBody<'R4Operations_dispersarCredito'>, options?: RequestOptions) {
    return this.call('R4Operations_dispersarCredito', { body: params }, options);
  }
}

/** Bank operation status for débito/crédito (advanced payments, enabled per account). */
export class Operations extends APIResource {
  retrieve(id: string, options?: RequestOptions) {
    return this.call('R4Operations_consultarOperacion', { path: { id } }, options);
  }

  /** Re-check a pending operation with the bank now. */
  poll(params: RequestBody<'R4Operations_pollOperation'>, options?: RequestOptions) {
    return this.call('R4Operations_pollOperation', { body: params }, options);
  }
}

/** Account payout dispersion (advanced payments, enabled per account). */
export class Dispersals extends APIResource {
  create(params: RequestBody<'R4Operations_dispersarPagos'>, options?: RequestOptions) {
    return this.call('R4Operations_dispersarPagos', { body: params }, options);
  }
}

/** Vuelto / change payments (advanced payments, enabled per account). */
export class Change extends APIResource {
  create(params: RequestBody<'R4Operations_ejecutarVuelto'>, options?: RequestOptions) {
    return this.call('R4Operations_ejecutarVuelto', { body: params }, options);
  }
}

export class Payments extends APIResource {
  readonly c2p = new C2p(this.http);
  readonly vpos = new Vpos(this.http);
  readonly pagoMovil = new PagoMovil(this.http);
  readonly debit = new Debit(this.http);
  readonly credit = new Credit(this.http);
  readonly operations = new Operations(this.http);
  readonly dispersals = new Dispersals(this.http);
  readonly change = new Change(this.http);

  /** Bolívar methods your account can take now (`pago_movil`, `c2p`, `vpos`), with a reason when unavailable. */
  methods(options?: RequestOptions) {
    return this.call('Payments_listPaymentMethods', {}, options);
  }

  /**
   * Your Bolívar sale payments, newest first (top-ups and partial transfers are not listed).
   * Filters: `status` and `method` (comma lists), `merchantId`, `externalRef`, `createdFrom` / `createdTo`
   * (ISO 8601; a date alone is a Caracas day). Await for one page, or `for await` over every payment.
   */
  list(params: PaymentListParams = {}, options?: RequestOptions) {
    return new PagePromise<Schemas['PaymentListDto']>(
      (cursor) => this.call('Payments_listPayments', { query: { ...params, cursor } }, options),
      params.cursor,
    );
  }

  /**
   * The same filters as `list()`, as CSV text (header row, oldest first). At most 366 days
   * (default: the last 31) and 50,000 rows: longer ranges fail with `export_range_too_long`,
   * bigger exports with `export_too_large`.
   */
  export(params: PaymentExportParams = {}, options?: RequestOptions): Promise<string> {
    return this.callText('Payments_exportPayments', { query: params, accept: 'text/csv' }, options);
  }

  retrieve(id: string, options?: RequestOptions) {
    return this.call('Payments_getPayment', { path: { id } }, options);
  }

  /** Look up a payment by the `externalRef` you sent. */
  retrieveByRef(externalRef: string, options?: RequestOptions) {
    return this.call('Payments_getPaymentByRef', { path: { externalRef } }, options);
  }

  /** Reverse a completed C2P payment. */
  reverse(id: string, options?: RequestOptions) {
    return this.call('Payments_reversePayment', { path: { id } }, options);
  }
}
