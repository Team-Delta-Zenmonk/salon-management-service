require("dotenv").config();
const { Command } = require("commander");
const ora = require("ora-classic");
const { RabbitMQConfig } = require("../rabbitmq/rabbitmq-config");
const { RabbitMQConnection } = require("../rabbitmq/rabbitmq-connection");
const { RabbitMQConfigurer } = require("../rabbitmq/rabbitmq-configurer");
const OutboxMessageRelay = require("../outbox-message-relay");
const Producer = require("../workers/producer");
const { logger, handleError } = require("../../libs/event-error");
const { checkConnection } = require("../../config/db/db-connection");
const { outboxMessageRepository } = require("../../repository");

const program = new Command();

program
  .name("dispatch-messages")
  .option(
    "-l, --limit <limit>",
    "Number of messages to dispatch",
    process.env.DISPATCH_MESSAGE_LIMIT || "10",
  )
  .description("Dispatch pending outbox messages to RabbitMQ")
  .action(async ({ limit }) => {
    try {
      const parsedLimit = parseInt(limit, 10);
      if (Number.isNaN(parsedLimit) || parsedLimit <= 0) {
        throw new Error(`Invalid 'limit' option: ${limit}`);
      }

      logger.info(`Dispatching up to ${parsedLimit} outbox message(s)...`);
      await checkConnection();

      const rabbitMQConnection = new RabbitMQConnection({
        rabbitMQConfig: new RabbitMQConfig(ora),
        reconnectPolicy: true,
      });
      await rabbitMQConnection.connect();

      const rabbitMQConfigurer = new RabbitMQConfigurer(rabbitMQConnection);
      await rabbitMQConfigurer.configure();

      const relay = new OutboxMessageRelay({
        producer: new Producer({ rabbitMQConnection }),
        outboxMessageRepository,
      });
      await relay.execute(parsedLimit);

      process.exit(0);
    } catch (error) {
      handleError(error);
    }
  });

program.parse(process.argv);
