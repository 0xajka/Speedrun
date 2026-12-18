import ipaddr from "ipaddr.js";

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  const ip = ipaddr.process(address);
  return (
    ip.range() === "unicast" &&
    (!(ip instanceof ipaddr.IPv6) || ip.match(ipaddr.IPv6.parse("2000::"), 3))
  );
}

export function addressSet(entries: readonly { address: string; family: 4 | 6 }[]): Set<string> {
  return new Set(
    entries.map(({ address, family }) => `${family}/${ipaddr.parse(address).toNormalizedString()}`),
  );
}
