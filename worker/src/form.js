/**
 * A request's form fields, or null when its body isn't a form. Anyone can post anything, so a body
 * that can't be read is the sender's mistake, not the Worker's.
 * @param {Request} request
 */
export async function readForm(request) {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}
