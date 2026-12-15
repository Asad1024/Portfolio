import { defineConfig } from "@playwright/test";

/* Browser tests for what unit tests can't see: the flight switching itself
   off for reduced motion and for browsers without WebGL, the production image
   pipeline behind the planet screens, and the dialogs' focus handling.

   They run against a production build (`npm run build` first), served on
   E2E_PORT, or against an already running site given as E2E_URL. They use the
   Chrome installed on the machine (PW_CHANNEL to pick another), so nothing is
   downloaded:

     npm run build && npm run e2e */

const port = Number(process.env.E2E_PORT ?? 3010);
const external = process.env.E2E_URL;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: external ?? `http://localhost:${port}`,
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 1440, height: 900 },
  },
  webServer: external
    ? undefined
    : {
        command: `npm run start -- -p ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
