'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.CENTRAL_DATABASE_URL ||= 'postgresql://test:test@127.0.0.1:5432/hrms_test';
const { parseKycXml } = require('../modules/automation/kyc/kyc.worker');

test('offline XML parsing preserves care-of and does not invent parent relationship or full DOB from YOB', () => {
  const xml = `<?xml version="1.0"?>
    <OfflinePaperlessKyc referenceId="123420261210123456789">
      <UidData>
        <Poi name="Asha Sharma" gender="F" yob="1998" co="S/O Ramesh Sharma" m="mobile-hash" e="email-hash"/>
        <Poa careof="S/O Ramesh Sharma" house="12" street="Main Road" loc="Sector 1" vtc="Deoli" po="Deoli PO" subdist="New Delhi" dist="Delhi" state="Delhi" country="India" pc="110001"/>
        <Pht>cGhvdG8=</Pht>
      </UidData>
    </OfflinePaperlessKyc>`;

  const parsed = parseKycXml(xml, null);
  assert.equal(parsed.fullName, 'Asha Sharma');
  assert.equal(parsed.careof, 'S/O Ramesh Sharma');
  assert.equal(parsed.fatherName, null);
  assert.equal(parsed.dob, null);
  assert.equal(parsed.dateOfBirth, null);
  assert.equal(parsed.yearOfBirth, '1998');
  assert.equal(parsed.pincode, '110001');
  assert.equal(parsed.district, 'Delhi');
  assert.match(parsed.address, /Deoli PO/);
  assert.equal(Object.hasOwn(parsed, 'uid'), false);
  assert.equal(Object.hasOwn(parsed, 'aadhaarHash'), false);
});

test('offline XML parser rejects non-success status values', () => {
  assert.throws(
    () => parseKycXml('<OfflinePaperlessKyc Status="0"><Poi name="X"/></OfflinePaperlessKyc>'),
    /KYC verification failed/,
  );
});

test('offline XML parser rejects malformed or unsupported documents', () => {
  assert.throws(() => parseKycXml('<OfflinePaperlessKyc>'), /not well-formed/);
  assert.throws(() => parseKycXml('<Unrelated><Poi name="X"/></Unrelated>'), /Unsupported UIDAI Offline e-KYC XML format/);
});
