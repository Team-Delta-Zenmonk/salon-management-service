module.exports = {
  INVOICE_GENERATE: {
    TYPE: "salon.invoice.generate",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "invoice.generate",
  },
  ONBOARDING_OTP_SEND: {
    TYPE: "salon.onboarding.otp_send",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "onboarding.otp",
  },
};
