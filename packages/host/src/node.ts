import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { NetworkGuardError, type FetchedPage, type PageFetcher } from "./index.ts";

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(net, bits, "ipv4");

/** Only global unicast (2000::/3) is reachable, minus ranges that embed or document addresses. */
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");

export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
  return false;
};

/** Runs at connection time, so the address that was checked is the address that is used. */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found) => {
    const addresses = found ?? [];
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address)))
      return callback(new NetworkGuardError(`${hostname} is not a public address`), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

export interface GuardOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  userAgent?: string;
}

const READABLE = /^(text\/html|text\/plain|application\/xhtml\+xml|application\/json)\b/i;

export const nodePageFetcher = (options: GuardOptions = {}): PageFetcher => {
  const maxBytes = options.maxBytes ?? 8_000_000;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const userAgent =
    options.userAgent ?? "MindroadsApp/0.0 (+https://github.com/bravemaster3/MindRoads)";

  const once = (url: URL, signal: AbortSignal): Promise<FetchedPage | URL> =>
    new Promise((resolve, reject) => {
      if (url.protocol !== "https:" && url.protocol !== "http:")
        return reject(new NetworkGuardError("only http and https addresses can be opened"));
      if (url.username || url.password)
        return reject(new NetworkGuardError("addresses with a login are refused"));
      const host = url.hostname.replace(/^\[|\]$/g, "");
      if (isIP(host) && !isPublicAddress(host))
        return reject(new NetworkGuardError(`${host} is not a public address`));

      const request = (url.protocol === "https:" ? https : http).get(
        url,
        {
          lookup: guardedLookup,
          signal,
          headers: {
            "user-agent": userAgent,
            accept: "text/html,application/json;q=0.9,text/plain;q=0.8",
          },
        },
        (response) => {
          const refuse = (message: string) => {
            response.destroy();
            reject(new NetworkGuardError(message));
          };
          const status = response.statusCode ?? 0;
          if (status >= 300 && status < 400 && response.headers.location) {
            response.destroy();
            try {
              return resolve(new URL(response.headers.location, url));
            } catch {
              return reject(new NetworkGuardError("the page redirects to an invalid address"));
            }
          }
          const wait = /^\d+$/.exec(response.headers["retry-after"] ?? "");
          if (status !== 200)
            return refuse(
              `the page answered with status ${status}${wait ? `, wait ${wait[0]}` : ""}`,
            );
          const contentType = response.headers["content-type"] ?? "";
          if (!READABLE.test(contentType)) return refuse(`cannot read ${contentType || "unknown"}`);
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) refuse("the page is too large");
            else chunks.push(chunk);
          });
          response.on("error", reject);
          response.on("end", () => {
            const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? "utf-8";
            try {
              resolve({
                url: url.href,
                contentType,
                body: new TextDecoder(charset).decode(Buffer.concat(chunks)),
                fetchedAt: new Date().toISOString(),
              });
            } catch {
              reject(new NetworkGuardError(`unknown text encoding ${charset}`));
            }
          });
        },
      );
      request.on("error", reject);
    });

  return {
    async fetchPage(address, signal) {
      let url = new URL(address);
      const limits = [AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])];
      const combined = AbortSignal.any(limits);
      for (let hop = 0; hop <= (options.maxRedirects ?? 5); hop += 1) {
        const result = await once(url, combined);
        if (!(result instanceof URL)) return result;
        url = result;
      }
      throw new NetworkGuardError("the page redirects too many times");
    },
  };
};
