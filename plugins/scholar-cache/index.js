// Restore to a separate file so a new snapshot committed to Git always survives.
const file = ".cache/scholar_metrics.json";

module.exports = {
  async onPreBuild({ utils, netlifyConfig }) {
    netlifyConfig.build.environment.SCHOLAR_BUILD_CACHE = file;
    try {
      await utils.cache.restore(file);
    } catch {
      console.warn("[scholar] Build cache unavailable; using the Git snapshot as fallback.");
    }
  },

  async onPostBuild({ utils }) {
    try {
      await utils.cache.save(file);
    } catch {
      console.warn("[scholar] Unable to save the snapshot for future builds.");
    }
  }
};
