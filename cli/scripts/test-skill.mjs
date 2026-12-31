import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import './build-skill.mjs'

const result = spawnSync(process.execPath,
  ['--test', 'test/audience-tiers.test.mjs', 'test/competitor-research.test.mjs', 'test/credentials.test.mjs', 'test/creator-tools.test.mjs', 'test/creator-workflows.test.mjs', 'test/discovery.test.mjs', 'test/hashtag-discovery.test.mjs', 'test/email.test.mjs', 'test/search.test.mjs', 'test/social-data.test.mjs', 'test/parity-v090.test.mjs', 'test/skill.test.mjs'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, EASYKOL_TEST_ENTRY: fileURLToPath(new URL('../../skills/easykol/scripts/api.cjs', import.meta.url)) },
    stdio: 'inherit',
  })
process.exitCode = result.status ?? 1
