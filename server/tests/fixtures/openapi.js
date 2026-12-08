import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
export function validateResponses(samples) {
  const check = `$ErrorActionPreference='Stop'
 $cases=[Console]::In.ReadToEnd() | ConvertFrom-Json -AsHashtable -Depth 80
 foreach ($case in $cases) {
  $schema=ConvertTo-Json -InputObject $case.schema -Depth 80 -Compress
  $json=ConvertTo-Json -InputObject $case.envelope -Depth 80 -Compress
  if (!(Test-Json -Json $json -Schema $schema -ErrorAction SilentlyContinue)) {exit 1}
 }`;
  const checked = spawnSync("pwsh", ["-NoProfile", "-Command", check], {
    input: JSON.stringify(samples).replaceAll(
      "#/components/schemas/",
      "#/$defs/",
    ),
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 20000,
    windowsHide: true,
  });
  assert.equal(checked.status, 0);
  console.log(
    "PASS " +
      samples.length +
      " live responses validated against approved OpenAPI schemas",
  );
}
