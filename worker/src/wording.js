/**
 * Words texts and Siri answers never use, shared by the phrasing check and the tests. Answers use
 * no personal pronouns, say "washing machine" rather than "washer", and "available" rather than
 * "free", which could be read as costing nothing.
 */
export const PRONOUNS =
  /\b(i|i'm|i'll|i've|me|my|we|we'll|we're|we've|us|our|you|you'll|you're|your)\b/i;

export const BANNED_WORDS = /\b(washer|washers|free)\b/i;
