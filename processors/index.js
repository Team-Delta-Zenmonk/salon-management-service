const OUTBOX_EVENTS = require("../libs/outbox-events");
const GenerateInvoiceProcessor = require("./generate-invoice.processor");
const SendOtpEmailProcessor = require("./send-otp-email.processor");
const ProvisionTenantProcessor = require("./provision-tenant.processor");
const SubscriptionExpiryProcessor = require("./subscription-expiry.processor");
const SendLeadEmailProcessor = require("./send-lead-email.processor");
const {
  SyncSalonMetadataToPublicProcessor,
  SyncPlatformToSalonMetadataProcessor,
} = require("./sync-salon-metadata.processor");

module.exports = {
  [OUTBOX_EVENTS.INVOICE_GENERATE.TYPE]: [GenerateInvoiceProcessor],
  [OUTBOX_EVENTS.ONBOARDING_OTP_SEND.TYPE]: [SendOtpEmailProcessor],
  [OUTBOX_EVENTS.TENANT_PROVISION.TYPE]: [ProvisionTenantProcessor],
  [OUTBOX_EVENTS.SUBSCRIPTION_EXPIRY_RUN.TYPE]: [SubscriptionExpiryProcessor],
  [OUTBOX_EVENTS.LEAD_EMAIL_SEND.TYPE]: [SendLeadEmailProcessor],
  [OUTBOX_EVENTS.SALON_METADATA_UPDATED.TYPE]: [SyncSalonMetadataToPublicProcessor],
  [OUTBOX_EVENTS.PLATFORM_SALON_UPDATED.TYPE]: [SyncPlatformToSalonMetadataProcessor],
  [OUTBOX_EVENTS.PLATFORM_SUBSCRIPTION_UPDATED.TYPE]: [SyncPlatformToSalonMetadataProcessor],
  [OUTBOX_EVENTS.PLATFORM_THEME_UPDATED.TYPE]: [SyncPlatformToSalonMetadataProcessor],
};
