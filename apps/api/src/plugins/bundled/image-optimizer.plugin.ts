import type { OpenAdminPlugin } from "@openadminjs/plugin-sdk";

export const imageOptimizerBundledPlugin: OpenAdminPlugin = {
  id: "io.openadminjs.image-optimizer",
  version: "0.1.0",
  displayName: "Image optimizer demo",
  register({ registerSurface }) {
    registerSurface({
      media: {
        transform(ctx) {
          // Demo only: a real encoder must change the bytes before changing MIME or extension.
          return ctx;
        }
      }
    });
  }
};
