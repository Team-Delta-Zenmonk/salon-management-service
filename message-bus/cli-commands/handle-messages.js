require("dotenv").config();
const { Command } = require("commander");
const ora = require("ora-classic");
const Consumer = require("../workers/consumer");
const { RabbitMQConfig } = require("../rabbitmq/rabbitmq-config");
const { RabbitMQConnection } = require("../rabbitmq/rabbitmq-connection");
const { RabbitMQConfigurer } = require("../rabbitmq/rabbitmq-configurer");
const { messageHandler } = require("../inbox-message-handler");
const { logger, handleError } = require("../../libs/event-error");
const { checkConnection } = require("../../config/db/db-connection");

const program = new Command();

program
  .name("handle-messages")
  .option(
    "-l, --limit <limit>",
    "Prefetch limit for messages to handle",
    process.env.CONSUME_MESSAGE_LIMIT || "10",
  )
  .description("Consume and handle RabbitMQ messages")
  .action(async ({ limit }) => {
    try {
      const parsedLimit = parseInt(limit, 10);
      if (Number.isNaN(parsedLimit) || parsedLimit <= 0) {
        throw new Error(`Invalid 'limit' option: ${limit}`);
      }

      logger.info(`Starting consumer with prefetch limit: ${parsedLimit}...`);
      await checkConnection();

      const rabbitMQConnection = new RabbitMQConnection({
        rabbitMQConfig: new RabbitMQConfig(ora),
      });
      await rabbitMQConnection.connect();

      const rabbitMQConfigurer = new RabbitMQConfigurer(rabbitMQConnection);
      await rabbitMQConfigurer.configure();

      const consumer = new Consumer({
        rabbitMQConnection,
        messageHandler,
        limit: parsedLimit,
      });
      consumer.init();
    } catch (error) {
      handleError(error);
    }
  });

program.parse(process.argv);
