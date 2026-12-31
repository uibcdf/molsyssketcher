// Only known host codes become guidance. Never display raw worker output.
export function measurementProblem(code) {
  switch (code) {
    case "MSS-MSM-READER":
      return "Check the Python host. Use PyUnitWizard 0.29.8 or later and a MolSysMT build with the saved interaction checks for this method.";
    case "MSS-MSM-CRITERIA":
      return "Check the declared limits, units and comparison rules in the original analysis. They do not match the method.";
    case "MSS-MSM-IONIC-DISTANCE":
      return "An ionic distance exceeds the declared maximum. Check the minimum distance between the two charge centers' reference atoms.";
    case "MSS-MSM-HYDROGEN-DISTANCE":
      return "A hydrogen–acceptor distance must be below the declared Baker–Hubbard limit. Check H–A on each bond or bridge leg.";
    case "MSS-MSM-HYDROGEN-ANGLE":
      return "A D–H–A angle must be above the declared Baker–Hubbard limit. Check the angle at the hydrogen on each bond or bridge leg.";
    case "MSS-MSM-GEOMETRY":
      return "The measurements disagree with the stored coordinates or participants. Check the atom mapping and chemical state for this analysis.";
    case "MSS-MSM-GEOMETRY-UNAVAILABLE":
      return "Could not check this page against its stored structure. Check the coordinate layer, its size and the links to the chemical state.";
    case "MSS-MSM-NEGATIVE-LENGTH":
      return "A length is negative. Check the distances, offsets, heights and deviations in the original analysis.";
    case "MSS-MSM-CHARGE-SIGN":
      return "A charge has the wrong sign for its role. Check the positive and negative centers in the prepared structure.";
    case "MSS-MSM-ANGLE-UNIT":
      return "Check the angle units. Both the page and the original record must use radians or degrees.";
    case "MSS-MSM-ANGLE-RANGE":
      return "Check the angle and its unit. Hydrogen bond angles must be within 0–180° and ring plane or normal angles within 0–90°.";
  }
}

// Each Qt request owns its signal subscription until completion or cancellation.
export function requestQt(channel, method, key, body, deadline) {
  return new Promise((resolve, reject) => {
    let bridge;
    function release() {
      deadline.removeEventListener("abort", abort);
      bridge?.prepared.disconnect(receive);
    }
    function abort() {
      release();
      bridge?.cancel(key);
      reject(deadline.reason);
    }
    function receive(revision, reply) {
      if (revision !== key) return;
      release();
      try {
        resolve(JSON.parse(reply));
      } catch (error) {
        reject(error);
      }
    }
    deadline.throwIfAborted();
    deadline.addEventListener("abort", abort, { once: true });
    channel
      .then((provider) => {
        if (deadline.aborted) return;
        bridge = provider;
        bridge.prepared.connect(receive);
        bridge[method](key, body);
      })
      .catch((error) => {
        release();
        reject(error);
      });
  });
}
