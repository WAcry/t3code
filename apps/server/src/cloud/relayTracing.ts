import * as RelayTracing from "@t3tools/shared/relayTracing";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

export const allowedFor = () => false;

const disabledRelayTracing = Layer.succeed(RelayTracing.RelayClientTracer, Option.none());

export const layerHeadlessRelayClient = disabledRelayTracing;
export const layerServerRelayBroker = disabledRelayTracing;
