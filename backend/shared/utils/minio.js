﻿﻿﻿const Minio = require('minio');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');
const { validateMinioCredentials } = require('./minioConfig');

const isLocalEnvironment = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
const minioClient = new Minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: parseInt(process.env.MINIO_PORT || '9000'),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  // Local defaults are intentionally limited to development/test. Deployed
  // environments receive inert placeholders until ensureBucket validates secrets.
  accessKey: process.env.MINIO_ACCESS_KEY || (isLocalEnvironment ? 'minioadmin' : 'CONFIGURATION_REQUIRED'),
  secretKey: process.env.MINIO_SECRET_KEY || (isLocalEnvironment ? 'minioadmin' : 'CONFIGURATION_REQUIRED'),
});

const BUCKET_NAME = process.env.MINIO_BUCKET || 'hrms-files';
const BACKUP_BUCKET_NAME = process.env.MINIO_BACKUP_BUCKET || 'hrms-backups';
let storageReady = false;

async function ensureBucket(bucketName = BUCKET_NAME) {
  validateMinioCredentials({
    nodeEnv: process.env.NODE_ENV,
    accessKey: process.env.MINIO_ACCESS_KEY,
    secretKey: process.env.MINIO_SECRET_KEY,
  });
  try {
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      await minioClient.makeBucket(bucketName, process.env.MINIO_REGION || 'us-east-1');
      
      logger.info(`MinIO bucket '${bucketName}' created.`)
    }
    // No public-read policy is ever granted. An empty policy keeps objects private
    // while allowing authenticated, short-lived presigned URLs to work.
    await minioClient.setBucketPolicy(bucketName, JSON.stringify({
      Version: '2012-10-17',
      Statement: [],
    }));
    storageReady = true;
  } catch (err) {
    storageReady = false;
    logger.error('MinIO bucket init error:', err);
    throw err;
  }
}

function buildObjectName(companyId, module, originalName) {
  const ext = path.extname(originalName);
  const safeName = `${uuidv4()}${ext}`;
  return `${companyId}/${module}/${safeName}`;
}

async function uploadFile(companyId, module, buffer, originalName, mimeType) {
  const objectName = buildObjectName(companyId, module, originalName);
  const metaData = {
    'Content-Type': mimeType,
    'X-Company-Id': companyId,
  };
  await minioClient.putObject(BUCKET_NAME, objectName, buffer, buffer.length, metaData);
  return objectName;
}

async function getObjectBuffer(objectName, maxBytes = 5 * 1024 * 1024) {
  if (typeof objectName !== 'string' || !objectName || !Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error('INVALID_OBJECT_REQUEST');
  }
  const stream = await minioClient.getObject(BUCKET_NAME, objectName);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(error);
    };
    stream.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) return fail(new Error('OBJECT_TOO_LARGE'));
      chunks.push(chunk);
    });
    stream.on('error', fail);
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, totalBytes));
    });
  });
}

async function getPresignedUrl(objectName, expirySeconds = 3600) {
  return await minioClient.presignedGetObject(BUCKET_NAME, objectName, expirySeconds);
}

async function deleteFile(objectName) {
  await minioClient.removeObject(BUCKET_NAME, objectName);
}

async function deleteFiles(objectNames) {
  if (!objectNames || objectNames.length === 0) return;
  await minioClient.removeObjects(BUCKET_NAME, objectNames);
}

async function listFiles(companyId, module) {
  const prefix = `${companyId}/${module}/`;
  const objects = [];
  return new Promise((resolve, reject) => {
    const stream = minioClient.listObjectsV2(BUCKET_NAME, prefix, true);
    stream.on('data', (obj) => objects.push(obj));
    stream.on('end', () => resolve(objects));
    stream.on('error', reject);
  });
}

module.exports = {
  minioClient,
  ensureBucket,
  uploadFile,
  getPresignedUrl,
  getObjectBuffer,
  deleteFile,
  deleteFiles,
  listFiles,
  BUCKET_NAME,
  BACKUP_BUCKET_NAME,
  isStorageReady: () => storageReady,
};
