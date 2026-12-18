import type { CHECKERS, WRITERS } from "../../../contracts/course/kinds.ts";
import { vendorOf } from "../llm/pricing.ts";
import type { ModelVendor } from "../models.ts";

export type Writer = (typeof WRITERS)[number];
export type Checker = (typeof CHECKERS)[number];
export type Company = ModelVendor;

const COMPANIES: ReadonlySet<string> = new Set<Company>(["anthropic", "openai", "mistral"]);

const isCompany = (vendor: string | null): vendor is Company =>
  vendor !== null && COMPANIES.has(vendor);

export class UnknownCompanyError extends Error {
  readonly retryable = false;

  constructor(model: string, role: string) {
    super(
      `${role}: no company is known for model ${model}, so the two-company rule cannot be proved`,
    );
    this.name = "UnknownCompanyError";
  }
}

export class SameCompanyCheckError extends Error {
  readonly retryable = false;
  readonly company: Company;

  constructor(company: Company, checkerModel: string) {
    super(
      `accuracy judge: refused to check a script written by ${company} with ${checkerModel}, a ${company} model; the checker must be another company`,
    );
    this.name = "SameCompanyCheckError";
    this.company = company;
  }
}

export function companyOf(model: string, role: string): Company {
  const vendor = vendorOf(model);
  if (!isCompany(vendor)) throw new UnknownCompanyError(model, role);
  return vendor;
}

export function checkedByOf(requested: string, answered: string): Checker {
  const asked = companyOf(requested, "accuracy judge");
  const answeredBy = companyOf(answered, "accuracy judge answer");
  return answeredBy === asked ? asked : "stand-in";
}

export function refuseOwnCompany(writer: Writer, checkerModel: string): void {
  const checker = companyOf(checkerModel, "accuracy judge");
  if (checker === writer) throw new SameCompanyCheckError(checker, checkerModel);
}
