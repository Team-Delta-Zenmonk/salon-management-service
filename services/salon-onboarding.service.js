const crypto = require("crypto");
const { error } = require("../libs");
const {
  salonRepository,
  salonOnboardingRepository,
  salonSubscriptionRepository,
  outboxMessageRepository,
} = require("../repository");
const { ONBOARDING_OTP_SEND, TENANT_PROVISION } = require("../libs/outbox-events");
const mailService = require("./mail.service");
const { hashPassword } = require("../libs/hash");
const { generateOtp, now, addMinutes } = require("../libs/otp");
const jwt = require("jsonwebtoken");
const { buildOtpVerificationEmailHtml } = require("../templates");

const OTP_TTL_MINUTES = parseInt(process.env.OTP_TTL_MINUTES || "5");
const OTP_LENGTH = parseInt(process.env.OTP_LENGTH || "6");
const RESEND_MAX_PER_HOUR = parseInt(process.env.OTP_RESEND_MAX_PER_HOUR || "3");

exports.initOnboarding = async (payload) => {
  return await salonOnboardingRepository.handleManagedTransaction(async (transaction) => {
    const { email, name, password } = payload.body;

    const existing = await salonRepository.findOne({ email }, [], {}, { transaction });
    if (existing) throw new error.BadRequest("Email already registered. Please login.");

    let onboarding = await salonOnboardingRepository.findOne({ email }, [], {}, { transaction });
    const nowTime = now();

    if (onboarding && onboarding.otp_expires_at && new Date(onboarding.otp_expires_at) > nowTime) {
      return { message: "OTP already sent. Please check your email." };
    }

    const otp = generateOtp(OTP_LENGTH);
    const otpExpiresAt = addMinutes(nowTime, OTP_TTL_MINUTES);
    const hashedPassword = await hashPassword(password);

    if (!onboarding) {
      onboarding = await salonOnboardingRepository.create(
        {
          email,
          name,
          password: hashedPassword,
          otp,
          otp_created_at: nowTime,
          otp_expires_at: otpExpiresAt,
          resend_count_hour: 0,
          last_resend_at: nowTime,
        },
        { transaction },
      );
    } else {
      onboarding = await salonOnboardingRepository.update({
        payload: {
          otp,
          otp_created_at: nowTime,
          otp_expires_at: otpExpiresAt,
          password: hashedPassword,
        },
        criteria: { email },
        options: { transaction },
      });
    }

    await outboxMessageRepository.create(
      {
        message_id: crypto.randomUUID(),
        type: ONBOARDING_OTP_SEND.TYPE,
        exchange_type: ONBOARDING_OTP_SEND.EXCHANGE_TYPE,
        routing_key: ONBOARDING_OTP_SEND.ROUTING_KEY,
        body: {
          email,
          name,
          otp,
          expiryMinutes: OTP_TTL_MINUTES,
          actionType: "NEW_OTP",
        },
      },
      { transaction },
    );

    return { message: "OTP sent to your email", email };
  });
};

exports.verifyOnboarding = async (payload) => {
  const result = await salonOnboardingRepository.handleManagedTransaction(async (transaction) => {
    const { email, otp } = payload.body;

    const record = await salonOnboardingRepository.findOne({ email }, [], {}, { transaction });
    if (!record) throw new error.BadRequest("No onboarding found. Register first.");

    const nowTime = now();
    if (!record.otp || String(record.otp) !== String(otp)) throw new error.BadRequest("Invalid OTP");

    if (new Date(record.otp_expires_at) < nowTime) throw new error.BadRequest("OTP expired. Request resend.");

    const salonUuid = crypto.randomUUID();
    const schemaName = `tenant_${salonUuid.replace(/-/g, "").slice(0, 16)}`;

    const salon = await salonRepository.create(
      {
        uuid: salonUuid,
        email: record.email,
        name: record.name,
        password: record.password,
        schema_name: schemaName,
        schema_status: "pending",
      },
      { transaction },
    );

    await salonSubscriptionRepository.create(
      {
        salon_id: salon.id,
        plan_name: "trial",
        status: "trial",
        amount: 0,
        currency: "INR",
        started_at: nowTime,
        trial_ends_at: salon.trial_ends_at || new Date(nowTime.getTime() + 14 * 24 * 60 * 60 * 1000),
      },
      { transaction },
    );

    await salonOnboardingRepository.softDelete({ email }, { transaction });

    await outboxMessageRepository.create(
      {
        message_id: crypto.randomUUID(),
        type: TENANT_PROVISION.TYPE,
        exchange_type: TENANT_PROVISION.EXCHANGE_TYPE,
        routing_key: TENANT_PROVISION.ROUTING_KEY,
        body: {
          salonId: salon.id,
          salonUuid: salon.uuid,
          schemaName,
        },
      },
      { transaction },
    );

    const token = jwt.sign(
      {
        email: salon.email,
        uuid: salon.uuid,
        salon_uuid: salon.uuid,
        schema_name: schemaName,
      },
      process.env.JWT_SECRET,
      { expiresIn: "2d" },
    );

    return { token, salon };
  });

  return result;
};

exports.resendOtp = async (payload) => {
  return await salonOnboardingRepository.handleManagedTransaction(async (transaction) => {
    const { email } = payload.body;

    const record = await salonOnboardingRepository.findOne({ email }, [], {}, { transaction });
    if (!record) throw new error.BadRequest("No onboarding found. Please register first.");

    const nowTime = now();

    if (!record.last_resend_at || nowTime - new Date(record.last_resend_at) > 60 * 60 * 1000) {
      await salonOnboardingRepository.update({
        payload: { resend_count_hour: 0 },
        criteria: { email },
        options: { transaction },
      });
      record.resend_count_hour = 0;
    }

    if (record.resend_count_hour >= RESEND_MAX_PER_HOUR)
      throw new error.BadRequest("Resend limit reached. Try again later.");

    if (new Date(record.otp_expires_at) > nowTime) {
      const otpTtlLeftInMinutes = Math.ceil((new Date(record.otp_expires_at) - nowTime) / (60 * 1000));
      const otpHtml = buildOtpVerificationEmailHtml({
        userName: record.name || "Salon Owner",
        otpCode: record.otp,
        expiryMinutes: otpTtlLeftInMinutes,
        actionType: "RESEND_OTP",
        email,
      });

      await mailService.sendMailToUser(
        email,
        "Your verification code",
        `Your OTP is ${record.otp}. It expires in ${otpTtlLeftInMinutes} minutes.`,
        otpHtml
      );
      return { message: "Your OTP is still valid. Check your email." };
    }

    const otp = generateOtp(OTP_LENGTH);
    const otpExpiresAt = addMinutes(nowTime, OTP_TTL_MINUTES);

    await salonOnboardingRepository.update({
      payload: {
        otp,
        otp_created_at: nowTime,
        otp_expires_at: otpExpiresAt,
        resend_count_hour: (record.resend_count_hour || 0) + 1,
        last_resend_at: nowTime,
      },
      criteria: { email },
      options: { transaction },
    });

    const otpHtml = buildOtpVerificationEmailHtml({
      userName: record.name || "Salon Owner",
      otpCode: otp,
      expiryMinutes: OTP_TTL_MINUTES,
      actionType: "RESEND_OTP",
      email,
    });

    await mailService.sendMailToUser(
      email,
      "Your new verification code",
      `Your new OTP is ${otp}. It expires in ${OTP_TTL_MINUTES} minutes.`,
      otpHtml
    );

    return { message: "OTP resent successfully." };
  });
};
