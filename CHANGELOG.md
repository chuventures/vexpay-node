# @vexpay/node

## 0.27.0

- Checkout sessions: `checkout.sessions.create({ amountCop })` charges an exact amount in whole Colombian pesos (Bre-B, Nequi and Daviplata charge exactly that, whatever the rate). Only `cop` is offered, it needs the COP method on your account and `merchantId` is not accepted; `amountUsd` is derived at your COP rate. Send exactly one of `amountUsd`, `amountVes` or `amountCop`. Session reads carry `amountCop` (`null` unless the session was created with it).
- Webhooks: `WEBHOOK_EVENT_NAMES` / `WebhookEventName` (and the events you can register with `webhookEndpoints.create/update`) gain `payment.refund_requested` (a buyer who paid part of a Pago Móvil and won't finish asked for the money back; approve or decline it in the portal, Devoluciones) and `payment.refund_updated` (each step of that request: `approved`, `sending`, `sent` with `bankReferences`, `declined`, `failed` or `needs_ops`). Partner accounts also get `seller.updated`, `seller.needs_info`, `seller.approved` and `seller.suspended` (a seller you referred changed status: `seller.id`, `status`, `reason`, `message`).
- Billing: customers take `reference` on `customers.create/update`, your own label for the customer (an apartment, a student, a contract; up to 60 characters, unique among your customers ignoring case and surrounding spaces, 409 `reference_taken` otherwise). Customer reads carry it (`null` when unset).
- Invoices: `invoices.list({ collection })` filters by a Cobros collection (`col_…`). Invoice reads add `collection` and `description` (the collection title). On a collection invoice `subscription`, `periodStart`, `periodEnd` and `attemptsTotal` are `null`, so their types are now nullable, and it is due at 23:59 Caracas time on its due date. Cobros is off for every account until VEX Pay turns it on, so other accounts keep seeing subscription invoices only.
- COP: the types know the `pse` channel: `cop.payments.create({ channel: 'pse', pse: { bankCode }, returnUrl })` (buyer `documentType` `CC` or `NIT` and `phone` required), `next.type: 'redirect'` with `url` (the buyer's bank page; coming back from it is not proof of payment), and `cop.channels()` entries with `banks` and `documentTypes` for `pse`. Refunding a PSE payment answers 202 with `refund.status: 'requested'`: the amount leaves your available balance at once, VEX Pay pays the buyer back and sends `payment.reversed` when that is done. `CopPaymentWebhookData.channel` includes `pse`. PSE is not offered yet: `cop.channels()` does not list it and a `pse` payment is refused until VEX Pay turns it on.
- Package homepage now https://vexpay.app/desarrolladores; the README links the Node SDK guide (https://docs.vexpay.app/node-sdk).

## 0.26.0

- Webhook endpoints: `webhookEndpoints.listDeliveries(id, { status, event, limit, cursor })` (auto-paging: `for await`), `resendDelivery(id, deliveryId)` and `rotateSecret(id, { expiresInHours })`. Failed deliveries are now retried automatically (`retrying` with `nextAttemptAt`), always with the same body and `VexPay-Event-Id`, so deduplicate on it. During a rotation both secrets sign (two `v1=` entries); `webhooks.constructEvent` already accepts either.
- Payments: `payments.list({ status, method, merchantId, externalRef, createdFrom, createdTo, limit, cursor })` (auto-paging) and `payments.export(filters)`, which returns the CSV text (at most 366 days and 50,000 rows: `export_range_too_long`, `export_too_large`).
- Payment links: `paymentLinks.create({ amount, description, reference?, expiresAt? })` makes a one-shot link (`kind: 'one_shot'`), `paymentLinks.list({ kind, status })` (auto-paging) lists one-shot and product links, and `paymentLinks.cancel(id)` cancels a one-shot link. `paymentLinks.retrieve(id)` now returns either kind (check `kind`); `update` and `delete` are unchanged and work on product links only.
- Errors: `VexPayError.code` reads the API's new stable `code` field first and falls back to `error`, so validation errors now have a code (`validation_failed`) and risk or bank declines keep theirs (`CARD_VELOCITY_BLOCKED`, `AM04`). New `VexPayError.docUrl` links to the code on https://docs.vexpay.app/errors.

- `PagoMovilReceivingAccountDto` (`payments.pagoMovil.receivingAccount()`) no longer has `provider`: the API stopped returning it (tenant-facing responses never name the bank provider). Use `bankCode` / `bankName` to show the buyer where to pay.

## 0.25.0

- Webhooks: `PaymentWebhookData` gains `transfers` (`PaymentWebhookTransfer`: `reference`, `vesAmount`, `at`), `paidVesAmount`, `missingVesAmount`, `expiresAt` and `refundPending`. A Pago Móvil paid in several transfers now sends `payment.pending` for each transfer that does not complete it yet (same `paymentId` every time, so handle it idempotently), with what arrived, what is missing and when it expires. If the rest never arrives, the expired `payment.failed` carries `paidVesAmount`, `transfers` and `refundPending: true`: VEX Pay support refunds the buyer.

## 0.24.0

### Minor Changes

- Checkout sessions: `paymentInProgress` (`paidVesAmount`, `missingVesAmount`, `expiresAt`) is set while the buyer has paid part of the total by Pago Móvil. Buyers can now pay one checkout in several Pago Móviles; the session stays `open` past `expiresAt` (at least 24 hours after the first transfer) until that payment completes or ends, so keep the order open meanwhile. The `payment.completed` webhook for such a payment lists every transfer in `transfers` (`reference`, `vesAmount`, `at`).

## 0.23.0

### Minor Changes

- Merchants: `merchants.create` and `merchants.update` accept `displayName` (the name buyers see on the hosted checkout, 1–60 characters on one line; `null` = show `name`) and `logoUrl` (a public https PNG, JPEG or WebP up to 2 MB; VEX Pay downloads it once and stores its own copy; `null` removes it). Merchant reads carry `logoUrl` (VEX Pay's copy).

## 0.22.0

### Minor Changes

- A `429` is retried only when it comes from VEX Pay's rate limiter: the body has `error: "rate_limited"` or the response has a `RateLimit` header. The SDK waits `Retry-After` (capped at 60 s) before retrying. Other 429s are risk declines (`CARD_VELOCITY_BLOCKED`, `PAYER_BLOCKED`) and now throw at once instead of being retried.
- `VexPayRateLimitError` adds `isRateLimit`, `retryAfterSeconds`, `rateLimit` (the `RateLimit` header) and `rateLimitPolicy` (the `RateLimit-Policy` header).

## 0.21.0

### Minor Changes

- Every request sends a `VexPay-Client` header (SDK name and version, Node.js version) so VEX Pay can measure SDK usage. New `appInfo: { name, version }` option for plugins and platforms built on the SDK: added to the header and the `User-Agent`, validated when the client is created.
- Merchants: `merchants.create` and `merchants.update` accept `brandColor`, the merchant's hosted-checkout brand color (`#RRGGBB`; `null` = the account's color). Merchant reads carry `brandColor`.

## 0.20.0

### Minor Changes

- Merchants: `merchants.create` accepts `applicationFeePercent`. Products and payment links: `imageUrl` / `redirectUrl` accept `null` to clear them. C2P `debtorBankCode` also accepts the GET /v1/banks code string ("0102").

## 0.19.0

### Minor Changes

- Checkout sessions: `checkout.sessions.create` accepts `successButtonLabel`, the text of the button that takes the buyer to `successUrl` after paying (default «Continuar»; plain text, 1–40 characters, one line; requires `successUrl`). Session reads carry `successButtonLabel` (`null` when unset). MCP `vexpay_create_checkout_session` takes it too.

## 0.18.0

### Minor Changes

- 034913d: Checkout sessions: `checkout.sessions.create` accepts `amountVes` to charge an exact bolívar amount (Pago Móvil, Débito Inmediato and card charge exactly that, whatever the rate). Send exactly one of `amountUsd` or `amountVes`; `amountUsd` is now optional in the create type. Session reads carry `amountVes` (`null` for USD-priced sessions).
- 44c3ecd: COP: Bre-B, Nequi and Daviplata are the only Colombian peso channels (card, PSE and Bancolombia transfer / QR were removed with their processor). `CopChannelDto` drops `needsTermsAcceptance` and `checkoutOnly`; `CopChannelsDto` drops `pseBanks` and `terms`; `CreateCopPaymentDto` drops `pse`; `CopBuyerDto` drops `personType` and `termsAccepted`; `next.type` is `show_qr`, `approve_in_app` or `submit_otp` (no `redirect` / `redirect_pending`, `url`, `qrSvgBase64`). `CopPaymentWebhookData` drops the retired channels, `card`, the `chargeback` failure code and `reason`. Refunds are accepted within 96 hours on every channel. MCP COP tool descriptions list the three channels.
- ccd82f3: Webhooks: `PaymentWebhookData.requestedVesAmount` (optional). Set on a Pago Móvil `payment.completed` when the payer sent more than asked (up to Bs 500 more is accepted): the bolívar amount originally asked; `vesAmount` / `usdAmount` are then what arrived.

## 0.17.0

### Minor Changes

- 3106c17: Marketplace: `splits` (up to 10 shares: `merchantId`, `amount`, optional `applicationFeeVes` / `applicationFeePercent`, `reference`) on `payments.debit.execute`, `payments.c2p.request` / `execute`, `payments.pagoMovil.verify` and `payments.vpos.create`. Payments read back `splits[]` with each share's commission, VEX Pay fee and net. New `merchants.marketplaceSettings.retrieve()` / `update()` for the comercio auto-payout default and minimum; `merchants.create` takes an optional `autoPayoutEnabled`. Merchant transactions and statements carry `splitReference` on split credits.

## 0.16.0

### Minor Changes

- Payout account: `tenantPayoutAccount.upsert` takes `type: 'bank_account'` with `cuenta` (20 digits), `cedula` and `titular` to receive instant credits on a checking account; `banco` is then read from the account number. Omitting `type` keeps today's Pago Móvil account. Responses add `type`, `holderName` and the masked `destination`. Payout webhooks for checking-account credits carry `channel: 'BANK_ACCOUNT'` and a masked `destination`.

### Patch Changes

- Package metadata: the npm homepage now points at the VEX Pay developer docs (https://docs.vexpay.app/node-sdk) and the package lists VEX Pay (https://vexpay.app) as its author. No code changes.
- Error messages and doc comments write the brand as "VEX Pay" (was "VEXPay").

## 0.15.0

### Minor Changes

- The default API origin is now `https://api.vexpay.app`. The earlier host `https://api.pay.vexwallet.co` keeps working with no end date; pass it as `baseUrl` to keep using it.

### Patch Changes

- Payout `holdReason` adds `BANK_UNFUNDED` (held for VEX Pay review; a rejection fails with `rejected_bank_unfunded` and returns the funds). A Bs payout is sent as one bank transfer, so 422 `insufficient_balance` / `insufficient_merchant_balance` now carry `maxPayoutVes`, the largest amount one payout can take; it can be lower than `availableVes`.

## 0.14.0

### Minor Changes

- Test mode: `crypto.simulateDeposit({ customerRef, network, currency?, amount })` makes a deposit arrive at one of your stablecoin deposit addresses: the same payment, fee, balance hold and `payment.completed` webhook (with `customerRef` and `livemode: false`) as a real deposit. A Live key gets 403 `test_mode_only`; an address you have not requested gets 404 `not_found`.

## 0.13.0

### Minor Changes

- COP: new channels `pse`, `bancolombia_transfer` and `bancolombia_qr` (and `card`, taken only on the hosted checkout). `cop.channels()` lists the channels your account can use now, the PSE banks and the terms links. `cop.payments.create` takes `pse.bankCode`, `buyer.firstName`/`lastName`/`personType` and `buyer.termsAccepted`; `next` adds `redirect` (with `url`), `redirect_pending`, `processing` and `show_qr.qrSvgBase64`. Card payments carry `card: { brand, last4 }`; a card dispute sends `payment.reversed` with `reason: "chargeback"`. Refunds of channels without API refunds fail with `refund_not_supported`.
- Disbursements: `merchants.transfer(id, { amountUsd | amountVes, transferKey })` credits a seller from your balance (USD converted at the official BCV rate; `transfer` in the response carries the amounts and rate). `merchants.listTransactions(id)` lists the seller's balance movements (auto-paginates) and `merchants.retrieveStatement(id, { month })` / `retrieveStatementCsv` return the monthly statement. Payout webhooks report `feePaidByTenant` and `feeVes` when your balance pays a disbursement's withdrawal fee.
- Balance top-ups: `balance.topups.create / list / retrieve / instant / simulate` load your own Bs balance by Pago Móvil (money that is not a sale). `instant` makes a held top-up available now for its instant fee; `simulate` completes a top-up in test mode. Enabled per account by VEX Pay (`topups_not_enabled`); over the monthly limit fails with `topup_cap_exceeded`. Balance transactions add the types `topup`, `topup_fee`, `topup_instant_release` and `topup_instant_fee`.

## 0.12.0

### Minor Changes

- Billing: `customers` (`create`, `list`, `retrieve`, `update`, `delete`, `paymentMethods.list`), `prices` (`create`, `list`, `retrieve`, `update`), `subscriptions` (`create`, `list`, `retrieve`, `update`, `cancel`), `invoices` (`list`, `retrieve`, `void`, `markUncollectible`, `pay`), `setupSessions` (`create`, `retrieve`) and `paymentMethods` (`retrieve`, `detach`). Lists auto-paginate. Subscriptions bill a customer on a recurring USD price by hosted invoice (`send_invoice`) or domiciliación (`charge_automatically`).

## 0.11.0

### Minor Changes

- Checkout sessions can split the payment with one of your merchants: `merchantId` (UUID or `mrc_` id) and optional `applicationFeePercent` (0–100) on create, echoed on create and retrieve. Sessions with a merchant offer bolívar methods only (`c2p`, `pago_movil`, `vpos`); when the payment completes your commission stays with you and the seller's net goes to the merchant's balance. Sessions may also be refused with `invalid_data` for a method you turned off in Portal → Payment methods.

## 0.10.0

### Minor Changes

- Balances are held 24h before payouts can spend them (tenant balance hold). Balance reads add `heldVes`/`held`/`heldCop` and `nextReleaseAt`; `GET /v1/balance` adds `balanceHoldHours`; balance movements carry `availableAt` while held. Payout `insufficient_balance` errors include the held amount and `nextReleaseAt`. Onward payouts add the `waiting_release` status with `sendAfter` (converted, waiting for the hold to end before sending). All new fields are optional.

## 0.9.0

### Minor Changes

- Pay in bolívars, receive USDT: `payments.pagoMovil.verify()`, `payments.c2p.request()` and `payments.c2p.execute()` accept `onwardPayout: { network, address, tag? }`. Once the payment completes, its net VES is converted to USDT and sent to that wallet. Payment reads and `payment.*` webhooks carry `onwardPayout` (`status`: `pending` | `converting` | `sending` | `completed` | `held` | `failed` | `canceled`, plus `conversionId`, `payoutId`, `amountUsdt`, `feeUsdt`, `txHash`, `reason`). New webhook event `onward_payout.updated`.
- Quotes and payment receipts add `rate` and `rateSource` (`BCV` | `MARKET`): the Bolívar rate the amount was priced at, per your account's rate setting.
- VPOS payments accept an optional `beneficiary` (who the funds are for when it is not a merchant; shown to ops only).

## 0.8.0

### Minor Changes

- Add `payments.methods()` — the bolívar methods your account can take now (`pago_movil`, `c2p`, `vpos`), with a `reason` when unavailable.
- C2P accepts `vesAmount` on `payments.c2p.request()` and `execute()`: it locks the exact bolívars debited (USD derived at BCV); `usdAmount` is now optional. Executing an intent charges the bolívar amount stored on the intent; amounts sent on execute must match it.
- Checkout sessions accept `"methods": ["pago_movil"]` (Pago Móvil the buyer sends from their bank app).

## 0.7.0

### Minor Changes

- Conversions accept Colombian pesos: `conversions.quotes.create({ sourceCurrency: 'COP', sourceAmount: '1000000' })` (or `targetAmountUsdt`) converts COP to USDT at the market rate plus your COP spread. Quotes and conversions add `sourceCurrency`, `sourceAmount`, `origin` (`api` | `auto`) and `paymentId`; `sourceAmountVes` is `null` on COP conversions. `conversions.list()` filters by `sourceCurrency`.
- Add `conversions.settings.retrieve()` / `update()` — read your spreads, minimum and caps, and turn on auto-convert (`autoConvert.COP.percent`, a share of each completed COP payment converted to USDT).
- New webhook event `conversion.created`.

## 0.6.0

### Minor Changes

- Add `cop` — Colombian pesos through Bre-B, Nequi and Daviplata: `cop.payments.create()`, `retrieve()`, `submitOtp()`, `cancel()`, `refund()` and `cop.balance.retrieve()`. COP must be enabled on your account. New `CopPaymentWebhookData` type for `payment.*` events with `method: "COP"` (now part of the `method` union).

## 0.5.0

### Minor Changes

- ca0b969: Checkout sessions accept `"methods": ["cop"]` — Colombian pesos through Bre-B, Nequi and Daviplata on the hosted checkout, priced from `amountUsd` at VEX Pay's USDT/COP rate. `cop` is offered by default when COP is enabled on your account. COP payment reads and `payment.*` webhooks for checkout payments add `amountUsd` and `copRate`.

## 0.4.0

### Minor Changes

- 980fe3b: Add `balance.transactions.list()` — every movement in your VES balance (payments, fees, payouts, reversals, card chargebacks, adjustments, seller transfers, conversions), newest first and auto-paginating. The amounts sum to `ledgerNetVes` from `balance.retrieve()`, so your ledger can reconcile automatically. New webhook events `payment.chargeback` and `payment.chargeback_closed` report bank chargebacks on card payments (with `ledgerEntryIds` matching `balance.transactions`); `payment.reversed` adds `reversalType` (`reversal` | `chargeback`), and the balance adds `chargebackFeesVes`.

## 0.3.0

### Minor Changes

- 24c3d62: Add USDC (Polygon and Base) to `crypto`: `crypto.balance.retrieve()`, `crypto.depositAddresses.create()`, `crypto.networks.list()` and `crypto.payouts.create()` accept `currency: 'USDT' | 'USDC'` (default USDT, so existing calls are unchanged). New `crypto.balances.list()` returns every stablecoin balance. Payouts take `amount` (`amountUsdt` stays as a USDT-only alias), and crypto responses and `payment.completed` / `payout.*` events add `currency`, `amount` and `fee` for both coins. Checkout sessions accept `methods: ['usdc']`.
- 6bf806e: Add `conversions` to turn available VES into your USDT balance: `conversions.quotes.create()` locks a rate for 60 seconds (`sourceAmountVes` or `targetAmountUsdt`), `conversions.create({ quoteId })` debits the VES and returns a `PENDING` conversion, plus `conversions.retrieve()`, `conversions.list()` (auto-paginating) and `conversions.cancel()`. New webhook events `conversion.completed` and `conversion.canceled`; the VES balance adds `convertedVes`. Conversions are enabled per account (403 `conversions_not_enabled` otherwise).

## 0.2.1

### Patch Changes

- 176335f: `merchants.update()` accepts `applicationFeePercent` to set a merchant's negotiated marketplace commission (`null` returns the merchant to the tenant's default commission), and merchant responses include it. Charges that pass `merchantId` without `applicationFeeVes` / `applicationFeePercent` now apply that commission.

## 0.2.0

### Minor Changes

- Add `crypto` for USDT: `crypto.balance.retrieve()`, `crypto.depositAddresses.create()`, `crypto.networks.list()`, `crypto.payouts.create()` / `retrieve()`. USDT settles in USDT in its own balance; the calls answer 403 `method_not_allowed` when USDT isn't enabled on the account.
- Checkout sessions accept `methods: ['usdt']`; USDT `payment.completed` events add `amountUsdt`, `feeUsdt`, `network`, `txHashes`, `customerRef`, `underpaid` and `checkoutSession`.

## 0.1.1

### Patch Changes

- 06ca63c: Add `payments.pagoMovil.receivingAccount()` for `GET /v1/payments/pago-movil/receiving-account`: the Pago Móvil account your customers pay into (bank, phone, identification), resolved with the same routing as `verify`, plus `configured` / `missing`.
