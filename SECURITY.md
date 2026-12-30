# Security policy

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues. Use GitHub’s **Report a vulnerability** option in the repository’s Security tab (private vulnerability reporting), or contact the maintainer privately if that option is unavailable.

Include the affected version, platform, impact, and concise reproduction steps. Do not send real `cookies.txt` files, account credentials, private media, or other sensitive user data; use synthetic examples instead.

## Sensitive data

ENHAPLAYER may handle YouTube cookies and local media metadata. Treat exported cookies like passwords. Do not commit cookies, tokens, private libraries, signing certificates, or keystores to this repository. The project `.gitignore` excludes common local secret files; still review changes before publishing.
