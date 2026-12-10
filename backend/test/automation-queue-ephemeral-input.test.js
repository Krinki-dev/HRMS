'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { submitUserInput, takeUserInput, clearUserInputs } = require('../modules/automation/automation.queue');

test('OTP and CAPTCHA handoff is one-time and process-local', () => {
  const taskId = 'kyc-task-test-1';
  clearUserInputs(taskId);
  submitUserInput(taskId, 'otp', '123456');
  submitUserInput(taskId, 'captcha', 'ABCD');

  assert.equal(takeUserInput(taskId, 'otp'), '123456');
  assert.equal(takeUserInput(taskId, 'otp'), undefined);
  assert.equal(takeUserInput(taskId, 'captcha'), 'ABCD');
  assert.equal(takeUserInput(taskId, 'captcha'), undefined);
});

test('ephemeral input rejects unsupported keys and malformed values', () => {
  assert.throws(() => submitUserInput('task', 'confirm', 'YES'), /Invalid ephemeral KYC input/);
  assert.throws(() => submitUserInput('task', 'otp', ''), /Invalid ephemeral KYC input/);
  assert.throws(() => submitUserInput('', 'captcha', 'ABCD'), /Invalid ephemeral KYC input/);
});

test('clearing a task removes any pending one-time input', () => {
  const taskId = 'kyc-task-test-2';
  submitUserInput(taskId, 'otp', '654321');
  clearUserInputs(taskId);
  assert.equal(takeUserInput(taskId, 'otp'), undefined);
});
