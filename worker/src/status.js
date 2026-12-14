import { readAccessCode } from "./access.js";
import { openStore, readTimeZone } from "./env.js";
import { checkCode } from "./gate.js";
import { WASHER_SENSOR_ID } from "./machines.js";
import { readClientAddress, readForm } from "./request.js";
import { answerCodeRefusal, answerText } from "./responses.js";
import { readPhraser } from "./claude-phrasing.js";
import { phraseStatus } from "./phrase-status.js";

/** @type {import("./responses.js").CodeKind} */
const ACCESS_CODE_KIND = {
  secretName: "ACCESS_CODE",
  label: "access code",
  readmeSection: "Setup",
};

/**
 * The question Siri passes along as the form field `question`, or null when none was asked, so
 * the plain status is given. It's whatever was said, so it's only ever handed to Claude as a
 * question, never as instructions, and never logged.
 * @param {FormData} form
 */
function readQuestion(form) {
  const question = form.get("question");
  return typeof question === "string" && question.trim() !== "" ? question.trim() : null;
}

/**
 * Answers whether the washing machine is available, to a client with the household's access code.
 * A GET asks for the plain status; a POST can carry the spoken question, so the answer fits it.
 * @param {Request} request
 * @param {import("./env.js").Env} env
 * @param {number} now
 * @param {typeof fetch} fetcher Reaches the Claude API; tests pass a fake.
 */
export async function answerStatus(request, env, now, fetcher) {
  const store = openStore(env);
  const access = await checkCode({
    codeName: "ACCESS_CODE",
    code: readAccessCode(request.headers.get("Authorization")),
    expectedCode: env.ACCESS_CODE,
    address: readClientAddress(request),
    store,
    now,
  });
  if (access !== "allowed") return answerCodeRefusal(access, ACCESS_CODE_KIND);
  let question = null;
  if (request.method === "POST") {
    const form = await readForm(request);
    if (form === null) {
      return answerText(
        "Send the question as a Form request body with a field named question.",
        400,
      );
    }
    question = readQuestion(form);
  }
  const status = await store.readMachineStatus(WASHER_SENSOR_ID, now);
  const voice = { now, timeZone: readTimeZone(env), phrase: readPhraser(env, fetcher) };
  return answerText(await phraseStatus(status, question, voice));
}
