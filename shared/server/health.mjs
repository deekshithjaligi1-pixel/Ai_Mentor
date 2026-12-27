export function healthRouter(router, sequelize) {
  router.get("/live", (req, res) => {
    res.status(200).json({ status: "alive" });
  });

  router.get("/ready", async (req, res) => {
    try {
      await sequelize.authenticate();

      res.status(200).json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "not_ready" });
    }
  });

  return router;
}
