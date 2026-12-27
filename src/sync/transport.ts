import { syncResponseSchema, type SyncRequest, type SyncResponse } from '../../shared/schemas.ts';

export type SyncTransport = (request: SyncRequest) => Promise<SyncResponse>;

// Le serveur n'est pas joignable : situation normale, on réessaiera.
export class UnreachableError extends Error {}

// Le serveur a répondu, mais la réponse est un refus ou n'est pas exploitable.
export class SyncRefusedError extends Error {}

const REQUEST_TIMEOUT_MS = 20_000;
const UNREACHABLE_STATUSES = [502, 503, 504];

export type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

export function createHttpTransport(fetchFunction: FetchFunction): SyncTransport {
  return async (request) => {
    let response: Response;
    let body: unknown;
    try {
      response = await fetchFunction('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      body = await response.json().catch(() => null);
    } catch {
      throw new UnreachableError('Le serveur de synchronisation est injoignable.');
    }
    if (UNREACHABLE_STATUSES.includes(response.status)) {
      throw new UnreachableError('Le serveur de synchronisation est injoignable.');
    }
    if (!response.ok) {
      throw new SyncRefusedError(
        `Le serveur a refusé la synchronisation (code ${response.status}).`,
      );
    }
    const parsedResponse = syncResponseSchema.safeParse(body);
    if (!parsedResponse.success) {
      throw new SyncRefusedError('La réponse du serveur est invalide : elle a été ignorée.');
    }
    return parsedResponse.data;
  };
}
