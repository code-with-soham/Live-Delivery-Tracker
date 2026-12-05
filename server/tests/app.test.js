import request from "supertest";
import { expect, it } from "vitest";
import { app } from "../src/app.js";

it("serves no delivery routes during foundation setup", async () => {
  const response = await request(app).get("/unmapped-foundation-route");
  expect(response.status).toBe(404);
  expect(response.headers).not.toHaveProperty("x-powered-by");
});
