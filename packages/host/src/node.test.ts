import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { isPublicAddress, nodePageFetcher } from "./node.ts";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.100.1.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "localhost",
  ])("refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["1.1.1.1", "91.198.174.192", "2606:4700:4700::1111"])("allows %s", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
});

describe("nodePageFetcher", () => {
  it.each([
    "file:///etc/passwd",
    "ftp://example.org/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://[::1]/",
    "http://user:pass@example.org/",
  ])("refuses %s", async (url) => {
    await expect(nodePageFetcher().fetchPage(url)).rejects.toThrow(/public|only http|login/);
  });

  it("refuses a name that resolves to this computer, before connecting", async () => {
    let hits = 0;
    const server = http.createServer((_, res) => {
      hits += 1;
      res.end("secret");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    await expect(nodePageFetcher().fetchPage(`http://localhost:${port}/`)).rejects.toThrow(
      /not a public address/,
    );
    expect(hits).toBe(0);
    server.close();
  });
});
