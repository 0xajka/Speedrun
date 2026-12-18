import { Unit } from "mathjs";

export function unitName(text: string): string | undefined {
  const name = text.replace(/^metres?$/iu, "m").replace(/^litres?$/iu, "L");
  return Unit.isValuelessUnit(name) ? name : undefined;
}
