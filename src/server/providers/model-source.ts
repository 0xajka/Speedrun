import { readFileSync } from "node:fs";
import type { ClaudeHost, Env } from "../../framework/env.ts";
import { type UnknownPrice, unknownPriceFor } from "../../pipeline/cost/meter.ts";
import { createModelRunner, type ModelSetup } from "../../pipeline/model/create-model-runner.ts";
import type { SubscriptionDevSettings } from "../../pipeline/model/drivers/subscription-dev.ts";
import {
  type DeploymentFlag,
  type ModelEnvironment,
  refuseStandInOutsideBuild,
} from "../../pipeline/model/guard.ts";
import { parseRecording } from "../../pipeline/model/recording-file.ts";
import { contentModel } from "../../pipeline/model/stand-ins/content-model/index.ts";
import { SERVICE_MODELS, vendorModelId } from "../../pipeline/models.ts";
import type { ChosenDriver } from "../../pipeline/run/wiring.ts";

import { gatewayEmbedder, gatewayImageMaker } from "./gateway-services.ts";
import { createGatewayHttpTransport, createGatewaySend } from "./gateway-transport.ts";

export interface ModelSettings {
  gatewayKey: string | undefined;
  gatewayBaseUrl?: string | undefined;
  driver: Env["MODEL_DRIVER"];
  content: boolean;
  recordingPath: string | undefined;
  subscriptionDev: SubscriptionDevSettings;
  environment: ModelEnvironment;
  unknownPrice: UnknownPrice;
}

export type ReadText = (path: string) => string;

const readUtf8: ReadText = (path) => readFileSync(path, "utf8");

export function modelSettingsFrom(
  env: Env,
  host: ClaudeHost,
  deploymentFlag: DeploymentFlag | undefined,
): ModelSettings {
  return {
    driver: env.MODEL_DRIVER,
    content: env.FAKE_PROVIDER_PROFILE === "content",
    gatewayKey: env.AI_GATEWAY_API_KEY,
    gatewayBaseUrl: env.AI_GATEWAY_BASE_URL,
    recordingPath: env.MODEL_RECORDING,
    subscriptionDev: {
      command: env.SUBSCRIPTION_DEV_COMMAND,
      concurrency: env.SUBSCRIPTION_DEV_CONCURRENCY,
      timeoutMs: env.SUBSCRIPTION_DEV_TIMEOUT_MS,
      checkerModel:
        env.SUBSCRIPTION_DEV_CHECKER_MODEL ?? vendorModelId(SERVICE_MODELS.standInChecker.model),
      hostEnvironment: host,
    },
    environment: { nodeEnv: env.NODE_ENV, appEnv: env.APP_ENV, deploymentFlag },
    unknownPrice: unknownPriceFor(env.NODE_ENV),
  };
}

function setupFor(settings: ModelSettings, read: ReadText): ModelSetup {
  if (settings.driver === "subscription-dev") {
    return { driver: "subscription-dev", settings: settings.subscriptionDev };
  }
  if (settings.driver === "gateway") {
    return {
      driver: "gateway",
      runner: createGatewayHttpTransport(
        { apiKey: settings.gatewayKey, baseUrl: settings.gatewayBaseUrl },
        settings.environment,
      ),
    };
  }
  if (settings.recordingPath === undefined) {
    throw new Error(
      "chooseModelDriver: MODEL_DRIVER=recorded needs MODEL_RECORDING, the saved answers file to replay",
    );
  }
  return { driver: "recorded", recording: parseRecording(read(settings.recordingPath)) };
}

function gatewayServices(settings: ModelSettings) {
  if (settings.driver !== "gateway") return {};
  const send = createGatewaySend(
    { apiKey: settings.gatewayKey, baseUrl: settings.gatewayBaseUrl },
    settings.environment,
  );
  return { services: { embed: gatewayEmbedder(send), makeImage: gatewayImageMaker(send) } };
}

export function chooseModelDriver(
  settings: ModelSettings,
  read: ReadText = readUtf8,
): () => ChosenDriver {
  if (settings.content) {
    return () => ({
      driver: "recorded",
      runner: createModelRunner({ driver: "content", runner: contentModel }, settings.environment),
      unknownPrice: settings.unknownPrice,
    });
  }
  return () => {
    refuseStandInOutsideBuild(settings.driver, settings.environment);
    return {
      driver: settings.driver,
      runner: createModelRunner(setupFor(settings, read), settings.environment),
      unknownPrice: settings.unknownPrice,
      ...gatewayServices(settings),
    };
  };
}
