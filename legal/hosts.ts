const hosts = {
  openai: "api.openai.com",
  vercel: "ai-gateway.vercel.sh",
  cartesia: "api.cartesia.ai",
  elevenlabs: "api.elevenlabs.io",
} as const;

export function providerUrl(id: keyof typeof hosts, path: string) {
  if (!Object.hasOwn(hosts, id) || !path.startsWith("/") || path.startsWith("//"))
    throw new Error("Invalid provider destination");
  return `https://${hosts[id]}${path}`;
}
