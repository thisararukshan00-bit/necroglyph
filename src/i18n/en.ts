/**
 * English UI strings. Parameterised strings are plain functions.
 * Numbers are formatted with Intl.NumberFormat in components, never in this file;
 * every numeric parameter here is preformatted text.
 */
export const strings = {
  app: {
    title: 'Necroglyph',
    subtitle: 'Raising lost words from legacy fonts, one keystroke at a time.',
  },
  buttons: {
    detect: 'Detect',
    convert: 'Resurrect text',
    copyToClipboard: 'Copy to clipboard',
    downloadTxt: 'Download as .txt',
    showReport: 'Show report',
    hideReport: 'Hide report',
    chooseFile: 'Choose file',
    retrySeance: 'Retry',
    activateSeance: 'Activate Séance Mode',
  },
  input: {
    placeholder: 'Paste haunted legacy text here, or summon a file…',
    counterLabel: 'Characters',
    charLimitReached: (limit: string): string =>
      `The limit of ${limit} characters was reached. The remaining text was not added.`,
    fileLoaded: (fileName: string, charCount: string): string =>
      `Loaded ${fileName} (${charCount} characters).`,
  },
  fileErrors: {
    unsupportedType: (extension: string): string =>
      `Unsupported file type: ${extension}. Use a .txt or .docx file.`,
    unreadable: 'The file could not be read.',
    tooLarge: 'The file is too large. The limit is 10 MB.',
    emptyDocx: 'The .docx document is empty. No paragraph text was found.',
    malformedDocx:
      'The .docx file could not be read. It may be damaged or password-protected.',
  },
  detection: {
    idleHint: 'Paste text or choose a file, then press Detect or Resurrect text.',
    notLegacy: 'Not legacy text — encoding could not be identified',
    lowConfidence:
      'Confidence is low. Check the result, or choose the encoding manually.',
    manualOverrideLabel: 'Choose encoding manually',
    autoDetectOption: 'Auto-detect',
    confidence: (percent: string): string => `Confidence: ${percent}%`,
  },
  packs: {
    betaLabel: 'Beta',
    betaExplanation:
      'Beta: this encoding has not yet been verified, so its output may contain mistakes.',
  },
  conversion: {
    success: 'Full conversion — no unmatched glyphs',
    unmatchedWarning: (count: string): string =>
      `${count} glyphs could not be converted and were kept unchanged.`,
    /** Callers pass converted = charCount - unmatchedCount. */
    counts: (converted: string, unmatched: string): string =>
      `${converted} characters converted, ${unmatched} left unchanged.`,
    /** Shown when the output equals the input and the text is in the pack's Unicode block. */
    alreadyUnicode: 'This text already looks like Unicode Sinhala.',
    emptyOutput: 'Nothing has risen yet. Convert some text to see it here.',
    noEncodingSelected: 'No encoding is selected. Choose an encoding and try again.',
    serialisationError:
      'The output could not be saved because it contains an invalid Unicode character or is too long.',
  },
  report: {
    heading: 'Conversion report',
    columnPosition: 'Position',
    columnCodePoint: 'Code point',
    truncated: (shown: string, total: string): string =>
      `Showing the first ${shown} of ${total} unmatched glyphs.`,
    codePointValue: (hex: string, char: string): string => `U+${hex} (${char})`,
  },
  clipboard: {
    copied: 'Copied to clipboard.',
    copyFailed: 'Copy failed. Please select the output text and copy it manually.',
  },
  seance: {
    disclaimer:
      'Experimental: Séance output is experimental and its accuracy is not verified.',
    inputTooLarge: (limit: string): string =>
      `The input is too large for Séance Mode. The limit is ${limit} characters.`,
    errorRetry: 'Séance failed. Please try again.',
    unavailable: 'Séance Mode is temporarily unavailable after 3 failed attempts.',
    confidence: (percent: string): string => `Séance confidence: ${percent}%`,
  },
  aria: {
    textInput: 'Legacy text input',
    fileUploadZone: 'File upload zone. Choose a .txt or .docx file.',
    encodingSelector: 'Detected encoding',
    manualOverrideSelector: 'Choose encoding manually',
    detectButton: 'Detect encoding',
    convertButton: 'Convert to Unicode',
    copyButton: 'Copy output to clipboard',
    downloadButton: 'Download output as a .txt file',
    chooseFileButton: 'Choose a file to upload',
    retrySeanceButton: 'Retry Séance',
    activateSeanceButton: 'Activate Séance Mode',
    outputArea: 'Converted Unicode output',
    reportToggle: 'Show or hide the conversion report',
  },
  announce: {
    /** polite live region. Callers pass converted = charCount - unmatchedCount. */
    conversionComplete: (converted: string, unmatched: string): string =>
      `Conversion complete. ${converted} characters converted, ${unmatched} left unchanged.`,
    /** assertive live region */
    errorPrefix: 'Error:',
    fileLoaded: (fileName: string, charCount: string): string =>
      `File ${fileName} loaded, ${charCount} characters.`,
  },
} as const;

export type Strings = typeof strings;


