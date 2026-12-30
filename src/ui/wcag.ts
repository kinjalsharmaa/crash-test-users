// Names and levels of the WCAG 2.2 guidelines the report may mention.
import type { guidelineCodes } from '../ai/types.ts';

export const wcag: Record<(typeof guidelineCodes)[number], string> = {
  '1.1.1': 'Non-text Content, level A', '1.3.1': 'Info and Relationships, level A', '1.3.5': 'Identify Input Purpose, level AA', '1.4.1': 'Use of Color, level A',
  '1.4.3': 'Contrast (Minimum), level AA', '1.4.4': 'Resize Text, level AA', '1.4.10': 'Reflow, level AA', '1.4.11': 'Non-text Contrast, level AA', '1.4.13': 'Content on Hover or Focus, level AA',
  '2.1.1': 'Keyboard, level A', '2.1.2': 'No Keyboard Trap, level A', '2.2.1': 'Timing Adjustable, level A', '2.4.1': 'Bypass Blocks, level A', '2.4.3': 'Focus Order, level A',
  '2.4.4': 'Link Purpose (In Context), level A', '2.4.6': 'Headings and Labels, level AA', '2.4.7': 'Focus Visible, level AA', '2.4.11': 'Focus Not Obscured (Minimum), level AA',
  '2.5.3': 'Label in Name, level A', '2.5.8': 'Target Size (Minimum), level AA', '3.1.3': 'Unusual Words, level AAA', '3.2.2': 'On Input, level A', '3.2.3': 'Consistent Navigation, level AA',
  '3.2.4': 'Consistent Identification, level AA', '3.3.1': 'Error Identification, level A', '3.3.2': 'Labels or Instructions, level A', '3.3.3': 'Error Suggestion, level AA', '4.1.2': 'Name, Role, Value, level A', '4.1.3': 'Status Messages, level AA',
};
