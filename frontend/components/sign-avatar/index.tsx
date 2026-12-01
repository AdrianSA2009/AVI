"use client";

import dynamic from "next/dynamic";
import { LoadingState } from "@/components/loading-states";

// next/dynamic dengan ssr:false hanya boleh di Client Component (App Router)
const SignAvatar = dynamic(() => import("./SignAvatar"), {
  ssr: false,
  loading: () => (
    <div className="avatar-loading"><LoadingState label="Memuat avatar…" tone="dark" /></div>
  ),
});

export default SignAvatar;
export type {
  SignAvatarProps,
  SignAvatarHandle,
  PlayOptions,
  PoseEntry,
  PoseLibrary,
  Quat,
} from "./types";
