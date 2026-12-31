'use strict';

const message = 'npm run migrate is deprecated and performs no database operation. Use npm run migrate:release only during an explicitly approved release window; it may affect the Central database and ready Operational targets.';

function main() {
  console.error('[Migration] ' + message);
  process.exitCode = 1;
}

if (require.main === module) main();

module.exports = { message, main };
