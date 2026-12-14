/** The sensor on the washer, as its firmware names itself in each reading. */
export const WASHER_SENSOR_ID = "washer";

/**
 * What people call the machine a sensor sits on, for texts that name it.
 * @param {string} sensor
 */
export function nameMachine(sensor) {
  return sensor === WASHER_SENSOR_ID ? "washing machine" : sensor;
}
