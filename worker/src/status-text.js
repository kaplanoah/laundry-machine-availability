import { writeSender } from "./texting.js";

const MINUTE_MS = 60_000;

/**
 * A clock time like "7:42 PM". Some time-zone data puts a narrow no-break space before AM or PM,
 * which would make a text cost more to send, so spaces are made plain. Times in UTC say so, since
 * then the owner hasn't set TIME_ZONE and the time isn't the household's.
 * @param {number} at
 * @param {string} timeZone
 */
function formatClockTime(at, timeZone) {
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(at);
  return time.replace(/\s/g, " ") + (timeZone === "UTC" ? " UTC" : "");
}

/**
 * @param {number} at
 * @param {string} timeZone
 */
function formatDay(at, timeZone) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(at);
}

/**
 * When something happened: its time, with the day too unless it was today.
 * @param {number} at
 * @param {number} now
 * @param {string} timeZone
 */
function formatPastTime(at, now, timeZone) {
  const day = formatDay(at, timeZone);
  const time = formatClockTime(at, timeZone);
  return day === formatDay(now, timeZone) ? time : `${day} at ${time}`;
}

/**
 * @param {number} since
 * @param {number} now
 */
function formatMinutesAgo(since, now) {
  const minutes = Math.max(1, Math.round((now - since) / MINUTE_MS));
  return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
}

/**
 * A running cycle's start and when it should end. Ends already past are never named: a cycle past
 * its normal end is running longer, and past the longest recent one, simply longer than usual.
 * @param {Extract<import("./machine-status.js").MachineStatus, { kind: "running" }>} status
 * @param {number} now
 * @param {string} timeZone
 */
function writeRunningSentence(status, now, timeZone) {
  const started = `The washer is busy. It started at ${formatClockTime(status.startedAt, timeZone)}`;
  const longEnd = `Longer cycles can run until about ${formatClockTime(status.longEndAt, timeZone)}.`;
  if (!status.runningLong) {
    const usualEnd = formatClockTime(status.expectedEndAt, timeZone);
    return `${started} and a normal cycle ends around ${usualEnd}. ${longEnd}`;
  }
  if (now < status.longEndAt)
    return `${started} and is running longer than a normal cycle. ${longEnd}`;
  return `${started} and is running longer than usual.`;
}

/**
 * The washer's status in a sentence or two, the way Siri reads it and texts carry it. The wording
 * follows the texting campaign's registered sample messages.
 * @param {import("./machine-status.js").MachineStatus} status
 * @param {number} now
 * @param {string} timeZone
 */
export function writeStatusSentence(status, now, timeZone) {
  if (status.kind === "free") return "The washer is free right now.";
  if (status.kind === "running") return writeRunningSentence(status, now, timeZone);
  if (status.kind === "finished") {
    return `The washer finished about ${formatMinutesAgo(status.endedAt, now)}. Clothes may still be inside.`;
  }
  const since =
    status.lastReadingAt === null
      ? "yet"
      : `since ${formatPastTime(status.lastReadingAt, now, timeZone)}`;
  return `The sensor hasn't reported ${since}, so the washer's status is unknown. Check the machine directly or try again later.`;
}

/**
 * The text the service sends back, worded as the campaign's sample messages registered it, with
 * the opt-out reminder on the free message. The first reply after someone opts in opens with the
 * brand name so they know who is texting; later ones leave it out.
 * @param {string | null} brandName The brand to open with, or null for no opening.
 * @param {import("./machine-status.js").MachineStatus} status
 * @param {number} now
 * @param {string} timeZone
 */
export function writeStatusReply(brandName, status, now, timeZone) {
  const opening = brandName === null ? "" : `${writeSender(brandName)}: `;
  const optOut = status.kind === "free" ? " Reply STOP to opt out." : "";
  return `${opening}${writeStatusSentence(status, now, timeZone)}${optOut}`;
}
