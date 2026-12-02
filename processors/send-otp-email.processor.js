const mailService = require("../services/mail.service");
const { buildOtpVerificationEmailHtml } = require("../templates");

class SendOtpEmailProcessor {
  getHandlerName() {
    return "SendOtpEmailProcessor";
  }

  async handleEvent({ body }) {
    const { email, name, otp, expiryMinutes, actionType = "NEW_OTP" } = body || {};
    if (!email || !otp || !expiryMinutes) {
      throw new Error("SendOtpEmailProcessor: email, otp, and expiryMinutes are required");
    }

    const otpHtml = buildOtpVerificationEmailHtml({
      userName: name || "Salon Owner",
      otpCode: otp,
      expiryMinutes,
      actionType,
      email,
    });

    const brandName = process.env.BRAND_NAME || "salon";
    await mailService.sendMailToUser(
      email,
      `Verify your ${brandName} account`,
      `Your OTP is ${otp}. It expires in ${expiryMinutes} minutes.`,
      otpHtml,
    );
  }
}

module.exports = SendOtpEmailProcessor;
