import { describe, expect, it } from "vitest";
import { refinementNeed } from "./atomicity.ts";

describe("atom boundaries", () => {
  it.each([
    "Water freezes and expands.",
    "The lamp is blue and hot.",
    "Cells store and release energy.",
    "Output stagnated, employment rose.",
    "The pump may both heat and cool the liquid.",
    "The tube operates between 2 and 5 °C and requires a filter.",
    "A rises and B falls.",
    "Output rises by 5% in June and 8% in July.",
    "Iron is magnetic and conducts heat.",
    "In 1990, enrollment rose and tuition fell.",
    "The river is 50 km long and 3 m deep.",
    "The solution turns red and gives off heat.",
    "The valve opens at 4 kPa but closes at 2 kPa.",
    "The lid seals the chamber; the switch powers the sensor.",
    "Bees collect nectar and make honey.",
    "The lamp turns red when hot and flashes when cold.",
    "Costs decrease while enrollment rises.",
    "The frame bends. The seal cracks.",
    "Ice is wet. Air is dry.",
  ])("seeks separate answers for %s", (statement) => {
    expect(refinementNeed({ statement, notation: null })).toBe("separate claims");
  });

  it.each([
    "The sensor turns on if heat rises and pressure falls.",
    "If heat rises and pressure falls, the sensor turns on.",
    "The Reynolds number relates inertial and viscous forces.",
    "Salt and water form a solution.",
    "The angular difference between lines AB and CD is 45°.",
    "Output depends on voltage and internal resistance.",
    "The device operates between 0.25 and 0.75 volts.",
    "A rainbow forms when sunlight reflects and refracts in water droplets.",
    "Both sunlight and carbon dioxide are required.",
    "The threshold is at least 10 mg but no more than 20 mg.",
    "The treaty was signed by France and the United States.",
    "The regression compares costs and profits in each city.",
    "Water freezes at 0 °C and 1 atm.",
    "The group comprises mammals and birds.",
    "Carbon dioxide contains carbon and oxygen atoms.",
    "The device must have both a battery and a filter.",
    "The map marks roads, paths and footbridges.",
    "The solute concentration decreases because volume increases.",
    "New York and New Jersey share a border.",
    "The U.S. Constitution was signed in 1787.",
    "The slope of the line through (1, 3) and (3, 7) is 2.",
    "The angle formed by lines AB and CD is 45°.",
  ])("keeps a single relationship intact in %s", (statement) => {
    expect(refinementNeed({ statement, notation: null })).toBeNull();
  });
});
