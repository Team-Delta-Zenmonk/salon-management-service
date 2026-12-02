const OUTBOX_EVENTS = require("../libs/outbox-events");

module.exports = {
  [OUTBOX_EVENTS.INVOICE_GENERATE.TYPE]: [require("./generate-invoice.processor")],
  [OUTBOX_EVENTS.ONBOARDING_OTP_SEND.TYPE]: [require("./send-otp-email.processor")],
  [OUTBOX_EVENTS.SUBSCRIPTION_EXPIRY_RUN.TYPE]: [require("./subscription-expiry.processor")],
};
