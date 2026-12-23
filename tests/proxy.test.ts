import { expect, test } from "bun:test";
import "./fixture";

const { clientAddress, proxyList } = await import("../src/lib/client-address");
test("only walk forwarded addresses from trusted peers", () => {
	const list = proxyList(["10.0.0.0/8", "::1"]);
	const chain = "192.0.2.1, 203.0.113.5, 10.1.1.1";
	expect(clientAddress("::1", chain, list)).toBe("203.0.113.5");
	expect(clientAddress("192.0.2.2", chain, list)).toBe("192.0.2.2");
	expect(clientAddress("::1", "bad", list)).toBe("::1");
	expect(clientAddress(undefined, chain, list)).toBeUndefined();
});
