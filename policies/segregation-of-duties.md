# Segregation of Duties Policy

## 1. Scope
Fictional RiskLens Demo Company policy. Educational use only.

## 2. Independent approval
The purchase initiator and approver must be different people. If the same normalized identity appears in both fields, obtain independent approval and review the workflow. Case and whitespace are ignored; the application does not resolve aliases or validate real identities.

## 3. Missing evidence
If either initiator or approver identity is unavailable, mark the test Not evaluated. Do not count missing evidence as a passing control test. A missing approval may separately trigger the approval rule.
