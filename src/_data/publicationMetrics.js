const { loadScholarMetrics } = require("../utilities/lib/scholarMetrics");

module.exports = () => loadScholarMetrics({ buildCachePath: process.env.SCHOLAR_BUILD_CACHE });
