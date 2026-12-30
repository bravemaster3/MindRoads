import { BlockList, isIP } from "node:net";

/** Addresses and ranges such as 10.0.0.0/8. Throws when one cannot be read. */
export const proxies = (list: readonly string[]): ((address: string) => boolean) => {
  const known = new BlockList();
  const kindOf = (ip: string) => (isIP(ip) === 6 ? "ipv6" : "ipv4");
  for (const entry of list) {
    const [ip = "", bits] = entry.split("/");
    if (!isIP(ip)) throw new Error(`TRUSTED_PROXIES: ${entry} is not an address`);
    if (bits === undefined) known.addAddress(ip, kindOf(ip));
    else known.addSubnet(ip, Number(bits), kindOf(ip));
  }
  return (address) => isIP(address) !== 0 && known.check(address, kindOf(address));
};
/** An IPv4 address that arrives over IPv6. */
const plain = (address: string) => address.trim().replace(/^::ffff:(?=\d+\.)/i, "");

/**
 * Who is really asking. Every proxy adds the address it saw at the end, so the list is read from
 * the end, and only for as long as the addresses are our own proxies. The rest anybody can write.
 */
export const visitorOf = (
  direct: string,
  forwarded: string | undefined,
  isProxy: (address: string) => boolean,
): string => {
  let visitor = plain(direct);
  for (const next of (forwarded ?? "").split(",").map(plain).reverse()) {
    if (!isProxy(visitor) || !isIP(next)) break;
    visitor = next;
  }
  return visitor;
};
