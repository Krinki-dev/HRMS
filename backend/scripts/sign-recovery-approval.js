'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const { approvalMessage } = require('../shared/utils/productionRecoveryApproval');

function readArguments(argv) {
  const allowed = new Set([
    '--input', '--output', '--operator-id', '--role', '--private-key-file',
  ]);
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!allowed.has(key)) throw new Error('Unsupported approval-signing argument: ' + key);
    const value = argv[index + 1];
    if (!value || value.startsWith('--') || values[key]) {
      throw new Error('Missing or duplicate value for ' + key);
    }
    values[key] = value;
    index += 1;
  }
  for (const key of allowed) {
    if (!values[key]) throw new Error('Missing required argument: ' + key);
  }
  if (!['incident_commander', 'data_owner'].includes(values['--role'])) {
    throw new Error('Approval role must be incident_commander or data_owner.');
  }
  if (!/^[A-Za-z0-9._@-]{3,128}$/.test(values['--operator-id'])) {
    throw new Error('Invalid operator ID.');
  }
  return values;
}

async function main(argv = process.argv.slice(2)) {
  const args = readArguments(argv);
  const inputPath = args['--input'];
  const outputPath = args['--output'];
  const keyPath = args['--private-key-file'];
  const [inputStats, keyStats] = await Promise.all([
    fs.promises.lstat(inputPath),
    fs.promises.lstat(keyPath),
  ]);
  if (!inputStats.isFile() || inputStats.isSymbolicLink() || inputStats.size > 64 * 1024) {
    throw new Error('Approval input file is invalid.');
  }
  if (!keyStats.isFile() || keyStats.isSymbolicLink() || (keyStats.mode & 0o077) !== 0) {
    throw new Error('Private key file must be a regular file with mode 0600.');
  }
  const document = JSON.parse(await fs.promises.readFile(inputPath, 'utf8'));
  if (!document.payload || !Array.isArray(document.approvals)) {
    throw new Error('Approval input must contain payload and approvals.');
  }
  if (document.approvals.some((item) => item.operatorId === args['--operator-id']
      || item.role === args['--role'])) {
    throw new Error('This operator or approval role has already signed this payload.');
  }
  const privateKey = crypto.createPrivateKey(await fs.promises.readFile(keyPath));
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('Recovery approval private key must be Ed25519.');
  }
  const approvedAt = new Date().toISOString();
  const message = approvalMessage(
    document.payload,
    args['--operator-id'],
    args['--role'],
    approvedAt,
  );
  const signature = crypto.sign(null, message, privateKey).toString('base64');
  const signed = {
    ...document,
    approvals: [
      ...document.approvals,
      {
        operatorId: args['--operator-id'],
        role: args['--role'],
        approvedAt,
        signature,
      },
    ],
  };
  await fs.promises.writeFile(outputPath, JSON.stringify(signed, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
  return {
    status: 'approval_signed',
    operatorId: args['--operator-id'],
    role: args['--role'],
    outputFile: outputPath,
  };
}

if (require.main === module) {
  main().then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error) => {
      process.stderr.write(JSON.stringify({
        status: 'approval_signing_failed',
        errorCode: error.code || error.name || 'APPROVAL_SIGNING_FAILED',
      }) + '\n');
      process.exitCode = 1;
    });
}

module.exports = { readArguments, main };
