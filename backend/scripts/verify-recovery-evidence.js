'use strict';

const path = require('node:path');
const { verifyEvidenceJournal } = require('../shared/utils/recoveryEvidenceJournal');

async function main(argv = process.argv.slice(2)) {
  if ((argv.length !== 1 && argv.length !== 2) || !argv[0] || argv[0].startsWith('--')) {
    throw new Error('Usage: node backend/scripts/verify-recovery-evidence.js <journal.jsonl> [trusted-final-sha256]');
  }
  const result = await verifyEvidenceJournal(path.resolve(argv[0]), process.env, argv[1] || null);
  return { status: 'evidence_chain_valid', ...result };
}

if (require.main === module) {
  main().then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error) => {
      process.stderr.write(JSON.stringify({
        status: 'evidence_chain_invalid',
        errorCode: error.code || error.name || 'RECOVERY_EVIDENCE_INVALID',
      }) + '\n');
      process.exitCode = 1;
    });
}

module.exports = { main };
