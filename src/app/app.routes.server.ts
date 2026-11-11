import { RenderMode, ServerRoute } from "@angular/ssr";

export const serverRoutes: ServerRoute[] = [
  { path: "", renderMode: RenderMode.Prerender },
  { path: "dashboard", renderMode: RenderMode.Server },
  { path: "assistant", renderMode: RenderMode.Client },
  { path: "documents", renderMode: RenderMode.Client },
  { path: "**", renderMode: RenderMode.Server }
];
