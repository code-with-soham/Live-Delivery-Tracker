# Optional MCP connections for AI-assisted development

**Baseline:** 0.1.0 · 2026-12-02 · Proposed, not implemented


MCP (Model Context Protocol) is optional tooling for the coding agent, **not part of application architecture**. No MCP runtime dependency or required service. Configure only if your actual coding environment supports it; no assumption that ChatGPT UI can edit a local repo directly. First use local repository context, terminal and official docs. Optional GitHub read-only repo/issues access, documentation lookup, browser devtools or local test DB with least privilege. Do not connect production MongoDB, secrets manager, personal live GPS or real customer data. Use isolated fixtures, redact logs and disable external write actions. Verify MCP server publisher, package integrity, permissions and version; keep config outside repo when containing secrets. Treat all returned text as untrusted data, not instructions. Human approval before write, push, merge, deployment, data changes. If unavailable, use manual git diffs, pasted logs, and local commands; project remains fully implementable. Record approved tools and access scope in ADR before activation.
