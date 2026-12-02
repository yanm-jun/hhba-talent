import { renderJoinOwnerEmail, renderJoinReceiptEmail } from '../_lib/hhba-brand-email.js';

// Cloudflare Pages Function：加入我们合作意向接收口（/api/join-apply）。
// 流程：校验 -> 限流 -> D1 存申请记录 -> 调 Resend 发邮件给负责人（含简历附件）。
// 收件人、发件人、发信密钥一律走 Pages 环境变量，绝不写进代码与仓库：
//   JOIN_OWNER_EMAIL：负责人收件邮箱（必填，否则报 EMAIL_NOT_CONFIGURED）
//   RESEND_API_KEY：Resend 发信密钥（必填，否则报 EMAIL_NOT_CONFIGURED）
//   JOIN_FROM_EMAIL：发件人，默认 onboarding@resend.dev（未做域名验证时的测试发件人）
// 简历不长期存库：只随邮件发附件，D1 只记文件名与大小；邮件失败时申请记录仍在库里可找回。
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DIRECTIONS = new Set(['tech-lead', 'backend', 'ai-data', 'ai-agent', 'content-growth', 'product', 'international-localization', 'resume-doc', 'payments', 'edge-apply', 'governance', 'other', 'ai-match', 'business']); // Last two: historic application compatibility.
const WEEKLY = new Set(['每周 1–5 小时', '每周 6–15 小时', '每周 16–30 小时', '每周 30 小时以上', '待进一步沟通']);
const MODES = new Set(['远程协作', '线上线下结合', '未来正式岗位', '灵活协商']);
const RESUME_EXTS = new Set(['pdf', 'doc', 'docx']);
const RESUME_MAX_BYTES = 10 * 1024 * 1024;
const IP_MAX_PER_HOUR = 5;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
const bad = (code, status = 400) => json({ ok: false, error: code }, status);
const iso = (ms) => new Date(ms).toISOString();

// D1 daily read quota exhaustion must not block a validated application from
// reaching the owner mailbox. Other database errors remain fail-closed.
function isD1DailyReadLimit(error) {
  const message = String(error?.message || error || '');
  return /(?:\b7500\b|daily.{0,40}rows?.{0,5}reads?|rows?.{0,5}reads?.{0,30}limit|exceeded.{0,100}rows?.{0,5}reads?|D1.{0,100}(?:read limit|quota))/i.test(message);
}

function extOf(name) {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}
async function ipHash(request) {
  const raw =
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    '';
  if (!raw) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return bad('METHOD_NOT_ALLOWED', 405);
  const db = env.HHBA_PNVS_AUTH_DB ?? env.HHBA_JOIN_DB ?? env.HHBA_AUTH_DB;
  if (!db) return bad('AUTH_DB_NOT_CONFIGURED', 503);
  const nowMs = Date.now();
  let form;
  try {
    form = await request.formData();
  } catch {
    return bad('INVALID_INPUT', 400);
  }
  const get = (k) => String(form.get(k) || '').trim();
  const name = get('name');
  const email = get('email');
  const direction = get('direction');
  const experience = get('experience');
  const strength = get('strength');
  const portfolio = get('portfolio');
  const weeklyTime = get('weeklyTime');
  const mode = get('mode');
  const note = get('note');
  const acknowledged = form.get('acknowledged') === 'true';
  const resume = form.get('resume');
  const hasResume = resume && typeof resume === 'object' && typeof resume.arrayBuffer === 'function' && resume.size > 0;

  if (!name || name.length > 80 || !EMAIL_RE.test(email) || email.length > 180 || !direction || !experience || experience.length < 10) {
    return bad('INVALID_INPUT', 400);
  }
  if (!DIRECTIONS.has(direction)) return bad('INVALID_DIRECTION', 400);
  if (experience.length > 1200 || strength.length > 600 || portfolio.length > 400 || note.length > 600) {
    return bad('INVALID_INPUT', 400);
  }
  if (!WEEKLY.has(weeklyTime) || !MODES.has(mode) || !acknowledged) return bad('INVALID_INPUT', 400);
  let resumeName = null;
  let resumeSize = 0;
  let resumeBytes = null;
  if (hasResume) {
    if (!RESUME_EXTS.has(extOf(resume.name)) || resume.size > RESUME_MAX_BYTES) return bad('INVALID_RESUME', 400);
    resumeName = resume.name;
    resumeSize = resume.size;
    resumeBytes = new Uint8Array(await resume.arrayBuffer());
  }

  const hash = await ipHash(request);
  let applicationId = null;
  let recordSaved = false;
  try {
    if (hash) {
      const row = await db
        .prepare("SELECT COUNT(*) AS n FROM hhba_join_applications WHERE ip_hash=? AND created_at>=?")
        .bind(hash, iso(nowMs - 60 * 60 * 1000))
        .first();
      if (Number(row?.n || 0) >= IP_MAX_PER_HOUR) return bad('RATE_LIMITED', 429);
    }

    const idRow = await db
      .prepare('INSERT INTO hhba_join_applications(name,email,direction,experience,strength,portfolio,weekly_time,mode,note,resume_filename,resume_size,ip_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(name, email, direction, experience, strength, portfolio, weeklyTime, mode, note, resumeName, resumeSize, hash, iso(nowMs))
      .run();
    applicationId = idRow?.meta?.last_row_id || null;
    recordSaved = true;
  } catch (error) {
    if (!isD1DailyReadLimit(error)) {
      console.error('HHBA join storage failed', { reason: 'D1_QUERY_ERROR' });
      return bad('STORAGE_UNAVAILABLE', 503);
    }
    // Email becomes the recovery record until Cloudflare's D1 quota resets.
    console.error('HHBA join D1 daily read quota reached; email-only fallback');
  }

  const ownerEmail = String(env.JOIN_OWNER_EMAIL || '').trim();
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  if (!ownerEmail || !apiKey) return bad('EMAIL_NOT_CONFIGURED', 503);
  const rawFrom = String(env.JOIN_FROM_EMAIL || 'onboarding@resend.dev').trim();
  const from = rawFrom.includes('<') ? rawFrom : '汇方职场 HHBA <' + rawFrom + '>';
  const messageData = {
    name, email, direction, experience, strength, portfolio, weeklyTime,
    mode, note, resumeName, resumeSize, applicationId, createdAt: iso(nowMs),
  };
  const submissionId = get('submissionId');
  let deliveryKey = String(applicationId || nowMs);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
    // Stable across retries, distinct for each applicant; do not log email.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email + ':' + submissionId));
    deliveryKey = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
  }
  const ownerMessage = renderJoinOwnerEmail(messageData);
  const receiptMessage = renderJoinReceiptEmail(messageData);
  const attachments = [];
  if (resumeBytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < resumeBytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, resumeBytes.subarray(i, i + chunkSize));
    }
    attachments.push({ filename: resumeName, content: btoa(binary) });
  }
  const deliver = async ({ message, recipient, replyTo, suffix, withResume }) => {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'hhba-join-' + suffix + '-' + deliveryKey,
        },
        body: JSON.stringify({
          from,
          to: [recipient],
          reply_to: replyTo,
          subject: message.subject,
          text: message.text,
          html: message.html,
          attachments: withResume && attachments.length ? attachments : undefined,
        }),
      });
      if (!response.ok) {
        console.error('HHBA join email rejected', { applicationId, suffix, status: response.status });
        return false;
      }
      return true;
    } catch (error) {
      console.error('HHBA join email transport failed', { applicationId, suffix, error: String(error).slice(0, 180) });
      return false;
    }
  };

  // Owner notification is necessary to process a real application.
  const ownerSent = await deliver({ message: ownerMessage, recipient: ownerEmail,
    replyTo: email, suffix: 'owner', withResume: true });
  if (!ownerSent) return bad(recordSaved ? 'EMAIL_SEND_FAILED' : 'EMAIL_DELIVERY_FAILED_UNSAVED', 502);

  // Candidate confirmation is informational only; failures must not make a
  // successfully stored/notified application appear unsuccessful to the user.
  // The receipt never contains the applicant's uploaded CV or private details.
  const receiptSent = await deliver({ message: receiptMessage, recipient: email,
    replyTo: ownerEmail, suffix: 'receipt', withResume: false });
  if (!receiptSent) {
    console.error('HHBA join candidate receipt not delivered', { applicationId });
  }
  return json({ ok: true, application_id: applicationId, record_saved: recordSaved, confirmation_sent: receiptSent });
}
