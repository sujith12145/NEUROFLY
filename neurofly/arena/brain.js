// Offline inference for the validated healthy Controller.step checkpoint.
// The arena supplies a planned relative heading, not Flybody camera pixels.
function createArenaBrain(payload, disabled = null) {
  const {neurons, sensory, motor, encoder, decoder, edges} = payload;
  const period = 0.02; // Navigation.STRIDE * Navigation.DT in seconds
  function dot(weights, values) {
    let result = 0;
    for (let i = 0; i < weights.length; i++) result += weights[i] * values[i];
    return result;
  }

  function controller() {
    const state = new Float64Array(neurons), drive = new Float64Array(neurons);
    const incoming = new Float64Array(neurons), outputs = new Float64Array(motor.length);
    const model = {turn: 0, pace: 0, activity: 0, outputs};
    model.snapshot = () => state.slice();
    model.reset = () => {
      state.fill(0);
      model.turn = model.pace = model.activity = 0;
    };
    model.update = (bearing, left, right, expansion) => {
      const features = [1, Math.sin(bearing), Math.min(1, Math.abs(bearing)), 1,
                        left, right, expansion, model.turn];
      for (let i = 0; i < sensory.length; i++) drive[sensory[i]] = dot(encoder[i], features);
      for (let pass = 0; pass < 3; pass++) {
        incoming.fill(0);
        for (let i = 0; i < edges.length; i++) {
          const edge = edges[i];
          incoming[edge[1]] += edge[2] * state[edge[0]];
        }
        for (let i = 0; i < neurons; i++)
          state[i] = disabled && disabled[i] ? 0 : Math.tanh(drive[i] + incoming[i] + 0.25 * state[i]);
      }
      for (let i = 0; i < motor.length; i++) outputs[i] = state[motor[i]];
      model.turn = Math.tanh(dot(decoder[0], outputs));
      model.pace = Math.tanh(dot(decoder[1], outputs));
      let total = 0;
      for (let i = 0; i < neurons; i++) total += Math.abs(state[i]);
      model.activity = total / neurons;
    };
    return model;
  }

  // The original readout turns even at zero bearing. Symmetrize predictions
  // with a mirrored observation and its own recurrent history, keeping the
  // trained weights unchanged. Activity is the mean |state| over both runs.
  const direct = controller(), mirror = controller();
  let untilNext = 0;
  return {
    // Snapshot for preflight decoder calibration. The caller never owns
    // the network's mutable state arrays.
    motorSample(){return direct.outputs.slice()},
    // Signed recurrent values in checkpoint order, copied for replay only.
    snapshot(){return {direct:direct.snapshot(),mirror:mirror.snapshot()}},
    reset() {
      direct.reset();
      mirror.reset();
      untilNext = 0;
    },
    step(bearing, dt, {left = 0, right = 0, expansion = 0} = {}) {
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError("Invalid brain time step");
      // Positive is left. A subgoal behind the fly first commands a turn
      // towards its side, avoiding the zero of sin(bearing) at a U-turn.
      const cue = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, bearing));
      untilNext -= dt;
      while (untilNext < -1e-12) {
        direct.update(cue, left, right, expansion);
        mirror.update(-cue, right, left, expansion);
        untilNext += period;
      }
      return {
        turn: (direct.turn - mirror.turn) / 2,
        pace: (direct.pace + mirror.pace) / 2,
        activity: (direct.activity + mirror.activity) / 2
      };
    }
  };
}
