import { createElement } from "react";

export default function App() {
  return createElement(
    "main",
    { className: "p-6" },
    createElement(
      "h1",
      { className: "text-2xl font-semibold" },
      "Live Delivery Tracker",
    ),
  );
}
