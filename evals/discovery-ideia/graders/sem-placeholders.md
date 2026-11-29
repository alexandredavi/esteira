---
type: regex
target: { source: file, path: docs/product/discovery.md }
pattern: '\{\{[a-z_]+\}\}|<!--'
match: not_contains
---
