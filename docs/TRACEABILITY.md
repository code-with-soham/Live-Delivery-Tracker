# Requirements traceability and release evidence

**Contract versions** · REST v0.3.0 · State, GPS and socket catalogs v0.2.0


All rows initially Planned; test IDs map to TESTING.md. Update status and evidence links only after actual execution.

The [Day 1 review](DAY_01_REVIEW.md) maps approved negative cases to existing requirements and tests. R1 covers former-partner access (T04/T07), R2 tracking joins (T18/T23/T25), R3 write ordering (T12/T22/T25), R4 GPS admission (T08/T09/T22), R5 resource disclosure and revocation (T04/T18/T20), and R6 assignment caps (T12/T15). G0 decisions are recorded in DECISIONS.md. Contract checks cover wire shapes. The matrix below records independently executed runtime cases.

| Requirement | Day(s) | Tests | Status |
|---|---|---|---|
| FR-01 | D4,D6 | T01–T03 | Verified for the backend on isolated fixtures, including provisioning, all three role logins and current identity. [Day 6 evidence](DAY_06_REVIEW.md) |
| FR-02 | D7,D10,D15,D27 | T04,T05,T17,T18,T20 | In progress. Verified REST identity, shared role/ownership policies, session revocation and credential admission. Day 8 verified owner/foreign detail and cancel, current/former partner scope and session checks on the real routes. [Day 10](DAY_10_REVIEW.md) repeated T04 and verified admin role and revocation denials. Socket isolation, trail access and full abuse cases remain pending. [Order evidence](DAY_08_REVIEW.md) [Day 7 evidence](DAY_07_REVIEW.md) |
| FR-03 | D8 | T06 | Verified locally. Native create races, normalization, GeoJSON, cross-customer keys and replay after cancellation. [Day 8](DAY_08_REVIEW.md) |
| FR-04 | D8–D10 | T04,T07 | In progress. Own list/detail and shared detail verified. [Admin lists, filters, counts and projections verified](DAY_10_REVIEW.md). Partner active/history endpoints and full T07 remain pending. [Day 8](DAY_08_REVIEW.md) |
| FR-05 | D9,D21 | T08,T09,T27 | In progress. [T08/T09 REST verified locally](DAY_09_REVIEW.md#live-evidence). T27 browser consent and GPS pending. |
| FR-06 | D11 | T10 | Planned |
| FR-07 | D12 | T12–T14 | Planned |
| FR-08 | D8,D10,D12,D13 | T11,T15,T16 | In progress. [All 17 T11 policy rows passed](DAY_10_REVIEW.md#transition-matrix). Only PENDING cancellation has production mutation, concurrency and rollback evidence. T15/T16 pending. [Day 8](DAY_08_REVIEW.md) |
| FR-09 | D16,D18,D21 | T19,T21,T22 | Planned |
| FR-10 | D15–D17 | T18,T25 | Planned |
| FR-11 | D17,D23 | T23,T29,T34 | Planned |
| FR-12 | D22–D26 | T28,T29,T32 | Planned |
| FR-13 | D8,D13,D25 | T24 | In progress. Atomic PENDING cancellation notification verified. Other transitions, listing, marking read and reconnect remain pending. [Day 8](DAY_08_REVIEW.md) |
| FR-14 | D16,D25 | T31 | Planned |
| FR-15 | D18 | T26 | Planned |
| FR-16 | D13 | T15,T16,T25 | Planned |
| FR-17 | D29,D30 | T35,T36 | Planned |
| FR-18 | D5,D27,D28 | T33,T34 | In progress. [HTTP probes and redacted logs](DAY_05_REVIEW.md) verified. Metrics, alerts and load evidence pending. |
| NFR-01 | D28 | T33 | Planned |
| NFR-02 | D12,D27 | T12,T13,T18,T25 | Planned |
| NFR-03 | D17,D23 | T23,T29 | Planned |
| NFR-04 | D5,D16 | T05,T07,T22,T31 | In progress. [20 KiB HTTP body limit](DAY_05_REVIEW.md) verified. Pagination, GPS and trail limits pending. |
| NFR-05 | D26 | T32 | Planned |
| NFR-06 | D27 | T04,T20,T25,T31 | Planned |
| NFR-07 | D3,D5,D28–D30 | Foundation CI, T30,T35 | In progress. [D3 clean install, contracts, lint, format, tests and build](DAY_03_REVIEW.md) verified locally. [D5 offline and Atlas evidence](DAY_05_REVIEW.md). Hosted CI, release and E2E evidence pending. |

Evidence column should be appended with commit/PR and redacted test report. Status: Planned / In progress / Blocked / Implemented-unverified / Verified. No release unless all P0 and required P1 pass or explicitly approved optional waiver; security/consistency unwaivable.

D04 database infrastructure is verified for FR-01, FR-06, FR-07, FR-13, FR-14 and NFR-07 prerequisites. Schema, index, TTL and atomicity evidence supports T02, T10, T12–T14, T24 and T31. Their full API, race, sampling and authorization cases remain planned. [Day 4 evidence](DAY_04_REVIEW.md)
