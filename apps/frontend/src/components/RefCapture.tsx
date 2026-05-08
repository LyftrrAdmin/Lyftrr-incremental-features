"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

export function RefCapture() {
  const searchParams = useSearchParams();

  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) sessionStorage.setItem("lyftrr_ref", ref);
  }, [searchParams]);

  return null;
}
