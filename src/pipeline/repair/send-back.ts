import { diagnose } from "./dossier.ts";
import { evaluateTake } from "./evaluate.ts";
import { judged, type Ladder } from "./ladder.ts";
import { routeFor } from "./route.ts";
import { isUpstreamKind, type Route, type Upstream } from "./types.ts";

function upstreamMark(route: Route, upstream: Upstream | undefined): Route {
  if (upstream === undefined || !isUpstreamKind(route.kind)) return route;
  return upstream.tried.has(route.kind)
    ? { ...route, repeated: true }
    : { ...route, handBack: true };
}

export async function sendBack(ladder: Ladder): Promise<void> {
  const { ports } = ladder;
  const diagnosis = diagnose(ladder.evaluation.blocking);
  const routes: Route[] = diagnosis.map((entry) => routeFor(entry, ports.statements ?? []));
  const failing = ladder.evaluation.blocking;
  const retyped = diagnosis.some((entry) => entry.sendTo === "retype")
    ? await ports.retype?.(failing)
    : null;
  if (retyped) {
    ports.checkBudget?.();
    ladder.take = retyped.take;
    ladder.evaluation = await evaluateTake(ports, retyped.take, ports.pairing.checker);
    for (const [index, route] of routes.entries()) {
      if (route.kind === "retype") routes[index] = { ...route, retypedTo: retyped.type };
    }
  }
  const stillFailing = new Set(ladder.evaluation.blocking.map((gate) => gate.gate));
  for (const [index, route] of routes.entries()) {
    if (stillFailing.has(route.gate)) routes[index] = upstreamMark(route, ports.upstream);
  }
  ladder.handedBack = !ladder.evaluation.done && routes.some((route) => route.handBack);
  ladder.history.push({
    stage: "send-back",
    ...ports.meta,
    round: ladder.rounds,
    regen: ladder.regens,
    diagnosis,
    routes,
    ...judged(ladder.take, ladder.evaluation),
  });
}
