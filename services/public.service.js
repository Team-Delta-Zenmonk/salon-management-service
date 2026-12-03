const crypto = require("crypto");
const { adminUserRepository, outboxMessageRepository } = require("../repository");
const { BadRequest } = require("../libs/error");
const { LEAD_EMAIL_SEND } = require("../libs/outbox-events");

exports.submitLead = async (payload) => {
  const body = payload.body || {};
  const name = body.name;
  const email = body.email;
  const phone = body.phone;
  const salonName = body.salonName || body.salon_name;
  const city = body.city;
  const message = body.message || body.notes;

  if (!name || (!email && !phone)) {
    throw new BadRequest("Name and at least email or phone number are required.");
  }

  let recipientEmails = [];
  try {
    const admins = await adminUserRepository.findAll({ criteria: { is_active: true } });
    if (admins && admins.length > 0) {
      recipientEmails = admins.map((admin) => admin.email).filter(Boolean);
    }
  } catch (err) {
    console.error("Error fetching admin emails for lead notification:", err);
  }

  if (recipientEmails.length === 0) {
    const fallbackEmail = process.env.ADMIN_NOTIFICATION_EMAIL || process.env.MAIL_USER || "admin@salon.com";
    recipientEmails.push(fallbackEmail);
  }

  await outboxMessageRepository.create({
    message_id: crypto.randomUUID(),
    type: LEAD_EMAIL_SEND.TYPE,
    exchange_type: LEAD_EMAIL_SEND.EXCHANGE_TYPE,
    routing_key: LEAD_EMAIL_SEND.ROUTING_KEY,
    body: {
      recipients: recipientEmails,
      name,
      email,
      phone,
      salonName,
      city,
      message,
    },
  });

  return {
    message: "Lead submitted successfully. Our team will get in touch shortly.",
  };
};
