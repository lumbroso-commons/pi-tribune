import type { EventBus } from "@earendil-works/pi-coding-agent";

/**
 * Generic request/reply over Pi's real `EventBus` (`emit(channel, data):
 * void`, `on(channel, handler): () => void` — a plain in-process,
 * fire-and-forget pub/sub primitive, verified directly against
 * `core/event-bus.d.ts` rather than assumed). The request/reply shape is
 * a convention layered on top, not a feature of the bus itself: the
 * payload carries a `reply` callback the listener invokes whenever it's
 * ready, sync or async. If nothing is subscribed to `channel` at all (the
 * other extension isn't loaded), `reply` is simply never called — so this
 * wraps that in a `Promise` with a timeout, resolving to `undefined` on
 * timeout rather than hanging forever.
 *
 * Extracted from `src/appellate/batch-contract.ts` (originally written
 * for `pi-gear:batch:*`) once `src/magistrate/soundings-contract.ts`
 * needed the exact same pattern for `pi:soundings:query` — this helper is
 * generic to any request/reply-over-`EventBus` contract, not specific to
 * either consumer, so it belongs here rather than duplicated or owned by
 * one of them (Architecture of Complexity: a shared mechanism should live
 * where both call sites can reach it without one importing the other's
 * module).
 */
export function emitWithReply<TResult>(events: EventBus, channel: string, payload: Record<string, unknown>, timeoutMs: number): Promise<TResult | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(undefined);
      }
    }, timeoutMs);
    events.emit(channel, {
      ...payload,
      reply: (result: TResult) => {
        if (settled) return; // a late reply after our own timeout already resolved -- ignore, don't resolve twice.
        settled = true;
        clearTimeout(timer);
        resolve(result);
      },
    });
  });
}
