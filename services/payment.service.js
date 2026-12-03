const crypto = require("crypto");
const stripe = require("../config/stripe");
const { error, tenantContext } = require("../libs");
const { paymentRepository, bookingRepository, cartRepository, salonRepository, invoiceRepository } = require("../repository");
const { PaymentStatus } = require("../models/payment/payment-types");
const { BookingStatus } = require("../models/booking/booking-types");
const { PaymentPolicy } = require("../models/salon/salon-types");
const notificationService = require("./notification.service");
const { enqueueInvoiceJob } = require("../jobs/invoice.worker");
const { getCurrencyConfig, toStripeAmount } = require("../common/currencies.config");
const invoiceService = require("./invoice.service");

exports.generatePaymentIntentForBooking = async ({ booking, salon, attemptNo = 1, transaction }) => {
  if (!salon || !salon.stripe_account_id) {
    throw new error.BadRequest("Salon is not ready to accept payments");
  }

  const currencyConfig = getCurrencyConfig(salon.currency || "INR");

  if (booking.deposit_amount < currencyConfig.minChargeAmount) {
    throw new error.BadRequest(
      `Payment amount of ${currencyConfig.symbol}${booking.deposit_amount} is less than the required minimum of ${currencyConfig.symbol}${currencyConfig.minChargeAmount}`
    );
  }

  const existingPayment = await paymentRepository.findOne(
    {
      booking_id: booking.id,
      status: PaymentStatus.ENUM.PENDING,
    },
    [],
    {},
    {
      transaction,
    },
  );

  if (existingPayment) {
    return {
      clientSecret: existingPayment.stripe_client_secret,
      paymentId: existingPayment.id,
    };
  }

  const idempotencyKey = crypto.randomUUID();
  const amount = toStripeAmount(booking.deposit_amount, currencyConfig.code);

  let paymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.create(
      {
        amount,
        currency: currencyConfig.stripeCode,
        automatic_payment_methods: {
          enabled: true,
        },
        transfer_data: {
          destination: salon.stripe_account_id,
        },
        application_fee_amount: Math.round(amount * 0.10),
        metadata: {
          booking_id: booking.id.toString(),
          booking_uuid: booking.uuid,
          attempt_no: attemptNo.toString(),
          schema_name: tenantContext.getSchema() || "",
          salon_uuid: salon.uuid,
        },
      },
      {
        idempotencyKey,
      },
    );
  } catch (stripeErr) {
    throw new error.BadRequest(
      stripeErr?.message || "Failed to initialize payment with payment provider"
    );
  }

  const payment = await paymentRepository.create(
    {
      booking_id: booking.id,
      amount,
      currency: currencyConfig.stripeCode,
      stripe_payment_intent_id: paymentIntent.id,
      stripe_client_secret: paymentIntent.client_secret,
      status: PaymentStatus.ENUM.PENDING,
      attempt_no: attemptNo,
      idempotency_key: idempotencyKey,
    },
    { transaction },
  );

  return {
    clientSecret: paymentIntent.client_secret,
    paymentId: payment.id,
  };
};

exports.createPaymentIntent = async (payload) => {
  const { booking_id } = payload.body;

  return await paymentRepository.handleManagedTransaction(async (transaction) => {
    const booking = await bookingRepository.findOne(
      { uuid: booking_id },
      [],
      {},
      {
        transaction,
        lock: transaction.LOCK.UPDATE,
      },
    );

    if (!booking) {
      throw new error.BadRequest("Booking not found");
    }

    if (booking.status === BookingStatus.ENUM.CONFIRMED) {
      throw new error.BadRequest("Already paid");
    }

    if (booking.status !== BookingStatus.ENUM.PENDING) {
      throw new error.BadRequest("Booking not payable");
    }

    if (booking.expires_at && booking.expires_at < new Date()) {
      throw new error.BadRequest("Booking expired");
    }

    const activeSchema = tenantContext.getSchema();
    const salon = activeSchema
      ? await salonRepository.findOne({ schema_name: activeSchema })
      : null;

    if (!salon || !salon.stripe_account_id) {
      throw new error.BadRequest("Salon is not ready to accept payments");
    }

    const lastAttempt = await paymentRepository.findOne(
      {
        booking_id: booking.id,
      },
      [],
      {},
      {
        order: [["attempt_no", "DESC"]],
        transaction,
      },
    );

    const attemptNo = lastAttempt ? lastAttempt.attempt_no + 1 : 1;

    if (attemptNo > 5) {
      throw new error.BadRequest("Too many payment attempts. Please rebook.");
    }

    if (booking.payment_policy === PaymentPolicy.ENUM.PAY_AT_VENUE) {
      throw new error.BadRequest("Online payment is not required for this booking policy");
    }

    return await exports.generatePaymentIntentForBooking({
      booking,
      salon,
      attemptNo,
      transaction,
    });
  });
};

exports.handlePaymentSucceeded = async (paymentIntent) => {
  const payment = await paymentRepository.findOne({
    stripe_payment_intent_id: paymentIntent.id,
  });

  if (!payment) {
    return;
  }
  if (payment.status === PaymentStatus.ENUM.SUCCEEDED) {
    return;
  }

  let wasPending = false;
  let targetBooking = null;

  await paymentRepository.handleManagedTransaction(async (transaction) => {
    const booking = await bookingRepository.findOne(
      { id: payment.booking_id },
      [],
      {},
      {
        transaction,
        lock: transaction.LOCK.UPDATE,
      },
    );

    if (!booking) {
      return;
    }

    await paymentRepository.update({
      payload: {
        status: PaymentStatus.ENUM.SUCCEEDED,

        captured_at: new Date(),
      },
      criteria: {
        id: payment.id,
      },
      options: {
        transaction,
      },
    });

    const newPaid = booking.amount_paid_online + (payment.amount / 100);
    const bookingUpdates = {
      amount_paid_online: newPaid,
    };

    if (booking.status === BookingStatus.ENUM.PENDING) {
      wasPending = true;
      targetBooking = booking;
      bookingUpdates.status = BookingStatus.ENUM.CONFIRMED;
    }

    await bookingRepository.update({
      payload: bookingUpdates,
      criteria: {
        id: booking.id,
      },
      options: {
        transaction,
      },
    });

    const totalAmount = Number(booking.total_price || 0);
    const isFullyPaid = newPaid >= totalAmount && totalAmount > 0;

    if (isFullyPaid) {
      const invoice = await invoiceRepository.findOne({ booking_id: booking.id }, [], {}, { transaction });
      if (invoice) {
        await invoiceRepository.update({
          payload: {
            amount_paid: newPaid,
            balance_due: 0,
            payment_status: "PAID",
            payment_method: "CARD / ONLINE",
          },
          criteria: { id: invoice.id },
          options: { transaction },
        });
      }
    }
  });

  const activeSchema = tenantContext.getSchema();

  if (payment.booking_id) {
    const freshBooking = await bookingRepository.findBookingWithDetails({ id: payment.booking_id });
    if (freshBooking && Number(freshBooking.amount_paid_online) >= Number(freshBooking.total_price) && Number(freshBooking.total_price) > 0) {
      const inv = await invoiceRepository.findOne({ booking_id: freshBooking.id });
      if (inv) {
        enqueueInvoiceJob({ invoiceId: inv.id, schemaName: activeSchema }).catch((err) => console.error("[PaymentService] Invoice job error:", err.message));
      } else {
        invoiceService
          .createBookingInvoice(freshBooking, { payment_status: "PAID", payment_method: "CARD / ONLINE" })
          .then((createdInv) => {
            if (createdInv?.id) enqueueInvoiceJob({ invoiceId: createdInv.id, schemaName: activeSchema });
          })
          .catch((err) => console.error("[PaymentService] Invoice creation error:", err.message));
      }
    }
  }

  if (wasPending && targetBooking) {
    const salon = activeSchema ? await salonRepository.findOne({ schema_name: activeSchema }) : null;
    notificationService.sendNotification({
      salonId: salon?.id || null,
      bookingId: targetBooking.id,
      type: "BOOKING_CONFIRMED",
      title: "Booking Confirmed",
      message: `Booking #${targetBooking.uuid.slice(0, 8)} payment received and booking confirmed for ${new Date(targetBooking.booking_date).toLocaleDateString()} at ${new Date(targetBooking.booking_start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`,
      data: {
        booking_uuid: targetBooking.uuid,
        customer_id: targetBooking.customer_id,
        booking_date: targetBooking.booking_date,
        booking_start_time: targetBooking.booking_start_time,
        total_price: targetBooking.total_price,
        source: "CUSTOMER",
      },
    }).catch((err) => console.error("[PaymentService] Notification error:", err.message));
  }
};

exports.handlePaymentFailed = async (paymentIntent) => {
  const payment = await paymentRepository.findOne({
    stripe_payment_intent_id: paymentIntent.id,
  });

  if (!payment) {
    return;
  }

  if (payment.status === PaymentStatus.ENUM.FAILED) {
    return;
  }

  await paymentRepository.update({
    payload: {
      status: PaymentStatus.ENUM.FAILED,

      failure_reason: paymentIntent.last_payment_error?.message || null,
    },

    criteria: {
      id: payment.id,
    },
  });
};
