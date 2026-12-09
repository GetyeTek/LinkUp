import Study from './Study.jsx';
import './BookReader/BookReader.css';
import { registerComponent } from '@linkup-platform/sdk-core';
import { renderBookBlock, resolveBookPrefix } from './BookReader/subjects/Registry.jsx';
import BookPageRenderer, { normalizeBookCss } from './BookReader/components/BookPageRenderer.jsx';

// Register the proprietary textbook renderers & helpers so the Host can use them dynamically
registerComponent('book-block-renderer', renderBookBlock);
registerComponent('book-page-renderer', BookPageRenderer);
registerComponent('book-prefix-resolver', resolveBookPrefix);
registerComponent('book-css-normalizer', normalizeBookCss);

export default Study;