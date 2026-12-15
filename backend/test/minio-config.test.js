'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateMinioCredentials,
} = require('../shared/utils/minioConfig');

test('production MinIO rejects missing credentials', () => {
  assert.throws(
    () => validateMinioCredentials({ nodeEnv: 'production', accessKey: '', secretKey: '' }),
    /requires MINIO_ACCESS_KEY and MINIO_SECRET_KEY/
  );
});

test('production MinIO rejects default credentials', () => {
  assert.throws(
    () => validateMinioCredentials({ nodeEnv: 'production', accessKey: 'minioadmin', secretKey: 'a-secure-secret-value' }),
    /must not use the default minioadmin credentials/
  );
  assert.throws(
    () => validateMinioCredentials({ nodeEnv: 'production', accessKey: 'hrms-storage', secretKey: 'minioadmin' }),
    /must not use the default minioadmin credentials/
  );
});

test('production MinIO requires a sufficiently long secret key', () => {
  assert.throws(
    () => validateMinioCredentials({ nodeEnv: 'production', accessKey: 'hrms-storage', secretKey: 'short-secret' }),
    /at least 16 characters/
  );
});

test('production MinIO accepts configured non-default credentials', () => {
  assert.equal(
    validateMinioCredentials({ nodeEnv: 'production', accessKey: 'hrms-storage', secretKey: 'a-long-unique-secret-key-2026' }),
    true
  );
});

test('development and test retain local default credential compatibility', () => {
  assert.equal(validateMinioCredentials({ nodeEnv: 'development', accessKey: 'minioadmin', secretKey: 'minioadmin' }), true);
  assert.equal(validateMinioCredentials({ nodeEnv: 'test', accessKey: 'minioadmin', secretKey: 'minioadmin' }), true);
});
