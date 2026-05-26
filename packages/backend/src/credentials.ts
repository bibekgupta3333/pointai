export async function credentialStatus(providerId: string): Promise<"set" | "env" | "none"> {
  const envKey = `${providerId.toUpperCase()}_API_KEY`;
  if (process.env[envKey]) return "env";
  try {
    const keytar = await import("keytar");
    const val = await keytar.getPassword("pointer-panel", providerId);
    if (val) return "set";
  } catch { /* no keytar */ }
  return "none";
}

export async function credentialSet(providerId: string, key: string): Promise<boolean> {
  try {
    const keytar = await import("keytar");
    await keytar.setPassword("pointer-panel", providerId, key);
    return true;
  } catch {
    throw new Error("Keychain unavailable");
  }
}

export async function credentialDelete(providerId: string): Promise<boolean> {
  try {
    const keytar = await import("keytar");
    await keytar.deletePassword("pointer-panel", providerId);
    return true;
  } catch {
    throw new Error("Keychain unavailable");
  }
}

export async function credentialGetMasked(providerId: string): Promise<string | null> {
  const envKey = `${providerId.toUpperCase()}_API_KEY`;
  const envVal = process.env[envKey];
  if (envVal) {
    return envVal.length > 8 ? `${envVal.slice(0, 4)}...${envVal.slice(-4)}` : "****";
  }
  try {
    const keytar = await import("keytar");
    const val = await keytar.getPassword("pointer-panel", providerId);
    if (val) {
      return val.length > 8 ? `${val.slice(0, 4)}...${val.slice(-4)}` : "****";
    }
  } catch { /* no keytar */ }
  return null;
}

export async function isKeychainAvailable(): Promise<boolean> {
  try {
    const keytar = await import("keytar");
    return typeof keytar.getPassword === "function";
  } catch {
    return false;
  }
}
