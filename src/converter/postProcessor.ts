import type { PostProcessor } from '../languagePacks/types';

/** Default no-op post-processor used when a pack defines none (Req 4.6). */
export const identityPostProcessor: PostProcessor = (intermediate) => intermediate;
