import { answerRequest } from "./answer.js";

export { LaundryStore } from "./store.js";

export default {
  /**
   * @param {Request} request
   * @param {import("./env.js").Env} env
   */
  fetch: (request, env) => answerRequest(request, env, Date.now(), fetch),
};
