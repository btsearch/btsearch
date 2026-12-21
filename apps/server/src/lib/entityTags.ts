function opaqueTag(tag: string): string {
  return tag.trim().replace(/^W\//, "");
}

export function matchesEntityTag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false;
  const tags = new Set(ifNoneMatch.split(",").map(opaqueTag));
  return tags.has("*") || tags.has(opaqueTag(etag));
}
