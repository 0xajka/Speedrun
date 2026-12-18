export const APP_ENVS = ["local", "test", "preview", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export type DeploymentFlag = "preview" | "staging" | "production";

export interface ModelEnvironment {
  nodeEnv: string | undefined;
  appEnv: AppEnv;
  deploymentFlag: DeploymentFlag | undefined;
}

export const STAND_IN_DRIVERS = ["subscription-dev", "recorded"] as const;
export type StandInDriver = (typeof STAND_IN_DRIVERS)[number];

const BUILD_SESSION_APP_ENVS: ReadonlySet<AppEnv> = new Set(["local", "test"]);

export class ModelDriverRefusedError extends Error {
  readonly driver: StandInDriver;

  constructor(driver: StandInDriver, environment: ModelEnvironment) {
    const where = `NODE_ENV=${environment.nodeEnv}, APP_ENV=${environment.appEnv}, deployment flag ${environment.deploymentFlag ?? "unread"}`;
    const allowed =
      driver === "recorded"
        ? "it runs only with APP_ENV local or test, NODE_ENV not production and no deployment flag, or on a preview where APP_ENV and the deployment flag both read preview"
        : "it runs only with APP_ENV local or test, no deployment flag, and never with NODE_ENV=production";
    super(`createModelRunner: the ${driver} driver is refused (${where}); ${allowed}`);
    this.name = "ModelDriverRefusedError";
    this.driver = driver;
  }
}

function inBuildSession(environment: ModelEnvironment): boolean {
  return (
    environment.nodeEnv !== "production" &&
    BUILD_SESSION_APP_ENVS.has(environment.appEnv) &&
    environment.deploymentFlag === undefined
  );
}

function onFlaggedPreview(environment: ModelEnvironment): boolean {
  return environment.appEnv === "preview" && environment.deploymentFlag === "preview";
}

export function standInAllowed(driver: StandInDriver, environment: ModelEnvironment): boolean {
  if (driver === "recorded") return inBuildSession(environment) || onFlaggedPreview(environment);
  return inBuildSession(environment);
}

const VERCEL_VARIABLES = ["VERCEL", "VERCEL_ENV", "VERCEL_URL"] as const;

export function localOnlyStandInAllowed(
  environment: ModelEnvironment,
  deployment: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    environment.appEnv === "local" &&
    environment.deploymentFlag === undefined &&
    VERCEL_VARIABLES.every((name) => deployment[name] === undefined)
  );
}

export function refuseContentOutsideLocal(environment: ModelEnvironment): void {
  if (BUILD_SESSION_APP_ENVS.has(environment.appEnv) && environment.deploymentFlag === undefined)
    return;
  throw new Error(
    `createModelRunner: the content stand-in is refused (APP_ENV=${environment.appEnv}, deployment flag ${environment.deploymentFlag ?? "unread"}); it runs only with APP_ENV local or test and no deployment flag`,
  );
}

export function refuseStandInOutsideBuild(driver: string, environment: ModelEnvironment): void {
  const standIn = STAND_IN_DRIVERS.find((name) => name === driver);
  if (standIn && !standInAllowed(standIn, environment)) {
    throw new ModelDriverRefusedError(standIn, environment);
  }
}
