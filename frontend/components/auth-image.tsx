"use client";

import { useEffect, useState } from "react";
import { Box, Loader, Text } from "@mantine/core";
import { fetchImage } from "@/services/gestures";

/** An image behind the login: fetched with the session cookie, shown from an object URL. */
export function AuthImage({ path, alt, height = 160 }: { path: string; alt: string; height?: number }) {
  const [result, setResult] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    fetchImage(path)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setResult({ path, url: objectUrl });
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => active && setResult({ path, url: null }));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  const current = result?.path === path ? result : null;
  return (
    <Box style={{ height, display: "grid", placeItems: "center", background: "var(--mantine-color-gray-1)", borderRadius: 8, overflow: "hidden" }}>
      {!current && <Loader size="sm" color="evergreen" aria-label="Memuat foto" />}
      {current && !current.url && <Text c="dimmed" size="sm">Foto tidak dapat dimuat</Text>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {current?.url && <img src={current.url} alt={alt} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
    </Box>
  );
}
