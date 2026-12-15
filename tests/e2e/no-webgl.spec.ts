import { test, expect } from "@playwright/test";
import { expectStill, open } from "./helpers";

/* A browser that cannot draw WebGL at all gets the flat site, not a blank
   flight. (Launch flags force a fresh browser, so this lives in its own file.) */
test.use({ launchOptions: { args: ["--disable-webgl", "--disable-3d-apis"] } });

test("without WebGL the site lays itself flat", async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl"))).toBe(false);
  await expectStill(page);
});
