import { assert, it } from "@effect/vitest";
import * as RelayTracing from "@t3tools/shared/relayTracing";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { allowedFor, layerHeadlessRelayClient, layerServerRelayBroker } from "./relayTracing.ts";

it.effect("keeps relay tracing disabled for both server entry points", () =>
  Effect.gen(function* () {
    assert.isFalse(allowedFor());
    for (const layer of [layerHeadlessRelayClient, layerServerRelayBroker]) {
      const tracer = yield* Effect.service(RelayTracing.RelayClientTracer).pipe(
        Effect.provide(layer),
      );
      assert.isTrue(Option.isNone(tracer));
    }
  }),
);
