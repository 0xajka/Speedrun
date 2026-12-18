const RUN_CEILING_TIMES = 3;
export const RUN_CEILING_REASON = "run ceiling";
export const ceilingFor = (estimate: number): number => estimate * RUN_CEILING_TIMES;
