import { createFileRoute, redirect } from "@tanstack/react-router";

// The collaborator executes real routes only in the native Android APK.
// Keep this legacy URL as a safe redirect for old bookmarks.
export const Route = createFileRoute("/_authenticated/mobile")({
  beforeLoad: () => {
    throw redirect({ to: "/access-denied", replace: true });
  },
});
