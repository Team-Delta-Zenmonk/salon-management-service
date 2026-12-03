const stripe = require("../config/stripe");
const { tenantContext } = require("../libs");
const { BAD_REQUEST, INTERNAL_SERVER_ERROR } = require("../libs/constants");
const { paymentService, salonService, themeService } = require("../services");
const { webhookEventRepository } = require("../repository");

exports.webhook = async (req, res) => {
  const sig = req.headers["stripe-signature"];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return res.status(BAD_REQUEST).send(`Webhook Error: ${err.message}`);
  }

  const paymentIntent = event.data?.object;
  const metaType = paymentIntent?.metadata?.type;
  const isPlatformEvent = metaType === "subscription" || metaType === "theme_purchase";
  const schemaName = !isPlatformEvent ? paymentIntent?.metadata?.schema_name : null;

  const processEvent = async () => {
    const existingEvent = await webhookEventRepository.findOne({
      event_id: event.id,
    });

    if (existingEvent) {
      return;
    }

    switch (event.type) {
      case "payment_intent.succeeded": {
        if (metaType === "subscription") {
          await salonService.activateSubscriptionFromWebhook(paymentIntent);
        } else if (metaType === "theme_purchase") {
          await themeService.handleThemePaymentSucceeded(paymentIntent);
        } else {
          await paymentService.handlePaymentSucceeded(paymentIntent);
        }
        break;
      }

      case "payment_intent.payment_failed": {
        if (metaType === "subscription") {
          await salonService.handleSubscriptionPaymentFailed(paymentIntent);
        } else if (metaType === "theme_purchase") {
          await themeService.handleThemePaymentFailed(paymentIntent);
        } else {
          await paymentService.handlePaymentFailed(paymentIntent);
        }
        break;
      }

      default:
        console.log("Unhandled event:", event.type);
    }

    try {
      await webhookEventRepository.create({
        event_id: event.id,
        event_type: event.type,
        payload: event.data.object,
        processed_at: new Date(),
      });
    } catch (err) {
      if (err.name === "SequelizeUniqueConstraintError") {
        console.warn(
          `[Stripe Webhook] Webhook event ${event.id} already recorded.`,
        );
      } else {
        throw err;
      }
    }
  };

  try {
    if (schemaName) {
      await tenantContext.run(schemaName, processEvent);
    } else {
      await processEvent();
    }

    return res.json({ received: true });
  } catch (err) {
    console.error("Webhook handler error:", err);
    return res.status(INTERNAL_SERVER_ERROR).json({ error: "Webhook failed" });
  }
};
