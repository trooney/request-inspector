import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

function hostnameIpAddress(hostname: string): string | null {
  const address = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  return ipaddr.isValid(address) ? address : null;
}

function isPublicIp(address: string): boolean {
  return ipaddr.process(address).range() === "unicast";
}

export async function validatePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Malformed URL. Please provide a valid public HTTPS target.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Only secure HTTPS URLs are supported.");
  }

  const hostname = parsed.hostname.toLowerCase();
  const ipAddress = hostnameIpAddress(hostname);

  if (ipAddress) {
    if (!isPublicIp(ipAddress)) {
      throw new Error("Localhost, private, and reserved IP targets are rejected for safety.");
    }
    return parsed;
  }

  const isInternalName =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    !hostname.includes(".");

  if (isInternalName) {
    throw new Error("Localhost, private, and internal hostnames are rejected for safety.");
  }

  const resolved = await lookup(hostname, { all: true, verbatim: true }).catch(() => {
    throw new Error("Target hostname could not be resolved.");
  });

  if (resolved.length === 0 || resolved.some((entry) => !isPublicIp(entry.address))) {
    throw new Error("Hostnames resolving to private or reserved IPs are rejected for safety.");
  }

  return parsed;
}
