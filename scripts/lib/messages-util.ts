export function deepMerge(base: Record<string, unknown>, overlay: Record<string, unknown>) {
  for (const [key, value] of Object.entries(overlay)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (typeof base[key] !== "object" || base[key] === null) base[key] = {};
      deepMerge(base[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      base[key] = value;
    }
  }
}

export function setNested(target: Record<string, unknown>, dottedKey: string, value: string) {
  const parts = dottedKey.split(".");
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (typeof node[part] !== "object" || node[part] === null) {
      node[part] = {};
    }
    node = node[part] as Record<string, unknown>;
  }
  node[parts[parts.length - 1]] = value;
}

export function getNested(obj: Record<string, unknown>, dottedKey: string): string | undefined {
  const value = dottedKey.split(".").reduce<unknown>((node, part) => {
    if (node && typeof node === "object") return (node as Record<string, unknown>)[part];
    return undefined;
  }, obj);
  return typeof value === "string" ? value : undefined;
}
