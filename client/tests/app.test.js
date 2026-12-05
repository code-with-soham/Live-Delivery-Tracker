import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import App from "../src/App.js";

it("renders the project heading", () => {
  expect(renderToStaticMarkup(createElement(App))).toMatch(
    /<h1[^>]*>Live Delivery Tracker<\/h1>/,
  );
});
