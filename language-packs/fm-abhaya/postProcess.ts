import type { PostProcessor } from '../../src/languagePacks/types';

/**
 * FM Abhaya post-processor: identity by design.
 *
 * The Pandukabhaya `combos` in the mapping already place pre-base vowels
 * (ෙ ෛ ො ෝ ෞ), e.g. `fmd` -> පො, so no extra reordering is needed. No
 * additional reordering or conjunct handling is implemented here. Any real
 * logic must be driven by failing golden pairs, not invented.
 *
 * Nothing imports this file yet: the loader currently uses an identity
 * post-processor. The Converter task will wire pack post-processors.
 */
export const postProcess: PostProcessor = (intermediate) => intermediate;
