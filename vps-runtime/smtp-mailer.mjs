// Sends the emails the .gs code queues (MailApp.sendEmail) and the nightly backup, through Gmail SMTP.
// V36_SMTP_USER = the Gmail address, V36_SMTP_PASS = a 16-letter app password (Google account > Security >
// App passwords). Without them, emails are skipped and logged by subject only (subjects hold no secrets).
import nodemailer from 'nodemailer';

export function createMailer(env = process.env) {
  const user = env.V36_SMTP_USER || '';
  const pass = (env.V36_SMTP_PASS || '').replace(/\s+/g, '');
  // Gmail only keeps another From address if it was added under Settings > Accounts > Send mail as.
  const from = env.V36_SMTP_FROM || user;
  const transport = user && pass
    ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } })
    : null;

  /** mail = { to, subject, body | text, attachments? }. Never throws: returns true when sent. */
  async function send(mail) {
    if (!transport || !mail.to) {
      console.warn(`email skipped (${transport ? 'no recipient' : 'SMTP not set'}): ${mail.subject}`);
      return false;
    }
    try {
      await transport.sendMail({
        from: `"Van36Store" <${from}>`, to: mail.to, subject: mail.subject,
        text: mail.text ?? mail.body ?? '', attachments: mail.attachments
      });
      return true;
    } catch (err) {
      console.error(`email failed: ${mail.subject}: ${err.code || err.message}`);
      return false;
    }
  }

  return { send, configured: Boolean(transport) };
}
