const { error } = require("../libs");
const { generateResetToken } = require("../libs/generate-token");
const { salonRepository, customerRepository } = require("../repository");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mailService = require("./mail.service");
const { buildForgotPasswordEmailHtml, buildResetPasswordEmailHtml } = require("../templates");
const { hashPassword, comparePassword } = require("../libs/hash");
const admin = require("../config/firebase");
const { normalizePhoneNumber } = require("../utils/phone.util");
const tenantContext = require("../libs/tenant-context");

exports.loginSalon = async (payload) => {
  const { email, password } = payload.body;

  const salon = await salonRepository.findByEmailReturnWithPassword(email);

  if (!salon) {
    throw new error.BadRequest("Salon not found");
  }

  const isPasswordValid = await comparePassword(password, salon.password);

  if (!isPasswordValid) {
    throw new error.BadRequest("Invalid password");
  }

  const accessToken = jwt.sign(
    {
      email: salon.email,
      uuid: salon.uuid,
      salon_uuid: salon.uuid,
      schema_name: salon.schema_name,
      type: "salon",
    },
    process.env.JWT_SECRET,
    { expiresIn: "2d" }
  );
  const refreshToken = jwt.sign(
    {
      email: salon.email,
      uuid: salon.uuid,
      salon_uuid: salon.uuid,
      schema_name: salon.schema_name,
      type: "salon",
    },
    process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh",
    { expiresIn: "30d" }
  );

  return { token: accessToken, refreshToken, salon };
};

exports.refreshSalonToken = async (refreshToken) => {
  if (!refreshToken) {
    throw new error.Unauthorized("Refresh token required");
  }
  try {
    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh"
    );
    if (decoded.type !== "salon") {
      throw new error.Forbidden("Invalid token type");
    }
    const salon = await salonRepository.findOne({ uuid: decoded.uuid });
    if (!salon) {
      throw new error.BadRequest("Salon not found");
    }
    const accessToken = jwt.sign(
      {
        email: salon.email,
        uuid: salon.uuid,
        salon_uuid: salon.uuid,
        schema_name: salon.schema_name,
        type: "salon",
      },
      process.env.JWT_SECRET,
      { expiresIn: "2d" }
    );
    return { token: accessToken };
  } catch (err) {
    throw new error.Forbidden("Invalid or expired refresh token");
  }
};

exports.loginCustomer = async (payload) => {
  const { token, salon_uuid, name: bodyName, email: bodyEmail } = payload.body;
  const schemaName = tenantContext.getSchema();
  if (!schemaName) {
    throw new error.BadRequest("Tenant context is required for customer login");
  }

  const decodedToken = await admin.auth().verifyIdToken(token);
  const { email, name, picture, phone_number } = decodedToken;
  const normalizedPhone = phone_number ? normalizePhoneNumber(phone_number) : null;

  if (!normalizedPhone) {
    throw new error.BadRequest("Verified phone number is required");
  }

  let customer = await customerRepository.findOne({ phone_number: normalizedPhone });

  if (!customer) {
    customer = await customerRepository.create({
      email: email || bodyEmail || null,
      name: bodyName?.trim() || name || "Guest",
      phone_number: normalizedPhone,
      profile_image: picture || null,
      is_verified: true,
      verified_at: new Date(),
    });
  } else if (!customer.is_verified || !customer.verified_at) {
    const verificationUpdates = {
      is_verified: true,
      verified_at: customer.verified_at || new Date(),
    };
    if (bodyName?.trim() && (!customer.name || customer.name === "Guest")) {
      verificationUpdates.name = bodyName.trim();
    }
    await customerRepository.update({
      payload: verificationUpdates,
      criteria: { id: customer.id },
    });
    customer = await customerRepository.findOne({ id: customer.id });
  }

  const resolvedSalonUuid = payload.salon?.uuid || salon_uuid || null;
  const jwtToken = jwt.sign(
    {
      email: customer.email || null,
      phone_number: customer.phone_number || null,
      uuid: customer.uuid,
      salon_uuid: resolvedSalonUuid,
      schema_name: schemaName,
      role: "customer",
      type: "customer",
    },
    process.env.JWT_SECRET,
    { expiresIn: "2d" }
  );
  const refreshToken = jwt.sign(
    {
      email: customer.email || null,
      phone_number: customer.phone_number || null,
      uuid: customer.uuid,
      salon_uuid: resolvedSalonUuid,
      schema_name: schemaName,
      role: "customer",
      type: "customer",
    },
    process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh",
    { expiresIn: "30d" }
  );

  return { token: jwtToken, refreshToken, customer };
};

exports.refreshCustomerToken = async (refreshToken) => {
  if (!refreshToken) {
    throw new error.Unauthorized("Refresh token required");
  }
  try {
    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh"
    );
    if (decoded.type !== "customer") {
      throw new error.Forbidden("Invalid token type");
    }
    if (!decoded.schema_name) {
      throw new error.Forbidden("Missing tenant schema in refresh token");
    }

    const customer = await tenantContext.run(decoded.schema_name, () =>
      customerRepository.findOne({ uuid: decoded.uuid })
    );
    if (!customer) {
      throw new error.BadRequest("Customer not found");
    }
    const jwtToken = jwt.sign(
      {
        email: customer.email || null,
        phone_number: customer.phone_number || null,
        uuid: customer.uuid,
        salon_uuid: decoded.salon_uuid || null,
        schema_name: decoded.schema_name,
        role: "customer",
        type: "customer",
      },
      process.env.JWT_SECRET,
      { expiresIn: "2d" }
    );
    return { token: jwtToken };
  } catch (err) {
    throw new error.Forbidden("Invalid or expired refresh token");
  }
};

exports.forgotPassword = async (payload) => {
  const { email } = payload.body;

  const salon = await salonRepository.findOne({ email });

  if (!salon) {
    throw new error.BadRequest("Salon not found");
  }
  const { token, hashed } = generateResetToken();

  const expiry = new Date(Date.now() + 15 * 60 * 1000);

  await salonRepository.update({
    payload: { reset_password_token: hashed, reset_token_expiry: expiry },
    criteria: { email },
  });

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${token}`;

  const html = buildForgotPasswordEmailHtml({
    userName: salon.name || "Valued Partner",
    resetLink: resetUrl,
    expiryMinutes: 15,
    salonName: salon.name || "SALON",
    email,
  });

  await mailService.sendMailToUser(
    email,
    "Reset Your Password",
    `Click here to reset your password: ${resetUrl}. This link will expire in 15 minutes.`,
    html
  );

  return "Password reset link sent to your email";
};

exports.resetPassword = async (payload) => {
  const { token, password } = payload.body;

  if (!token || !password) {
    throw new error.BadRequest("Token and password required");
  }

  const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

  const salon = await salonRepository.findOne({ reset_password_token: hashedToken });

  if (!salon) {
    throw new error.BadRequest("Invalid token");
  }

  if (salon.reset_token_expiry < new Date()) {
    throw new error.BadRequest("Token expired");
  }

  const hashedPassword = await hashPassword(password);

  await salonRepository.update({
    payload: { password: hashedPassword, reset_password_token: null, reset_token_expiry: null },
    criteria: { id: salon.id },
  });

  const changedAt = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const html = buildResetPasswordEmailHtml({
    userName: salon.name || "Valued Partner",
    changedAt,
    loginUrl: `${process.env.FRONTEND_URL}/login`,
    salonName: salon.name || "SALON",
  });

  try {
    await mailService.sendMailToUser(
      salon.email,
      "Password Reset Successful",
      `Your password for ${salon.name || "your account"} was successfully reset on ${changedAt}.`,
      html
    );
  } catch (mailErr) {
    console.warn("Could not send password reset confirmation email:", mailErr.message);
  }

  return "Password reset successfully";
};
