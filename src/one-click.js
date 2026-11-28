import { Resolver } from 'node:dns/promises';
import { dkimVerify } from 'mailauth/lib/dkim/verify';
import { parseHeaders } from 'mailauth/lib/tools';
import { maxOriginalMessageBytes } from './agentmail.js';
import { safeUnsubscribeCandidate } from './email.js';

const maxHeaderBytes = 64 * 1024;
const signedNames = ['from', 'list-unsubscribe', 'list-unsubscribe-post'];
const dnsName = /^(?:[a-z0-9-]+\.)*_domainkey\.(?<domain>(?:[a-z0-9-]+\.)+[a-z]{2,63})$/i;

function singleField(headers, name) {
  const fields = headers.filter(field => field.key === name);
  if (fields.length !== 1) return null;
  const line = fields[0].line.toString('latin1');
  return line.slice(line.indexOf(':') + 1).replace(/\r\n(?=[ \t])/g, '').trim();
}

function messageIdValue(value) {
  const match = /^(?:<([^<>\s]+)>|([^<>\s]+))$/.exec(value ?? '');
  return match?.[1] ?? match?.[2];
}

export async function verifyOneClickMessage(raw, { sender, messageId, signal, resolveTxt, now = Date.now } = {}) {
  signal?.throwIfAborted();
  if (!Buffer.isBuffer(raw) || raw.length > maxOriginalMessageBytes) return null;
  const headerEnd = raw.indexOf('\r\n\r\n');
  if (headerEnd <= 0 || headerEnd > maxHeaderBytes) return null;
  const headers = parseHeaders(raw.subarray(0, headerEnd)).parsed;
  const id = messageIdValue(messageId);
  if (!id || messageIdValue(singleField(headers, 'message-id')) !== id ||
      signedNames.some(name => !singleField(headers, name))) return null;
  const signatureCount = headers.filter(field => field.key === 'dkim-signature').length;
  if (!signatureCount || signatureCount > 6) return null;

  const fromDomain = sender?.split('@')[1];
  if (!fromDomain) return null;
  const resolver = new Resolver({ timeout: 1200, tries: 1 });
  const deadline = AbortSignal.timeout(3200);
  const verificationSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const cancel = () => resolver.cancel();
  verificationSignal.addEventListener('abort', cancel, { once: true });
  try {
    const verification = await dkimVerify(raw, {
      strict: true, curTime: new Date(now()),
      async resolver(name, type) {
        verificationSignal.throwIfAborted();
        const signingDomain = dnsName.exec(name.toLowerCase())?.groups.domain;
        if (type !== 'TXT' || !signingDomain ||
            (fromDomain !== signingDomain && !fromDomain.endsWith('.' + signingDomain))) return [];
        return resolveTxt ? resolveTxt(name) : resolver.resolveTxt(name);
      }
    });
    signal?.throwIfAborted();
    if (deadline.aborted || verification.fromFields !== 1 || verification.fromSyntax !== 'valid' ||
        verification.headerFrom.length !== 1 || verification.headerFrom[0].toLowerCase() !== sender) return null;
    for (const signature of verification.results) {
      if (signature.status.result !== 'pass' || !signature.status.aligned || signature.signatureTimeValid !== true) continue;
      const signedHeaders = signature.signingHeaders.keys.toLowerCase().split(':').map(key => key.trim());
      const candidate = safeUnsubscribeCandidate({ from: sender, listId: singleField(headers, 'list-id'),
        unsubscribe: singleField(headers, 'list-unsubscribe'), unsubscribePost: singleField(headers, 'list-unsubscribe-post'),
        authResults: { dkim: { verified: true, domain: signature.signingDomain, signedHeaders } }
      });
      if (candidate.eligible) return candidate;
    }
    return null;
  } finally {
    verificationSignal.removeEventListener('abort', cancel);
  }
}
