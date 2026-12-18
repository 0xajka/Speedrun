import { z } from "zod";

const pictogram = z.enum([
  "voice",
  "ear",
  "thought",
  "clock",
  "list",
  "speech",
  "boxes",
  "book",
  "money",
  "group",
  "balance",
  "map",
  "train",
  "bag",
  "apple",
  "eye",
  "building",
  "pin",
  "choice",
  "order",
  "waterDrop",
  "matter",
  "atom",
  "nucleus",
  "electronCloud",
  "proton",
  "neutron",
  "electron",
]);
const particleCount = z.int().min(0).max(12);
const protons = particleCount.min(1);
export const symbol = z.union([
  pictogram,
  z.strictObject({
    particle: z.enum(["proton", "neutron", "electron"]),
    misplaced: z.boolean(),
  }),
  z.strictObject({ protons, neutrons: particleCount }),
  z.strictObject({ protons, electrons: particleCount }),
]);
export type DiagramSymbol = z.infer<typeof symbol>;
