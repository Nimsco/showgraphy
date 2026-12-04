'use strict';

import('./dist/index.js').catch((error) => {
  console.error('Failed to start Showgraphy:', error);
  process.exit(1);
});
