export const runAutoSeed = async ({ env = process.env, seed, logger = console } = {}) => {
  if (env.AUTO_SEED !== "true") return false;

  try {
    await seed();
    logger.info("Automatic database seeding completed.");
    return true;
  } catch (error) {
    logger.warn({ err: error }, "Automatic database seeding failed; continuing server startup.");
    return false;
  }
};
