const { sendError, ERROR_CODES } = require('../../../shared/utils/response');

// This middleware intentionally does not verify XMLDSig itself. A future
// authoritative UIDAI verifier must attach this server-created attestation
// after validating the signature, trust chain and signed-payload binding.
// Request JSON can never create req.uidaiVerifiedKyc.
module.exports = function requireVerifiedUidaiPayload(req, res, next) {
  const attestation = req.uidaiVerifiedKyc;
  const valid = attestation
    && attestation.signatureVerified === true
    && typeof attestation.trustAnchorId === 'string'
    && attestation.trustAnchorId.trim().length > 0
    && typeof attestation.sourceDigest === 'string'
    && /^[a-f0-9]{64}$/i.test(attestation.sourceDigest)
    && typeof attestation.aadhaarHash === 'string'
    && attestation.aadhaarHash.trim().length > 0
    && attestation.kycData
    && typeof attestation.kycData === 'object'
    && !Array.isArray(attestation.kycData);

  if (!valid) {
    return sendError(
      res,
      ERROR_CODES.SERVER,
      'UIDAI signature verification is unavailable; unverified KYC data cannot be saved.',
      503
    );
  }

  return next();
};
