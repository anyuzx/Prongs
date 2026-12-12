const typeset = require('typeset')

module.exports = (options = {}) => {
  // Typeset inserts HTML spans, which break the browser's SVG parsing.
  const ignore = ['svg', options.ignore].filter(Boolean).join(', ');
  const typesetOptions = { ...options, ignore };
  return function applyTypeset (content, outputPath) {
    if (outputPath && outputPath.endsWith('.html')) {
      const result = typeset(content, typesetOptions)
      return result
    }
    return content
  }
}
