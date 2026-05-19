import { KoboConfig, KoboProvider } from "./types.js";

let _provider: KoboProvider | null = null;
let _config: KoboConfig | null = null;

export function setContext(provider: KoboProvider, config: KoboConfig): void {
  _provider = provider;
  _config = config;
}

export function getProvider(): KoboProvider {
  if (!_provider) throw new Error("kobo-sync provider not set. Call createKoboRouter() first.");
  return _provider;
}

export function getConfig(): Required<KoboConfig> {
  if (!_config) throw new Error("kobo-sync config not set. Call createKoboRouter() first.");
  return {
    proxyKoboStore: false,
    syncItemLimit: 100,
    ..._config,
  };
}
