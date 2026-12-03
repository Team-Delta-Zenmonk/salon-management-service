const { adminUserRepository } = require("../repository");
const mailService = require("../services/mail.service");
const { buildLeadEmailHtml } = require("../templates");

class SendLeadEmailProcessor {
  getHandlerName() {
    return "SendLeadEmailProcessor";
  }

  async handleEvent({ body }) {
    const { recipients, name, email, phone, salonName, city, message } = body || {};
    if (!name || (!email && !phone)) {
      throw new Error("SendLeadEmailProcessor: name and at least email or phone are required");
    }

    let recipientEmails = Array.isArray(recipients) ? recipients.filter(Boolean) : [];
    if (recipientEmails.length === 0) {
      const admins = await adminUserRepository.findAll({ criteria: { is_active: true } });
      recipientEmails = (admins || []).map((admin) => admin.email).filter(Boolean);
    }

    if (recipientEmails.length === 0) {
      const fallbackEmail =
        process.env.ADMIN_NOTIFICATION_EMAIL || process.env.MAIL_USER || "admin@salon.com";
      recipientEmails.push(fallbackEmail);
    }

    const subject = `New Lead Submission: ${name}${salonName ? ` (${salonName})` : ""}`;
    const htmlContent = buildLeadEmailHtml({
      name,
      email,
      phone,
      salonName,
      city,
      message,
    });

    for (const recipient of recipientEmails) {
      await mailService.sendMailToUser(recipient, subject, "", htmlContent);
    }
  }
}

module.exports = SendLeadEmailProcessor;

