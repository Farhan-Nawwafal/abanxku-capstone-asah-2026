// Both adapters receive already decoded segments. Never treat a segment as a URL.
export function resourcePath(parts: string[]) {
  const path = parts[0] === "v1" ? parts.slice(1) : parts;
  if (
    !path.length ||
    /^v\d+$/i.test(path[0]) ||
    path.some(
      (part) => !part || part === "." || part === ".." || /[\\/%?#]/.test(part),
    )
  )
    return null;
  return path;
}

export function missingRoute() {
  return Response.json(
    { error: "Alamat API tidak tersedia." },
    {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
