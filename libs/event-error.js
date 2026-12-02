exports.logger = {
  error(...args) {
    console.error("[ERROR]", ...args);
  },
  warn(...args) {
    console.warn("[WARN]", ...args);
  },
  info(...args) {
    console.log("[INFO]", ...args);
  },
  success(...args) {
    console.log("[OK]", ...args);
  },
};

exports.handleError = (error) => {
  if (typeof error === "string") {
    exports.logger.error(error);
  } else if (error instanceof Error) {
    exports.logger.error(error.message);
  } else {
    exports.logger.error("Something went wrong. Please try again.");
  }
  process.exit(1);
};
