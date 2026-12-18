export class Fingerprints {
  private readonly links = new Map<string, string>();

  claim(fingerprint: string, link: string): string | undefined {
    const owner = this.links.get(fingerprint);
    if (owner !== undefined) return owner;
    this.links.set(fingerprint, link);
    return undefined;
  }
}
