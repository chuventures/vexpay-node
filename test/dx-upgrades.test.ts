import { afterEach, describe, expect, it } from 'vitest';
import { VexPay, VexPayInvalidRequestError } from '../src/index';
import { mockServer, type RecordedRequest, type ScriptedResponse } from './mock-server';

type Server = Awaited<ReturnType<typeof mockServer>>;
let server: Server | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function client(script: ScriptedResponse[] | ((req: RecordedRequest, i: number) => ScriptedResponse)) {
  server = await mockServer(script);
  return new VexPay('sk_test_dx', { baseUrl: server.url, maxNetworkRetries: 0 });
}

const delivery = (id: string) => ({
  id,
  event: 'payment.completed',
  status: 'retrying',
  attempts: 2,
  lastAttemptAt: '2026-11-23T12:00:00.000Z',
  nextAttemptAt: '2026-11-23T12:05:00.000Z',
  lastResponseStatus: 503,
  lastResponseBody: 'Service Unavailable',
  createdAt: '2026-11-23T11:59:00.000Z',
});

const oneShot = {
  id: 'plk_1',
  kind: 'one_shot',
  origin: 'api',
  url: 'https://pay.vexpay.app/pay/torta-x7k2',
  slug: 'torta-x7k2',
  status: 'ACTIVE',
  amount: '25.00',
  currency: 'USD',
  description: 'Torta de chocolate',
  reference: 'order-1042',
  createdAt: '2026-11-23T12:00:00.000Z',
  expiresAt: null,
  paidAt: null,
  paymentId: null,
};

describe('webhook endpoints: deliveries, resend, rotate', () => {
  it('lists deliveries with filters and walks every page', async () => {
    const vexpay = await client((req) => {
      const cursor = new URL(req.url, 'http://x').searchParams.get('cursor');
      return cursor
        ? { status: 200, body: { items: [delivery('d_3')], nextCursor: null } }
        : { status: 200, body: { items: [delivery('d_1'), delivery('d_2')], nextCursor: 'c2' } };
    });
    const page = await vexpay.webhookEndpoints.listDeliveries('we_1', { status: 'retrying', limit: 2 });
    expect(page.items.map((d) => d.id)).toEqual(['d_1', 'd_2']);

    const ids: string[] = [];
    for await (const d of vexpay.webhookEndpoints.listDeliveries('we_1', { event: 'payment.completed', limit: 2 })) {
      ids.push(d.id);
    }
    expect(ids).toEqual(['d_1', 'd_2', 'd_3']);
    expect(server!.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET /v1/webhooks/we_1/deliveries?status=retrying&limit=2',
      'GET /v1/webhooks/we_1/deliveries?event=payment.completed&limit=2',
      'GET /v1/webhooks/we_1/deliveries?event=payment.completed&limit=2&cursor=c2',
    ]);
  });

  it('resends a delivery with an idempotency key', async () => {
    const vexpay = await client([{ status: 202, body: { ...delivery('d_1'), status: 'success', nextAttemptAt: null } }]);
    const result = await vexpay.webhookEndpoints.resendDelivery('we_1', 'd_1', { idempotencyKey: 'resend-1' });
    expect(result.status).toBe('success');
    const req = server!.requests[0]!;
    expect(`${req.method} ${req.url}`).toBe('POST /v1/webhooks/we_1/deliveries/d_1/resend');
    expect(req.headers['idempotency-key']).toBe('resend-1');
  });

  it('rotates the secret (default and explicit window)', async () => {
    const answer = { id: 'we_1', secret: 'whsec_new', previousSecretExpiresAt: '2026-11-24T12:00:00.000Z' };
    const vexpay = await client([{ status: 200, body: answer }]);
    expect(await vexpay.webhookEndpoints.rotateSecret('we_1')).toEqual(answer);
    await vexpay.webhookEndpoints.rotateSecret('we_1', { expiresInHours: 0 });
    expect(server!.requests.map((r) => [r.url, r.body])).toEqual([
      ['/v1/webhooks/we_1/rotate-secret', {}],
      ['/v1/webhooks/we_1/rotate-secret', { expiresInHours: 0 }],
    ]);
  });
});

describe('payments: list and export', () => {
  it('lists with filters and auto-pages', async () => {
    const vexpay = await client((req) => {
      const cursor = new URL(req.url, 'http://x').searchParams.get('cursor');
      return {
        status: 200,
        body: cursor
          ? { items: [{ paymentId: 'p_3' }], nextCursor: null }
          : { items: [{ paymentId: 'p_1' }, { paymentId: 'p_2' }], nextCursor: 'c2' },
      };
    });
    const all = await vexpay.payments
      .list({ status: 'COMPLETED,REVERSED', createdFrom: '2026-11-01', createdTo: '2026-11-30', limit: 2 })
      .autoPagingToArray();
    expect(all.map((p) => p.paymentId)).toEqual(['p_1', 'p_2', 'p_3']);
    expect(server!.requests.map((r) => r.url)).toEqual([
      '/v1/payments?status=COMPLETED%2CREVERSED&createdFrom=2026-11-01&createdTo=2026-11-30&limit=2',
      '/v1/payments?status=COMPLETED%2CREVERSED&createdFrom=2026-11-01&createdTo=2026-11-30&limit=2&cursor=c2',
    ]);
  });

  it('exports CSV text as-is, asking for text/csv', async () => {
    const csv = 'id,createdAt,completedAt,status\n1,2026-11-20T12:00:00.000Z,,COMPLETED\n';
    const vexpay = await client([{ status: 200, raw: csv, headers: { 'content-type': 'text/csv; charset=utf-8' } }]);
    expect(await vexpay.payments.export({ status: 'COMPLETED' })).toBe(csv);
    const req = server!.requests[0]!;
    expect(`${req.method} ${req.url}`).toBe('GET /v1/payments/export?status=COMPLETED');
    expect(req.headers.accept).toBe('text/csv');
  });

  it('surfaces a refused export as a typed error with code and docUrl', async () => {
    const vexpay = await client([
      {
        status: 400,
        body: {
          statusCode: 400,
          error: 'export_range_too_long',
          message: 'At most 366 days',
          code: 'export_range_too_long',
          docUrl: 'https://docs.vexpay.app/errors#export_range_too_long',
        },
      },
    ]);
    const error = await vexpay.payments.export({ createdFrom: '2024-01-01' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(VexPayInvalidRequestError);
    expect(error).toMatchObject({
      code: 'export_range_too_long',
      docUrl: 'https://docs.vexpay.app/errors#export_range_too_long',
    });
  });
});

describe('payment links: one-shot', () => {
  it('creates, lists, retrieves and cancels', async () => {
    const vexpay = await client((req) => {
      if (req.method === 'GET' && req.url.startsWith('/v1/payment-links?')) {
        return { status: 200, body: { items: [oneShot], nextCursor: null } };
      }
      if (req.url.endsWith('/cancel')) return { status: 200, body: { ...oneShot, status: 'CANCELLED' } };
      return { status: req.method === 'POST' ? 201 : 200, body: oneShot };
    });

    const link = await vexpay.paymentLinks.create(
      { amount: '25.00', description: 'Torta de chocolate', reference: 'order-1042' },
      { idempotencyKey: 'link-1' },
    );
    expect(link.url).toBe(oneShot.url);
    const page = await vexpay.paymentLinks.list({ kind: 'one_shot', status: 'ACTIVE', limit: 10 });
    expect(page.items[0]?.kind).toBe('one_shot');
    expect((await vexpay.paymentLinks.retrieve('plk_1')).kind).toBe('one_shot');
    expect((await vexpay.paymentLinks.cancel('plk_1')).status).toBe('CANCELLED');

    expect(server!.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'POST /v1/payment-links',
      'GET /v1/payment-links?kind=one_shot&status=ACTIVE&limit=10',
      'GET /v1/payment-links/plk_1',
      'POST /v1/payment-links/plk_1/cancel',
    ]);
    expect(server!.requests[0]!.body).toEqual({ amount: '25.00', description: 'Torta de chocolate', reference: 'order-1042' });
    expect(server!.requests[0]!.headers['idempotency-key']).toBe('link-1');
  });
});
