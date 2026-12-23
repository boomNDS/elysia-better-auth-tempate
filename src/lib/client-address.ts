import { BlockList, isIP } from "node:net";
import { appConfig } from "../config";

export const clientHeader = "x-template-client-ip";
export function proxyList(entries: string[]) {
	const list = new BlockList();
	for (const entry of entries) {
		const [ip, bits] = entry.split("/");
		const family = isIP(ip) === 6 ? "ipv6" : "ipv4";
		if (bits) list.addSubnet(ip, Number(bits), family);
		else list.addAddress(ip, family);
	}
	return list;
}
const trusted = proxyList(appConfig.trustedProxies);
export function clientAddress(
	peer: string | undefined,
	forwarded: string | null,
	proxies = trusted,
) {
	if (!peer || !forwarded || forwarded.length > 2048) return peer;
	let address = peer;
	for (const hop of forwarded.split(",").reverse()) {
		if (!proxies.check(address, isIP(address) === 6 ? "ipv6" : "ipv4")) break;
		address = hop.trim();
		if (!isIP(address)) return peer;
	}
	return address;
}
