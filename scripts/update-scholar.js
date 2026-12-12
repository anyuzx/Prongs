const { loadScholarMetrics } = require("../src/utilities/lib/scholarMetrics");

loadScholarMetrics({ fetchRemote: true, strict: true }).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
