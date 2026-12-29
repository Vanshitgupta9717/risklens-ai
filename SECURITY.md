# Security policy

RiskLens AI is an educational portfolio project and is not approved for confidential or production financial data.

## Supported versions

Security fixes are considered for the latest default branch. There is no formal release or support schedule yet.

## Reporting a vulnerability

Do not open a public issue containing exploit details, personal information, or credentials. Use GitHub's private vulnerability reporting for this repository if it is enabled. If private reporting is unavailable, contact the repository owner through the contact method on their GitHub profile and share only the minimum details needed to establish the issue. Do not include real customer or company data.

Please include affected component, impact, reproducible steps using synthetic data, and a suggested mitigation when available. The maintainer will acknowledge and coordinate a fix before public disclosure where practical.

## Local data and secrets

Keep `.env` files, API credentials, private keys, databases, uploaded documents, and test authentication state out of Git. Rotate any credential that may have been exposed. The app's demo authentication and reviewer labels are not a substitute for production identity and access controls.
