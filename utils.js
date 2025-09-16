const nacl = require('tweetnacl');
const naclUtil = require('tweetnacl-util');

function canonicalStringify(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(canonicalStringify).join(',') + ']';
  if (obj && typeof obj === 'object') {
    return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + canonicalStringify(obj[k])).join(',') + '}';
  }
  return JSON.stringify(obj);
}

function verifySignatureBase64(pubB64, messageObj, sigB64) {
  try {
    const pub = naclUtil.decodeBase64(pubB64);
    const sig = naclUtil.decodeBase64(sigB64);
    const msg = naclUtil.decodeUTF8(canonicalStringify(messageObj));
    return nacl.sign.detached.verify(msg, sig, pub);
  } catch (e) {
    return false;
  }
}

module.exports = { canonicalStringify, verifySignatureBase64 };
