import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import type { Settings, User } from "./types";

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => apiGet<User>("/auth/me"), retry: false, staleTime: 60_000 });
}

export function useSettings(enabled = true) {
  return useQuery({ queryKey: ["settings"], queryFn: () => apiGet<Settings>("/settings"), enabled, staleTime: 30_000 });
}
