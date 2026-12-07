const crypto = require("crypto");
const { error, tenantContext } = require("../libs");
const stripe = require("../config/stripe");
const {
  DayOfWeek,
  SubscriptionStatus,
} = require("../models/salon/salon-types");
const {
  InvoiceType,
  InvoicePaymentStatus,
} = require("../models/invoice/invoice-types");
const { isReservedSlug } = require("../libs/reserved-slugs");
const mailService = require("./mail.service");
const { buildSalonLiveEmailHtml } = require("../templates");
const notificationService = require("./notification.service");
const { enqueueInvoiceJob } = require("../jobs/invoice.worker");
const {
  salonRepository,
  serviceRepository,
  holidayRepository,
  staffRepository,
  staffServiceRepository,
  bookingServiceRepository,
  platformInvoiceRepository,
  salonSubscriptionRepository,
  outboxMessageRepository,
  subscriptionPlanRepository,
} = require("../repository");
const {
  PLATFORM_SALON_UPDATED,
  PLATFORM_SUBSCRIPTION_UPDATED,
} = require("../libs/outbox-events");
const { Op } = require("sequelize");
const { Category, sequelize } = require("../models");
const { formatStaffListTiming } = require("../utils/staff-timing.util");
const { normalizeAddress } = require("../utils/address.util");
const { isStaffInactive } = require("../utils/staff-status.util");
const {
  toMinutes,
  getMaxDailyOperatingMinutes,
  formatMinutesToHours,
} = require("../utils/business-hours.util");
const themeService = require("./theme.service");
const { calculateEndOfDayExpiry } = require("../utils/subscription-date.util");

exports.updateSalon = async (payload) => {
  const { uuid } = payload.salon;

  if (payload?.body?.business_hours) {
    const result = {};
    for (const [day, value] of Object.entries(payload.body.business_hours)) {
      result[DayOfWeek.ENUM[day]] = value;
    }
    payload.body.business_hours = result;
  }

  if (payload?.body?.slug) {
    const normalizedSlug = String(payload.body.slug).toLowerCase().trim();

    if (isReservedSlug(normalizedSlug)) {
      throw new error.BadRequest(
        "This subdomain handle is reserved by the platform",
      );
    }

    const existingSalonWithSlug = await salonRepository.findOne(
      { slug: normalizedSlug },
      [],
      {},
      {},
    );

    if (existingSalonWithSlug && existingSalonWithSlug.uuid !== uuid) {
      throw new error.BadRequest(
        "This storefront handle is already claimed by another salon",
      );
    }

    payload.body.slug = normalizedSlug;
  }

  let isNewlyOnboarded = false;
  let currentSalon = null;

  if (Array.isArray(payload?.body?.allowed_payment_policies)) {
    const onlinePolicies = ["partial_deposit", "full_upfront"];
    const includesOnline = payload.body.allowed_payment_policies.some((p) =>
      onlinePolicies.includes(p)
    );
    if (includesOnline) {
      if (!currentSalon) {
        currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
      }
      if (!currentSalon?.stripe_account_id) {
        throw new error.BadRequest(
          "Connecting your Stripe account is required before enabling online booking payment options."
        );
      }
    }
  }

  if (payload?.body?.theme_uuid) {
    currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
    if (!currentSalon) {
      throw new error.BadRequest("Salon not found");
    }
    const targetTheme = await themeService.validateThemeOwnership(
      currentSalon.id,
      payload.body.theme_uuid
    );
    payload.body.storefront_theme_id = targetTheme.id;
    delete payload.body.theme_uuid;
  }

  if (payload?.body?.is_onboarded === true) {
    currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
    if (currentSalon && !currentSalon.is_onboarded) {
      isNewlyOnboarded = true;
      if (
        !currentSalon.trial_ends_at &&
        currentSalon.subscription_status !== "active"
      ) {
        const trialEndDate = calculateEndOfDayExpiry(new Date(), 14);
        payload.body.trial_ends_at = trialEndDate;
        payload.body.subscription_status = "trial";
        if (!payload.body.subscription_plan) {
          payload.body.subscription_plan =
            currentSalon.subscription_plan || "trial";
        }
      }

      const salonSlug = payload.body.slug || currentSalon.slug;
      const salonEmail = currentSalon.email;
      if (salonEmail && salonSlug) {
        const baseDomain = process.env.STOREFRONT_BASE_DOMAIN || "salon.com";
        const storefrontUrl = `https://${salonSlug}.${baseDomain}`;
        setImmediate(async () => {
          try {
            const platformName = process.env.BRAND_NAME || "Salops";
            const liveHtml = buildSalonLiveEmailHtml({
              ownerName: currentSalon.name || "Salon Partner",
              salonName: currentSalon.name || "Your Salon",
              salonUrl: storefrontUrl,
              dashboardUrl: `${process.env.MANAGEMENT_APP_URL}/dashboard`,
              platformName,
              email: salonEmail,
            });

            await mailService.sendMailToUser(
              salonEmail,
              `Welcome to ${platformName} — Your Salon is Live!`,
              `Congratulations!\n\nYour salon storefront is now live and ready to accept bookings at:\n${storefrontUrl}\n\nYour 14-day free trial has been activated.\nShare your link with your clients or on your social media profiles!\n\nBest,\nThe ${platformName} Team`,
              liveHtml
            );
          } catch (mailErr) {
            console.error(
              "Failed to send salon onboarding welcome email:",
              mailErr,
            );
          }
        });
      }
    }
  }

  if (payload?.body?.latitude !== undefined) {
    const lat = payload.body.latitude;
    payload.body.latitude =
      lat !== null && lat !== "" && !isNaN(Number(lat)) ? parseFloat(lat) : null;
  }

  if (payload?.body?.longitude !== undefined) {
    const lng = payload.body.longitude;
    payload.body.longitude =
      lng !== null && lng !== "" && !isNaN(Number(lng)) ? parseFloat(lng) : null;
  }

  if (payload?.body?.map_link !== undefined) {
    const link = payload.body.map_link;
    payload.body.map_link =
      link !== null && link !== undefined && String(link).trim() !== ""
        ? String(link).trim()
        : null;
  }

  if (payload?.body?.address !== undefined) {
    payload.body.address = normalizeAddress(payload.body.address);
  }

  delete payload?.body?.street;
  delete payload?.body?.city;
  delete payload?.body?.state;
  delete payload?.body?.pincode;

  const result = await salonRepository.update({
    payload: payload.body,
    criteria: { uuid },
  });

  if (!currentSalon) {
    currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
  }

  if (currentSalon?.schema_name) {
    outboxMessageRepository
      .create({
        message_id: crypto.randomUUID(),
        type: PLATFORM_SALON_UPDATED.TYPE,
        exchange_type: PLATFORM_SALON_UPDATED.EXCHANGE_TYPE,
        routing_key: PLATFORM_SALON_UPDATED.ROUTING_KEY,
        body: {
          salonId: currentSalon.id,
          salonUuid: currentSalon.uuid,
          schemaName: currentSalon.schema_name,
          data: payload.body,
        },
      })
      .catch((err) => console.error("[UpdateSalon] Outbox sync error:", err.message));
  }

  if (result[0] === 0) {
    throw new error.BadRequest("Salon not updated");
  }

  if (isNewlyOnboarded && currentSalon.schema_status === "success") {
    notificationService.sendNotification({
      salonId: currentSalon.id,
      type: "SALON_ONBOARDED",
      title: "Storefront is Live!",
      message: "Congratulations! Your salon onboarding is complete,to access the storefront please check you mail inbox.",
      data: {
        salon_uuid: currentSalon.uuid,
        slug: payload.body.slug || currentSalon.slug,
      },
    }).catch((err) => console.error("[UpdateSalon] Notification error:", err.message));
  }

  return "Salon updated successfully";
};

exports.getAvailableSlots = async (payload) => {
  const { items, start_date, days } = payload.query;

  const activeSchema = tenantContext.getSchema();
  const salon =
    payload.salon ||
    (activeSchema ? await salonRepository.findOne({ schema_name: activeSchema }) : null);
  if (!salon) throw new error.BadRequest("Salon not found");

  let parsedItems = items;
  if (typeof parsedItems === "string") {
    try {
      parsedItems = JSON.parse(parsedItems);
    } catch {
      parsedItems = [];
    }
  }
  if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
    throw new error.BadRequest("At least one service item is required");
  }

  const serviceUuids = Array.from(
    new Set(parsedItems.map((i) => String(i?.service_uuid || "").trim()).filter(Boolean)),
  );
  if (serviceUuids.length === 0) {
    throw new error.BadRequest("At least one service_uuid is required");
  }

  const nonEmptyStaffUuids = Array.from(
    new Set(parsedItems.map((i) => String(i?.staff_uuid || "").trim()).filter(Boolean)),
  );

  const services = await serviceRepository.findAll({
    criteria: { uuid: { [Op.in]: serviceUuids }, is_active: true },
  });
  const serviceByUuid = new Map(services.map((s) => [s.uuid, s]));

  const staffMembers =
    nonEmptyStaffUuids.length > 0
      ? await staffRepository.findAll({ criteria: { uuid: { [Op.in]: nonEmptyStaffUuids } } })
      : [];
  const staffByUuid = new Map(staffMembers.map((s) => [s.uuid, s]));

  const serviceIdsForOverrides = Array.from(
    new Set(
      services.flatMap((s) => (s.parent_id ? [s.id, s.parent_id] : [s.id])),
    ),
  );
  const staffIdsForOverrides = staffMembers.map((s) => s.id);
  const staffServiceOverrides =
    staffIdsForOverrides.length > 0 && serviceIdsForOverrides.length > 0
      ? await staffServiceRepository.findAll({
          criteria: {
            staff_id: { [Op.in]: staffIdsForOverrides },
            service_id: { [Op.in]: serviceIdsForOverrides },
          },
        })
      : [];

  const cartItems = parsedItems.map((item) => {
    const sUuid = String(item?.service_uuid || "").trim();
    const svc = serviceByUuid.get(sUuid);
    if (!svc) {
      throw new error.BadRequest("Service not found or inactive");
    }
    const stUuid = String(item?.staff_uuid || "").trim() || null;
    const st = stUuid ? staffByUuid.get(stUuid) : null;
    let duration = Number(svc.duration || 0);

    if (st) {
      const override =
        staffServiceOverrides.find((ss) => ss.staff_id === st.id && ss.service_id === svc.id) ||
        (svc.parent_id
          ? staffServiceOverrides.find((ss) => ss.staff_id === st.id && ss.service_id === svc.parent_id)
          : null);
      if (override?.duration) {
        duration = Number(override.duration);
      }
    }

    return {
      service_id: svc.id,
      staff_id: st ? st.id : null,
      duration,
      service: svc,
    };
  });

  const totalDuration = cartItems.reduce((acc, i) => acc + i.duration, 0);

  const maxOperatingMinutes = getMaxDailyOperatingMinutes(salon.business_hours);
  if (maxOperatingMinutes > 0 && totalDuration > maxOperatingMinutes) {
    throw new error.BadRequest(
      `Selected services total ${formatMinutesToHours(totalDuration)}, which exceeds the salon's maximum daily operating window (${formatMinutesToHours(maxOperatingMinutes)}). Please book services across separate visits.`
    );
  }

  const salonHolidays = await holidayRepository.getSalonHolidaysByDate(
    salon.id,
    start_date,
    days,
  );

  const allStaffs = await staffRepository.findAll({
    criteria: {},
  });
  const staffIds = allStaffs.map((s) => s.id);

  const staffHolidays = await holidayRepository.getStaffHolidaysByDate(
    staffIds,
    start_date,
    days,
  );

  const directServiceIds = cartItems.map((i) => i.service_id);
  const parentServiceIds = cartItems
    .map((i) => i.service?.parent_id)
    .filter(Boolean);
  const allServiceIds = Array.from(new Set([...directServiceIds, ...parentServiceIds]));

  const rawStaffByService = await staffServiceRepository.getStaffByService({
    service_ids: allServiceIds,
  });

  const staffByService = {};
  for (const item of cartItems) {
    const directStaff = rawStaffByService[item.service_id];
    if (directStaff && directStaff.length > 0) {
      staffByService[item.service_id] = directStaff;
    } else if (item.service?.parent_id && rawStaffByService[item.service.parent_id]) {
      staffByService[item.service_id] = rawStaffByService[item.service.parent_id];
    } else {
      staffByService[item.service_id] = [];
    }
  }

  const bookingsByStaff = await bookingServiceRepository.getBookingsByStaff({
    start_date,
    days,
  });

  const result = [];

  for (let d = 0; d < days; d++) {
    const date = new Date(start_date);
    date.setDate(date.getDate() + d);
    const dateStr = date.toISOString().slice(0, 10);
    const dayOfWeek = date.getDay();

    if (salonHolidays.includes(dateStr)) {
      continue;
    }

    const businessHours = salon.business_hours?.[dayOfWeek];

    if (!businessHours?.start_time || !businessHours?.end_time) {
      continue;
    }

    const dayStart = toMinutes(businessHours.start_time);
    const dayEnd = toMinutes(businessHours.end_time);

    const slots = [];

    for (
      let slotStart = dayStart;
      slotStart + totalDuration <= dayEnd;
      slotStart += 15
    ) {
      let offset = 0;
      let validSlot = true;
      const serviceOptions = [];

      for (const cartItem of cartItems) {
        const serviceStart = slotStart + offset;
        const serviceEnd = serviceStart + cartItem.duration;
        offset += cartItem.duration;

        const staffList = staffByService[cartItem.service_id] || [];

        if (cartItem.staff_id) {
          const staff = staffList.find((s) => s.id === cartItem.staff_id);

          if (
            !staff ||
            !isStaffAvailable(
              staff,
              serviceStart,
              serviceEnd,
              dateStr,
              staffHolidays,
              bookingsByStaff,
            )
          ) {
            validSlot = false;
            break;
          }

          serviceOptions.push({
            service_id: cartItem.service_id,
            staff_options: [staff.id],
          });
        } else {
          let assignedStaff = null;

          for (const staff of staffList) {
            if (
              isStaffAvailable(
                staff,
                serviceStart,
                serviceEnd,
                dateStr,
                staffHolidays,
                bookingsByStaff,
              )
            ) {
              assignedStaff = staff;
              break;
            }
          }
          if (!assignedStaff) {
            validSlot = false;
            break;
          }

          serviceOptions.push({
            service_id: cartItem.service_id,
            staff_id: assignedStaff.id,
          });
        }
      }

      if (validSlot) {
        slots.push({
          start: toISODateTime(dateStr, slotStart),
          end: toISODateTime(dateStr, slotStart + totalDuration),
          services: serviceOptions,
        });
      }
    }
    if (slots.length) {
      result.push({ date: dateStr, slots });
    }
  }
  return result;
};

const isStaffAvailable = (
  staff,
  serviceStart,
  serviceEnd,
  dateStr,
  staffHolidays,
  bookingsByStaff,
) => {
  if (isStaffInactive(staff, dateStr)) {
    return false;
  }

  if (staffHolidays.get(staff.id)?.has(dateStr)) {
    return false;
  }

  const day = new Date(dateStr).getDay();

  const active = staff.active_hours[day];
  if (!active) {
    return false;
  }

  const activeStart = toMinutes(active.start_time);
  const activeEnd = toMinutes(active.end_time);

  if (serviceStart < activeStart || serviceEnd > activeEnd) {
    return false;
  }

  const staffBookings = bookingsByStaff[staff.id] || [];

  const serviceStartDate = new Date(dateStr);
  serviceStartDate.setUTCHours(0, 0, 0, 0);
  serviceStartDate.setUTCMinutes(serviceStart);

  const serviceEndDate = new Date(dateStr);
  serviceEndDate.setUTCHours(0, 0, 0, 0);
  serviceEndDate.setUTCMinutes(serviceEnd);

  for (const booking of staffBookings) {
    if (serviceStartDate < booking.end && serviceEndDate > booking.start) {
      return false;
    }
  }

  return true;
};
const toISODateTime = (dateStr, minutes) => {
  const d = new Date(dateStr);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCMinutes(minutes);
  return d.toISOString();
};

const toTimeString = (minutes) => {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
};

exports.listSalons = async (payload) => {
  let { page, limit, search, category, latitude, longitude } = payload.query || {};

  const pageNum = Number(page) > 0 ? Number(page) : 1;
  const limitNum = Number(limit) > 0 ? Number(limit) : 10;
  const offset = (pageNum - 1) * limitNum;
  const where = {
    stripe_account_id: { [Op.not]: null },
  };
  const include = [];

  if (search) {
    where.name = { [Op.iLike]: `%${search}%` };
  }

  if (category) {
    include.push({
      model: Category,
      as: "categories",
      where: {
        name: { [Op.iLike]: `%${category}%` },
      },
      required: true,
    });
  } else {
    include.push({
      model: Category,
      as: "categories",
      required: false,
    });
  }

  let attributes = undefined;
  let order = [["created_at", "DESC"]];

  if (latitude && longitude) {
    const distanceLiteral = sequelize.literal(
      `(6371 * acos(
                cos(radians(${latitude}))
                * cos(radians(latitude))
                * cos(radians(longitude) - radians(${longitude}))
                + sin(radians(${latitude}))
                * sin(radians(latitude))
            ))`,
    );

    attributes = {
      include: [[distanceLiteral, "distance"]],
    };

    order = [[sequelize.literal("distance"), "ASC"]];

    const distanceCondition = sequelize.where(distanceLiteral, {
      [Op.lte]: 50,
    });
    if (where[Op.and]) {
      where[Op.and].push(distanceCondition);
    } else {
      where[Op.and] = [distanceCondition];
    }
  }

  const { count, rows } = await salonRepository.findAndCountAll({
    criteria: where,
    include,
    offset,
    limit: limitNum,
    attributes,
    order,
  });

  return {
    total: count,
    page: pageNum,
    limit: limitNum,
    data: rows,
  };
};

exports.getSalon = async (payload) => {
  const { uuid } = payload.params;

  const salon = await salonRepository.findByUuid(uuid);

  if (!salon) {
    throw new error.BadRequest("Salon not found");
  }
  const rawSalon = typeof salon.toJSON === "function" ? salon.toJSON() : { ...salon };
  if (Array.isArray(rawSalon.staff)) {
    rawSalon.staff = formatStaffListTiming(rawSalon.staff);
  }

  return rawSalon;
};

exports.checkSlugAvailability = async (payload) => {
  const { slug } = payload.params;
  const currentSalonUuid = payload.salon?.uuid;

  if (!slug) {
    throw new error.BadRequest("Slug parameter is required");
  }

  const normalizedSlug = String(slug).toLowerCase().trim();

  if (isReservedSlug(normalizedSlug)) {
    return {
      available: false,
      slug: normalizedSlug,
      reason: "This subdomain handle is reserved by the platform",
    };
  }

  const existingSalon = await salonRepository.findOne(
    { slug: normalizedSlug },
    [],
    {},
    {},
  );

  if (existingSalon) {
    if (currentSalonUuid && existingSalon.uuid === currentSalonUuid) {
      return {
        available: true,
        slug: normalizedSlug,
        message: "This is your current salon handle",
      };
    }
    return {
      available: false,
      slug: normalizedSlug,
      reason: "This storefront handle is already claimed by another salon",
    };
  }

  return {
    available: true,
    slug: normalizedSlug,
  };
};

exports.createSubscriptionPaymentIntent = async (payload) => {
  const { uuid } = payload.salon;
  const { plan_uuid } = payload.body;

  const currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
  if (!currentSalon) {
    throw new error.BadRequest("Salon not found");
  }

  const dbPlan = await subscriptionPlanRepository.findByUuid(plan_uuid);
  if (!dbPlan || !dbPlan.is_active) {
    throw new error.BadRequest("Invalid plan selected");
  }

  const now = new Date();
  const isActiveYearly =
    currentSalon.subscription_plan === "yearly" &&
    currentSalon.subscription_status === "active" &&
    currentSalon.subscription_expires_at &&
    new Date(currentSalon.subscription_expires_at) > now;

  if (isActiveYearly && dbPlan.code === "monthly") {
    const expiryDate = new Date(
      currentSalon.subscription_expires_at,
    ).toLocaleDateString("en-IN", {
      dateStyle: "long",
    });
    throw new error.BadRequest(
      `Your yearly plan is active until ${expiryDate}. You can switch to monthly after it expires.`,
    );
  }

  const amountInPaise = Math.round(Number(dbPlan.amount) * 100);
  const amountInRupees = Number(dbPlan.amount);

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const existingPendingInvoice = await platformInvoiceRepository.findOne(
    {
      salon_id: currentSalon.id,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      payment_status: InvoicePaymentStatus.ENUM.PENDING,
    },
    [],
    {},
    {
      order: [["created_at", "DESC"]],
    },
  );

  if (existingPendingInvoice && existingPendingInvoice.stripe_payment_intent_id) {
    if (new Date(existingPendingInvoice.created_at) > twentyFourHoursAgo) {
      try {
        const intent = await stripe.paymentIntents.retrieve(
          existingPendingInvoice.stripe_payment_intent_id,
        );

        if (
          ["requires_payment_method", "requires_confirmation", "requires_action", "processing"].includes(
            intent.status,
          )
        ) {
          return {
            clientSecret: existingPendingInvoice.stripe_client_secret || intent.client_secret,
            paymentIntentId: intent.id,
            amount: amountInRupees,
            plan: dbPlan.code,
            plan_uuid: dbPlan.uuid,
          };
        } else if (intent.status === "succeeded") {
          await exports.activateSubscriptionFromWebhook(intent);
        } else {
          await platformInvoiceRepository.update({
            payload: { payment_status: InvoicePaymentStatus.ENUM.FAILED },
            criteria: { id: existingPendingInvoice.id },
          });
        }
      } catch (err) {
        console.warn(
          `[Subscription Intent] Could not retrieve intent ${existingPendingInvoice.stripe_payment_intent_id}: ${err.message}`,
        );
      }
    } else {
      await platformInvoiceRepository.update({
        payload: { payment_status: InvoicePaymentStatus.ENUM.FAILED },
        criteria: { id: existingPendingInvoice.id },
      });
    }
  }

  const otherPendingInvoices = await platformInvoiceRepository.findAll({
    criteria: {
      salon_id: currentSalon.id,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      payment_status: InvoicePaymentStatus.ENUM.PENDING,
    },
    attributes: ["id"],
  });
  if (otherPendingInvoices && otherPendingInvoices.length > 0) {
    await platformInvoiceRepository.update({
      payload: { payment_status: InvoicePaymentStatus.ENUM.FAILED },
      criteria: { id: { [Op.in]: otherPendingInvoices.map((inv) => inv.id) } },
    });
  }

  const idempotencyKey = `sub_pi_${currentSalon.id}_${dbPlan.uuid}_${crypto.randomUUID()}`;

  const paymentIntent = await stripe.paymentIntents.create(
    {
      amount: amountInPaise,
      currency: "inr",
      automatic_payment_methods: { enabled: true },
      metadata: {
        type: "subscription",
        salon_uuid: uuid,
        salon_id: currentSalon.id.toString(),
        plan: dbPlan.uuid,
        plan_code: dbPlan.code,
      },
    },
    {
      idempotencyKey,
    },
  );

  const durationDays = dbPlan.duration_days ?? 30;
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + durationDays);
  const pendingInvoiceNumber = `INV-PENDING-${Date.now().toString().slice(-6)}-${currentSalon.id}`;

  await platformInvoiceRepository.create({
    invoice_number: pendingInvoiceNumber,
    invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
    salon_id: currentSalon.id,
    grand_total: amountInRupees,
    amount_paid: 0,
    balance_due: amountInRupees,
    currency: "INR",
    payment_status: InvoicePaymentStatus.ENUM.PENDING,
    payment_method: "card",
    transaction_id: paymentIntent.id,
    stripe_payment_intent_id: paymentIntent.id,
    stripe_client_secret: paymentIntent.client_secret,
    issued_at: now,
    metadata: {
      plan: dbPlan.code,
      plan_uuid: dbPlan.uuid,
      billing_cycle: dbPlan.billing_cycle || dbPlan.code,
      billing_period_start: now,
      billing_period_end: expiresAt,
    },
  });

  return {
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amount: amountInRupees,
    plan: dbPlan.code,
    plan_uuid: dbPlan.uuid,
    plan_code: dbPlan.code,
  };
};

exports.activateSubscriptionFromWebhook = async (paymentIntent) => {
  const { salon_uuid, plan, plan_code } = paymentIntent.metadata || {};

  if (!salon_uuid || (!plan && !plan_code)) {
    return;
  }

  return await platformInvoiceRepository.handleManagedTransaction(
    async (transaction) => {
      const existing = await platformInvoiceRepository.findOne(
        { stripe_payment_intent_id: paymentIntent.id, invoice_type: InvoiceType.ENUM.SUBSCRIPTION },
        [],
        {},
        { transaction },
      );
      if (existing && existing.payment_status === InvoicePaymentStatus.ENUM.PAID) {
        console.log(
          `[Subscription Webhook] PaymentIntent ${paymentIntent.id} already processed. Skipping.`,
        );
        return;
      }

      const currentSalon = await salonRepository.findOne(
        { uuid: salon_uuid },
        [],
        {},
        {
          transaction,
          lock: transaction.LOCK.UPDATE,
        },
      );

      if (!currentSalon) {
        console.error(
          `[Subscription Webhook] Salon not found for uuid: ${salon_uuid}`,
        );
        return;
      }

      let dbPlan = null;
      if (plan) {
        dbPlan = await subscriptionPlanRepository.findByUuid(plan);
      }
      if (!dbPlan && plan_code) {
        dbPlan = await subscriptionPlanRepository.findOne({ code: plan_code });
      }
      if (!dbPlan) {
        throw new error.BadRequest("Plan not found");
      }
      const durationDays = dbPlan.duration_days;
      const now = new Date();

      const hasActiveUnexpiredPlan =
        currentSalon.subscription_status === SubscriptionStatus.ENUM.ACTIVE &&
        currentSalon.subscription_expires_at &&
        new Date(currentSalon.subscription_expires_at) > now;

      const hasActiveUnexpiredTrial =
        currentSalon.trial_ends_at &&
        new Date(currentSalon.trial_ends_at) > now;

      let baseDate = now;
      if (hasActiveUnexpiredPlan) {
        baseDate = new Date(currentSalon.subscription_expires_at);
      } else if (hasActiveUnexpiredTrial) {
        baseDate = new Date(currentSalon.trial_ends_at);
      }
      const expiresAt = calculateEndOfDayExpiry(baseDate, durationDays);

      await salonRepository.update({
        payload: {
          subscription_plan: dbPlan.code,
          subscription_status: SubscriptionStatus.ENUM.ACTIVE,
          subscription_expires_at: expiresAt,
        },
        criteria: { id: currentSalon.id },
        options: { transaction },
      });

      const subRecord = await salonSubscriptionRepository.create(
        {
          salon_id: currentSalon.id,
          plan_id: dbPlan.id,
          plan_name: dbPlan.code,
          status: SubscriptionStatus.ENUM.ACTIVE,
          amount: paymentIntent.amount / 100,
          currency: (paymentIntent.currency || "INR").toUpperCase(),
          started_at: baseDate,
          expires_at: expiresAt,
        },
        { transaction },
      );

      if (currentSalon.schema_name) {
        await outboxMessageRepository.create(
          {
            message_id: crypto.randomUUID(),
            type: PLATFORM_SUBSCRIPTION_UPDATED.TYPE,
            exchange_type: PLATFORM_SUBSCRIPTION_UPDATED.EXCHANGE_TYPE,
            routing_key: PLATFORM_SUBSCRIPTION_UPDATED.ROUTING_KEY,
            body: {
              salonId: currentSalon.id,
              salonUuid: currentSalon.uuid,
              schemaName: currentSalon.schema_name,
              data: {
                subscription_id: subRecord.id,
                subscription_plan: dbPlan.code,
                subscription_status: SubscriptionStatus.ENUM.ACTIVE,
                subscription_expires_at: expiresAt,
              },
            },
          },
          { transaction },
        );
      }

      const amount = paymentIntent.amount / 100;
      const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${currentSalon.id}`;
      const pmDetails = paymentIntent.payment_method_details || {};
      const paymentMethod = pmDetails.type || "card";
      const paymentDetails =
        paymentMethod === "card" && pmDetails.card
          ? {
            card_last4: pmDetails.card.last4,
            card_brand: pmDetails.card.brand,
          }
          : paymentMethod === "upi" && pmDetails.upi
            ? { upi_id: pmDetails.upi.vpa }
            : {};

      let invoiceIdToEnqueue = null;

      if (existing && existing.payment_status === InvoicePaymentStatus.ENUM.PENDING) {
        await platformInvoiceRepository.update({
          payload: {
            invoice_number: invoiceNumber,
            payment_status: InvoicePaymentStatus.ENUM.PAID,
            amount_paid: amount,
            balance_due: 0,
            payment_method: paymentMethod,
            payment_details: paymentDetails,
            metadata: {
              plan: dbPlan.code,
              plan_uuid: dbPlan.uuid,
              billing_cycle: dbPlan.billing_cycle || dbPlan.code,
              billing_period_start: baseDate,
              billing_period_end: expiresAt,
            },
          },
          criteria: { id: existing.id },
          options: { transaction },
        });
        invoiceIdToEnqueue = existing.id;
      } else if (!existing) {
        try {
          const createdInvoice = await platformInvoiceRepository.create(
            {
              invoice_number: invoiceNumber,
              invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
              salon_id: currentSalon.id,
              grand_total: amount,
              amount_paid: amount,
              balance_due: 0,
              currency: "INR",
              payment_status: InvoicePaymentStatus.ENUM.PAID,
              payment_method: paymentMethod,
              payment_details: paymentDetails,
              transaction_id: paymentIntent.id,
              stripe_payment_intent_id: paymentIntent.id,
              stripe_client_secret: paymentIntent.client_secret,
              issued_at: new Date(),
              metadata: {
                plan: dbPlan.code,
                plan_uuid: dbPlan.uuid,
                billing_cycle: dbPlan.billing_cycle || dbPlan.code,
                billing_period_start: baseDate,
                billing_period_end: expiresAt,
              },
            },
            { transaction },
          );
          invoiceIdToEnqueue = createdInvoice?.id || null;
        } catch (err) {
          if (err.name === "SequelizeUniqueConstraintError") {
            console.warn(
              `[Subscription Webhook] Unique constraint hit for intent ${paymentIntent.id} (already saved).`,
            );
            return;
          }
          throw err;
        }
      }

      if (invoiceIdToEnqueue) {
        await enqueueInvoiceJob(invoiceIdToEnqueue, { transaction });
      }

      console.log(
        `[Subscription Webhook] Activated ${dbPlan.code} plan for salon ${salon_uuid} until ${expiresAt.toISOString()}`,
      );
    },
  );
};

exports.handleSubscriptionPaymentFailed = async (paymentIntent) => {
  const { salon_uuid, plan } = paymentIntent.metadata || {};
  if (!salon_uuid || !plan) return;

  const currentSalon = await salonRepository.findOne(
    { uuid: salon_uuid },
    [],
    {},
    {},
  );
  if (!currentSalon) return;

  const existing = await platformInvoiceRepository.findOne({
    stripe_payment_intent_id: paymentIntent.id,
    invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
  });

  const failureReason =
    paymentIntent.last_payment_error?.message ||
    "Payment authorization declined";
  const pmDetails = paymentIntent.payment_method_details || {};
  const failureDetails = {
    failure_reason: failureReason,
    code: paymentIntent.last_payment_error?.code,
    decline_code: paymentIntent.last_payment_error?.decline_code,
  };

  if (existing) {
    await platformInvoiceRepository.update({
      payload: {
        payment_status: InvoicePaymentStatus.ENUM.FAILED,
        payment_details: failureDetails,
      },
      criteria: { id: existing.id },
    });
    console.log(
      `[Subscription Webhook] Updated invoice status to FAILED for intent ${paymentIntent.id}: ${failureReason}`,
    );
    return;
  }

  const amount = paymentIntent.amount / 100;
  const invoiceNumber = `INV-FAIL-${Date.now().toString().slice(-6)}-${currentSalon.id}`;

  try {
    await platformInvoiceRepository.create({
      invoice_number: invoiceNumber,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      salon_id: currentSalon.id,
      grand_total: amount,
      amount_paid: 0,
      balance_due: amount,
      currency: "INR",
      payment_status: InvoicePaymentStatus.ENUM.FAILED,
      payment_method: pmDetails.type || "card",
      payment_details: failureDetails,
      transaction_id: paymentIntent.id,
      stripe_payment_intent_id: paymentIntent.id,
      stripe_client_secret: paymentIntent.client_secret,
      issued_at: new Date(),
      metadata: {
        plan,
        billing_cycle: plan,
        billing_period_start: new Date(),
        billing_period_end: new Date(),
      },
    });
    console.log(
      `[Subscription Webhook] Recorded failed invoice for salon ${salon_uuid}: ${failureReason}`,
    );
  } catch (err) {
    console.warn(
      `[Subscription Webhook] Failed invoice creation error: ${err.message}`,
    );
  }
};

exports.upgradeSubscription = async (payload) => {
  const { uuid } = payload.salon;
  const {
    plan_uuid,
    billing_cycle,
    payment_method = SubscriptionPaymentMethod.ENUM.CARD,
    payment_details,
    transaction_id,
  } = payload.body;

  const currentSalon = await salonRepository.findOne({ uuid }, [], {}, {});
  if (!currentSalon) {
    throw new error.BadRequest("Salon not found");
  }

  const dbPlan = await subscriptionPlanRepository.findByUuid(plan_uuid);
  if (!dbPlan) {
    throw new error.BadRequest("Plan not found");
  }
  const durationDays = dbPlan.duration_days;
  const now = new Date();

  const hasActiveUnexpiredPlan =
    currentSalon.subscription_status === SubscriptionStatus.ENUM.ACTIVE &&
    currentSalon.subscription_expires_at &&
    new Date(currentSalon.subscription_expires_at) > now;

  const hasActiveUnexpiredTrial =
    currentSalon.trial_ends_at &&
    new Date(currentSalon.trial_ends_at) > now;

  let baseDate = now;
  if (hasActiveUnexpiredPlan) {
    baseDate = new Date(currentSalon.subscription_expires_at);
  } else if (hasActiveUnexpiredTrial) {
    baseDate = new Date(currentSalon.trial_ends_at);
  }

  const expiresAt = calculateEndOfDayExpiry(baseDate, durationDays);

  await salonRepository.update({
    payload: {
      subscription_plan: dbPlan.code,
      subscription_status: SubscriptionStatus.ENUM.ACTIVE,
      subscription_expires_at: expiresAt,
    },
    criteria: { uuid },
  });

  const updatedSalon = await salonRepository.findOne({ uuid }, [], {}, {});

  const amount = Number(dbPlan.amount);
  const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${currentSalon.id}`;
  const effectiveTxId =
    transaction_id ||
    `TXN_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

  const existingPending = transaction_id
    ? await platformInvoiceRepository.findOne({
      stripe_payment_intent_id: transaction_id,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
    })
    : null;

  let invoice;
  if (existingPending) {
    await platformInvoiceRepository.update({
      payload: {
        invoice_number: invoiceNumber,
        payment_status: InvoicePaymentStatus.ENUM.PAID,
        amount_paid: amount,
        balance_due: 0,
        payment_method,
        payment_details: payment_details || existingPending.payment_details,
        metadata: {
          plan: dbPlan.code,
          plan_uuid: dbPlan.uuid,
          billing_cycle: billing_cycle || dbPlan.billing_cycle || dbPlan.code,
          billing_period_start: baseDate,
          billing_period_end: expiresAt,
        },
      },
      criteria: { id: existingPending.id },
    });
    invoice = await platformInvoiceRepository.findOne({ id: existingPending.id });
  } else {
    invoice = await platformInvoiceRepository.create({
      invoice_number: invoiceNumber,
      invoice_type: InvoiceType.ENUM.SUBSCRIPTION,
      salon_id: currentSalon.id,
      grand_total: amount,
      amount_paid: amount,
      balance_due: 0,
      currency: "INR",
      payment_status: InvoicePaymentStatus.ENUM.PAID,
      payment_method,
      payment_details: payment_details || null,
      transaction_id: effectiveTxId,
      stripe_payment_intent_id: transaction_id || null,
      issued_at: new Date(),
      metadata: {
        plan: dbPlan.code,
        plan_uuid: dbPlan.uuid,
        billing_cycle: billing_cycle || dbPlan.billing_cycle || dbPlan.code,
        billing_period_start: baseDate,
        billing_period_end: expiresAt,
      },
    });
  }

  if (invoice?.id) {
    enqueueInvoiceJob(invoice.id).catch((err) =>
      console.error(`[Upgrade Subscription] Failed to enqueue invoice job:`, err.message)
    );
  }

  return {
    message: `Subscription successfully activated on ${dbPlan.name || dbPlan.code} plan`,
    salon: updatedSalon,
    invoice,
  };
};

