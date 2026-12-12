'use strict';

const INSECURE_DEFAULT_ACCESS_KEY = 'minioadmin';
const INSECURE_DEFAULT_SECRET_KEY = 'minioadmin';

function validateMinioCredentials({ nodeEnv, accessKey, secretKey }) {
  if (nodeEnv === 'development' || nodeEnv === 'test') return true;

  if (!accessKey || !secretKey) {
    throw new Error('Deployed MinIO requires MINIO_ACCESS_KEY and MINIO_SECRET_KEY.');
  }

  if (accessKey === INSECURE_DEFAULT_ACCESS_KEY || secretKey === INSECURE_DEFAULT_SECRET_KEY) {
    throw new Error('Production MinIO must not use the default minioadmin credentials. Configure unique credentials.');
  }

  if (accessKey.length < 3 || accessKey.length > 64) {
    throw new Error('Deployed MINIO_ACCESS_KEY must contain between 3 and 64 characters.');
  }

  if (secretKey.length < 16) {
    throw new Error('Production MINIO_SECRET_KEY must contain at least 16 characters.');
  }

  return true;
}

module.exports = {
  validateMinioCredentials,
  INSECURE_DEFAULT_ACCESS_KEY,
  INSECURE_DEFAULT_SECRET_KEY,
};
