import { expect, test } from "vitest";
import { ENGINE_VERSION } from "../src/index";

test("engine loads", () => {
  expect(ENGINE_VERSION).toBe("0.0.0");
});
