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
  TENANT_PROVISION: {
    TYPE: "salon.tenant.provision",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "tenant.provision",
  },
  SALON_METADATA_UPDATED: {
    TYPE: "salon.metadata.updated",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "salon.metadata.updated",
  },
  PLATFORM_SALON_UPDATED: {
    TYPE: "platform.salon.updated",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "platform.salon.updated",
  },
  PLATFORM_SUBSCRIPTION_UPDATED: {
    TYPE: "platform.subscription.updated",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "platform.subscription.updated",
  },
  PLATFORM_THEME_UPDATED: {
    TYPE: "platform.theme.updated",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "platform.theme.updated",
  },
  SUBSCRIPTION_EXPIRY_RUN: {
    TYPE: "salon.subscription.expiry_run",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "subscription.expiry",
  },
  LEAD_EMAIL_SEND: {
    TYPE: "salon.lead.email_send",
    EXCHANGE_TYPE: "topic",
    ROUTING_KEY: "lead.email",
  },
};
