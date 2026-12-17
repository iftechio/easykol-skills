# Contributing to EasyKOL

Branches, pull requests, commits and workflow logs in this repository are public.
Keep work on unreleased features and customer investigations in a private workspace.
Publish only the files needed for installation, public API usage, tests and maintenance.

- Use fictional accounts and `example.com` addresses in examples and tests. Remove
  private links, upstream service details, credentials, exports and local paths.
- Use the [noreply address from GitHub](https://github.com/settings/emails)
  for commits. Check the author and committer details before pushing.
- Stage the intended files and run `node cli/scripts/check-public-files.mjs`
  from the repository root **before pushing**. Review the staged diff as well.
  The script checks patterns in the Git index. It cannot detect every secret.
- In `cli/`, run `npm ci --ignore-scripts`, `npm run typecheck`, `npm test`
  and `npm run test:skill`. Include the rebuilt `skills/easykol/scripts/api.cjs`
  when the transport changes. Stage it and run the public file check again.

If you discover a credential in a public commit, notify its owner privately and
revoke or rotate it promptly. Never paste the credential into an issue or pull request.
