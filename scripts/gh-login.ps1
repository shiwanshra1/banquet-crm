# Non-interactive GitHub CLI login: prints a one-time code and the device link, then waits for approval.
'' | gh auth login --hostname github.com --git-protocol https --web --no-expiring
gh auth setup-git
gh auth status
