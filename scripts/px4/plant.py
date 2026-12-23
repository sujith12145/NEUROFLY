"""Extend only the SIH force calculation of an isolated PX4 v1.16.0 SITL clone.

Run python3 plant.py PATH_TO_CLONE before building px4_sitl_default. The hex
airframe is generated separately for a private runtime copy of etc. The
flapping model is a cycle-averaged proxy with four virtual stroke commands,
not a wing-resolved aerodynamic model. No firmware or flight I/O is changed.
"""
import argparse
import hashlib
from pathlib import Path


SOURCE = Path("src/modules/simulation/simulator_sih/sih.cpp")
V116_SHA256 = "aed62f325014cf284e861b4f3bb20e36f58e94af493143208232855dc5a5951b"
ANCHOR = "void Sih::generate_force_and_torques()\n{\n"
# PX4 Hexa X ordering. Forward and right offsets in metres, signed drag
# moment / thrust ratio in metres. Same nominal arm radius as the SIH quad.
HEX = (
    (0, .282843, -.02), (0, -.282843, .02),
    (.244949, -.141421, -.02), (-.244949, .141421, .02),
    (.244949, .141421, .02), (-.244949, -.141421, -.02),
)


def hex_airframe(text):
    """Return an SIH hex variant of the temporary 10040_sihsim_quadx file."""
    prefix, sep, rest = text.partition("# Square quadrotor X PX4 numbering")
    _, tail, suffix = rest.partition("param set-default PWM_MAIN_FUNC4 104")
    if not sep or not tail or "SIH_VEHICLE_TYPE 0" not in suffix:
        raise ValueError("Expected the stock v1.16.0 SIH quad airframe")
    # Keep total thrust and hover fraction comparable to 4 x 5 N.
    params = dict(MAV_TYPE=13, CA_ROTOR_COUNT=6, SIH_T_MAX=3.333333, SIH_Q_MAX=.066667)
    for i, rotor in enumerate(HEX):
        for field, value in zip(("PX", "PY", "KM"), rotor):
            params[f"CA_ROTOR{i}_{field}"] = value
        params[f"PWM_MAIN_FUNC{i+1}"] = 101 + i
    lines = [f"param set-default {key} {value}" for key, value in params.items()]
    return (prefix.replace("QuadrotorX SITL", "NEUROFLY Hexa X SITL")
            .replace("@type Quadrotor", "@type Hexarotor x") + "\n".join(lines) + suffix)


INCLUDES = """#if defined(CONFIG_ARCH_BOARD_PX4_SITL)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#endif
"""
PLANT = r"""#if defined(CONFIG_ARCH_BOARD_PX4_SITL)
	// NEUROFLY SIH only. Apply losses downstream of the actuator lag so
	// they never accumulate in _u or alter PX4's commanded signals.
	static const char *const nf = getenv("NEUROFLY_PLANT");
	const bool mc = nf && _vehicle == VehicleType::Multicopter;
	const bool hex = mc && !strcmp(nf, "hex");
	const bool flap = mc && !strcmp(nf, "flapping");
	const bool plane = nf && _vehicle == VehicleType::FixedWing && !strcmp(nf, "plane");

	if (hex || flap || plane || (mc && !strcmp(nf, "quad"))) {
		static hrt_abstime next_poll = 0;
		static float loss = -1.f;

		if (_last_run >= next_poll) {
			next_poll = _last_run + 100_ms;
			float requested = 0.f;
			FILE *file = fopen("neurofly.loss", "r");

			if (file) {
				float sample = 0.f;
				char extra;

				if (fscanf(file, "%f %c", &sample, &extra) == 1 && sample >= 0.f && sample <= 1.f) {
					requested = sample;
				}

				fclose(file);
			}

			if (fabsf(requested - loss) > 1e-6f) {
				loss = requested;
				const float command = plane ? _u[3] : flap ? _u[1] + _u[2] : _u[1];
				PX4_INFO("NEUROFLY plant=%s loss=%.3f command=%.4f effective=%.4f",
					 nf, (double)loss, (double)command, (double)(command * (1.f - loss)));
			}
		}

		const float health = 1.f - loss;

		if (plane) {
			const float prop = health * _u[3];
			_T_B = Vector3f(_T_MAX * prop, 0.f, 0.f);
			_Mt_B = Vector3f();
			generate_fw_aerodynamics(_u[0], _u[1], _u[2], prop);
			return;
		}

		if (hex) {
			// For upward thrust in body FRD, r cross F = (-y*T, x*T, 0).
			static constexpr float layout[6][3] = {
@ROTOR_TABLE@
			};
			_T_B = Vector3f();
			_Mt_B = Vector3f();

			for (int i = 0; i < 6; ++i) {
				const float thrust = _T_MAX * _u[i] * (i == 1 ? health : 1.f);
				_T_B(2) -= thrust;
				_Mt_B(0) -= layout[i][1] * thrust;
				_Mt_B(1) += layout[i][0] * thrust;
				_Mt_B(2) += layout[i][2] * thrust;
			}

		} else {
			// Stock quad ordering. In flapping mode interpret fore/aft
			// pairs as two virtual half-stroke commands per wing. The
			// sums set mean lift, differences set pitch and twist trim.
			const float left_aft = _u[1] * health;
			const float left_fore = _u[2] * (flap ? health : 1.f);
			const float left = left_fore + left_aft;
			const float right = _u[0] + _u[3];
			const float trim_l = left_fore - left_aft;
			const float trim_r = _u[0] - _u[3];
			// Small lift ripple at twice an illustrative 20 Hz wingbeat.
			const float phase = 40.f * M_PI_F * float(_last_run % 1000000ULL) * 1e-6f;
			const float lift = _T_MAX * (flap ? 1.f - .04f * cosf(2.f * phase) : 1.f);
			_T_B = Vector3f(0.f, 0.f, -lift * (left + right));
			_Mt_B = Vector3f(_L_ROLL * lift * (left - right),
					 _L_PITCH * lift * (trim_l + trim_r), _Q_MAX * (trim_r - trim_l));
		}

		_Fa_E = -_KDV * _v_E;
		_Ma_B = -_KDW * _w_B;
		return;
	}
#endif
""".replace("@ROTOR_TABLE@", "\n".join(
    "\t\t\t\t{" + ", ".join(f"{value:.6f}f" for value in row) + "}," for row in HEX
))


def install(px4_root):
    """Apply the extension once. Reject drift rather than replacing local edits."""
    source = Path(px4_root) / SOURCE
    current = source.read_text(encoding="utf8")
    original = current.replace(INCLUDES, "", 1).replace(PLANT, "", 1)
    if hashlib.sha256(original.encode()).hexdigest() != V116_SHA256:
        raise ValueError("Expected unmodified PX4 v1.16.0 simulator_sih/sih.cpp")
    patched = original.replace('#include "sih.hpp"\n', '#include "sih.hpp"\n' + INCLUDES, 1)
    patched = patched.replace(ANCHOR, ANCHOR + PLANT, 1)
    if current == patched:
        return False
    source.write_text(patched, encoding="utf8")
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("px4_root", type=Path)
    args = parser.parse_args()
    print("SIH extension installed" if install(args.px4_root) else "SIH extension already installed")
