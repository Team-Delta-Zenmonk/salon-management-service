const { jsonrepair } = require("jsonrepair");
const processors = require("../processors");
const { inboxMessageRepository } = require("../repository");

class MessageHandler {
  constructor(signatureTypes) {
    this.signatureTypes = signatureTypes;
  }

  getSignatureType() {
    return Object.keys(this.signatureTypes);
  }

  parseContent(message) {
    const raw = message?.content?.toString() || "{}";
    try {
      return JSON.parse(raw);
    } catch (_) {
      return JSON.parse(jsonrepair(raw));
    }
  }

  async handleMessage(message, maxRetries = 0) {
    const messageId = message?.properties?.messageId;
    const messageType = message?.properties?.type || message?.properties?.headers?.type;
    const handlerClasses = this.signatureTypes[messageType] || [];
    const parsedBody = this.parseContent(message);

    if (handlerClasses.length === 0) {
      console.warn(`[MessageHandler] No handlers registered for type="${messageType}" (messageId=${messageId})`);
      return;
    }

    const results = await Promise.allSettled(
      handlerClasses.map(async (HandlerClass) => {
        const handler = new HandlerClass();
        const handlerName = handler.getHandlerName();

        const alreadyHandled = await inboxMessageRepository.getInboxMessage(messageId, handlerName);
        if (alreadyHandled) {
          console.log(`[MessageHandler] Skipping duplicate messageId=${messageId} for ${handlerName}`);
          return;
        }

        const payload = { messageId, body: parsedBody };
        let lastError = null;

        for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
          try {
            console.log(`[MessageHandler] Processing messageId=${messageId} type="${messageType}" with ${handlerName}`);
            await handler.handleEvent(payload);
            await inboxMessageRepository.storeInboxMessage({
              message_id: messageId,
              handler_name: handlerName,
            });
            console.log(`[MessageHandler] Completed messageId=${messageId} with ${handlerName}`);
            return;
          } catch (err) {
            lastError = err;
          }
        }

        throw new Error(
          `Handler ${handlerName} failed for message ${messageId}: ${lastError?.message || lastError}`,
        );
      }),
    );

    const errors = results
      .filter((r) => r.status === "rejected")
      .map((r) => r.reason);

    if (errors.length > 0) {
      const aggregate = new Error(errors.map((e) => e.message).join("; "));
      aggregate.errors = errors;
      throw aggregate;
    }
  }
}

module.exports = {
  MessageHandler,
  messageHandler: new MessageHandler(processors),
};
