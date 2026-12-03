const crypto = require("crypto");
const {
  adminUserRepository,
  salonRepository,
  subscriptionPlanRepository,
  platformInvoiceRepository,
  tenantMigrationRepository,
  outboxMessageRepository,
} = require("../repository");
const { TENANT_PROVISION } = require("../libs/outbox-events");
const { hashPassword, comparePassword } = require("../libs/hash");
const { BadRequest, NotFound, Conflict } = require("../libs/error");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const {
  InvoiceType,
  InvoicePaymentStatus,
  SubscriptionDiscountType,
} = require("../models/invoice/invoice-types");
const {
  SubscriptionStatus,
  SubscriptionPlan,
} = require("../models/salon/salon-types");
const { getCurrencyConfig } = require("../common/currencies.config");
const { enqueueInvoiceJob } = require("../jobs/invoice.worker");
const {
  calculateEndOfDayExpiry,
  resolveEffectiveSubscriptionStatus,
} = require("../utils/subscription-date.util");

exports.loginAdmin = async (payload) => {
  const { email, password } = payload.body;

  if (!email || !password) {
    throw new BadRequest("Email and password are required");
  }

  const admin = await adminUserRepository.findByEmailReturnWithPassword(email);

  if (!admin || !admin.is_active) {
    throw new BadRequest("Invalid email or password");
  }

  const isPasswordValid = await comparePassword(password, admin.password);
  if (!isPasswordValid) {
    throw new BadRequest("Invalid email or password");
  }

  const token = jwt.sign(
    { email: admin.email, uuid: admin.uuid, role: admin.role, type: "admin" },
    process.env.JWT_SECRET,
    { expiresIn: "2d" },
  );

  const refreshToken = jwt.sign(
    { email: admin.email, uuid: admin.uuid, role: admin.role, type: "admin" },
    process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh",
    { expiresIn: "30d" },
  );

  return {
    token,
    refreshToken,
    admin: {
      uuid: admin.uuid,
      name: admin.name,
      email: admin.email,
      role: admin.role,
    },
  };
};

exports.refreshAdminToken = async (refreshToken) => {
  if (!refreshToken) {
    throw new BadRequest("Refresh token required");
  }
  try {
    const decoded = jwt.verify(
      refreshToken,
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + "_refresh",
    );
    if (decoded.type !== "admin") {
      throw new error.Forbidden("Invalid token type");
    }
    const admin = await adminUserRepository.findOne({
      uuid: decoded.uuid,
      is_active: true,
    });
    if (!admin) {
      throw new BadRequest("Admin user not found or inactive");
    }
    const token = jwt.sign(
      { email: admin.email, uuid: admin.uuid, role: admin.role, type: "admin" },
      process.env.JWT_SECRET,
      { expiresIn: "2d" },
    );
    return { token };
  } catch (err) {
    throw new BadRequest("Invalid or expired refresh token");
  }
};

const resolveEnumFilter = (input, EnumClass) => {
  if (!input || input === "all") return null;

  if (typeof input === "string" && !input.includes(",")) {
    return EnumClass.isValidValue(input) ? input : null;
  }

  const list = (Array.isArray(input) ? input : input.split(","))
    .filter((val) => EnumClass.isValidValue(val));

  if (list.length === 0) return null;
  return list.length === 1 ? list[0] : { [Op.in]: list };
};

exports.listSalons = async (payload) => {
  const {
    page = 1,
    limit = 10,
    status,
    plan,
    is_active,
    schema_status,
    exclude_schema_status,
    search,
  } = payload.query || {};
  const safeLimit = Math.min(10, Math.max(1, Number(limit) || 10));
  const offset = (Number(page) - 1) * safeLimit;

  const where = {};

  const statusFilter = resolveEnumFilter(status, SubscriptionStatus);
  if (statusFilter) where.subscription_status = statusFilter;

  const planFilter = resolveEnumFilter(plan, SubscriptionPlan);
  if (planFilter) where.subscription_plan = planFilter;

  if (is_active !== undefined) {
    where.is_active = is_active === "true" || is_active === true;
  }

  if (schema_status && ["pending", "success", "failed"].includes(String(schema_status).toLowerCase())) {
    where.schema_status = String(schema_status).toLowerCase();
  } else if (
    exclude_schema_status &&
    ["pending", "success", "failed"].includes(String(exclude_schema_status).toLowerCase())
  ) {
    where.schema_status = { [Op.ne]: String(exclude_schema_status).toLowerCase() };
  }

  if (search) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${search}%` } },
      { email: { [Op.iLike]: `%${search}%` } },
      { slug: { [Op.iLike]: `%${search}%` } },
    ];
  }

  const { rows: salons, count: total } =
    await salonRepository.model.findAndCountAll({
      where,
      limit: safeLimit,
      offset,
      order: [["created_at", "DESC"]],
      attributes: {
        exclude: ["password", "reset_password_token", "reset_token_expiry"],
      },
    });

  return {
    salons,
    pagination: {
      total,
      page: Number(page),
      limit: safeLimit,
    },
  };
};

exports.onboardSalon = async (payload) => {
  const {
    name,
    email,
    phone,
    password,
    slug,
    trial_days = 15,
    subscription_plan = "trial",
    subscription_status = "trial",
    plan,
    amount,
    discount_details,
  } = payload.body;

  if (!name || !email || !password) {
    throw new BadRequest("Salon name, email, and password are required");
  }

  return await salonRepository.handleManagedTransaction(async (transaction) => {
    const options = { transaction };

    const existingEmail = await salonRepository.findOne({ email }, [], {}, options);
    if (existingEmail) {
      throw new Conflict("A salon with this email already exists");
    }

    const finalSlug = slug
      ? slug
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .replace(/^-+|-+$/g, "")
      : name
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .replace(/^-+|-+$/g, "");

    const existingSlug = await salonRepository.findOne({ slug: finalSlug }, [], {}, options);
    if (existingSlug) {
      throw new Conflict(`The web address '${finalSlug}' is already taken`);
    }

    const hashedPassword = await hashPassword(password);
    const trialEndsAt = calculateEndOfDayExpiry(new Date(), Number(trial_days));

    const effectivePlan = plan || subscription_plan;
    let dbPlan = null;
    if (effectivePlan) {
      dbPlan = await subscriptionPlanRepository.findByUuid(effectivePlan, options);
    }
    const isPaidTier = dbPlan ? dbPlan.code !== "trial" : (effectivePlan && effectivePlan !== "trial");
    const hasSubscription = Boolean(isPaidTier && (plan || amount !== undefined));
    const effectiveStatus = hasSubscription ? SubscriptionStatus.ENUM.ACTIVE : (subscription_status || SubscriptionStatus.ENUM.TRIAL);

    let expiresAt = null;
    if (hasSubscription) {
      const planDurationDays = dbPlan?.duration_days || 0;
      const totalDays = Number(trial_days || 0) + Number(planDurationDays);
      expiresAt = calculateEndOfDayExpiry(new Date(), totalDays);
    }

    const salonUuid = crypto.randomUUID();
    const schemaName = `tenant_${salonUuid.replace(/-/g, "").slice(0, 16)}`;

    const newSalon = await salonRepository.create(
      {
        uuid: salonUuid,
        schema_name: schemaName,
        schema_status: "pending",
        name,
        email,
        phone: phone || null,
        password: hashedPassword,
        slug: finalSlug,
        is_active: true,
        registered_by: "admin",
        subscription_plan: dbPlan ? dbPlan.code : (effectivePlan || "trial"),
        subscription_status: effectiveStatus,
        trial_ends_at: trialEndsAt,
        subscription_expires_at: expiresAt,
      },
      options,
    );

    await outboxMessageRepository.create(
      {
        message_id: crypto.randomUUID(),
        type: TENANT_PROVISION.TYPE,
        exchange_type: TENANT_PROVISION.EXCHANGE_TYPE,
        routing_key: TENANT_PROVISION.ROUTING_KEY,
        body: {
          salonId: newSalon.id,
          salonUuid: newSalon.uuid,
          schemaName,
        },
      },
      options,
    );

    let invoice = null;
    if (hasSubscription && amount !== undefined) {
      invoice = await exports.createSubscriptionInvoice(
        {
          body: {
            salon_id: newSalon.id,
            plan: dbPlan ? dbPlan.uuid : effectivePlan,
            amount,
            discount_details,
            expires_at: expiresAt,
          },
        },
        options,
      );
    }

    return {
      salon: {
        id: newSalon.id,
        uuid: newSalon.uuid,
        name: newSalon.name,
        slug: newSalon.slug,
        email: newSalon.email,
        is_active: newSalon.is_active,
        schema_name: newSalon.schema_name,
        schema_status: newSalon.schema_status,
        subscription_status: effectiveStatus,
        subscription_plan: effectivePlan,
        trial_ends_at: newSalon.trial_ends_at,
        subscription_expires_at: newSalon.subscription_expires_at,
      },
      ...(invoice ? { invoice } : {}),
    };
  });
};

exports.updateSalonStatus = async (payload) => {
  const { uuid } = payload.params;
  const { is_active, subscription_status } = payload.body;

  const salon = await salonRepository.findOne({ uuid });
  if (!salon) {
    throw new NotFound("Salon not found");
  }

  const updates = {};
  if (is_active !== undefined) updates.is_active = is_active;

  if (subscription_status) {
    if (subscription_status === "suspended") {
      updates.subscription_status = "suspended";
    } else {
      updates.subscription_status = resolveEffectiveSubscriptionStatus(salon);
    }
  }

  await salon.update(updates);

  return {
    message: "Salon status updated successfully",
    salon: {
      uuid: salon.uuid,
      name: salon.name,
      slug: salon.slug,
      is_active: salon.is_active,
      subscription_status: salon.subscription_status,
    },
  };
};

exports.updateSalonPlan = async (payload) => {
  const { uuid } = payload.params;
  const {
    subscription_plan,
    subscription_status = "active",
    duration_days,
    extend_trial_days,
    extend_subscription_days,
  } = payload.body;

  const salon = await salonRepository.findOne({ uuid });
  if (!salon) {
    throw new NotFound("Salon not found");
  }

  if (salon.is_active === false || salon.subscription_status === "suspended") {
    throw new BadRequest("Cannot modify plan, duration, or trial of a suspended salon. Please reactivate the salon first.");
  }

  const updates = {};
  let dbPlan = null;
  if (subscription_plan) {
    dbPlan = await subscriptionPlanRepository.findByUuid(subscription_plan);
    updates.subscription_plan = dbPlan ? dbPlan.code : subscription_plan;
  }
  if (subscription_status) updates.subscription_status = subscription_status;

  if (extend_trial_days) {
    const now = new Date();
    const currentBase =
      salon.trial_ends_at && new Date(salon.trial_ends_at) > now
        ? new Date(salon.trial_ends_at)
        : now;
    const newTrialEndsAt = calculateEndOfDayExpiry(currentBase, Number(extend_trial_days));
    updates.trial_ends_at = newTrialEndsAt;

    if (salon.subscription_plan && salon.subscription_plan !== "trial") {
      const planBase =
        salon.subscription_expires_at && new Date(salon.subscription_expires_at) > now
          ? new Date(salon.subscription_expires_at)
          : now;
      updates.subscription_expires_at = calculateEndOfDayExpiry(planBase, Number(extend_trial_days));
      updates.subscription_status = salon.subscription_status || "active";
    } else {
      updates.subscription_status = "trial";
    }
  }

  let invoice = null;

  if (subscription_plan && dbPlan && dbPlan.code !== "trial") {
    const now = new Date();
    const planDurationDays = Number(duration_days) > 0 ? Number(duration_days) : (dbPlan.duration_days || 30);

    const hasActiveUnexpiredPlan =
      salon.subscription_status === SubscriptionStatus.ENUM.ACTIVE &&
      salon.subscription_expires_at &&
      new Date(salon.subscription_expires_at) > now;

    const hasActiveUnexpiredTrial =
      salon.trial_ends_at &&
      new Date(salon.trial_ends_at) > now;

    let baseDate = now;
    if (hasActiveUnexpiredPlan) {
      baseDate = new Date(salon.subscription_expires_at);
    } else if (hasActiveUnexpiredTrial) {
      baseDate = new Date(salon.trial_ends_at);
    }

    const expiresAt = calculateEndOfDayExpiry(baseDate, planDurationDays);
    updates.subscription_expires_at = expiresAt;
    updates.subscription_status = SubscriptionStatus.ENUM.ACTIVE;

    // Create subscription invoice with payment_status = PAID and enqueue PDF generation
    const amount = Number(dbPlan.amount || 0);
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${salon.id}`;
    const effectiveTxId = `MANUAL_ADMIN_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    invoice = await platformInvoiceRepository.create({
      invoice_number: invoiceNumber,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      salon_id: salon.id,
      grand_total: amount,
      amount_paid: amount,
      balance_due: 0,
      currency: dbPlan.currency || "INR",
      payment_status: InvoicePaymentStatus.ENUM.PAID,
      payment_method: "manual",
      transaction_id: effectiveTxId,
      issued_at: now,
      metadata: {
        plan: dbPlan.code,
        plan_uuid: dbPlan.uuid,
        billing_cycle: dbPlan.billing_cycle || dbPlan.code,
        billing_period_start: baseDate,
        billing_period_end: expiresAt,
        activated_by: "admin",
      },
    });

    if (invoice?.id) {
      enqueueInvoiceJob(invoice.id).catch((err) =>
        console.error(`[Admin Update Plan] Failed to enqueue invoice job:`, err.message)
      );
    }
  } else if (extend_subscription_days) {
    const now = new Date();
    const isPaidPlan = salon.subscription_plan && salon.subscription_plan !== "trial";

    if (isPaidPlan) {
      const currentBase =
        salon.subscription_expires_at &&
        new Date(salon.subscription_expires_at) > now
          ? new Date(salon.subscription_expires_at)
          : now;
      updates.subscription_expires_at = calculateEndOfDayExpiry(
        currentBase,
        Number(extend_subscription_days),
      );
      updates.subscription_status = "active";
    } else {
      const currentBase =
        salon.trial_ends_at && new Date(salon.trial_ends_at) > now
          ? new Date(salon.trial_ends_at)
          : now;
      updates.trial_ends_at = calculateEndOfDayExpiry(
        currentBase,
        Number(extend_subscription_days),
      );
      updates.subscription_status = "trial";
    }
  } else if (duration_days) {
    const now = new Date();
    const isPaidPlan = salon.subscription_plan && salon.subscription_plan !== "trial";

    if (isPaidPlan) {
      const isCurrentlyActive =
        salon.subscription_status === SubscriptionStatus.ENUM.ACTIVE &&
        salon.subscription_expires_at &&
        new Date(salon.subscription_expires_at) > now;

      const baseDate = isCurrentlyActive ? new Date(salon.subscription_expires_at) : now;
      updates.subscription_expires_at = calculateEndOfDayExpiry(
        baseDate,
        Number(duration_days),
      );
      updates.subscription_status = "active";
    } else {
      const isTrialActive =
        salon.trial_ends_at &&
        new Date(salon.trial_ends_at) > now;

      const baseDate = isTrialActive ? new Date(salon.trial_ends_at) : now;
      updates.trial_ends_at = calculateEndOfDayExpiry(
        baseDate,
        Number(duration_days),
      );
      updates.subscription_status = "trial";
    }
  }

  await salon.update(updates);

  return {
    message: "Salon subscription plan updated successfully",
    salon: {
      uuid: salon.uuid,
      name: salon.name,
      slug: salon.slug,
      subscription_plan: salon.subscription_plan,
      subscription_status: salon.subscription_status,
      trial_ends_at: salon.trial_ends_at,
      subscription_expires_at: salon.subscription_expires_at,
    },
    ...(invoice ? { invoice } : {}),
  };
};

exports.getSubscriptionPlans = async (payload = {}) => {
  const query = payload.query || {};
  const isAdmin = Boolean(payload.isAdmin);
  const page = Number(query.page) >= 1 ? Number(query.page) : 1;
  const limit = Number(query.limit) >= 1 ? Number(query.limit) : 10;
  const offset = (page - 1) * limit;

  const where = {};
  if (isAdmin && query.include_inactive) {
    if (query.is_active !== undefined) {
      where.is_active = query.is_active;
    }
  } else if (isAdmin && query.is_active !== undefined) {
    where.is_active = query.is_active;
  } else {
    where.is_active = true;
  }

  const { rows: dbPlans, count: total } = await subscriptionPlanRepository.model.findAndCountAll({
    where,
    limit,
    offset,
    order: [["id", "ASC"]],
  });

  const plans = dbPlans.map((plan) => {
    const numAmount = Number(plan.amount);
    const formatted_price =
      numAmount === 0
        ? "Free"
        : `₹${numAmount.toLocaleString("en-IN")}`;

    return {
      id: plan.id,
      code: plan.code,
      uuid: plan.uuid,
      name: plan.name,
      amount: numAmount,
      formatted_price,
      currency: plan.currency || "INR",
      billing_cycle: plan.billing_cycle,
      description: plan.description,
      badge: plan.badge,
      duration_days: plan.duration_days,
      is_active: plan.is_active,
    };
  });

  return {
    plans,
    pagination: {
      total,
      page,
      limit,
    },
  };
};

exports.updateSubscriptionPlan = async (payload) => {
  const { uuid } = payload.params;
  const { code, amount, name, description, billing_cycle, duration_days, badge } = payload.body;

  const plan = await subscriptionPlanRepository.findByUuid(uuid);
  if (!plan) {
    throw new NotFound(`Subscription plan '${uuid}' not found`);
  }

  const updates = {};
  if (code !== undefined) updates.code = code;
  if (amount !== undefined) updates.amount = Number(amount);
  if (name !== undefined) updates.name = name;
  if (description !== undefined) updates.description = description;
  if (billing_cycle !== undefined) updates.billing_cycle = billing_cycle;
  if (duration_days !== undefined) updates.duration_days = Number(duration_days);
  if (badge !== undefined) {
    updates.badge = (typeof badge === "string" && badge.trim() !== "") ? badge.trim() : null;
  }

  await plan.update(updates);

  const numAmount = Number(plan.amount);
  const formatted_price =
    numAmount === 0
      ? "Free"
      : `₹${numAmount.toLocaleString("en-IN")}`;

  return {
    message: "Subscription plan updated successfully",
    plan: {
      id: plan.id,
      uuid: plan.uuid,
      code: plan.code,
      name: plan.name,
      amount: numAmount,
      formatted_price,
      currency: plan.currency || "INR",
      billing_cycle: plan.billing_cycle,
      description: plan.description,
      badge: plan.badge,
      duration_days: plan.duration_days,
      is_active: plan.is_active,
    },
  };
};

exports.createSubscriptionPlan = async (payload) => {
  const { name, amount, duration_days, billing_cycle, description, badge, code: inputCode } = payload.body;

  let code = inputCode
    ? inputCode.toLowerCase().trim().replace(/[^a-z0-9_]/g, "_")
    : name.toLowerCase().trim().replace(/[^a-z0-9\s_-]/g, "").replace(/[\s_-]+/g, "_");

  if (code === "trial") {
    throw new BadRequest("Cannot create a plan with reserved code 'trial'");
  }

  const existingPlan = await subscriptionPlanRepository.findOne({ code });
  if (existingPlan) {
    code = `${code}_${Date.now().toString().slice(-4)}`;
  }

  const numAmount = Number(amount);
  const numDuration = Number(duration_days);
  const cleanBadge = (typeof badge === "string" && badge.trim() !== "") ? badge.trim() : null;

  const plan = await subscriptionPlanRepository.create({
    uuid: crypto.randomUUID(),
    code,
    name: name.trim(),
    amount: numAmount,
    currency: "INR",
    duration_days: numDuration,
    billing_cycle: billing_cycle || `${numDuration} Days`,
    description: description || "",
    badge: cleanBadge,
    is_active: true,
  });

  const formatted_price = numAmount === 0 ? "Free" : `₹${numAmount.toLocaleString("en-IN")}`;

  return {
    message: "Subscription plan created successfully",
    plan: {
      id: plan.id,
      uuid: plan.uuid,
      code: plan.code,
      name: plan.name,
      amount: numAmount,
      formatted_price,
      currency: plan.currency || "INR",
      billing_cycle: plan.billing_cycle,
      description: plan.description,
      badge: plan.badge,
      duration_days: plan.duration_days,
      is_active: plan.is_active,
    },
  };
};

exports.deleteSubscriptionPlan = async (payload) => {
  const { uuid } = payload.params;

  const plan = await subscriptionPlanRepository.findByUuid(uuid);
  if (!plan) {
    throw new NotFound(`Subscription plan '${uuid}' not found`);
  }

  await subscriptionPlanRepository.destroy({
    criteria: { id: plan.id },
    options: { force: true },
  });

  return {
    message: `Subscription plan '${plan.name}' deleted successfully`,
    uuid: plan.uuid,
  };
};

exports.toggleSubscriptionPlanStatus = async (payload) => {
  const { uuid } = payload.params;

  const plan = await subscriptionPlanRepository.findByUuid(uuid);
  if (!plan) {
    throw new NotFound(`Subscription plan '${uuid}' not found`);
  }

  await plan.update({ is_active: !plan.is_active });

  return {
    message: "Plan status updated successfully",
    plan: {
      id: plan.id,
      uuid: plan.uuid,
      code: plan.code,
      is_active: plan.is_active,
    },
  };
};

exports.createSubscriptionInvoice = async (payload, options = {}) => {
  const { salon_id, plan, amount, discount_details, expires_at } = payload.body;

  let dbPlan = null;
  if (plan) {
    dbPlan = await subscriptionPlanRepository.findByUuid(plan);
    if (!dbPlan) {
      dbPlan = await subscriptionPlanRepository.findOne({ code: plan }, [], {}, options);
    }
  }

  if (!dbPlan) {
    throw new BadRequest("Plan not found");
  }
  const durationDays = dbPlan.duration_days;
  const now = new Date();
  const expiresAt = expires_at
    ? new Date(expires_at)
    : new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

  let finalAmount = Number(amount);
  let discountData = null;

  if (discount_details) {
    const discountVal = Number(discount_details.value);
    if (discount_details.type === SubscriptionDiscountType.ENUM.MANUAL) {
      finalAmount = Math.max(0, finalAmount - discountVal);
      discountData = {
        type: SubscriptionDiscountType.ENUM.MANUAL,
        value: discountVal,
        original_amount: Number(amount),
        discount_amount: discountVal,
        final_amount: finalAmount,
      };
    } else if (discount_details.type === SubscriptionDiscountType.ENUM.PERCENTAGE) {
      const discountAmount = (finalAmount * discountVal) / 100;
      finalAmount = Math.max(0, finalAmount - discountAmount);
      discountData = {
        type: SubscriptionDiscountType.ENUM.PERCENTAGE,
        value: discountVal,
        original_amount: Number(amount),
        discount_amount: discountAmount,
        final_amount: finalAmount,
      };
    }
  }

  const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${salon_id}`;

  const invoice = await platformInvoiceRepository.create(
    {
      invoice_number: invoiceNumber,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      salon_id,
      grand_total: finalAmount,
      amount_paid: finalAmount,
      balance_due: 0,
      currency: "INR",
      payment_status: InvoicePaymentStatus.ENUM.PAID,
      payment_method: "manual",
      issued_at: now,
      metadata: {
        plan: dbPlan.code,
        plan_uuid: dbPlan.uuid,
        billing_cycle: dbPlan.billing_cycle || dbPlan.code,
        billing_period_start: now,
        billing_period_end: expiresAt,
        discount_details: discountData,
      },
    },
    options,
  );

  if (invoice?.id) {
    enqueueInvoiceJob(invoice.id).catch((err) =>
      console.error(`[Admin Service] Failed to enqueue invoice job:`, err.message)
    );
  }

  return invoice;
};

exports.getSalonMigrationError = async ({ params }) => {
  const { uuid } = params;
  const salon = await salonRepository.findOne({ uuid });
  if (!salon) throw new NotFound("Salon not found");

  const latestMigration = await tenantMigrationRepository.findOne(
    { salon_id: salon.id },
    [],
    {},
    { order: [["created_at", "DESC"]] },
  );

  return {
    salon_uuid: salon.uuid,
    schema_name: salon.schema_name,
    schema_status: salon.schema_status,
    migration: latestMigration || null,
  };
};

exports.retrySalonProvision = async ({ params }) => {
  const { uuid } = params;
  const salon = await salonRepository.findOne({ uuid });
  if (!salon) throw new NotFound("Salon not found");

  if (!salon.schema_name) {
    throw new BadRequest("Salon does not have a schema_name assigned");
  }

  if (salon.schema_status === "success") {
    throw new BadRequest("Salon schema is already provisioned");
  }

  await salonRepository.update({
    payload: { schema_status: "pending" },
    criteria: { id: salon.id },
  });

  await outboxMessageRepository.create({
    message_id: crypto.randomUUID(),
    type: TENANT_PROVISION.TYPE,
    exchange_type: TENANT_PROVISION.EXCHANGE_TYPE,
    routing_key: TENANT_PROVISION.ROUTING_KEY,
    body: {
      salonId: salon.id,
      salonUuid: salon.uuid,
      schemaName: salon.schema_name,
    },
  });

  return {
    message: "Tenant provisioning re-enqueued",
    salon_uuid: salon.uuid,
    schema_name: salon.schema_name,
    schema_status: "pending",
  };
};
