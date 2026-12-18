import { createByoDriver, type ParkedByoJob } from "./drivers/byo.ts";
import { createRecordedDriver, type Recording } from "./drivers/recorded.ts";
import {
  createSubscriptionDevDriver,
  type SubscriptionDevSettings,
} from "./drivers/subscription-dev.ts";
import {
  type ModelEnvironment,
  refuseContentOutsideLocal,
  refuseStandInOutsideBuild,
} from "./guard.ts";
import type { ModelRunner } from "./types.ts";

export type ModelSetup =
  | { driver: "recorded"; recording: Recording }
  | { driver: "gateway"; runner: ModelRunner }
  | { driver: "byo"; onPark: (job: ParkedByoJob) => void }
  | { driver: "subscription-dev"; settings: SubscriptionDevSettings }
  | { driver: "content"; runner: ModelRunner };

function selectDriver(setup: ModelSetup): ModelRunner {
  if (setup.driver === "recorded") return createRecordedDriver(setup.recording);
  if (setup.driver === "subscription-dev") return createSubscriptionDevDriver(setup.settings);
  if (setup.driver === "gateway" || setup.driver === "content") return setup.runner;
  return createByoDriver(setup.onPark);
}

export function createModelRunner(setup: ModelSetup, environment: ModelEnvironment): ModelRunner {
  if (setup.driver === "content") refuseContentOutsideLocal(environment);
  else refuseStandInOutsideBuild(setup.driver, environment);
  const run = selectDriver(setup);
  return async (request) => {
    if (/<\/?untrusted-[0-9a-f]{24}>/.test(request.system)) {
      throw new Error("Untrusted source block in the system turn");
    }
    return run(request);
  };
}
